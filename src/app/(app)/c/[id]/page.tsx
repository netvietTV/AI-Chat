import { notFound } from "next/navigation";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { ChatView, type ChatAssistantInfo } from "@/components/chat/chat-view";
import type { Message } from "@/lib/types";

export default async function ConversationPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();

  const supabase = await createClient();
  const { data: conversation } = await supabase
    .from("conversations")
    .select("id, model, assistant_id")
    .eq("id", id)
    .maybeSingle();
  if (!conversation) notFound();

  const [{ data: messages }, assistantRes] = await Promise.all([
    supabase.from("messages").select("*").eq("conversation_id", id).order("created_at", { ascending: true }),
    conversation.assistant_id
      ? supabase
          .from("assistants")
          .select("id, name, icon, description, suggestions")
          .eq("id", conversation.assistant_id)
          .maybeSingle()
      : Promise.resolve({ data: null }),
  ]);

  const a = assistantRes.data;
  const assistant: ChatAssistantInfo | null = a
    ? { id: a.id, name: a.name, icon: a.icon, description: a.description, suggestions: a.suggestions ?? [] }
    : null;

  const normalized = ((messages ?? []) as Message[]).map((m) => ({
    ...m,
    cost_usd: m.cost_usd === null ? null : Number(m.cost_usd),
  }));

  return (
    <ChatView
      key={id}
      conversationId={id}
      initialMessages={normalized}
      initialModel={conversation.model}
      assistant={assistant}
    />
  );
}
