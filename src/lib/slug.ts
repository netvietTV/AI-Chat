/** Tên → chuỗi không dấu dùng làm tiền tố id model (vd. "Livecode" → "livecode") */
export function slugify(s: string) {
  const plain = s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/gi, "d").toLowerCase();
  return plain.replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 30) || "custom";
}
