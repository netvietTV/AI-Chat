import "server-only";
import { cache } from "react";
import { createAnthropic } from "@ai-sdk/anthropic";
import { createOpenAI } from "@ai-sdk/openai";
import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { createOpenAICompatible } from "@ai-sdk/openai-compatible";
import type { LanguageModel } from "ai";
import { createClient } from "@/lib/supabase/server";
import { decryptSecret } from "@/lib/crypto";
import {
  PROVIDER_LABELS,
  PROVIDERS,
  type ConnectionKind,
  type ModelConfig,
  type Provider,
  type ProviderKind,
} from "@/models.config";
import type { PublicModel } from "@/lib/types";

/** Biến môi trường dự phòng cho API key (dùng khi Chủ chưa nhập key trong trang Quản trị) */
export const PROVIDER_ENV: Record<Provider, string> = {
  anthropic: "ANTHROPIC_API_KEY",
  openai: "OPENAI_API_KEY",
  google: "GOOGLE_GENERATIVE_AI_API_KEY",
};

export type KeySource = "app" | "env" | null;
export type ProviderKeys = Record<Provider, { key: string; source: KeySource }>;

export interface CustomConnection {
  id: string;
  name: string;
  kind: ConnectionKind;
  /** null = kết nối chung của Chủ */
  ownerId: string | null;
  /** "" với hãng chính thức */
  baseURL: string;
  /** "" nếu không giải mã được */
  key: string;
  supportsStreaming: boolean;
  /** Kiểu gửi ảnh nhà cung cấp chấp nhận */
  imageFormat: ImageFormat;
}

export type ImageFormat = "openai" | "anthropic";

export interface Connections {
  official: ProviderKeys;
  custom: Map<string, CustomConnection>;
}

/**
 * API key + nhà cung cấp bên thứ 3. Key Chủ nhập trong app được giải mã ở server;
 * hãng chính thức không có key trong app thì dùng biến môi trường. KHÔNG bao giờ trả về client.
 */
export const getConnections = cache(async (): Promise<Connections> => {
  const supabase = await createClient();
  const [{ data: keyRows }, { data: customRows }] = await Promise.all([
    supabase.rpc("get_provider_keys"),
    supabase.rpc("get_custom_provider_secrets"),
  ]);

  const stored = new Map<string, string>(
    ((keyRows ?? []) as { provider: string; encrypted_key: string }[]).map((r) => [r.provider, r.encrypted_key]),
  );
  const official = {} as ProviderKeys;
  for (const p of PROVIDERS) {
    const enc = stored.get(p);
    const appKey = enc ? decryptSecret(enc) : null;
    const envKey = process.env[PROVIDER_ENV[p]]?.trim() || "";
    if (appKey) official[p] = { key: appKey, source: "app" };
    else if (envKey) official[p] = { key: envKey, source: "env" };
    else official[p] = { key: "", source: null };
  }

  const custom = new Map<string, CustomConnection>();
  for (const r of (customRows ?? []) as {
    id: string;
    name: string;
    kind: ConnectionKind;
    owner_id: string | null;
    base_url: string | null;
    encrypted_key: string;
    supports_streaming: boolean;
    image_format: string | null;
  }[]) {
    custom.set(r.id, {
      id: r.id,
      name: r.name,
      kind: r.kind,
      ownerId: r.owner_id,
      baseURL: (r.base_url ?? "").replace(/\/+$/, ""),
      key: decryptSecret(r.encrypted_key) ?? "",
      supportsStreaming: r.supports_streaming,
      imageFormat: r.image_format === "anthropic" ? "anthropic" : "openai",
    });
  }
  return { official, custom };
});

interface ModelRow {
  id: string;
  api_model_id: string;
  label: string;
  provider: ProviderKind;
  custom_provider_id: string | null;
  owner_id: string | null;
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

function providerLabel(provider: ProviderKind, customId: string | null, conns: Connections) {
  if (provider !== "custom") return PROVIDER_LABELS[provider];
  const c = customId ? conns.custom.get(customId) : undefined;
  if (!c) return "Nhà cung cấp khác";
  return c.ownerId ? `${c.name} (riêng)` : c.name;
}

/** Toàn bộ model trong bảng ai_models (cả model đang tắt), sắp theo thứ tự hiển thị */
export const getModelConfigs = cache(async (): Promise<ModelConfig[]> => {
  const supabase = await createClient();
  const [{ data }, conns] = await Promise.all([
    supabase
      .from("ai_models")
      .select("*")
      .order("sort_order", { ascending: true })
      .order("label", { ascending: true }),
    getConnections(),
  ]);
  return ((data ?? []) as ModelRow[]).map((r) => ({
    id: r.id,
    apiModelId: r.api_model_id,
    label: r.label,
    provider: r.provider,
    customProviderId: r.custom_provider_id,
    ownerId: r.owner_id,
    providerLabel: providerLabel(r.provider, r.custom_provider_id, conns),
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
  }));
});

export async function getModelConfig(id: string | null | undefined): Promise<ModelConfig | undefined> {
  if (!id) return undefined;
  return (await getModelConfigs()).find((m) => m.id === id);
}

export function getAvailability(model: ModelConfig, conns: Connections): { available: boolean; reason?: string } {
  if (!model.enabled) return { available: false, reason: "Model đang tắt" };
  if (model.provider === "custom") {
    const c = model.customProviderId ? conns.custom.get(model.customProviderId) : undefined;
    if (!c) return { available: false, reason: "Nhà cung cấp đã bị xoá" };
    if (!c.key) return { available: false, reason: "Không đọc được API key của nhà cung cấp" };
    return { available: true };
  }
  if (!conns.official[model.provider].key) return { available: false, reason: "Chưa có API key của hãng này" };
  return { available: true };
}

/** Model có trả chữ dần (streaming) không — nhà cung cấp bên thứ 3 có thể không hỗ trợ */
export function supportsStreaming(model: ModelConfig, conns: Connections) {
  if (model.provider !== "custom") return true;
  const c = model.customProviderId ? conns.custom.get(model.customProviderId) : undefined;
  if (!c) return true;
  return c.kind !== "openai_compatible" || c.supportsStreaming;
}

/** Danh sách model gửi xuống client — chỉ có thông tin công khai */
export async function getPublicModels(): Promise<PublicModel[]> {
  const [models, conns] = await Promise.all([getModelConfigs(), getConnections()]);
  return models
    .filter((m) => m.enabled)
    .map((m) => {
      const a = getAvailability(m, conns);
      return {
        id: m.id,
        label: m.label,
        apiModelId: m.apiModelId,
        provider: m.provider,
        providerLabel: m.providerLabel,
        inputPricePerMTok: m.inputPricePerMTok,
        outputPricePerMTok: m.outputPricePerMTok,
        personal: m.ownerId !== null,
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

/** Key trong providerMetadata chứa chi phí thật do nhà cung cấp bên thứ 3 trả về (vd Livecode: charge_usd) */
export const CUSTOM_METADATA_KEY = "custom";

function readCharge(body: unknown): number | undefined {
  if (body && typeof body === "object" && "charge_usd" in body) {
    const v = Number((body as { charge_usd: unknown }).charge_usd);
    if (Number.isFinite(v) && v >= 0) return v;
  }
  return undefined;
}

/**
 * Đổi ảnh dạng OpenAI (image_url) sang dạng Anthropic (image + source) trong body request.
 * Dùng cho nhà cung cấp chỉ nhận kiểu Anthropic dù endpoint là /chat/completions (vd Livecode).
 */
function toAnthropicImages(body: Record<string, unknown>): Record<string, unknown> {
  if (!Array.isArray(body.messages)) return body;
  const messages = body.messages.map((msg: unknown) => {
    const m = msg as { content?: unknown };
    if (!Array.isArray(m.content)) return msg;
    const content = m.content.map((part: unknown) => {
      const p = part as { type?: string; image_url?: { url?: string } | string };
      if (p.type !== "image_url") return part;
      const url = typeof p.image_url === "string" ? p.image_url : p.image_url?.url;
      if (!url) return part;
      const match = /^data:([^;,]+);base64,([\s\S]*)$/.exec(url);
      return match
        ? { type: "image", source: { type: "base64", media_type: match[1], data: match[2] } }
        : { type: "image", source: { type: "url", url } };
    });
    return { ...m, content };
  });
  return { ...body, messages };
}

export function createLanguageModel(model: ModelConfig, conns: Connections): LanguageModel {
  if (model.provider === "custom") {
    const c = model.customProviderId ? conns.custom.get(model.customProviderId) : undefined;
    if (!c) throw new Error("Nhà cung cấp không tồn tại");
    if (c.kind === "anthropic") return createAnthropic({ apiKey: c.key })(model.apiModelId);
    if (c.kind === "openai") return createOpenAI({ apiKey: c.key })(model.apiModelId);
    if (c.kind === "google") return createGoogleGenerativeAI({ apiKey: c.key })(model.apiModelId);
    return createOpenAICompatible({
      name: CUSTOM_METADATA_KEY,
      baseURL: c.baseURL,
      apiKey: c.key,
      includeUsage: true,
      ...(c.imageFormat === "anthropic" ? { transformRequestBody: toAnthropicImages } : {}),
      metadataExtractor: {
        extractMetadata: async ({ parsedBody }) => {
          const charge = readCharge(parsedBody);
          return charge === undefined ? undefined : { [CUSTOM_METADATA_KEY]: { chargeUsd: charge } };
        },
        createStreamExtractor: () => {
          let charge: number | undefined;
          return {
            processChunk: (chunk: unknown) => {
              charge = readCharge(chunk) ?? charge;
            },
            buildMetadata: () => (charge === undefined ? undefined : { [CUSTOM_METADATA_KEY]: { chargeUsd: charge } }),
          };
        },
      },
    }).chatModel(model.apiModelId);
  }

  const apiKey = conns.official[model.provider].key;
  switch (model.provider) {
    case "anthropic":
      return createAnthropic({ apiKey })(model.apiModelId);
    case "openai":
      return createOpenAI({ apiKey })(model.apiModelId);
    case "google":
      return createGoogleGenerativeAI({ apiKey })(model.apiModelId);
  }
}

/** Đọc chi phí thật (USD) nếu nhà cung cấp trả về */
export function chargeFromMetadata(metadata: unknown): number | undefined {
  const m = (metadata as Record<string, { chargeUsd?: unknown } | undefined> | undefined)?.[CUSTOM_METADATA_KEY];
  const v = Number(m?.chargeUsd);
  return m && Number.isFinite(v) ? v : undefined;
}
