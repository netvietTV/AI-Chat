"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { getCurrentUser } from "@/lib/auth";
import { getConnections, type CustomConnection } from "@/lib/ai/providers";
import { fetchRawModels, MediaApiError } from "@/lib/media/provider";
import { guessSupportsTemperature, isTextModel, parseTextModel, type TextCatalogModel } from "@/lib/ai/text-catalog";
import { slugify } from "@/lib/slug";

/**
 * Đồng bộ model chat dùng chung với danh mục GET /models của nhà cung cấp (kiểu Livecode):
 * cập nhật giá / context của model đã có, thêm model mới Chủ chọn. Chỉ Chủ dùng được.
 * Bước xem trước và bước áp dụng đều lấy lại danh mục ở server — không tin số liệu client gửi lên.
 */

type Result<T = undefined> = { ok: true; data: T } | { ok: false; error: string };
const fail = (error: string) => ({ ok: false as const, error });

interface Numbers {
  inputPerMTok: number;
  outputPerMTok: number;
  contextWindow: number;
  maxOutputTokens: number;
}

export interface SyncChange {
  id: string;
  label: string;
  apiModelId: string;
  before: Numbers;
  after: Numbers;
}

export interface SyncNewModel {
  apiModelId: string;
  name: string;
  providerName: string | null;
  inputPerMTok: number;
  outputPerMTok: number;
  contextWindow: number | null;
  vision: boolean | null;
}

export interface SyncPreview {
  providerName: string;
  changes: SyncChange[];
  newModels: SyncNewModel[];
  unchanged: number;
  /** Model đang có trong app nhưng nhà cung cấp không còn bán */
  missing: { id: string; label: string }[];
  /** Model chat đọc không ra giá (bỏ qua, không đổi gì) */
  unreadable: string[];
  /** Mẫu dữ liệu thô khi không đọc được giá model nào — để gửi cho dev sửa cách đọc */
  diagnostic: string | null;
}

interface ExistingRow {
  id: string;
  label: string;
  api_model_id: string;
  input_price_per_mtok: number | string;
  output_price_per_mtok: number | string;
  context_window: number;
  max_output_tokens: number;
}

/** DB lưu numeric(12,4) → so sánh theo 4 chữ số thập phân */
const r4 = (n: number) => Math.round(n * 10_000) / 10_000;

async function adminConnection(providerId: string) {
  const user = await getCurrentUser();
  if (!user || user.role !== "admin") return fail("Chỉ Chủ tài khoản được thao tác.");
  if (!z.uuid().safeParse(providerId).success) return fail("Dữ liệu không hợp lệ.");
  const conn = (await getConnections()).custom.get(providerId);
  if (!conn || conn.ownerId !== null || conn.kind !== "openai_compatible") return fail("Nhà cung cấp không tồn tại.");
  if (!conn.key) return fail("Nhà cung cấp này chưa có API key (hoặc không giải mã được).");
  return { ok: true as const, conn };
}

async function buildPreview(conn: CustomConnection) {
  const supabase = await createClient();
  const [raw, { data: rows, error }] = await Promise.all([
    fetchRawModels(conn),
    supabase
      .from("ai_models")
      .select("id, label, api_model_id, input_price_per_mtok, output_price_per_mtok, context_window, max_output_tokens")
      .eq("custom_provider_id", conn.id)
      .is("owner_id", null),
  ]);
  if (error) throw new Error("db");

  const textRaw = raw.filter(isTextModel);
  const catalog = textRaw.map(parseTextModel).filter((m): m is TextCatalogModel => m !== null);
  const priced = catalog.filter((m) => m.inputPerMTok !== null && m.outputPerMTok !== null);
  const byApiId = new Map(priced.map((m) => [m.apiModelId, m]));
  const allIds = new Set(catalog.map((m) => m.apiModelId));
  const existing = (rows ?? []) as ExistingRow[];
  const existingIds = new Set(existing.map((r) => r.api_model_id));

  const changes: SyncChange[] = [];
  let unchanged = 0;
  for (const r of existing) {
    const m = byApiId.get(r.api_model_id);
    if (!m) continue;
    const before: Numbers = {
      inputPerMTok: Number(r.input_price_per_mtok),
      outputPerMTok: Number(r.output_price_per_mtok),
      contextWindow: r.context_window,
      maxOutputTokens: r.max_output_tokens,
    };
    const contextWindow = m.contextWindow ?? before.contextWindow;
    const maxCandidate = m.maxOutputTokens ?? before.maxOutputTokens;
    const after: Numbers = {
      inputPerMTok: r4(m.inputPerMTok!),
      outputPerMTok: r4(m.outputPerMTok!),
      contextWindow,
      // Ràng buộc trong app: max output < context window
      maxOutputTokens: maxCandidate < contextWindow ? maxCandidate : before.maxOutputTokens < contextWindow ? before.maxOutputTokens : Math.floor(contextWindow / 2),
    };
    const same =
      r4(before.inputPerMTok) === after.inputPerMTok &&
      r4(before.outputPerMTok) === after.outputPerMTok &&
      before.contextWindow === after.contextWindow &&
      before.maxOutputTokens === after.maxOutputTokens;
    if (same) unchanged++;
    else changes.push({ id: r.id, label: r.label, apiModelId: r.api_model_id, before, after });
  }

  const newModels: SyncNewModel[] = priced
    .filter((m) => !existingIds.has(m.apiModelId))
    .map((m) => ({
      apiModelId: m.apiModelId,
      name: m.name,
      providerName: m.providerName,
      inputPerMTok: r4(m.inputPerMTok!),
      outputPerMTok: r4(m.outputPerMTok!),
      contextWindow: m.contextWindow,
      vision: m.vision,
    }))
    .sort((a, b) => a.inputPerMTok - b.inputPerMTok || a.name.localeCompare(b.name));

  const unreadable = catalog.filter((m) => !byApiId.has(m.apiModelId)).map((m) => m.apiModelId);
  const missing = existing.filter((r) => !allIds.has(r.api_model_id)).map((r) => ({ id: r.id, label: r.label }));

  let diagnostic: string | null = null;
  if (priced.length === 0) {
    const sample = textRaw[0] ?? raw[0];
    const modes = [...new Set(raw.map((m) => String(m.mode ?? m.type ?? "?")))].join(", ");
    diagnostic = `Tổng ${raw.length} model · mode: ${modes}\n${sample ? JSON.stringify(sample, null, 2).slice(0, 1500) : "(trống)"}`;
  }

  const preview: SyncPreview = { providerName: conn.name, changes, newModels, unchanged, missing, unreadable, diagnostic };
  return { preview, priced: byApiId };
}

const errMessage = (e: unknown) =>
  e instanceof MediaApiError ? e.message : "Không lấy được danh sách model từ nhà cung cấp. Thử lại sau.";

/** Bước 1: xem trước thay đổi (không ghi gì) */
export async function previewChatModelSync(providerId: string): Promise<Result<SyncPreview>> {
  const ctx = await adminConnection(providerId);
  if (!ctx.ok) return ctx;
  try {
    const { preview } = await buildPreview(ctx.conn);
    return { ok: true, data: preview };
  } catch (e) {
    return fail(errMessage(e));
  }
}

const applySchema = z.object({
  updatePrices: z.boolean(),
  addApiModelIds: z.array(z.string().min(1).max(200)).max(200),
});

/** Bước 2: áp dụng — cập nhật giá model đã có (nếu chọn) và thêm các model mới đã chọn */
export async function applyChatModelSync(
  providerId: string,
  input: z.input<typeof applySchema>,
): Promise<Result<{ updated: number; added: number }>> {
  const ctx = await adminConnection(providerId);
  if (!ctx.ok) return ctx;
  const parsed = applySchema.safeParse(input);
  if (!parsed.success) return fail("Dữ liệu không hợp lệ.");
  const { updatePrices, addApiModelIds } = parsed.data;

  try {
    const { preview, priced } = await buildPreview(ctx.conn);
    const supabase = await createClient();

    let updated = 0;
    if (updatePrices) {
      for (const c of preview.changes) {
        const { error } = await supabase
          .from("ai_models")
          .update({
            input_price_per_mtok: c.after.inputPerMTok,
            output_price_per_mtok: c.after.outputPerMTok,
            context_window: c.after.contextWindow,
            max_output_tokens: c.after.maxOutputTokens,
          })
          .eq("id", c.id)
          .is("owner_id", null);
        if (!error) updated++;
      }
    }

    const wanted = new Set(addApiModelIds);
    const prefix = slugify(ctx.conn.name);
    const rows = preview.newModels
      .filter((m) => wanted.has(m.apiModelId))
      .map((m) => {
        const full = priced.get(m.apiModelId)!;
        const contextWindow = m.contextWindow ?? 128_000;
        const maxOut = full.maxOutputTokens && full.maxOutputTokens < contextWindow ? full.maxOutputTokens : Math.min(16_000, Math.floor(contextWindow / 2));
        return {
          id: `${prefix}:${m.apiModelId}`,
          api_model_id: m.apiModelId,
          label: m.name,
          provider: "custom",
          custom_provider_id: ctx.conn.id,
          description: null,
          context_window: contextWindow,
          max_output_tokens: maxOut,
          input_price_per_mtok: m.inputPerMTok,
          output_price_per_mtok: m.outputPerMTok,
          vision: m.vision ?? false,
          supports_temperature: guessSupportsTemperature(m.apiModelId),
          enabled: true,
          is_default: false,
          sort_order: 100,
          owner_id: null,
        };
      });
    let added = 0;
    if (rows.length > 0) {
      const { error, data } = await supabase.from("ai_models").upsert(rows, { onConflict: "id", ignoreDuplicates: true }).select("id");
      if (error) return fail("Không thêm được model mới.");
      added = data?.length ?? 0;
    }

    revalidatePath("/", "layout");
    return { ok: true, data: { updated, added } };
  } catch (e) {
    return fail(errMessage(e));
  }
}
