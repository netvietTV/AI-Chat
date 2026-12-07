/**
 * DANH SÁCH MODEL — nơi DUY NHẤT khai báo model AI của app.
 *
 * Cách thêm/sửa model:
 *  1. Lấy "model ID" chính xác từ trang docs chính thức của hãng
 *     (Anthropic: docs.claude.com, OpenAI: platform.openai.com/docs/models,
 *      Google: ai.google.dev/gemini-api/docs/models).
 *  2. Điền vào `id`. Model có id bắt đầu bằng "REPLACE_" bị coi là chưa cấu hình
 *     và sẽ không hiện trong danh sách chọn.
 *  3. Điền giá (USD / 1 triệu token) để app tính chi phí mỗi tin nhắn.
 *  4. `enabled: false` để tạm ẩn model.
 *
 * File này được import cả ở client (để hiện tên model) — KHÔNG đặt API key ở đây.
 * API key nằm trong biến môi trường server (.env.local / Vercel).
 */

export type Provider = "anthropic" | "openai" | "google";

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
  /** Mô tả ngắn hiện trong menu chọn model */
  description?: string;
}

export const MODELS: ModelConfig[] = [
  // ---------------------------------------------------------------- Anthropic
  {
    id: "claude-opus-5-5",
    label: "Claude Opus 5.5",
    provider: "anthropic",
    contextWindow: 1_000_000,
    maxOutputTokens: 32_000,
    inputPricePerMTok: 4,
    outputPricePerMTok: 20,
    vision: true,
    supportsTemperature: false,
    enabled: true,
    description: "Mạnh nhất của Claude — viết sâu, lập luận tốt",
  },
  {
    id: "claude-sonnet-5-5",
    label: "Claude Sonnet 5.5",
    provider: "anthropic",
    contextWindow: 1_000_000,
    maxOutputTokens: 32_000,
    inputPricePerMTok: 2,
    outputPricePerMTok: 10,
    vision: true,
    supportsTemperature: false,
    enabled: true,
    description: "Cân bằng tốc độ và chất lượng",
  },
  {
    id: "claude-haiku-5-5",
    label: "Claude Haiku 5.5",
    provider: "anthropic",
    contextWindow: 1_000_000,
    maxOutputTokens: 16_000,
    // Giá cho prompt ≤100K token (prompt dài hơn: $0.50 / $2.50)
    inputPricePerMTok: 0.1,
    outputPricePerMTok: 0.5,
    vision: true,
    supportsTemperature: false,
    enabled: true,
    description: "Nhanh và rẻ — việc đơn giản",
  },

  // ------------------------------------------------------------------- OpenAI
  {
    id: "REPLACE_WITH_OPENAI_MODEL_ID", // ví dụ: điền ID model GPT mới nhất
    label: "GPT (điền model ID)",
    provider: "openai",
    contextWindow: 128_000,
    maxOutputTokens: 16_000,
    inputPricePerMTok: 0,
    outputPricePerMTok: 0,
    vision: true,
    supportsTemperature: true,
    enabled: true,
    description: "Model của OpenAI",
  },

  // ------------------------------------------------------------------- Google
  {
    id: "REPLACE_WITH_GEMINI_MODEL_ID", // ví dụ: điền ID model Gemini mới nhất
    label: "Gemini (điền model ID)",
    provider: "google",
    contextWindow: 1_000_000,
    maxOutputTokens: 16_000,
    inputPricePerMTok: 0,
    outputPricePerMTok: 0,
    vision: true,
    supportsTemperature: true,
    enabled: true,
    description: "Model của Google",
  },
];

/** Model mặc định khi tạo hội thoại mới (nếu trợ lý không chỉ định model khác) */
export const DEFAULT_MODEL_ID = "claude-opus-5-5";

export const PROVIDER_LABELS: Record<Provider, string> = {
  anthropic: "Anthropic (Claude)",
  openai: "OpenAI (GPT)",
  google: "Google (Gemini)",
};

export function isPlaceholderId(id: string) {
  return id.startsWith("REPLACE_");
}

export function getModel(id: string | null | undefined): ModelConfig | undefined {
  if (!id) return undefined;
  return MODELS.find((m) => m.id === id);
}

/** Chi phí USD của 1 lượt gọi */
export function calcCostUsd(model: ModelConfig, inputTokens: number, outputTokens: number) {
  return (
    (inputTokens / 1_000_000) * model.inputPricePerMTok +
    (outputTokens / 1_000_000) * model.outputPricePerMTok
  );
}
