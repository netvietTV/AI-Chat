import "server-only";

/**
 * Đọc model chat (mode "text") từ GET /models của nhà cung cấp kiểu Livecode.
 * Tài liệu không ghi rõ tên trường giá/context nên đọc theo nhiều tên hay gặp; trường nào không đọc được thì để null
 * (Chủ xem trước bảng so sánh rồi mới áp dụng — không bao giờ ghi giá 0 vì đọc sót).
 */

export interface TextCatalogModel {
  apiModelId: string;
  name: string;
  providerName: string | null;
  /** USD / 1 triệu token */
  inputPerMTok: number | null;
  outputPerMTok: number | null;
  contextWindow: number | null;
  maxOutputTokens: number | null;
  vision: boolean | null;
}

type Obj = Record<string, unknown>;

/** Lấy giá trị theo đường dẫn "a.b" */
function at(o: Obj, path: string): unknown {
  let cur: unknown = o;
  for (const k of path.split(".")) {
    if (!cur || typeof cur !== "object") return undefined;
    cur = (cur as Obj)[k];
  }
  return cur;
}

/** Số từ number hoặc chuỗi như "$2.88", "1000k", "1M", "200,000" */
function num(v: unknown): number | null {
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  if (typeof v !== "string") return null;
  const m = v.trim().replace(/[$,\s]/g, "").match(/^(\d+(?:\.\d+)?)([kKmM])?$/);
  if (!m) return null;
  const base = Number(m[1]);
  const mult = m[2]?.toLowerCase() === "k" ? 1_000 : m[2]?.toLowerCase() === "m" ? 1_000_000 : 1;
  return base * mult;
}

function pick(o: Obj, paths: string[]): number | null {
  for (const p of paths) {
    const n = num(at(o, p));
    if (n !== null) return n;
  }
  return null;
}

/** Giá theo token (rất nhỏ) → đổi sang giá / 1 triệu token */
function toPerMTok(n: number | null): number | null {
  if (n === null || n < 0) return null;
  return n > 0 && n < 0.001 ? n * 1_000_000 : n;
}

const INPUT_PATHS = [
  "input_price_per_mtok", "inputPricePerMTok", "input_per_mtok", "inputPerMTok", "input_per_1m", "inputPer1M",
  "price_input", "priceInput", "input_price", "inputPrice", "price_per_input_token", "input_cost",
  "pricing.input", "pricing.prompt", "prices.input", "price.input", "cost.input", "price_per_mtok.input",
];
const OUTPUT_PATHS = [
  "output_price_per_mtok", "outputPricePerMTok", "output_per_mtok", "outputPerMTok", "output_per_1m", "outputPer1M",
  "price_output", "priceOutput", "output_price", "outputPrice", "price_per_output_token", "output_cost",
  "pricing.output", "pricing.completion", "prices.output", "price.output", "cost.output", "price_per_mtok.output",
];
const CONTEXT_PATHS = [
  "context_window", "contextWindow", "context", "context_length", "contextLength", "max_context", "maxContext",
  "max_context_tokens", "max_input_tokens", "limits.context",
];
const MAX_OUTPUT_PATHS = [
  "max_output_tokens", "maxOutputTokens", "max_tokens", "maxTokens", "max_completion_tokens", "output_tokens_limit",
  "limits.output",
];

/** Giá trong mảng rates[] (vd. { amount, unit: "1M input tokens", label: "Input" }) */
function fromRates(o: Obj, kind: "input" | "output"): number | null {
  const rates = Array.isArray(o.rates) ? (o.rates as Obj[]) : [];
  const re = kind === "input" ? /input|prompt/i : /output|completion/i;
  for (const r of rates) {
    if (!r || typeof r !== "object") continue;
    const text = `${String(r.label ?? "")} ${String(r.unit ?? "")} ${String(r.display ?? "")}`;
    if (!re.test(text) || /image|audio|cache/i.test(text)) continue;
    const amount = num(r.amount ?? r.price ?? r.usd);
    if (amount === null) continue;
    if (/1\s*m|million|mtok/i.test(text)) return amount;
    if (/1\s*k\b|thousand/i.test(text)) return amount * 1_000;
    return toPerMTok(amount);
  }
  return null;
}

function readVision(o: Obj): boolean | null {
  if (typeof o.vision === "boolean") return o.vision;
  const caps = [o.capabilities, at(o, "modalities.input"), o.input_modalities, o.inputModalities]
    .flatMap((v) => (Array.isArray(v) ? v : []))
    .map((v) => String(v).toLowerCase());
  if (caps.length === 0) return null;
  return caps.some((c) => c.includes("vision") || c.includes("image"));
}

export function isTextModel(o: Obj): boolean {
  const mode = String(o.mode ?? o.type ?? "").toLowerCase();
  return mode === "text" || mode === "chat";
}

export function parseTextModel(o: Obj): TextCatalogModel | null {
  const id = [o.air, o.id, o.model].find((v): v is string => typeof v === "string" && v.length > 0 && v.length <= 200);
  if (!id || !isTextModel(o)) return null;
  const ctx = pick(o, CONTEXT_PATHS);
  const maxOut = pick(o, MAX_OUTPUT_PATHS);
  return {
    apiModelId: id,
    name: typeof o.name === "string" && o.name.trim() ? o.name.trim().slice(0, 100) : id,
    providerName: typeof o.provider === "string" ? o.provider : null,
    inputPerMTok: toPerMTok(pick(o, INPUT_PATHS)) ?? fromRates(o, "input"),
    outputPerMTok: toPerMTok(pick(o, OUTPUT_PATHS)) ?? fromRates(o, "output"),
    contextWindow: ctx !== null && ctx >= 1_000 ? Math.round(ctx) : null,
    maxOutputTokens: maxOut !== null && maxOut >= 100 ? Math.round(maxOut) : null,
    vision: readVision(o),
  };
}

/**
 * Claude 5.x / GPT-5 trở lên / dòng o* không nhận temperature (API trả 400) → mặc định tắt cho model mới.
 * Chủ có thể bật lại trong form sửa model.
 */
export function guessSupportsTemperature(apiModelId: string): boolean {
  return !/^(claude-(opus|sonnet|haiku)-[5-9]|claude-fable|gpt-[5-9]|o\d)/i.test(apiModelId);
}
