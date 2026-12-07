import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { PromptsClient } from "./prompts-client";
import type { Prompt } from "@/lib/types";

export default async function PromptsPage() {
  const user = await requireUser();
  const supabase = await createClient();
  const { data } = await supabase.from("prompts").select("*").order("category").order("title");

  return <PromptsClient prompts={(data ?? []) as Prompt[]} userId={user.id} isAdmin={user.role === "admin"} />;
}
