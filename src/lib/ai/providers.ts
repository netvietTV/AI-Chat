import "server-only";
import { cache } from "react";
import { createAnthropic } from "@ai-sdk/anthropic";
import { createOpenAI } from "@ai-sdk/openai";
import { createGoogleGenerativeAI } from "@ai-sdk/google";
import type { LanguageModel } from "ai";
import { createClient } from "@/lib/supabase/server";
import { decryptSecret } from "@/lib/crypto";
import { PROVIDERS, type ModelConfig, type Provider } from "@/models.config";
import type { PublicModel } from "@/lib/types";

/** Biến môi trường dự phòng cho API key (dùng khi Chủ chưa nhập key trong trang Quản trị) */
export const PROVIDER_ENV: Record<Provider, string> = {
  anthropic: "ANTHROPIC_API_KEY",
  openai: "OPENAI_API_KEY",
  google: "GOOGLE_GENERATIVE_AI_API_KEY",
};

export type KeySource = "app" | "env" | null;
export type ProviderKeys = Record<Provider, { key: string; source: KeySource }>;

interface ModelRow {
  id: string;
  label: string;
  provider: Provider;
  description: string | null;
  context_window: number;
  max_output_tokens: number;
  input_price_per_mtok: number | string;
  output_price_per_mtok: number | string;
  vision: boolean;
  supports_temperature: boolean;
  enabled: boolean;
  is_default: boolean;
  sort_order: number;
}

function toConfig(r: ModelRow): ModelConfig {
  return {
    id: r.id,
    label: r.label,
    provider: r.provider,
    description: r.description ?? undefined,
    contextWindow: r.context_window,
    maxOutputTokens: r.max_output_tokens,
    inputPricePerMTok: Number(r.input_price_per_mtok),
    outputPricePerMTok: Number(r.output_price_per_mtok),
    vision: r.vision,
    supportsTemperature: r.supports_temperature,
    enabled: r.enabled,
    isDefault: r.is_default,
    sortOrder: r.sort_order,
  };
}

/** Toàn bộ model trong bảng ai_models (cả model đang tắt), sắp theo thứ tự hiển thị */
export const getModelConfigs = cache(async (): Promise<ModelConfig[]> => {
  const supabase = await createClient();
  const { data } = await supabase
    .from("ai_models")
    .select("*")
    .order("sort_order", { ascending: true })
    .order("label", { ascending: true });
  return ((data ?? []) as ModelRow[]).map(toConfig);
});

export async function getModelConfig(id: string | null | undefined): Promise<ModelConfig | undefined> {
  if (!id) return undefined;
  return (await getModelConfigs()).find((m) => m.id === id);
}

/**
 * API key của từng hãng. Ưu tiên key Chủ nhập trong app (giải mã ở server),
 * nếu không có thì dùng biến môi trường. KHÔNG bao giờ trả về client.
 */
export const getProviderKeys = cache(async (): Promise<ProviderKeys> => {
  const supabase = await createClient();
  const { data } = await supabase.rpc("get_provider_keys");
  const stored = new Map<string, string>(
    ((data ?? []) as { provider: string; encrypted_key: string }[]).map((r) => [r.provider, r.encrypted_key]),
  );

  const result = {} as ProviderKeys;
  for (const p of PROVIDERS) {
    const enc = stored.get(p);
    const appKey = enc ? decryptSecret(enc) : null;
    const envKey = process.env[PROVIDER_ENV[p]]?.trim() || "";
    if (appKey) result[p] = { key: appKey, source: "app" };
    else if (envKey) result[p] = { key: envKey, source: "env" };
    else result[p] = { key: "", source: null };
  }
  return result;
});

export function getAvailability(model: ModelConfig, keys: ProviderKeys): { available: boolean; reason?: string } {
  if (!model.enabled) return { available: false, reason: "Model đang tắt" };
  if (!keys[model.provider].key) return { available: false, reason: "Chưa có API key của hãng này" };
  return { available: true };
}

/** Danh sách model gửi xuống client — chỉ có thông tin công khai */
export async function getPublicModels(): Promise<PublicModel[]> {
  const [models, keys] = await Promise.all([getModelConfigs(), getProviderKeys()]);
  return models
    .filter((m) => m.enabled)
    .map((m) => {
      const a = getAvailability(m, keys);
      return {
        id: m.id,
        label: m.label,
        provider: m.provider,
        description: m.description,
        vision: m.vision,
        supportsTemperature: m.supportsTemperature,
        contextWindow: m.contextWindow,
        isDefault: m.isDefault,
        available: a.available,
        unavailableReason: a.reason,
      };
    });
}

/** Model mặc định: model được đánh dấu mặc định nếu dùng được, không thì model dùng được đầu tiên */
export function pickDefaultModelId(models: PublicModel[]): string {
  const preferred = models.find((m) => m.isDefault && m.available);
  return preferred?.id ?? models.find((m) => m.available)?.id ?? models[0]?.id ?? "";
}

export function createLanguageModel(model: ModelConfig, keys: ProviderKeys): LanguageModel {
  const apiKey = keys[model.provider].key;
  switch (model.provider) {
    case "anthropic":
      return createAnthropic({ apiKey })(model.id);
    case "openai":
      return createOpenAI({ apiKey })(model.id);
    case "google":
      return createGoogleGenerativeAI({ apiKey })(model.id);
  }
}
