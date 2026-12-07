/** Biến trong prompt có dạng {{ten_bien}} (chữ, số, gạch dưới; hỗ trợ tiếng Việt có dấu) */
const VAR_RE = /\{\{\s*([\p{L}\p{N}_]+)\s*\}\}/gu;

export function extractVariables(content: string): string[] {
  const seen = new Set<string>();
  for (const m of content.matchAll(VAR_RE)) seen.add(m[1]);
  return [...seen];
}

export function fillVariables(content: string, values: Record<string, string>) {
  return content.replace(VAR_RE, (whole, name: string) => {
    const v = values[name];
    return v !== undefined && v.trim() !== "" ? v : whole;
  });
}

/** "ten_bien" → "Ten bien" để hiển thị nhãn */
export function humanizeVariable(name: string) {
  const s = name.replace(/_/g, " ");
  return s.charAt(0).toUpperCase() + s.slice(1);
}
