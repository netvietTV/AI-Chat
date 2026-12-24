import { after } from "next/server";
import { generateText, streamText, type ModelMessage } from "ai";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { calcCostUsd, type ModelConfig } from "@/models.config";
import {
  chargeFromMetadata,
  createLanguageModel,
  getAvailability,
  getConnections,
  getModelConfig,
  supportsStreaming,
} from "@/lib/ai/providers";
import { formatErrorCode, getProviderErrorCode, getProviderErrorDetail, toVietnameseError } from "@/lib/ai/errors";
import {
  buildModelMessages,
  estimateTokens,
  manageContext,
  type FileRecord,
  type HistoryMessage,
} from "@/lib/ai/context";
import type { Attachment, ChatStreamEvent, Message } from "@/lib/types";

// Cho phép phản hồi dài (giây) trên Vercel
export const maxDuration = 300;

const RATE_LIMIT_PER_MINUTE = Number(process.env.CHAT_RATE_LIMIT_PER_MINUTE ?? 20);

const bodySchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("send"),
    conversationId: z.uuid().nullish(),
    assistantId: z.uuid().nullish(),
    model: z.string().min(1).max(200),
    content: z.string().max(100_000),
    attachmentIds: z.array(z.uuid()).max(10).default([]),
  }),
  z.object({
    action: z.literal("regenerate"),
    conversationId: z.uuid(),
    model: z.string().min(1).max(200),
    messageId: z.uuid(),
  }),
  z.object({
    action: z.literal("edit"),
    conversationId: z.uuid(),
    model: z.string().min(1).max(200),
    messageId: z.uuid(),
    content: z.string().min(1).max(100_000),
  }),
]);

function jsonError(message: string, status: number) {
  return Response.json({ error: message }, { status });
}

const BASE_INSTRUCTIONS =
  "Bạn là trợ lý AI của NetViet AI Studio, phục vụ team marketing và sản xuất video. Mặc định trả lời bằng tiếng Việt (trừ khi người dùng yêu cầu ngôn ngữ khác), trình bày rõ ràng bằng Markdown (tiêu đề, danh sách, bảng khi phù hợp).";

export async function POST(req: Request) {
  // ------------------------------------------------------------ Xác thực
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return jsonError("Bạn cần đăng nhập lại.", 401);

  const { data: role } = await supabase.rpc("current_user_role");
  if (!role) return jsonError("Tài khoản của bạn không có quyền sử dụng app.", 403);

  // ------------------------------------------------------------ Validate
  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    return jsonError("Dữ liệu gửi lên không hợp lệ.", 400);
  }
  const parsed = bodySchema.safeParse(raw);
  if (!parsed.success) return jsonError("Dữ liệu gửi lên không hợp lệ.", 400);
  const body = parsed.data;

  if (body.action === "send" && !body.content.trim() && body.attachmentIds.length === 0) {
    return jsonError("Tin nhắn đang trống.", 400);
  }

  // ------------------------------------------------------------ Model
  const [model, conns] = await Promise.all([getModelConfig(body.model), getConnections()]);
  if (!model) return jsonError("Model không tồn tại hoặc đã bị xoá. Chọn model khác.", 400);
  const availability = getAvailability(model, conns);
  if (!availability.available) return jsonError(`Model ${model.label} chưa dùng được: ${availability.reason}.`, 400);

  // ------------------------------------------------------------ Rate limit
  const { data: allowed, error: rlError } = await supabase.rpc("check_rate_limit", {
    p_limit: RATE_LIMIT_PER_MINUTE,
    p_window_seconds: 60,
  });
  if (rlError) return jsonError("Không kiểm tra được giới hạn sử dụng. Thử lại sau.", 500);
  if (!allowed) {
    return jsonError(`Bạn gửi quá nhanh (tối đa ${RATE_LIMIT_PER_MINUTE} tin/phút). Đợi một chút rồi thử lại.`, 429);
  }

  // ------------------------------------------------------------ Hội thoại
  let conversationId = body.conversationId ?? null;
  let isNew = false;
  let conversation: {
    id: string;
    assistant_id: string | null;
    summary: string | null;
    summarized_until: string | null;
  } | null = null;

  if (conversationId) {
    const { data } = await supabase
      .from("conversations")
      .select("id, assistant_id, summary, summarized_until")
      .eq("id", conversationId)
      .maybeSingle();
    if (!data) return jsonError("Không tìm thấy cuộc trò chuyện.", 404);
    conversation = data;
  }

  // ------------------------------------------------------------ File đính kèm của tin mới
  let newAttachments: Attachment[] = [];
  if (body.action === "send" && body.attachmentIds.length > 0) {
    const { data: rows } = await supabase
      .from("files")
      .select("id, name, mime, size, kind")
      .in("id", body.attachmentIds);
    newAttachments = (rows ?? []) as Attachment[];
    if (newAttachments.length !== body.attachmentIds.length) {
      return jsonError("Một số tệp đính kèm không tồn tại hoặc không thuộc về bạn.", 400);
    }
    if (!model.vision && newAttachments.some((a) => a.kind === "image")) {
      return jsonError(
        `Model ${model.label} không hỗ trợ đọc ảnh. Hãy chọn model có hỗ trợ ảnh hoặc bỏ ảnh đính kèm.`,
        400,
      );
    }
  }

  // Trợ lý (lấy cho hội thoại mới hoặc hội thoại có sẵn)
  const assistantId = conversation?.assistant_id ?? (body.action === "send" ? body.assistantId ?? null : null);
  let assistant: { id: string; system_prompt: string; temperature: number } | null = null;
  if (assistantId) {
    const { data } = await supabase
      .from("assistants")
      .select("id, system_prompt, temperature")
      .eq("id", assistantId)
      .maybeSingle();
    assistant = data ? { ...data, temperature: Number(data.temperature) } : null;
  }

  if (!conversation) {
    const content = body.action === "send" ? body.content.trim() : "";
    const title =
      (content.replace(/\s+/g, " ").slice(0, 60) || newAttachments[0]?.name || "Cuộc trò chuyện mới").trim();
    const { data, error } = await supabase
      .from("conversations")
      .insert({ user_id: user.id, title, assistant_id: assistant?.id ?? null, model: model.id })
      .select("id, assistant_id, summary, summarized_until")
      .single();
    if (error || !data) return jsonError("Không tạo được cuộc trò chuyện mới.", 500);
    conversation = data;
    conversationId = data.id;
    isNew = true;
  }
  const convId = conversationId as string;

  // ------------------------------------------------------------ Ghi/sửa tin nhắn theo action
  let userMessageId: string | null = null;

  if (body.action === "send") {
    const { data, error } = await supabase
      .from("messages")
      .insert({
        conversation_id: convId,
        user_id: user.id,
        role: "user",
        content: body.content,
        attachments: newAttachments,
      })
      .select("id")
      .single();
    if (error || !data) return jsonError("Không lưu được tin nhắn.", 500);
    userMessageId = data.id;
  } else {
    const { data: target } = await supabase
      .from("messages")
      .select("id, role, created_at, attachments")
      .eq("id", body.messageId)
      .eq("conversation_id", convId)
      .maybeSingle();
    if (!target) return jsonError("Không tìm thấy tin nhắn.", 404);

    if (body.action === "edit") {
      if (target.role !== "user") return jsonError("Chỉ sửa được tin nhắn của bạn.", 400);
      const atts = (target.attachments ?? []) as Attachment[];
      if (!model.vision && atts.some((a) => a.kind === "image")) {
        return jsonError(`Model ${model.label} không hỗ trợ đọc ảnh trong tin nhắn này.`, 400);
      }
      const { error: upErr } = await supabase
        .from("messages")
        .update({ content: body.content })
        .eq("id", target.id);
      if (upErr) return jsonError("Không sửa được tin nhắn.", 500);
      await supabase.from("messages").delete().eq("conversation_id", convId).gt("created_at", target.created_at);
      userMessageId = target.id;
    } else {
      if (target.role !== "assistant") return jsonError("Chỉ tạo lại được câu trả lời của AI.", 400);
      await supabase.from("messages").delete().eq("conversation_id", convId).gte("created_at", target.created_at);
    }
  }

  // ------------------------------------------------------------ Lịch sử + context
  let historyQuery = supabase
    .from("messages")
    .select("id, role, content, attachments, created_at")
    .eq("conversation_id", convId)
    .order("created_at", { ascending: true });
  if (conversation.summarized_until) historyQuery = historyQuery.gt("created_at", conversation.summarized_until);
  const { data: historyRows } = await historyQuery;
  let history = (historyRows ?? []) as HistoryMessage[];

  if (history.length === 0 || history[history.length - 1].role !== "user") {
    return jsonError("Không có tin nhắn nào để trả lời.", 400);
  }

  const lastUser = history[history.length - 1];
  if (!model.vision && lastUser.attachments.some((a) => a.kind === "image")) {
    return jsonError(`Model ${model.label} không hỗ trợ đọc ảnh. Hãy chọn model khác.`, 400);
  }

  const fileIds = [...new Set(history.flatMap((m) => (m.attachments ?? []).map((a) => a.id)))];
  const files = new Map<string, FileRecord>();
  if (fileIds.length > 0) {
    const { data: fileRows } = await supabase
      .from("files")
      .select("id, name, mime, kind, storage_path, extracted_text")
      .in("id", fileIds);
    for (const f of (fileRows ?? []) as FileRecord[]) files.set(f.id, f);
  }

  const systemPrompt = [BASE_INSTRUCTIONS, assistant?.system_prompt?.trim()].filter(Boolean).join("\n\n");

  // Cập nhật model đang dùng của hội thoại (đổi model giữa chừng vẫn giữ lịch sử)
  await supabase.from("conversations").update({ model: model.id }).eq("id", convId);

  // Giá trị cố định cho phần chạy trong stream (giữ kiểu đã kiểm tra ở trên)
  const cfg: ModelConfig = model;
  const languageModel = createLanguageModel(cfg, conns);
  const streaming = supportsStreaming(cfg, conns);
  const convSummary = conversation.summary;
  const userId = user.id;

  const encoder = new TextEncoder();
  const signal = req.signal;

  // Giữ function sống tới khi lưu xong câu trả lời, kể cả khi người dùng bấm Stop (client ngắt kết nối)
  let markFinished: () => void = () => {};
  const finished = new Promise<void>((resolve) => {
    markFinished = resolve;
  });
  after(() => finished);

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      try {
        await run(controller);
      } catch (err) {
        console.error("[api/chat] unexpected error:", err instanceof Error ? err.message : err);
        try {
          controller.enqueue(
            encoder.encode(`${JSON.stringify({ type: "error", message: "Có lỗi không mong muốn. Vui lòng thử lại." })}
`),
          );
          controller.close();
        } catch {
          /* client đã ngắt */
        }
      } finally {
        markFinished();
      }
    },
  });

  async function run(controller: ReadableStreamDefaultController<Uint8Array>) {
      let closed = false;
      const send = (event: ChatStreamEvent) => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
        } catch {
          closed = true; // client đã ngắt kết nối
        }
      };
      const close = () => {
        if (closed) return;
        closed = true;
        try {
          controller.close();
        } catch {
          /* đã đóng */
        }
      };

      send({ type: "meta", conversationId: convId, userMessageId, model: cfg.id, isNew });

      let text = "";
      let streamError: unknown = null;
      let inputTokens: number | undefined;
      let outputTokens: number | undefined;
      let chargeUsd: number | undefined;
      let estimatedInput = 0;
      const startedAt = Date.now();

      try {
        const ctx = await manageContext({
          supabase,
          conversationId: convId,
          model: cfg,
          languageModel,
          systemPrompt,
          summary: convSummary,
          history,
          files,
          abortSignal: signal,
        });
        history = ctx.history;
        if (ctx.notice) send({ type: "notice", message: ctx.notice });

        const instructions = ctx.summary
          ? `${systemPrompt}\n\n## Tóm tắt phần trước của cuộc trò chuyện\n${ctx.summary}`
          : systemPrompt;

        const messages: ModelMessage[] = await buildModelMessages(supabase, history, files, cfg);
        if (messages[0]?.role === "assistant") {
          messages.unshift({ role: "user", content: "(Tiếp tục cuộc trò chuyện dựa trên phần tóm tắt.)" });
        }
        estimatedInput =
          estimateTokens(instructions) + history.reduce((n, m) => n + estimateTokens(m.content), 0);

        const callOptions = {
          model: languageModel,
          instructions,
          messages,
          maxOutputTokens: cfg.maxOutputTokens,
          ...(cfg.supportsTemperature && assistant ? { temperature: assistant.temperature } : {}),
          maxRetries: 1, // retry 1 lần với lỗi 429/5xx
          abortSignal: signal,
        };

        if (streaming) {
          const result = streamText(callOptions);
          for await (const part of result.stream) {
            if (part.type === "text-delta") {
              text += part.text;
              send({ type: "text", text: part.text });
            } else if (part.type === "error") {
              streamError = part.error;
            } else if (part.type === "finish-step") {
              chargeUsd = chargeFromMetadata(part.providerMetadata) ?? chargeUsd;
            } else if (part.type === "finish") {
              inputTokens = part.totalUsage.inputTokens;
              outputTokens = part.totalUsage.outputTokens;
            }
          }
        } else {
          // Nhà cung cấp không hỗ trợ streaming → đợi trả lời xong rồi gửi một lần
          const result = await generateText(callOptions);
          text = result.text;
          if (text) send({ type: "text", text });
          inputTokens = result.totalUsage.inputTokens;
          outputTokens = result.totalUsage.outputTokens;
          chargeUsd = chargeFromMetadata(result.finalStep.providerMetadata);
        }
      } catch (err) {
        if (!signal.aborted) streamError = err;
      }

      const aborted = signal.aborted;
      const errorMessage = streamError ? toVietnameseError(streamError, cfg) : null;
      if (streamError) {
        // Ghi mã lỗi + câu mô tả lỗi đã che key; không ghi nội dung chat
        const ec = getProviderErrorCode(streamError);
        console.error(
          `[api/chat] provider error: provider=${cfg.providerLabel} model=${cfg.apiModelId} ` +
            `status=${ec.status ?? "-"} code=${ec.code ?? "-"} kind=${ec.kind} ` +
            `elapsed=${Math.round((Date.now() - startedAt) / 1000)}s partial=${text.length > 0} ` +
            `(${formatErrorCode(ec) || "không có mã"}) detail="${getProviderErrorDetail(streamError)}"`,
        );
      }

      // Không sinh được chữ nào và có lỗi → báo lỗi, không lưu tin trống
      if (!text && errorMessage) {
        send({ type: "error", message: errorMessage });
        close();
        return;
      }

      const inTok = inputTokens ?? estimatedInput;
      const outTok = outputTokens ?? estimateTokens(text);
      const status: Message["status"] = errorMessage ? "error" : aborted ? "stopped" : "complete";

      const { data: saved } = await supabase
        .from("messages")
        .insert({
          conversation_id: convId,
          user_id: userId,
          role: "assistant",
          content: text,
          model: cfg.id,
          input_tokens: inTok,
          output_tokens: outTok,
          cost_usd: chargeUsd ?? calcCostUsd(cfg, inTok, outTok),
          status,
          error: errorMessage,
        })
        .select("*")
        .single();

      await supabase.from("conversations").update({ updated_at: new Date().toISOString() }).eq("id", convId);

      if (saved) {
        const message = { ...saved, cost_usd: saved.cost_usd === null ? null : Number(saved.cost_usd) } as Message;
        if (errorMessage) send({ type: "error", message: errorMessage, savedMessage: message });
        else send({ type: "done", message });
      } else {
        send({ type: "error", message: errorMessage ?? "Không lưu được câu trả lời vào lịch sử." });
      }
      close();
  }

  return new Response(stream, {
    headers: {
      "Content-Type": "application/x-ndjson; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      "X-Accel-Buffering": "no",
    },
  });
}
