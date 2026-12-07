import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import type { CurrentUser, Role } from "@/lib/types";

/**
 * Lấy user hiện tại. Dùng getClaims(): Supabase của dự án ký JWT bằng khoá bất đối xứng (ES256)
 * nên chữ ký được kiểm tra ngay tại server (khoá công khai được cache) — không phải gọi lên Supabase Auth
 * ở mỗi lần đổi trang như getUser(). Trả null nếu chưa đăng nhập.
 */
export const getCurrentUser = cache(async (): Promise<CurrentUser | null> => {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const claims = data?.claims;
  if (!claims?.sub) return null;

  const { data: role } = await supabase.rpc("current_user_role");
  if (role !== "admin" && role !== "member") return null;

  const email = typeof claims.email === "string" ? claims.email : "";
  const meta = (claims.user_metadata ?? {}) as Record<string, unknown>;
  const name =
    (typeof meta.full_name === "string" && meta.full_name) ||
    (typeof meta.name === "string" && meta.name) ||
    email.split("@")[0];

  return {
    id: claims.sub,
    email,
    name,
    avatarUrl: typeof meta.avatar_url === "string" ? meta.avatar_url : null,
    role: role as Role,
  };
});

/** Dùng trong page/layout: bắt buộc đăng nhập */
export async function requireUser(): Promise<CurrentUser> {
  const current = await getCurrentUser();
  if (!current) redirect("/login");
  return current;
}

export async function requireAdmin(): Promise<CurrentUser> {
  const user = await requireUser();
  if (user.role !== "admin") redirect("/");
  return user;
}
