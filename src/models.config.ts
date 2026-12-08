/**
 * KIỂU DỮ LIỆU MODEL + hàm tiện ích.
 *
 * Danh sách model thật nằm trong bảng `ai_models` (Supabase) và do tài khoản Chủ
 * quản lý ở trang Quản trị → Model (thêm, đặt tên, giá, bật/tắt, chọn mặc định).
 * API key cũng nhập ở trang Quản trị → API key (lưu mã hoá, chỉ server giải mã).
 *
 * File này được import cả ở client — KHÔNG đặt API key ở đây.
 */

/** 3 hãng chính thức (key nhập ở Quản trị → API key) */
export const PROVIDERS = ["anthropic", "openai", "google"] as const;
export type Provider = (typeof PROVIDERS)[number];
/** "custom" = model chạy qua một "kết nối" trong bảng custom_providers (bên thứ 3 hoặc key riêng của user) */
export type ProviderKind = Provider | "custom";
/** Loại kết nối: bên thứ 3 kiểu OpenAI (cần Base URL) hoặc hãng chính thức */
export const CONNECTION_KINDS = ["openai_compatible", "anthropic", "openai", "google"] as const;
export type ConnectionKind = (typeof CONNECTION_KINDS)[number];
export const CONNECTION_KIND_LABELS: Record<ConnectionKind, string> = {
  openai_compatible: "Bên thứ 3 (API kiểu OpenAI)",
  anthropic: "Anthropic (Claude)",
  openai: "OpenAI (GPT)",
  google: "Google (Gemini)",
};

export interface ModelConfig {
  /** ID trong app (không đổi, lưu trong lịch sử tin nhắn) */
  id: string;
  /** Model ID gửi lên API của hãng / nhà cung cấp */
  apiModelId: string;
  /** Tên hiển thị trong app */
  label: string;
  provider: ProviderKind;
  /** Chỉ có khi provider = "custom" */
  customProviderId: string | null;
  /** null = model chung của team; có giá trị = model riêng của user đó */
  ownerId: string | null;
  /** Tên nhà cung cấp hiển thị (VD "Anthropic (Claude)", "Livecode") */
  providerLabel: string;
  /** Số token tối đa của context window */
  contextWindow: number;
  /** Số token tối đa model được phép trả về mỗi lượt */
  maxOutputTokens: number;
  /** Giá USD cho 1 triệu token input */
  inputPricePerMTok: number;
  /** Giá USD cho 1 triệu token output */
  outputPricePerMTok: number;
  /** Model có nhận ảnh (vision) không */
  vision: boolean;
  /** Model có nhận tham số temperature không (Claude 5.x KHÔNG nhận) */
  supportsTemperature: boolean;
  enabled: boolean;
  /** Model mặc định khi tạo hội thoại mới */
  isDefault: boolean;
  sortOrder: number;
  /** Mô tả ngắn hiện trong menu chọn model */
  description?: string;
}

export const PROVIDER_LABELS: Record<Provider, string> = {
  anthropic: "Anthropic (Claude)",
  openai: "OpenAI (GPT)",
  google: "Google (Gemini)",
};

/** Chi phí USD của 1 lượt gọi */
export function calcCostUsd(model: ModelConfig, inputTokens: number, outputTokens: number) {
  return (
    (inputTokens / 1_000_000) * model.inputPricePerMTok +
    (outputTokens / 1_000_000) * model.outputPricePerMTok
  );
}
