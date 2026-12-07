"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { getCurrentUser } from "@/lib/auth";
import { getModelConfig } from "@/lib/ai/providers";

type Result = { ok: true; id: string } | { ok: false; error: string };

const schema = z.object({
  id: z.uuid().nullish(),
  name: z.string().trim().min(1, "Nhập tên trợ lý").max(100),
  description: z.string().trim().max(500).default(""),
  icon: z.string().trim().min(1).max(16).default("🤖"),
  system_prompt: z.string().max(30_000).default(""),
  default_model: z.string().max(200).nullish(),
  temperature: z.number().min(0).max(2),
  suggestions: z.array(z.string().trim().min(1).max(500)).max(8).default([]),
  is_shared: z.boolean().default(false),
});

export type AssistantInput = z.input<typeof schema>;

export async function saveAssistant(input: AssistantInput): Promise<Result> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, error: "Bạn cần đăng nhập lại." };

  const parsed = schema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Dữ liệu không hợp lệ." };
  const { id, ...data } = parsed.data;

  if (data.is_shared && user.role !== "admin") {
    return { ok: false, error: "Chỉ admin được chia sẻ trợ lý cho cả team." };
  }
  if (data.default_model && !(await getModelConfig(data.default_model))) {
    return { ok: false, error: "Model mặc định không còn trong danh sách model." };
  }

  const supabase = await createClient();
  const row = { ...data, default_model: data.default_model || null };

  if (id) {
    const { data: updated, error } = await supabase.from("assistants").update(row).eq("id", id).select("id").maybeSingle();
    if (error || !updated) return { ok: false, error: "Không lưu được (bạn có thể không có quyền sửa trợ lý này)." };
    revalidatePath("/assistants");
    return { ok: true, id };
  }

  const { data: created, error } = await supabase
    .from("assistants")
    .insert({ ...row, owner_id: user.id })
    .select("id")
    .single();
  if (error || !created) return { ok: false, error: "Không tạo được trợ lý." };
  revalidatePath("/assistants");
  return { ok: true, id: created.id };
}

export async function deleteAssistant(assistantId: string): Promise<{ ok: boolean; error?: string }> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, error: "Bạn cần đăng nhập lại." };
  if (!z.uuid().safeParse(assistantId).success) return { ok: false, error: "Không hợp lệ." };

  const supabase = await createClient();
  const { data, error } = await supabase.from("assistants").delete().eq("id", assistantId).select("id");
  if (error || !data?.length) return { ok: false, error: "Không xoá được (bạn có thể không có quyền)." };
  revalidatePath("/assistants");
  return { ok: true };
}
