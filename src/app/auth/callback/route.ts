import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

/** Chỉ cho chuyển tiếp tới các trang nội bộ đã biết (chặn open redirect) */
const ALLOWED_NEXT = new Set(["/", "/reset-password"]);

/** Supabase chuyển về đây sau khi xác nhận email / bấm link quên mật khẩu */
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
    if (!error) return NextResponse.redirect(`${origin}${next}`);
  }

  return NextResponse.redirect(`${origin}/login?error=${isRecovery ? "reset_expired" : "auth_failed"}`);
}
