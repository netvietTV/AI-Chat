import "server-only";

export const MAX_FILE_BYTES = 20 * 1024 * 1024;
/** Giới hạn ký tự trích xuất lưu cho mỗi tệp (~130K token) — vượt quá sẽ cắt và báo cho người dùng */
export const MAX_EXTRACTED_CHARS = 400_000;

const IMAGE_MIMES = new Set(["image/png", "image/jpeg", "image/webp", "image/gif"]);
const DOCX_MIME = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

function ext(name: string) {
  return name.toLowerCase().split(".").pop() ?? "";
}

export function fileKindFromMime(mime: string, name: string): "image" | "document" | null {
  if (IMAGE_MIMES.has(mime)) return "image";
  const e = ext(name);
  if (mime === "application/pdf" || e === "pdf") return "document";
  if (mime === DOCX_MIME || e === "docx") return "document";
  if (mime.startsWith("text/") || ["txt", "md", "csv"].includes(e)) return "document";
  return null;
}

export async function extractText(data: Uint8Array, mime: string, name: string): Promise<string> {
  const e = ext(name);

  if (mime === "application/pdf" || e === "pdf") {
    const { extractText: pdfExtract, getDocumentProxy } = await import("unpdf");
    const pdf = await getDocumentProxy(data);
    const { text } = await pdfExtract(pdf, { mergePages: true });
    return text;
  }

  if (mime === DOCX_MIME || e === "docx") {
    const mammoth = await import("mammoth");
    const { value } = await mammoth.extractRawText({ buffer: Buffer.from(data) });
    return value;
  }

  return new TextDecoder("utf-8").decode(data);
}
