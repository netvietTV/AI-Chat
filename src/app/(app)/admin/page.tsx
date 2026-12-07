import { requireAdmin } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { AdminClient } from "./admin-client";
import type { AllowedEmail, Profile } from "@/lib/types";

export default async function AdminPage() {
  const user = await requireAdmin();
  const supabase = await createClient();
  const [{ data: allowed }, { data: profiles }] = await Promise.all([
    supabase.from("allowed_emails").select("*").order("created_at", { ascending: true }),
    supabase.from("profiles").select("*"),
  ]);

  return (
    <AdminClient
      currentEmail={user.email.toLowerCase()}
      allowed={(allowed ?? []) as AllowedEmail[]}
      profiles={(profiles ?? []) as Profile[]}
    />
  );
}
