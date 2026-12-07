import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { getPublicModels, pickDefaultModelId } from "@/lib/ai/providers";
import { AppProvider } from "@/components/layout/app-context";
import { AppShell } from "@/components/layout/app-shell";
import type { ConversationListItem } from "@/lib/types";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const supabase = await createClient();

  // Chạy song song: xác thực + lịch sử chat + danh sách model
  const [user, { data }, models] = await Promise.all([
    requireUser(),
    supabase
      .from("conversations")
      .select("id, title, pinned, updated_at")
      .order("pinned", { ascending: false })
      .order("updated_at", { ascending: false })
      .limit(200),
    getPublicModels(),
  ]);
  const defaultModelId = pickDefaultModelId(models);

  return (
    <AppProvider value={{ user, models, defaultModelId }}>
      <AppShell conversations={(data ?? []) as ConversationListItem[]}>{children}</AppShell>
    </AppProvider>
  );
}
