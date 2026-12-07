import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { AssistantsClient } from "./assistants-client";
import type { Assistant } from "@/lib/types";

export default async function AssistantsPage() {
  const user = await requireUser();
  const supabase = await createClient();
  const { data } = await supabase
    .from("assistants")
    .select("*")
    .order("is_shared", { ascending: false })
    .order("created_at", { ascending: true });

  const assistants = ((data ?? []) as Assistant[]).map((a) => ({ ...a, temperature: Number(a.temperature) }));

  return <AssistantsClient assistants={assistants} userId={user.id} isAdmin={user.role === "admin"} />;
}
