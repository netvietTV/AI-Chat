import { requireAdmin } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { isEncryptionConfigured } from "@/lib/crypto";
import { getModelConfigs, PROVIDER_ENV } from "@/lib/ai/providers";
import { PROVIDERS } from "@/models.config";
import { AdminClient, type KeyStatus, type MemberRow } from "./admin-client";
import type { Profile } from "@/lib/types";

export default async function AdminPage() {
  await requireAdmin();
  const supabase = await createClient();

  const [models, { data: keyRows }, { data: profiles }, { data: owners }] = await Promise.all([
    getModelConfigs(),
    supabase.from("provider_keys").select("provider, key_hint, updated_at"),
    supabase.from("profiles").select("*").order("created_at", { ascending: true }),
    supabase.from("allowed_emails").select("email").eq("role", "admin"),
  ]);

  // Chỉ gửi xuống client: 4 ký tự cuối + có/không có key — không bao giờ gửi key thật
  const keys: KeyStatus[] = PROVIDERS.map((provider) => {
    const row = (keyRows ?? []).find((r) => r.provider === provider) as
      | { key_hint: string; updated_at: string }
      | undefined;
    return {
      provider,
      hint: row?.key_hint ?? null,
      updatedAt: row?.updated_at ?? null,
      hasEnvKey: Boolean(process.env[PROVIDER_ENV[provider]]?.trim()),
    };
  });

  const ownerEmails = new Set((owners ?? []).map((o) => (o.email as string).toLowerCase()));
  const members: MemberRow[] = ((profiles ?? []) as Profile[]).map((p) => ({
    id: p.id,
    email: p.email,
    name: p.full_name,
    createdAt: p.created_at,
    isOwner: ownerEmails.has(p.email.toLowerCase()),
  }));

  return (
    <AdminClient
      keys={keys}
      models={models}
      members={members}
      encryptionReady={isEncryptionConfigured()}
    />
  );
}
