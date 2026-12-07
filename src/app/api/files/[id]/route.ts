import { z } from "zod";
import { createClient } from "@/lib/supabase/server";

/** Mở/xem tệp đính kèm: kiểm tra quyền (RLS) rồi chuyển hướng tới signed URL ngắn hạn */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) return new Response("Not found", { status: 404 });

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return new Response("Unauthorized", { status: 401 });

  const { data: file } = await supabase.from("files").select("storage_path").eq("id", id).maybeSingle();
  if (!file) return new Response("Not found", { status: 404 });

  const { data } = await supabase.storage.from("attachments").createSignedUrl(file.storage_path, 60 * 10);
  if (!data?.signedUrl) return new Response("Not found", { status: 404 });

  return Response.redirect(data.signedUrl, 302);
}
