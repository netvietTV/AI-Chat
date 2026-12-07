"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { getCurrentUser } from "@/lib/auth";
import { encryptSecret, isEncryptionConfigured } from "@/lib/crypto";
import { PROVIDERS } from "@/models.config";

type Result = { ok: true } | { ok: false; error: string };

const NOT_OWNER = "Chỉ Chủ tài khoản được thao tác.";

async function ownerClient() {
  const user = await getCurrentUser();
  if (!user || user.role !== "admin") return null;
  return { user, supabase: await createClient() };
}

function done(): Result {
  // Danh sách model/key ảnh hưởng mọi trang trong app
  revalidatePath("/", "layout");
  return { ok: true };
}

// ------------------------------------------------------------------ API key

const providerSchema = z.enum(PROVIDERS);

export async function saveProviderKey(provider: string, apiKey: string): Promise<Result> {
  const ctx = await ownerClient();
  if (!ctx) return { ok: false, error: NOT_OWNER };

  const p = providerSchema.safeParse(provider);
  if (!p.success) return { ok: false, error: "Hãng AI không hợp lệ." };
  const key = apiKey.trim();
  if (key.length < 20 || key.length > 500 || /\s/.test(key)) {
    return { ok: false, error: "API key không đúng định dạng (dán nguyên key, không có khoảng trắng)." };
  }
  if (!isEncryptionConfigured()) {
    return {
      ok: false,
      error: "Server chưa có APP_ENCRYPTION_KEY nên chưa lưu key được. Xem hướng dẫn trong README.",
    };
  }

  const { error } = await ctx.supabase.from("provider_keys").upsert({
    provider: p.data,
    encrypted_key: encryptSecret(key),
    key_hint: key.slice(-4),
    updated_by: ctx.user.id,
    updated_at: new Date().toISOString(),
  });
  if (error) return { ok: false, error: "Không lưu được API key." };
  return done();
}

export async function deleteProviderKey(provider: string): Promise<Result> {
  const ctx = await ownerClient();
  if (!ctx) return { ok: false, error: NOT_OWNER };
  const p = providerSchema.safeParse(provider);
  if (!p.success) return { ok: false, error: "Hãng AI không hợp lệ." };
  const { error } = await ctx.supabase.from("provider_keys").delete().eq("provider", p.data);
  if (error) return { ok: false, error: "Không xoá được API key." };
  return done();
}

// ------------------------------------------------------------------ Nhà cung cấp bên thứ 3

const customProviderSchema = z.object({
  id: z.uuid().nullish(),
  name: z.string().trim().min(1, "Nhập tên nhà cung cấp").max(60),
  baseUrl: z
    .string()
    .trim()
    .max(300)
    .regex(/^https:\/\/[^\s]+$/, "Base URL phải bắt đầu bằng https:// và không có dấu cách")
    .transform((u) => u.replace(/\/+$/, "").replace(/\/chat\/completions$/, "")),
  apiKey: z.string().trim().max(500).default(""),
  supportsStreaming: z.boolean(),
  imageFormat: z.enum(["openai", "anthropic"]).default("openai"),
});

export type CustomProviderInput = z.input<typeof customProviderSchema>;

export async function saveCustomProvider(input: CustomProviderInput): Promise<Result> {
  const ctx = await ownerClient();
  if (!ctx) return { ok: false, error: NOT_OWNER };
  const parsed = customProviderSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Dữ liệu không hợp lệ." };
  const { id, name, baseUrl, apiKey, supportsStreaming, imageFormat } = parsed.data;

  if (!id && !apiKey) return { ok: false, error: "Nhập API key." };
  if (apiKey && (apiKey.length < 10 || /\s/.test(apiKey))) {
    return { ok: false, error: "API key không đúng định dạng (dán nguyên key, không có khoảng trắng)." };
  }
  if (apiKey && !isEncryptionConfigured()) {
    return { ok: false, error: "Server chưa có APP_ENCRYPTION_KEY nên chưa lưu key được. Xem hướng dẫn trong README." };
  }

  const row = {
    name,
    base_url: baseUrl,
    supports_streaming: supportsStreaming,
    image_format: imageFormat,
    ...(apiKey ? { encrypted_key: encryptSecret(apiKey), key_hint: apiKey.slice(-4) } : {}),
  };
  const { error } = id
    ? await ctx.supabase.from("custom_providers").update(row).eq("id", id)
    : await ctx.supabase.from("custom_providers").insert(row);
  if (error) return { ok: false, error: "Không lưu được nhà cung cấp." };
  return done();
}

export async function deleteCustomProvider(id: string): Promise<Result> {
  const ctx = await ownerClient();
  if (!ctx) return { ok: false, error: NOT_OWNER };
  if (!z.uuid().safeParse(id).success) return { ok: false, error: "Dữ liệu không hợp lệ." };
  const { error } = await ctx.supabase.from("custom_providers").delete().eq("id", id);
  if (error) return { ok: false, error: "Không xoá được nhà cung cấp." };
  return done();
}

// ------------------------------------------------------------------ Model

const modelSchema = z.object({
  apiModelId: z
    .string()
    .trim()
    .min(1, "Nhập model ID")
    .max(200)
    .regex(/^[A-Za-z0-9._:\-/@]+$/, "Model ID chỉ gồm chữ, số và . _ - : / @ (không dấu cách)"),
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

function slugify(s: string) {
  return (
    s
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/đ/gi, "d")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 30) || "custom"
  );
}

/** modelId = id trong app khi sửa (không đổi); null khi thêm mới */
export async function saveModel(input: ModelInput, modelId: string | null): Promise<Result> {
  const ctx = await ownerClient();
  if (!ctx) return { ok: false, error: NOT_OWNER };

  const parsed = modelSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Dữ liệu không hợp lệ." };
  const m = parsed.data;
  if (m.maxOutputTokens >= m.contextWindow) {
    return { ok: false, error: "Max output phải nhỏ hơn context window." };
  }

  let customProviderId: string | null = null;
  let idPrefix: string = m.provider;
  if (m.provider === "custom") {
    if (!m.customProviderId) return { ok: false, error: "Chọn nhà cung cấp." };
    const { data: cp } = await ctx.supabase
      .from("custom_providers")
      .select("id, name")
      .eq("id", m.customProviderId)
      .maybeSingle();
    if (!cp) return { ok: false, error: "Nhà cung cấp không tồn tại." };
    customProviderId = cp.id as string;
    idPrefix = slugify(cp.name as string);
  }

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
    is_default: m.isDefault && m.enabled,
    sort_order: m.sortOrder,
  };

  // Chỉ 1 model mặc định: bỏ đánh dấu các model khác trước
  if (row.is_default) {
    await ctx.supabase.from("ai_models").update({ is_default: false }).eq("is_default", true).neq("id", modelId ?? "");
  }

  const { error } = modelId
    ? await ctx.supabase.from("ai_models").update(row).eq("id", modelId)
    : await ctx.supabase.from("ai_models").insert({ ...row, id: `${idPrefix}:${m.apiModelId}` });
  if (error) {
    return {
      ok: false,
      error: error.code === "23505" ? "Model này của nhà cung cấp này đã có trong danh sách." : "Không lưu được model.",
    };
  }
  return done();
}

export async function setModelEnabled(id: string, enabled: boolean): Promise<Result> {
  const ctx = await ownerClient();
  if (!ctx) return { ok: false, error: NOT_OWNER };
  const patch = enabled ? { enabled } : { enabled, is_default: false };
  const { error } = await ctx.supabase.from("ai_models").update(patch).eq("id", id);
  if (error) return { ok: false, error: "Không cập nhật được model." };
  return done();
}

export async function deleteModel(id: string): Promise<Result> {
  const ctx = await ownerClient();
  if (!ctx) return { ok: false, error: NOT_OWNER };
  const { error } = await ctx.supabase.from("ai_models").delete().eq("id", id);
  if (error) return { ok: false, error: "Không xoá được model." };
  return done();
}
