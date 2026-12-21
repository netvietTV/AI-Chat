import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { RECOVERY_COOKIE, recoveryCookieOptions } from "@/lib/password-recovery";

/** Chỉ cho chuyển tiếp tới các trang nội bộ đã biết (chặn open redirect) */
const ALLOWED_NEXT = new Set(["/", "/reset-password"]);

/** Supabase chuyển về đây (kiểu PKCE ?code=) sau khi xác nhận email, hoặc link quên mật khẩu kiểu cũ. Link quên mật khẩu mới đi qua /auth/confirm. */
export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get("code");
  const nextParam = searchParams.get("next") ?? "/";
  const next = ALLOWED_NEXT.has(nextParam) ? nextParam : "/";
  const isRecovery = next === "/reset-password";
  const errorDescription = (searchParams.get("error_description") ?? "").toLowerCase();

  if (errorDescription) {
    const notAllowed = errorDescription.includes("database error") || errorDescription.includes("email_not_allowed");
    const err = notAllowed ? "not_allowed" : isRecovery ? "reset_expired" : "auth_failed";
    return NextResponse.redirect(`${origin}/login?error=${err}`);
  }

  if (code) {
    const supabase = await createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) {
      const res = NextResponse.redirect(`${origin}${next}`);
      if (isRecovery) res.cookies.set(RECOVERY_COOKIE, "1", recoveryCookieOptions);
      return res;
    }
  }

  return NextResponse.redirect(`${origin}/login?error=${isRecovery ? "reset_expired" : "auth_failed"}`);
}
