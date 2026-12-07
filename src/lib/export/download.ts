export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Tên file an toàn từ nội dung (lấy dòng đầu) */
export function filenameFrom(markdown: string, ext: string) {
  const firstLine =
    markdown
      .split("\n")
      .map((l) => l.replace(/[#*_`>|-]/g, "").trim())
      .find((l) => l.length > 0) ?? "netviet-ai";
  const base = firstLine
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .replace(/[^a-zA-Z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .toLowerCase()
    .slice(0, 50);
  return `${base || "netviet-ai"}.${ext}`;
}

export function downloadMarkdown(markdown: string) {
  downloadBlob(new Blob([markdown], { type: "text/markdown;charset=utf-8" }), filenameFrom(markdown, "md"));
}

export async function downloadDocx(markdown: string) {
  const { markdownToDocxBlob } = await import("./docx");
  const blob = await markdownToDocxBlob(markdown);
  downloadBlob(blob, filenameFrom(markdown, "docx"));
}
