/**
 * KIỂU DỮ LIỆU MODEL + hàm tiện ích.
 *
 * Danh sách model thật nằm trong bảng `ai_models` (Supabase) và do tài khoản Chủ
 * quản lý ở trang Quản trị → Model (thêm, đặt tên, giá, bật/tắt, chọn mặc định).
 * API key cũng nhập ở trang Quản trị → API key (lưu mã hoá, chỉ server giải mã).
 *
 * File này được import cả ở client — KHÔNG đặt API key ở đây.
 */

export const PROVIDERS = ["anthropic", "openai", "google"] as const;
export type Provider = (typeof PROVIDERS)[number];

export interface ModelConfig {
  /** Model ID gửi lên API của hãng */
  id: string;
  /** Tên hiển thị trong app */
  label: string;
  provider: Provider;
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
