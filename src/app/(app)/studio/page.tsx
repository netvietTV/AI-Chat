import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { GENERATION_COLUMNS, getMediaModels, toGeneration, type GenerationRow } from "@/lib/media/data";
import { MEDIA_MODES, type MediaMode } from "@/lib/media/types";
import { StudioClient } from "./studio-client";

export const metadata = { title: "Studio" };

const PAGE_SIZE = 60;

export default async function StudioPage({
  searchParams,
}: {
  searchParams: Promise<{ prompt?: string; mode?: string }>;
}) {
  const [user, sp] = await Promise.all([requireUser(), searchParams]);
  const supabase = await createClient();

  const [models, { data: mineRows }, { data: sharedRows }] = await Promise.all([
    getMediaModels(),
    supabase
      .from("media_generations")
      .select(GENERATION_COLUMNS)
      .eq("user_id", user.id)
      .order("created_at", { ascending: false })
      .limit(PAGE_SIZE),
    supabase
      .from("media_generations")
      .select(GENERATION_COLUMNS)
      .eq("shared", true)
      .order("created_at", { ascending: false })
      .limit(PAGE_SIZE),
  ]);

  const mode = MEDIA_MODES.includes(sp.mode as MediaMode) ? (sp.mode as MediaMode) : null;

  return (
    <StudioClient
      models={models}
      initialMine={((mineRows ?? []) as GenerationRow[]).map(toGeneration)}
      initialShared={((sharedRows ?? []) as GenerationRow[]).map(toGeneration)}
      userId={user.id}
      initialPrompt={(sp.prompt ?? "").slice(0, 3500)}
      initialMode={mode}
    />
  );
}
