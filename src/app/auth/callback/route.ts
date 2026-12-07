import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

/** Supabase chuyển về đây sau khi đăng nhập Google / xác nhận email */
export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get("code");
  const errorDescription = (searchParams.get("error_description") ?? "").toLowerCase();

  if (errorDescription) {
    const notAllowed = errorDescription.includes("database error") || errorDescription.includes("email_not_allowed");
    return NextResponse.redirect(`${origin}/login?error=${notAllowed ? "not_allowed" : "auth_failed"}`);
  }

  if (code) {
    const supabase = await createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) return NextResponse.redirect(`${origin}/`);
  }

  return NextResponse.redirect(`${origin}/login?error=auth_failed`);
}
