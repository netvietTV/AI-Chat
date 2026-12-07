"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { getCurrentUser } from "@/lib/auth";

type Result = { ok: true } | { ok: false; error: string };

const emailSchema = z.email("Email không hợp lệ").transform((e) => e.trim().toLowerCase());
const roleSchema = z.enum(["admin", "member"]);

async function adminClient() {
  const user = await getCurrentUser();
  if (!user || user.role !== "admin") return null;
  return { user, supabase: await createClient() };
}

async function adminCount(supabase: Awaited<ReturnType<typeof createClient>>) {
  const { count } = await supabase
    .from("allowed_emails")
    .select("email", { count: "exact", head: true })
    .eq("role", "admin");
  return count ?? 0;
}

export async function addAllowedEmail(email: string, role: string, note: string): Promise<Result> {
  const ctx = await adminClient();
  if (!ctx) return { ok: false, error: "Chỉ admin được thao tác." };

  const e = emailSchema.safeParse(email.trim());
  const r = roleSchema.safeParse(role);
  if (!e.success) return { ok: false, error: "Email không hợp lệ." };
  if (!r.success) return { ok: false, error: "Vai trò không hợp lệ." };

  const { error } = await ctx.supabase
    .from("allowed_emails")
    .insert({ email: e.data, role: r.data, note: note.trim().slice(0, 200) || null });
  if (error) {
    return { ok: false, error: error.code === "23505" ? "Email này đã có trong danh sách." : "Không thêm được email." };
  }
  revalidatePath("/admin");
  return { ok: true };
}

export async function updateAllowedEmailRole(email: string, role: string): Promise<Result> {
  const ctx = await adminClient();
  if (!ctx) return { ok: false, error: "Chỉ admin được thao tác." };
  const r = roleSchema.safeParse(role);
  if (!r.success) return { ok: false, error: "Vai trò không hợp lệ." };

  if (r.data === "member" && email === ctx.user.email.toLowerCase() && (await adminCount(ctx.supabase)) <= 1) {
    return { ok: false, error: "Bạn là admin cuối cùng — không thể tự hạ quyền." };
  }

  const { error } = await ctx.supabase.from("allowed_emails").update({ role: r.data }).eq("email", email);
  if (error) return { ok: false, error: "Không cập nhật được vai trò." };
  revalidatePath("/admin");
  return { ok: true };
}

export async function removeAllowedEmail(email: string): Promise<Result> {
  const ctx = await adminClient();
  if (!ctx) return { ok: false, error: "Chỉ admin được thao tác." };
  if (email === ctx.user.email.toLowerCase()) {
    return { ok: false, error: "Không thể tự xoá chính mình khỏi whitelist." };
  }
  const { error } = await ctx.supabase.from("allowed_emails").delete().eq("email", email);
  if (error) return { ok: false, error: "Không xoá được email." };
  revalidatePath("/admin");
  return { ok: true };
}
