import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { isEncryptionConfigured } from "@/lib/crypto";
import { getModelConfigs } from "@/lib/ai/providers";
import type { ConnectionRow } from "@/components/ai-settings/shared";
import { MyAiClient } from "./my-ai-client";

export const metadata = { title: "AI của tôi" };

export default async function MyAiPage() {
  const user = await requireUser();
  const supabase = await createClient();

  const [allModels, { data: rows }] = await Promise.all([
    getModelConfigs(),
    supabase
      .from("custom_providers")
      .select("id, name, kind, base_url, key_hint, supports_streaming, image_format, updated_at")
      .eq("owner_id", user.id)
      .order("created_at", { ascending: true }),
  ]);

  // Chỉ gửi xuống client 4 ký tự cuối của key — không bao giờ gửi key thật
  const connections: ConnectionRow[] = (rows ?? []).map((r) => ({
    id: r.id as string,
    name: r.name as string,
    kind: r.kind as ConnectionRow["kind"],
    baseUrl: (r.base_url as string | null) ?? null,
    hint: r.key_hint as string,
    supportsStreaming: r.supports_streaming as boolean,
    imageFormat: r.image_format === "anthropic" ? "anthropic" : "openai",
    updatedAt: r.updated_at as string,
  }));

  return (
    <MyAiClient
      connections={connections}
      models={allModels.filter((m) => m.ownerId === user.id)}
      encryptionReady={isEncryptionConfigured()}
    />
  );
}
