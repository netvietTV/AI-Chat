import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { extractText, fileKindFromMime, MAX_EXTRACTED_CHARS, MAX_FILE_BYTES } from "@/lib/files";

export const maxDuration = 60;

const schema = z.object({
  path: z.string().min(3).max(500),
  name: z.string().min(1).max(255),
  mime: z.string().max(200),
  size: z.number().int().positive().max(MAX_FILE_BYTES),
});

/**
 * Bước 2 của upload: trình duyệt đã đẩy file lên Supabase Storage (thư mục của chính user),
 * server tải về, trích text (PDF/DOCX/TXT) và lưu bản ghi vào bảng files.
 */
export async function POST(req: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return Response.json({ error: "Bạn cần đăng nhập lại." }, { status: 401 });

  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "Dữ liệu tệp không hợp lệ (tối đa 20MB)." }, { status: 400 });
  const { path, name, mime, size } = parsed.data;

  if (!path.startsWith(`${user.id}/`) || path.includes("..")) {
    return Response.json({ error: "Đường dẫn tệp không hợp lệ." }, { status: 403 });
  }

  const kind = fileKindFromMime(mime, name);
  if (!kind) {
    await supabase.storage.from("attachments").remove([path]);
    return Response.json(
      { error: "Định dạng chưa hỗ trợ. Chỉ nhận ảnh (PNG, JPG, WEBP, GIF), PDF, DOCX, TXT, MD, CSV." },
      { status: 400 },
    );
  }

  let extracted: string | null = null;
  let truncated = false;

  if (kind === "document") {
    const { data: blob, error } = await supabase.storage.from("attachments").download(path);
    if (error || !blob) return Response.json({ error: "Không đọc được tệp vừa tải lên." }, { status: 400 });

    try {
      const text = await extractText(new Uint8Array(await blob.arrayBuffer()), mime, name);
      if (!text.trim()) {
        await supabase.storage.from("attachments").remove([path]);
        return Response.json(
          { error: `Không trích xuất được chữ từ "${name}" (có thể là PDF dạng ảnh scan).` },
          { status: 400 },
        );
      }
      truncated = text.length > MAX_EXTRACTED_CHARS;
      extracted = truncated ? text.slice(0, MAX_EXTRACTED_CHARS) : text;
    } catch {
      await supabase.storage.from("attachments").remove([path]);
      return Response.json({ error: `Không đọc được nội dung "${name}". Tệp có thể bị hỏng hoặc có mật khẩu.` }, { status: 400 });
    }
  }

  const { data, error } = await supabase
    .from("files")
    .insert({
      user_id: user.id,
      name,
      mime: mime || "application/octet-stream",
      size,
      kind,
      storage_path: path,
      extracted_text: extracted,
    })
    .select("id, name, mime, size, kind")
    .single();

  if (error || !data) return Response.json({ error: "Không lưu được thông tin tệp." }, { status: 500 });

  return Response.json({ file: data, truncated, chars: extracted?.length ?? 0 });
}
