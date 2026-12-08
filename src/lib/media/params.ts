import type { MediaControl, MediaModel } from "@/lib/media/types";
import { controlLabel, isFileControl } from "@/lib/media/types";

export const MAX_PROMPT_LENGTH = 3500;
const MAX_TEXT_LENGTH = 3500;

type Result = { ok: true; params: Record<string, unknown> } | { ok: false; error: string };

/**
 * Chỉ giữ các tuỳ chọn model khai báo, kiểm tra giá trị hợp lệ (danh sách cho phép, khoảng min–max).
 * Tuỳ chọn dạng file xử lý riêng (link tạm) — bỏ qua ở đây.
 */
export function sanitizeParams(model: MediaModel, raw: Record<string, unknown>): Result {
  const out: Record<string, unknown> = {};
  for (const c of model.controls) {
    if (c.key === "prompt" || isFileControl(c)) continue;
    const v = raw[c.key];
    if (v === undefined || v === null || v === "") continue;
    const err = (msg: string): Result => ({ ok: false, error: `${controlLabel(c, model.mode)}: ${msg}` });

    switch (c.type) {
      case "aspect":
      case "enum":
      case "voice-list": {
        const allowed = (c.values ?? []).map(String);
        const s = String(v);
        if (allowed.length > 0 && !allowed.includes(s)) return err("giá trị không hợp lệ.");
        // Giữ đúng kiểu số nếu danh sách gốc là số (VD fps 24/48)
        const original = (c.values ?? []).find((x) => String(x) === s);
        out[c.key] = original ?? s;
        break;
      }
      case "duration":
      case "number":
      case "count": {
        const n = typeof v === "number" ? v : Number(v);
        if (!Number.isFinite(n)) return err("phải là số.");
        if (c.type === "count" && !Number.isInteger(n)) return err("phải là số nguyên.");
        if (c.min !== undefined && n < c.min) return err(`tối thiểu ${c.min}.`);
        if (c.max !== undefined && n > c.max) return err(`tối đa ${c.max}.`);
        out[c.key] = n;
        break;
      }
      case "seed": {
        const n = typeof v === "number" ? v : Number(v);
        if (!Number.isInteger(n) || n < 0 || n > 2_147_483_647) return err("phải là số nguyên từ 0 đến 2147483647.");
        out[c.key] = n;
        break;
      }
      case "bool":
        if (typeof v !== "boolean") return err("giá trị không hợp lệ.");
        out[c.key] = v;
        break;
      default: {
        // text, longtext, voice-text…
        if (typeof v !== "string") return err("phải là chữ.");
        const s = v.trim();
        if (s.length > MAX_TEXT_LENGTH) return err(`tối đa ${MAX_TEXT_LENGTH} ký tự.`);
        if (s) out[c.key] = s;
      }
    }
  }
  return { ok: true, params: out };
}

/** Tuỳ chọn bắt buộc (ngoài prompt) mà người dùng chưa điền */
export function missingRequired(model: MediaModel, params: Record<string, unknown>, files: Record<string, string[]>) {
  return model.controls.filter((c: MediaControl) => {
    if (!c.required || c.key === "prompt") return false;
    if (isFileControl(c)) return !(files[c.key]?.length ?? 0);
    return params[c.key] === undefined;
  });
}
