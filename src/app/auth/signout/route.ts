import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

async function signOut(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const supabase = await createClient();
  await supabase.auth.signOut();
  const error = searchParams.get("error") === "not_allowed" ? "?error=not_allowed" : "";
  return NextResponse.redirect(`${origin}/login${error}`, { status: 303 });
}

export const GET = signOut;
export const POST = signOut;
