"use server";

import { randomBytes } from "node:crypto";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { getCurrentUser } from "@/lib/auth";
import { encryptSecret, isEncryptionConfigured } from "@/lib/crypto";
import { CONNECTION_KINDS, PROVIDERS } from "@/models.config";

/**
 * Kết nối AI (nhà cung cấp + key) và model.
 *  - scope "shared": của Chủ, cả team dùng (chỉ Chủ sửa được).
 *  - scope "personal": của riêng user đang đăng nhập, chỉ họ thấy, tính tiền vào key của họ.
 * RLS trong database kiểm tra lại toàn bộ quyền.
 */

type Result = { ok: true } | { ok: false; error: string };
const scopeSchema = z.enum(["shared", "personal"]);
export type AiScope = z.infer<typeof scopeSchema>;

async function context(scope: string) {
  const s = scopeSchema.safeParse(scope);
  if (!s.success) return { ok: false, error: "Dữ liệu không hợp lệ." } as const;
  const user = await getCurrentUser();
  if (!user) return { ok: false, error: "Bạn cần đăng nhập lại." } as const;
  if (s.data === "shared" && user.role !== "admin") return { ok: false, error: "Chỉ Chủ tài khoản được thao tác." } as const;
  return { ok: true, user, scope: s.data, ownerId: s.data === "personal" ? user.id : null, supabase: await createClient() } as const;
}

function done(): Result {
  // Danh sách model ảnh hưởng mọi trang trong app
  revalidatePath("/", "layout");
  return { ok: true };
}

const fail = (error: string): Result => ({ ok: false, error });

const MODEL_ID_RE = /^[A-Za-z0-9._:\-/@]+$/;
const MODEL_ID_MSG = "Model ID chỉ gồm chữ, số và . _ - : / @ (không dấu cách)";

/** Tên → chuỗi không dấu dùng làm tiền tố id model */
function slugify(s: string) {
  const plain = s.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/gi, "d").toLowerCase();
  return plain.replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 30) || "custom";
}

// ------------------------------------------------------------------ Kết nối (nhà cung cấp)

/** Base URL phải là https công khai (không cho localhost / IP trần) vì server sẽ gọi tới địa chỉ này */
function isPublicHttpsUrl(raw: string) {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return false;
  }
  if (url.protocol !== "https:" || url.username || url.password) return false;
  const host = url.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local") || host.endsWith(".internal")) return false;
  if (/^\d+\.\d+\.\d+\.\d+$/.test(host) || host.includes(":")) return false;
  return host.includes(".");
}

const connectionSchema = z
  .object({
    id: z.uuid().nullish(),
    name: z.string().trim().min(1, "Nhập tên").max(60),
    kind: z.enum(CONNECTION_KINDS),
    baseUrl: z.string().trim().max(300).default(""),
    apiKey: z.string().trim().max(500).default(""),
    supportsStreaming: z.boolean().default(false),
    imageFormat: z.enum(["openai", "anthropic"]).default("openai"),
  })
  .transform((c) => ({
    ...c,
    baseUrl:
      c.kind === "openai_compatible" ? c.baseUrl.replace(/\/+$/, "").replace(/\/chat\/completions$/, "") : null,
  }))
  .refine((c) => c.baseUrl === null || isPublicHttpsUrl(c.baseUrl), {
    message: "Base URL phải là địa chỉ https:// công khai (VD https://api.nexrall.com/api/v1)",
  });

export type ConnectionInput = z.input<typeof connectionSchema>;

export async function saveConnection(input: ConnectionInput, scope: AiScope): Promise<Result> {
  const ctx = await context(scope);
  if (!ctx.ok) return fail(ctx.error);
  const parsed = connectionSchema.safeParse(input);
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "Dữ liệu không hợp lệ.");
  const { id, name, kind, baseUrl, apiKey, supportsStreaming, imageFormat } = parsed.data;

  if (!id && !apiKey) return fail("Nhập API key.");
  if (apiKey && (apiKey.length < 10 || /\s/.test(apiKey))) {
    return fail("API key không đúng định dạng (dán nguyên key, không có khoảng trắng).");
  }
  if (apiKey && !isEncryptionConfigured()) {
    return fail("Server chưa có APP_ENCRYPTION_KEY nên chưa lưu key được. Báo Chủ tài khoản.");
  }

  const row = {
    name,
    kind,
    base_url: baseUrl,
    supports_streaming: kind === "openai_compatible" ? supportsStreaming : true,
    image_format: kind === "openai_compatible" ? imageFormat : "openai",
    ...(apiKey ? { encrypted_key: encryptSecret(apiKey), key_hint: apiKey.slice(-4) } : {}),
  };

  if (id) {
    const q = ctx.supabase.from("custom_providers").update(row).eq("id", id);
    const { data, error } = await (ctx.ownerId ? q.eq("owner_id", ctx.ownerId) : q.is("owner_id", null))
      .select("id")
      .maybeSingle();
    if (error || !data) return fail("Không lưu được (có thể bạn không có quyền sửa mục này).");
  } else {
    const { error } = await ctx.supabase.from("custom_providers").insert({ ...row, owner_id: ctx.ownerId });
    if (error) return fail("Không lưu được nhà cung cấp.");
  }
  return done();
}

export async function deleteConnection(id: string, scope: AiScope): Promise<Result> {
  const ctx = await context(scope);
  if (!ctx.ok) return fail(ctx.error);
  if (!z.uuid().safeParse(id).success) return fail("Dữ liệu không hợp lệ.");
  const q = ctx.supabase.from("custom_providers").delete().eq("id", id);
  const { error } = await (ctx.ownerId ? q.eq("owner_id", ctx.ownerId) : q.is("owner_id", null));
  if (error) return fail("Không xoá được nhà cung cấp.");
  return done();
}

// ------------------------------------------------------------------ Model

const modelSchema = z.object({
  apiModelId: z.string().trim().min(1, "Nhập model ID").max(200).regex(MODEL_ID_RE, MODEL_ID_MSG),
  label: z.string().trim().min(1, "Nhập tên hiển thị").max(100),
  provider: z.enum([...PROVIDERS, "custom"]),
  customProviderId: z.uuid().nullish(),
  description: z.string().trim().max(300).default(""),
  contextWindow: z.number().int().min(1000, "Context window tối thiểu 1.000").max(100_000_000),
  maxOutputTokens: z.number().int().min(100, "Max output tối thiểu 100").max(10_000_000),
  inputPricePerMTok: z.number().min(0).max(100_000),
  outputPricePerMTok: z.number().min(0).max(100_000),
  vision: z.boolean(),
  supportsTemperature: z.boolean(),
  enabled: z.boolean(),
  isDefault: z.boolean(),
  sortOrder: z.number().int().min(-100_000).max(100_000),
});

export type ModelInput = z.input<typeof modelSchema>;

/** modelId = id trong app khi sửa (không đổi); null khi thêm mới */
export async function saveModel(input: ModelInput, modelId: string | null, scope: AiScope): Promise<Result> {
  const ctx = await context(scope);
  if (!ctx.ok) return fail(ctx.error);

  const parsed = modelSchema.safeParse(input);
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "Dữ liệu không hợp lệ.");
  const m = parsed.data;
  if (m.maxOutputTokens >= m.contextWindow) return fail("Max output phải nhỏ hơn context window.");
  if (ctx.scope === "personal" && m.provider !== "custom") return fail("Chọn một nhà cung cấp của bạn.");

  let customProviderId: string | null = null;
  let idPrefix: string = m.provider;
  if (m.provider === "custom") {
    if (!m.customProviderId) return fail("Chọn nhà cung cấp.");
    const q = ctx.supabase.from("custom_providers").select("id, name").eq("id", m.customProviderId);
    const { data: cp } = await (ctx.ownerId ? q.eq("owner_id", ctx.ownerId) : q.is("owner_id", null)).maybeSingle();
    if (!cp) return fail("Nhà cung cấp không tồn tại.");
    customProviderId = cp.id as string;
    idPrefix = slugify(cp.name as string);
  }

  const isDefault = ctx.scope === "shared" && m.isDefault && m.enabled;
  const row = {
    api_model_id: m.apiModelId,
    label: m.label,
    provider: m.provider,
    custom_provider_id: customProviderId,
    description: m.description || null,
    context_window: m.contextWindow,
    max_output_tokens: m.maxOutputTokens,
    input_price_per_mtok: m.inputPricePerMTok,
    output_price_per_mtok: m.outputPricePerMTok,
    vision: m.vision,
    supports_temperature: m.supportsTemperature,
    enabled: m.enabled,
    is_default: isDefault,
    sort_order: m.sortOrder,
  };

  // Chỉ 1 model mặc định cho cả team
  if (isDefault) {
    await ctx.supabase
      .from("ai_models")
      .update({ is_default: false })
      .eq("is_default", true)
      .is("owner_id", null)
      .neq("id", modelId ?? "");
  }

  if (modelId) {
    const q = ctx.supabase.from("ai_models").update(row).eq("id", modelId);
    const { data, error } = await (ctx.ownerId ? q.eq("owner_id", ctx.ownerId) : q.is("owner_id", null))
      .select("id")
      .maybeSingle();
    if (error || !data) return fail("Không lưu được model.");
    return done();
  }

  // Model riêng: thêm đoạn ngẫu nhiên để không trùng id với người khác
  const id =
    ctx.scope === "personal"
      ? `p-${randomBytes(4).toString("hex")}-${idPrefix}:${m.apiModelId}`
      : `${idPrefix}:${m.apiModelId}`;
  const { error } = await ctx.supabase.from("ai_models").insert({ ...row, id, owner_id: ctx.ownerId });
  if (error) {
    return fail(error.code === "23505" ? "Model này của nhà cung cấp này đã có trong danh sách." : "Không lưu được model.");
  }
  return done();
}

export async function setModelEnabled(id: string, enabled: boolean, scope: AiScope): Promise<Result> {
  const ctx = await context(scope);
  if (!ctx.ok) return fail(ctx.error);
  const patch = enabled ? { enabled } : { enabled, is_default: false };
  const q = ctx.supabase.from("ai_models").update(patch).eq("id", id);
  const { error } = await (ctx.ownerId ? q.eq("owner_id", ctx.ownerId) : q.is("owner_id", null));
  if (error) return fail("Không cập nhật được model.");
  return done();
}

export async function deleteModel(id: string, scope: AiScope): Promise<Result> {
  const ctx = await context(scope);
  if (!ctx.ok) return fail(ctx.error);
  const q = ctx.supabase.from("ai_models").delete().eq("id", id);
  const { error } = await (ctx.ownerId ? q.eq("owner_id", ctx.ownerId) : q.is("owner_id", null));
  if (error) return fail("Không xoá được model.");
  return done();
}
