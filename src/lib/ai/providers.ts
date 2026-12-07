import "server-only";
import { createAnthropic } from "@ai-sdk/anthropic";
import { createOpenAI } from "@ai-sdk/openai";
import { createGoogleGenerativeAI } from "@ai-sdk/google";
import type { LanguageModel } from "ai";
import { MODELS, isPlaceholderId, type ModelConfig, type Provider } from "@/models.config";
import type { PublicModel } from "@/lib/types";

/** Tên biến môi trường chứa API key của từng hãng (chỉ đọc ở server) */
export const PROVIDER_ENV: Record<Provider, string> = {
  anthropic: "ANTHROPIC_API_KEY",
  openai: "OPENAI_API_KEY",
  google: "GOOGLE_GENERATIVE_AI_API_KEY",
};

function getKey(provider: Provider) {
  return process.env[PROVIDER_ENV[provider]]?.trim() || "";
}

export function hasProviderKey(provider: Provider) {
  return getKey(provider).length > 0;
}

export function getAvailability(model: ModelConfig): { available: boolean; reason?: string } {
  if (!model.enabled) return { available: false, reason: "Model đang tắt trong models.config.ts" };
  if (isPlaceholderId(model.id)) return { available: false, reason: "Chưa điền model ID trong models.config.ts" };
  if (!hasProviderKey(model.provider))
    return { available: false, reason: `Chưa cấu hình ${PROVIDER_ENV[model.provider]}` };
  return { available: true };
}

/** Danh sách model gửi xuống client — chỉ có thông tin công khai */
export function getPublicModels(): PublicModel[] {
  return MODELS.filter((m) => m.enabled && !isPlaceholderId(m.id)).map((m) => {
    const a = getAvailability(m);
    return {
      id: m.id,
      label: m.label,
      provider: m.provider,
      description: m.description,
      vision: m.vision,
      contextWindow: m.contextWindow,
      available: a.available,
      unavailableReason: a.reason,
    };
  });
}

export function getLanguageModel(model: ModelConfig): LanguageModel {
  const apiKey = getKey(model.provider);
  switch (model.provider) {
    case "anthropic":
      return createAnthropic({ apiKey })(model.id);
    case "openai":
      return createOpenAI({ apiKey })(model.id);
    case "google":
      return createGoogleGenerativeAI({ apiKey })(model.id);
  }
}
