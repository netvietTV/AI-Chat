import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import type { CurrentUser, Role } from "@/lib/types";

/**
 * Lấy user hiện tại (đã xác thực với Supabase Auth + còn trong whitelist).
 * Trả null nếu chưa đăng nhập hoặc không có quyền.
 */
export const getCurrentUser = cache(async (): Promise<CurrentUser | null> => {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;

  const { data: role } = await supabase.rpc("current_user_role");
  if (role !== "admin" && role !== "member") return null;

  const meta = (user.user_metadata ?? {}) as Record<string, unknown>;
  const name =
    (typeof meta.full_name === "string" && meta.full_name) ||
    (typeof meta.name === "string" && meta.name) ||
    (user.email ?? "").split("@")[0];

  return {
    id: user.id,
    email: user.email ?? "",
    name,
    avatarUrl: typeof meta.avatar_url === "string" ? meta.avatar_url : null,
    role: role as Role,
  };
});

/** Dùng trong page/layout: bắt buộc đăng nhập + nằm trong whitelist */
export async function requireUser(): Promise<CurrentUser> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const current = await getCurrentUser();
  if (!current) redirect("/auth/signout?error=not_allowed");
  return current;
}

export async function requireAdmin(): Promise<CurrentUser> {
  const user = await requireUser();
  if (user.role !== "admin") redirect("/");
  return user;
}
