"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Composer, type ComposerHandle } from "./composer";
import { MessageItem, type ChatMessage } from "./message-item";
import { useApp } from "@/components/layout/app-context";
import { loadMessages } from "@/app/actions/conversations";
import type { Attachment, ChatStreamEvent, Message } from "@/lib/types";

export interface ChatAssistantInfo {
  id: string;
  name: string;
  icon: string;
  description: string;
  suggestions: string[];
}

type RequestBody =
  | { action: "send"; conversationId: string | null; assistantId: string | null; model: string; content: string; attachmentIds: string[] }
  | { action: "regenerate"; conversationId: string; model: string; messageId: string }
  | { action: "edit"; conversationId: string; model: string; messageId: string; content: string };

function fromDb(m: Message): ChatMessage {
  return { ...m, attachments: m.attachments ?? [] };
}

const DEFAULT_SUGGESTIONS = [
  "Viết kịch bản TikTok 30 giây giới thiệu sản phẩm mới",
  "Lên kịch bản livestream bán hàng 60 phút",
  "Viết prompt shot-by-shot cho TVC 15 giây",
  "Lên 7 ý tưởng content Facebook cho tuần tới",
];

export function ChatView({
  conversationId: initialConversationId,
  initialMessages,
  initialModel,
  assistant,
}: {
  conversationId: string | null;
  initialMessages: Message[];
  initialModel: string | null;
  assistant: ChatAssistantInfo | null;
}) {
  const router = useRouter();
  const { models, defaultModelId } = useApp();
  const [conversationId, setConversationId] = useState(initialConversationId);
  const [messages, setMessages] = useState<ChatMessage[]>(() => initialMessages.map(fromDb));
  const [model, setModel] = useState(() => {
    const preferred = models.find((m) => m.id === initialModel && m.available);
    return preferred?.id ?? defaultModelId;
  });
  const [streaming, setStreaming] = useState(false);
  const abortRef = useRef<AbortController | null>(null);
  const composerRef = useRef<ComposerHandle>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const stickToBottom = useRef(true);

  // Tự cuộn xuống cuối khi có nội dung mới (nếu người dùng đang ở gần cuối)
  useEffect(() => {
    const el = scrollRef.current;
    if (el && stickToBottom.current) el.scrollTop = el.scrollHeight;
  }, [messages]);

  // Huỷ request đang chạy khi rời trang
  useEffect(() => () => abortRef.current?.abort(), []);

  const run = useCallback(
    async (body: RequestBody, prepare: (msgs: ChatMessage[]) => ChatMessage[]) => {
      const controller = new AbortController();
      abortRef.current = controller;
      const placeholderId = `tmp-a-${crypto.randomUUID()}`;
      const placeholder: ChatMessage = {
        id: placeholderId,
        role: "assistant",
        content: "",
        attachments: [],
        model: body.model,
        input_tokens: null,
        output_tokens: null,
        cost_usd: null,
        status: "streaming",
        error: null,
        pending: true,
      };
      stickToBottom.current = true;
      setMessages((m) => [...prepare(m), placeholder]);
      setStreaming(true);

      const patchPlaceholder = (patch: Partial<ChatMessage> | ((m: ChatMessage) => Partial<ChatMessage>)) =>
        setMessages((all) =>
          all.map((m) => (m.id === placeholderId ? { ...m, ...(typeof patch === "function" ? patch(m) : patch) } : m)),
        );

      let convId: string | null = body.conversationId;
      let finishedCleanly = false;

      try {
        const res = await fetch("/api/chat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
          signal: controller.signal,
        });

        if (!res.ok || !res.body) {
          const json = await res.json().catch(() => ({}));
          // Lỗi trước khi bắt đầu trả lời: gỡ tin user tạm (chưa được lưu) để người dùng gửi lại
          setMessages((all) => all.filter((m) => m.id !== placeholderId && !(m.pending && m.role === "user")));
          toast.error(json.error ?? "Có lỗi xảy ra. Vui lòng thử lại.");
          if (body.action !== "send") {
            const id = body.conversationId;
            setMessages((await loadMessages(id)).map(fromDb));
          } else if (body.content) {
            composerRef.current?.setText(body.content);
          }
          return;
        }

        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";

        const handle = (event: ChatStreamEvent) => {
          switch (event.type) {
            case "meta":
              convId = event.conversationId;
              setConversationId(event.conversationId);
              if (event.isNew) window.history.replaceState(null, "", `/c/${event.conversationId}`);
              if (event.userMessageId) {
                const realId = event.userMessageId;
                setMessages((all) =>
                  all.map((m) => (m.pending && m.role === "user" ? { ...m, id: realId, pending: false } : m)),
                );
              }
              break;
            case "text":
              patchPlaceholder((m) => ({ content: m.content + event.text }));
              break;
            case "notice":
              toast.info(event.message);
              break;
            case "done":
              finishedCleanly = true;
              setMessages((all) => all.map((m) => (m.id === placeholderId ? fromDb(event.message) : m)));
              break;
            case "error":
              finishedCleanly = true;
              if (event.savedMessage) {
                const saved = event.savedMessage;
                setMessages((all) => all.map((m) => (m.id === placeholderId ? fromDb(saved) : m)));
              } else {
                patchPlaceholder({ status: "error", error: event.message });
                toast.error(event.message);
              }
              break;
          }
        };

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          let nl: number;
          while ((nl = buffer.indexOf("\n")) >= 0) {
            const line = buffer.slice(0, nl).trim();
            buffer = buffer.slice(nl + 1);
            if (line) handle(JSON.parse(line) as ChatStreamEvent);
          }
        }

        if (!finishedCleanly) {
          patchPlaceholder({ status: "error", error: "Kết nối bị ngắt giữa chừng. Vui lòng thử lại." });
        }
      } catch (err) {
        if (controller.signal.aborted) {
          patchPlaceholder({ status: "stopped" });
          // Server lưu phần đã sinh ra → tải lại để có id thật (phục vụ tạo lại/sửa)
          const id = convId;
          if (id) setTimeout(async () => setMessages((await loadMessages(id)).map(fromDb)), 1200);
        } else {
          console.error(err);
          patchPlaceholder({ status: "error", error: "Mất kết nối tới máy chủ. Kiểm tra mạng rồi thử lại." });
        }
      } finally {
        abortRef.current = null;
        setStreaming(false);
        router.refresh(); // cập nhật sidebar (tiêu đề, thứ tự)
      }
    },
    [router],
  );

  function send(content: string, attachments: Attachment[]) {
    const userMsg: ChatMessage = {
      id: `tmp-u-${crypto.randomUUID()}`,
      role: "user",
      content,
      attachments,
      model: null,
      input_tokens: null,
      output_tokens: null,
      cost_usd: null,
      status: "complete",
      error: null,
      pending: true,
    };
    void run(
      {
        action: "send",
        conversationId,
        assistantId: assistant?.id ?? null,
        model,
        content,
        attachmentIds: attachments.map((a) => a.id),
      },
      (m) => [...m, userMsg],
    );
  }

  function regenerate(messageId: string, modelId?: string) {
    if (!conversationId) return;
    const useModel = modelId ?? model;
    if (modelId) setModel(modelId);
    void run({ action: "regenerate", conversationId, model: useModel, messageId }, (all) => {
      const idx = all.findIndex((m) => m.id === messageId);
      return idx >= 0 ? all.slice(0, idx) : all;
    });
  }

  function edit(messageId: string, content: string) {
    if (!conversationId) return;
    void run({ action: "edit", conversationId, model, messageId, content }, (all) => {
      const idx = all.findIndex((m) => m.id === messageId);
      if (idx < 0) return all;
      return [...all.slice(0, idx), { ...all[idx], content }];
    });
  }

  const empty = messages.length === 0;
  const suggestions = assistant?.suggestions.length ? assistant.suggestions : assistant ? [] : DEFAULT_SUGGESTIONS;

  return (
    <div className="flex h-full flex-col">
      {assistant && !empty && (
        <div className="flex h-11 shrink-0 items-center gap-2 border-b px-4 text-sm">
          <span className="text-lg leading-none">{assistant.icon}</span>
          <span className="truncate font-medium">{assistant.name}</span>
        </div>
      )}

      <div
        ref={scrollRef}
        onScroll={(e) => {
          const el = e.currentTarget;
          stickToBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 120;
        }}
        className="min-h-0 flex-1 overflow-y-auto"
      >
        {empty ? (
          <div className="mx-auto flex h-full max-w-3xl flex-col items-center justify-center px-4 py-10 text-center">
            {assistant ? (
              <>
                <div className="mb-4 flex size-16 items-center justify-center rounded-2xl bg-muted text-4xl">
                  {assistant.icon}
                </div>
                <h1 className="text-2xl font-bold tracking-tight">{assistant.name}</h1>
                <p className="mt-2 max-w-lg text-muted-foreground">{assistant.description}</p>
              </>
            ) : (
              <>
                <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
                  Hôm nay mình làm <span className="text-primary">kịch bản</span> gì?
                </h1>
                <p className="mt-2 text-muted-foreground">Chat với Claude, GPT, Gemini — hoặc chọn một trợ lý chuyên biệt.</p>
              </>
            )}
            {suggestions.length > 0 && (
              <div className="mt-8 grid w-full gap-2 sm:grid-cols-2">
                {suggestions.map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => composerRef.current?.setText(s)}
                    className="rounded-xl border bg-card px-4 py-3 text-left text-sm transition-colors hover:border-primary/40 hover:bg-muted/50"
                  >
                    {s}
                  </button>
                ))}
              </div>
            )}
          </div>
        ) : (
          <div className="mx-auto max-w-3xl space-y-8 px-4 py-8">
            {messages.map((m, i) => (
              <MessageItem
                key={m.id}
                message={m}
                isLast={i === messages.length - 1}
                busy={streaming}
                onRegenerate={regenerate}
                onEdit={edit}
              />
            ))}
          </div>
        )}
      </div>

      <div className="shrink-0 px-4 pb-4">
        <div className="mx-auto max-w-3xl">
          <Composer
            ref={composerRef}
            model={model}
            onModelChange={setModel}
            onSend={send}
            onStop={() => abortRef.current?.abort()}
            streaming={streaming}
          />
          <p className="mt-2 text-center text-[11px] text-muted-foreground">
            AI có thể sai — hãy kiểm tra lại thông tin quan trọng trước khi dùng.
          </p>
        </div>
      </div>
    </div>
  );
}
