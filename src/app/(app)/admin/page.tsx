import { requireAdmin } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { isEncryptionConfigured } from "@/lib/crypto";
import { getModelConfigs, PROVIDER_ENV } from "@/lib/ai/providers";
import { PROVIDERS } from "@/models.config";
import { getMediaModels } from "@/lib/media/data";
import { AdminClient, type ConnectionRow, type KeyStatus, type MemberRow } from "./admin-client";
import type { Profile } from "@/lib/types";

export default async function AdminPage() {
  await requireAdmin();
  const supabase = await createClient();

  const [allModels, { data: keyRows }, { data: customRows }, { data: profiles }, { data: owners }, mediaModels] = await Promise.all([
    getModelConfigs(),
    supabase.from("provider_keys").select("provider, key_hint, updated_at"),
    supabase
      .from("custom_providers")
      .select("id, name, kind, base_url, key_hint, supports_streaming, image_format, updated_at")
      .is("owner_id", null)
      .order("created_at", { ascending: true }),
    supabase.from("profiles").select("*").order("created_at", { ascending: true }),
    supabase.from("allowed_emails").select("email").eq("role", "admin"),
    getMediaModels(true),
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

  // Trang Quản trị chỉ quản lý đồ dùng chung (model/nhà cung cấp riêng của Chủ nằm ở trang "AI của tôi")
  const models = allModels.filter((m) => m.ownerId === null);
  const connections: ConnectionRow[] = (customRows ?? []).map((r) => ({
    id: r.id as string,
    name: r.name as string,
    kind: r.kind as ConnectionRow["kind"],
    baseUrl: (r.base_url as string | null) ?? null,
    hint: r.key_hint as string,
    supportsStreaming: r.supports_streaming as boolean,
    imageFormat: r.image_format === "anthropic" ? "anthropic" : "openai",
    updatedAt: r.updated_at as string,
  }));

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
      connections={connections}
      models={models}
      members={members}
      mediaModels={mediaModels}
      mediaProviders={connections.filter((c) => c.kind === "openai_compatible").map((c) => ({ id: c.id, name: c.name }))}
      encryptionReady={isEncryptionConfigured()}
    />
  );
}
