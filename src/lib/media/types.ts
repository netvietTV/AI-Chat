/** Kiểu dữ liệu + hàm thuần cho Studio tạo media — dùng được ở cả client và server */

export const MEDIA_MODES = ["image", "video", "speech", "music", "sfx"] as const;
export type MediaMode = (typeof MEDIA_MODES)[number];

export const MEDIA_MODE_LABELS: Record<MediaMode, string> = {
  image: "Ảnh",
  video: "Video",
  speech: "Giọng đọc",
  music: "Nhạc",
  sfx: "SFX",
};

/** Một tuỳ chọn model khai báo (GET /models → controls) */
export interface MediaControl {
  key: string;
  type: string; // text | longtext | aspect | enum | duration | count | seed | bool | number | files | voice-list | voice-text
  required?: boolean;
  label?: string;
  default?: unknown;
  values?: (string | number)[];
  min?: number;
  max?: number;
}

/** Một bậc giá (GET /models → rates) */
export interface MediaRate {
  amount: number;
  unit: string;
  label: string | null;
  display?: string;
}

/** Model media gửi xuống client (không có gì bí mật) */
export interface MediaModel {
  id: string;
  name: string;
  mode: MediaMode;
  providerName: string | null;
  unit: string | null;
  priceUsd: number | null;
  rates: MediaRate[];
  controls: MediaControl[];
  capabilities: string[];
  tag: string | null;
  enabled: boolean;
  sortOrder: number;
}

export type GenerationStatus = "pending" | "processing" | "succeeded" | "partial" | "failed" | "expired";

export interface MediaResult {
  url: string;
  mime: string | null;
  width: number | null;
  height: number | null;
  bytes: number | null;
}

export interface MediaGeneration {
  id: string;
  userId: string;
  creatorName: string | null;
  modelId: string;
  modelName: string;
  mode: MediaMode;
  prompt: string;
  params: Record<string, unknown>;
  status: GenerationStatus;
  chargeEstimateUsd: number | null;
  chargedUsd: number | null;
  results: MediaResult[];
  warnings: string[];
  error: string | null;
  shared: boolean;
  createdAt: string;
  completedAt: string | null;
}

export const TERMINAL_STATUSES: GenerationStatus[] = ["succeeded", "partial", "failed", "expired"];
export const isTerminal = (s: GenerationStatus) => TERMINAL_STATUSES.includes(s);

/** Tuỳ chọn là file (ảnh tham chiếu…). Hiện chỉ hỗ trợ tải ẢNH lên */
export const isFileControl = (c: MediaControl) => c.type === "files";
export const isImageFileControl = (c: MediaControl) => isFileControl(c) && /image|frame|mask/i.test(c.key);

/** Tên tiếng Việt cho các tuỳ chọn hay gặp */
const CONTROL_LABELS: Record<string, string> = {
  prompt: "Mô tả (prompt)",
  aspect: "Tỉ lệ khung",
  resolution: "Chất lượng",
  duration: "Thời lượng (giây)",
  count: "Số lượng",
  seed: "Seed",
  negative: "Không muốn có (negative prompt)",
  image: "Ảnh gốc",
  seedImage: "Ảnh gốc",
  referenceImages: "Ảnh tham chiếu",
  frameImages: "Khung hình đầu / cuối",
  maskImage: "Mặt nạ (mask)",
  mask: "Mặt nạ (mask)",
  syncAudio: "Có âm thanh",
  fps: "Số khung hình / giây",
  voice: "Giọng đọc",
  lyrics: "Lời bài hát",
  instrumental: "Chỉ nhạc (không lời)",
};

export function controlLabel(c: MediaControl, mode?: MediaMode) {
  if (c.key === "prompt" && mode === "speech") return "Nội dung cần đọc";
  return CONTROL_LABELS[c.key] ?? c.label ?? c.key;
}

/** Bậc giá khớp với tuỳ chọn đang chọn (VD chất lượng 720p); không có thì dùng giá tiêu đề */
function pickRate(model: MediaModel, params: Record<string, unknown>): number | null {
  // Nhãn bậc giá dạng "480p", "16:9 · 480p", "1K · video to video"… → so từng phần với tuỳ chọn đang chọn
  const res = typeof params.resolution === "string" ? params.resolution.toLowerCase() : null;
  const aspect = typeof params.aspect === "string" ? params.aspect.toLowerCase() : null;
  if (!res && !aspect) return model.priceUsd;
  let best: { amount: number; score: number } | null = null;
  for (const r of model.rates) {
    const label = (r.label ?? "").toLowerCase();
    if (!label || label.includes("video to video")) continue;
    const parts = label.split(/\s*·\s*/);
    const hasAspect = parts.some((p) => /^\d+(\.\d+)?:\d+(\.\d+)?$/.test(p));
    if (res && !parts.includes(res)) continue;
    if (hasAspect && (!aspect || !parts.includes(aspect))) continue;
    const score = (res ? 1 : 0) + (hasAspect ? 1 : 0);
    if (score > 0 && (!best || score > best.score)) best = { amount: r.amount, score };
  }
  return best ? best.amount : model.priceUsd;
}

/**
 * Ước tính chi phí (USD) trước khi tạo. Chỉ để tham khảo — số tiền thật do nhà cung cấp báo sau khi tạo xong.
 * Trả null nếu không ước tính được (VD tính theo megapixel).
 */
export function estimateCostUsd(model: MediaModel, params: Record<string, unknown>, prompt: string): number | null {
  const unitPrice = pickRate(model, params);
  if (unitPrice === null) return null;
  const count = typeof params.count === "number" && params.count > 0 ? params.count : 1;
  const durationControl = model.controls.find((c) => c.type === "duration");
  const duration =
    typeof params.duration === "number"
      ? params.duration
      : typeof durationControl?.default === "number"
        ? durationControl.default
        : null;
  switch (model.unit) {
    case "image":
    case "run":
    case "clip":
      return unitPrice * count;
    case "second":
      return duration === null ? null : unitPrice * duration * count;
    case "character":
      return unitPrice * Math.max(prompt.length, 1);
    default:
      return null;
  }
}

export const UNIT_LABELS: Record<string, string> = {
  image: "ảnh",
  run: "lượt",
  clip: "đoạn",
  second: "giây",
  character: "ký tự",
  megapixel: "megapixel",
};

const VND_PER_USD = 26_000;

/** Giá gọn bằng VND, VD "500đ" (dưới 100đ thì giữ 1 chữ số lẻ) */
export function formatVnd(usd: number) {
  const vnd = usd * VND_PER_USD;
  const rounded = vnd < 100 ? Math.round(vnd * 10) / 10 : Math.round(vnd / 100) * 100;
  return `${new Intl.NumberFormat("vi-VN").format(rounded)}đ`;
}

export function formatUsdVnd(usd: number) {
  const vnd = Math.round((usd * VND_PER_USD) / 100) * 100;
  const usdText = usd < 0.01 ? `$${usd.toFixed(4)}` : `$${usd.toFixed(usd < 1 ? 3 : 2)}`;
  return `${usdText} (${new Intl.NumberFormat("vi-VN").format(vnd)}đ)`;
}
