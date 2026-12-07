import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { ChatView, type ChatAssistantInfo } from "@/components/chat/chat-view";

/** Trang chat mới. ?assistant=<id> để bắt đầu với một trợ lý; ?new=<ts> để reset khung chat */
export default async function NewChatPage({
  searchParams,
}: {
  searchParams: Promise<{ assistant?: string; new?: string }>;
}) {
  const params = await searchParams;
  let assistant: ChatAssistantInfo | null = null;
  let model: string | null = null;

  if (params.assistant && z.uuid().safeParse(params.assistant).success) {
    const supabase = await createClient();
    const { data } = await supabase
      .from("assistants")
      .select("id, name, icon, description, suggestions, default_model")
      .eq("id", params.assistant)
      .maybeSingle();
    if (data) {
      assistant = {
        id: data.id,
        name: data.name,
        icon: data.icon,
        description: data.description,
        suggestions: data.suggestions ?? [],
      };
      model = data.default_model;
    }
  }

  return (
    <ChatView
      key={`${params.new ?? ""}-${assistant?.id ?? ""}`}
      conversationId={null}
      initialMessages={[]}
      initialModel={model}
      assistant={assistant}
    />
  );
}
