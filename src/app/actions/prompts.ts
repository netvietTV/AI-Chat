"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { getCurrentUser } from "@/lib/auth";

type Result = { ok: true; id: string } | { ok: false; error: string };

const schema = z.object({
  id: z.uuid().nullish(),
  title: z.string().trim().min(1, "Nhập tiêu đề").max(200),
  description: z.string().trim().max(500).default(""),
  category: z.string().trim().min(1).max(50).default("Chung"),
  content: z.string().trim().min(1, "Nhập nội dung prompt").max(30_000),
  is_shared: z.boolean().default(false),
});

export type PromptInput = z.input<typeof schema>;

export async function savePrompt(input: PromptInput): Promise<Result> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, error: "Bạn cần đăng nhập lại." };

  const parsed = schema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Dữ liệu không hợp lệ." };
  const { id, ...data } = parsed.data;

  if (data.is_shared && user.role !== "admin") {
    return { ok: false, error: "Chỉ admin được chia sẻ prompt cho cả team." };
  }

  const supabase = await createClient();
  if (id) {
    const { data: updated, error } = await supabase.from("prompts").update(data).eq("id", id).select("id").maybeSingle();
    if (error || !updated) return { ok: false, error: "Không lưu được (bạn có thể không có quyền sửa prompt này)." };
    revalidatePath("/prompts");
    return { ok: true, id };
  }

  const { data: created, error } = await supabase
    .from("prompts")
    .insert({ ...data, owner_id: user.id })
    .select("id")
    .single();
  if (error || !created) return { ok: false, error: "Không tạo được prompt." };
  revalidatePath("/prompts");
  return { ok: true, id: created.id };
}

export async function deletePrompt(promptId: string): Promise<{ ok: boolean; error?: string }> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, error: "Bạn cần đăng nhập lại." };
  if (!z.uuid().safeParse(promptId).success) return { ok: false, error: "Không hợp lệ." };

  const supabase = await createClient();
  const { data, error } = await supabase.from("prompts").delete().eq("id", promptId).select("id");
  if (error || !data?.length) return { ok: false, error: "Không xoá được (bạn có thể không có quyền)." };
  revalidatePath("/prompts");
  return { ok: true };
}

/** Danh sách prompt cho hộp chọn trong khung chat */
export async function listPrompts() {
  const user = await getCurrentUser();
  if (!user) return [];
  const supabase = await createClient();
  const { data } = await supabase
    .from("prompts")
    .select("id, owner_id, title, description, category, content, is_shared, created_at, updated_at")
    .order("category")
    .order("title");
  return data ?? [];
}
