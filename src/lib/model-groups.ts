import type { PublicModel } from "@/lib/types";

/** Nhóm hiển thị trong menu chọn model, theo thứ tự này */
export const MODEL_FAMILIES = ["Claude", "GPT", "Gemini", "Khác", "Model của tôi"] as const;
export type ModelFamily = (typeof MODEL_FAMILIES)[number];

export function modelFamily(m: Pick<PublicModel, "apiModelId" | "provider" | "personal">): ModelFamily {
  if (m.personal) return "Model của tôi";
  const id = m.apiModelId.toLowerCase();
  if (m.provider === "anthropic" || id.startsWith("claude")) return "Claude";
  if (m.provider === "openai" || /^(gpt|chatgpt|o\d)/.test(id)) return "GPT";
  if (m.provider === "google" || id.startsWith("gemini")) return "Gemini";
  return "Khác";
}

/** Tỷ giá tạm tính để ước lượng — chỉ dùng hiển thị */
const VND_PER_USD = 26_000;

/** Chi phí ước tính 1 tin thông thường: ~2.000 token vào, ~1.000 token ra (VND) */
export function estimateMessageVnd(m: Pick<PublicModel, "inputPricePerMTok" | "outputPricePerMTok">) {
  const usd = (2_000 * m.inputPricePerMTok + 1_000 * m.outputPricePerMTok) / 1_000_000;
  return usd * VND_PER_USD;
}

/** Mức giá 1–4 ($ rẻ → $$$$ đắt); 0 nếu chưa nhập giá */
export function priceTier(m: Pick<PublicModel, "inputPricePerMTok" | "outputPricePerMTok">): 0 | 1 | 2 | 3 | 4 {
  const vnd = estimateMessageVnd(m);
  if (vnd <= 0) return 0;
  if (vnd < 30) return 1;
  if (vnd < 100) return 2;
  if (vnd < 600) return 3;
  return 4;
}

export function formatVndEstimate(vnd: number) {
  if (vnd < 1) return "dưới 1đ";
  return `${new Intl.NumberFormat("vi-VN").format(vnd < 100 ? Math.round(vnd) : Math.round(vnd / 10) * 10)}đ`;
}
