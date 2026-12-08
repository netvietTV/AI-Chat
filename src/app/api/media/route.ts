import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { getCurrentUser } from "@/lib/auth";
import { getConnections } from "@/lib/ai/providers";
import { GENERATION_COLUMNS, MEDIA_MODEL_COLUMNS, toGeneration, toMediaModel, type GenerationRow, type MediaModelRow } from "@/lib/media/data";
import { MediaApiError, startGeneration } from "@/lib/media/provider";
import { MAX_PROMPT_LENGTH, missingRequired, sanitizeParams } from "@/lib/media/params";
import { controlLabel, estimateCostUsd, isImageFileControl } from "@/lib/media/types";

export const runtime = "nodejs";
export const maxDuration = 60;

const RATE_LIMIT_PER_MINUTE = 10;
/** Link tạm cho nhà cung cấp tải ảnh tham chiếu */
const SIGNED_URL_SECONDS = 60 * 60;

const bodySchema = z.object({
  modelId: z.string().min(1).max(200),
  prompt: z.string().trim().max(MAX_PROMPT_LENGTH, `Prompt tối đa ${MAX_PROMPT_LENGTH} ký tự`).default(""),
  params: z.record(z.string(), z.unknown()).default({}),
  files: z.record(z.string(), z.array(z.string().max(500)).max(10)).default({}),
  conversationId: z.uuid().nullish(),
});

const jsonError = (error: string, status: number) => NextResponse.json({ error }, { status });

export async function POST(req: Request) {
  const user = await getCurrentUser();
  if (!user) return jsonError("Bạn cần đăng nhập lại.", 401);

  let body: z.infer<typeof bodySchema>;
  try {
    const parsed = bodySchema.safeParse(await req.json());
    if (!parsed.success) return jsonError(parsed.error.issues[0]?.message ?? "Dữ liệu không hợp lệ.", 400);
    body = parsed.data;
  } catch {
    return jsonError("Dữ liệu không hợp lệ.", 400);
  }

  const supabase = await createClient();
  const { data: allowed, error: rlError } = await supabase.rpc("check_rate_limit", {
    p_limit: RATE_LIMIT_PER_MINUTE,
    p_window_seconds: 60,
  });
  if (rlError) return jsonError("Không kiểm tra được giới hạn sử dụng. Thử lại sau.", 500);
  if (!allowed) return jsonError("Bạn gửi quá nhanh. Đợi một chút rồi thử lại.", 429);

  // Model phải đang bật (RLS chỉ trả model bật cho thành viên)
  const { data: modelRow } = await supabase
    .from("media_models")
    .select(MEDIA_MODEL_COLUMNS)
    .eq("id", body.modelId)
    .eq("enabled", true)
    .maybeSingle();
  if (!modelRow) return jsonError("Model này không tồn tại hoặc đã bị tắt.", 400);
  const row = modelRow as MediaModelRow;
  const model = toMediaModel(row);

  const promptControl = model.controls.find((c) => c.key === "prompt");
  if (promptControl?.required && !body.prompt) return jsonError(`Nhập ${controlLabel(promptControl, model.mode).toLowerCase()}.`, 400);

  const sanitized = sanitizeParams(model, body.params);
  if (!sanitized.ok) return jsonError(sanitized.error, 400);
  const params = sanitized.params;

  // Ảnh tham chiếu: chỉ nhận file trong thư mục của chính user, đổi sang link tạm
  const files: Record<string, string[]> = {};
  const referencePaths: string[] = [];
  for (const [key, paths] of Object.entries(body.files)) {
    if (paths.length === 0) continue;
    const control = model.controls.find((c) => c.key === key);
    if (!control || !isImageFileControl(control)) return jsonError("Model này không nhận loại file đó.", 400);
    const max = control.max ?? 1;
    if (paths.length > max) return jsonError(`${controlLabel(control, model.mode)}: tối đa ${max} ảnh.`, 400);
    if (paths.some((p) => !p.startsWith(`${user.id}/media/`) || p.includes(".."))) {
      return jsonError("File không hợp lệ.", 400);
    }
    files[key] = paths;
    referencePaths.push(...paths);
  }
  const missing = missingRequired(model, params, files);
  if (missing.length > 0) {
    return jsonError(`Model này cần: ${missing.map((c) => controlLabel(c, model.mode)).join(", ")}.`, 400);
  }
  if (Object.keys(files).length > 0) {
    const all = Object.values(files).flat();
    const { data: signed, error } = await supabase.storage.from("attachments").createSignedUrls(all, SIGNED_URL_SECONDS);
    if (error || !signed || signed.some((s) => !s.signedUrl)) return jsonError("Không đọc được ảnh tham chiếu. Tải lại ảnh.", 400);
    const urlOf = new Map(signed.map((s) => [s.path, s.signedUrl]));
    for (const [key, paths] of Object.entries(files)) params[key] = paths.map((p) => urlOf.get(p));
  }

  const conns = await getConnections();
  const conn = conns.custom.get(row.custom_provider_id);
  if (!conn || conn.ownerId !== null || conn.kind !== "openai_compatible" || !conn.key) {
    return jsonError("Nhà cung cấp của model này chưa có API key. Báo Chủ tài khoản.", 400);
  }

  const estimate = estimateCostUsd(model, params, body.prompt);
  const { data: inserted, error: insErr } = await supabase
    .from("media_generations")
    .insert({
      user_id: user.id,
      creator_name: user.name,
      model_id: model.id,
      model_name: model.name,
      custom_provider_id: row.custom_provider_id,
      mode: model.mode,
      prompt: body.prompt,
      // Không lưu link tạm (hết hạn sau 1 giờ) — chỉ lưu đường dẫn file
      params: Object.fromEntries(Object.entries(params).filter(([k]) => !(k in files))),
      reference_paths: referencePaths,
      status: "pending",
      charge_estimate_usd: estimate,
      conversation_id: body.conversationId ?? null,
    })
    .select(GENERATION_COLUMNS)
    .single();
  if (insErr || !inserted) return jsonError("Không lưu được yêu cầu. Thử lại.", 500);
  const gen = inserted as GenerationRow;

  try {
    // Giọng đọc: một số model đọc nội dung ở params.text — gửi kèm cho chắc (trường thừa sẽ bị bỏ qua)
    const sendParams = model.mode === "speech" ? { text: body.prompt, ...params } : params;
    const remote = await startGeneration(
      conn,
      { model: model.id, prompt: body.prompt, params: sendParams },
      gen.id, // Idempotency-Key: thử lại không mua lần 2
    );
    const terminal = remote.status !== "processing";
    const { data: updated } = await supabase
      .from("media_generations")
      .update({
        provider_generation_id: remote.id || null,
        status: remote.status,
        charge_estimate_usd: remote.chargeUsd ?? estimate,
        charged_usd: remote.chargedUsd,
        results: remote.results,
        warnings: remote.warnings,
        error: remote.error,
        completed_at: terminal ? new Date().toISOString() : null,
      })
      .eq("id", gen.id)
      .select(GENERATION_COLUMNS)
      .single();
    return NextResponse.json({ generation: toGeneration((updated ?? gen) as GenerationRow) });
  } catch (e) {
    const message = e instanceof MediaApiError ? e.message : "Không gửi được yêu cầu tới nhà cung cấp.";
    const { data: failed } = await supabase
      .from("media_generations")
      .update({ status: "failed", error: message, charged_usd: 0, completed_at: new Date().toISOString() })
      .eq("id", gen.id)
      .select(GENERATION_COLUMNS)
      .single();
    return NextResponse.json({ generation: toGeneration((failed ?? gen) as GenerationRow), error: message }, { status: 502 });
  }
}
