import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { getPublicModels } from "@/lib/ai/providers";
import { DEFAULT_MODEL_ID } from "@/models.config";
import { AppProvider } from "@/components/layout/app-context";
import { AppShell } from "@/components/layout/app-shell";
import type { ConversationListItem } from "@/lib/types";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  const supabase = await createClient();

  const { data } = await supabase
    .from("conversations")
    .select("id, title, pinned, updated_at")
    .order("pinned", { ascending: false })
    .order("updated_at", { ascending: false })
    .limit(200);

  const models = getPublicModels();
  const firstAvailable = models.find((m) => m.available)?.id;
  const defaultModelId = models.find((m) => m.id === DEFAULT_MODEL_ID && m.available)
    ? DEFAULT_MODEL_ID
    : (firstAvailable ?? DEFAULT_MODEL_ID);

  return (
    <AppProvider value={{ user, models, defaultModelId }}>
      <AppShell conversations={(data ?? []) as ConversationListItem[]}>{children}</AppShell>
    </AppProvider>
  );
}
