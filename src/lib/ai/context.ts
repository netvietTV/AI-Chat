import "server-only";
import { generateText, type LanguageModel, type ModelMessage, type UserContent } from "ai";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { ModelConfig } from "@/models.config";
import type { Attachment } from "@/lib/types";

/** Số tin gần nhất luôn giữ nguyên văn khi tóm tắt */
const KEEP_RECENT = 6;
/** Ngưỡng tóm tắt: 80% context window */
const SUMMARY_THRESHOLD = 0.8;
/** Chỉ gửi ảnh thật cho N tin user gần nhất có ảnh (tin cũ hơn thay bằng chú thích) */
const IMAGE_MESSAGES_TO_SEND = 2;
const IMAGE_TOKEN_ESTIMATE = 1600;

export interface HistoryMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  attachments: Attachment[];
  created_at: string;
}

export interface FileRecord {
  id: string;
  name: string;
  mime: string;
  kind: "image" | "document";
  storage_path: string;
  extracted_text: string | null;
}

/** Ước lượng token (tiếng Việt ~3 ký tự/token — ước lượng an toàn, nghiêng về nhiều) */
export function estimateTokens(text: string) {
  return Math.ceil(text.length / 3) + 4;
}

function documentBlock(file: FileRecord) {
  const text = file.extracted_text?.trim() || "(Không trích xuất được nội dung)";
  return `<tep_dinh_kem ten="${file.name}">\n${text}\n</tep_dinh_kem>`;
}

function userTextWithDocs(msg: HistoryMessage, files: Map<string, FileRecord>, imagesAsText: boolean) {
  const parts: string[] = [];
  for (const att of msg.attachments) {
    const f = files.get(att.id);
    if (att.kind === "document") {
      parts.push(f ? documentBlock(f) : `[Tệp "${att.name}" không còn tồn tại]`);
    } else if (imagesAsText) {
      parts.push(`[Ảnh đính kèm: ${att.name}]`);
    }
  }
  if (msg.content) parts.push(msg.content);
  return parts.join("\n\n");
}

function estimateHistory(history: HistoryMessage[], files: Map<string, FileRecord>) {
  let total = 0;
  for (const m of history) {
    if (m.role === "user") {
      total += estimateTokens(userTextWithDocs(m, files, true));
      total += m.attachments.filter((a) => a.kind === "image").length * IMAGE_TOKEN_ESTIMATE;
    } else {
      total += estimateTokens(m.content);
    }
  }
  return total;
}

/** Tải ảnh từ Supabase Storage (bằng phiên user — RLS storage áp dụng) */
async function loadImages(
  supabase: SupabaseClient,
  history: HistoryMessage[],
  files: Map<string, FileRecord>,
) {
  const images = new Map<string, Uint8Array>();
  const withImages = history.filter((m) => m.role === "user" && m.attachments.some((a) => a.kind === "image"));
  const recent = withImages.slice(-IMAGE_MESSAGES_TO_SEND);
  const ids = recent.flatMap((m) => m.attachments.filter((a) => a.kind === "image").map((a) => a.id));

  await Promise.all(
    ids.map(async (id) => {
      const f = files.get(id);
      if (!f) return;
      const { data } = await supabase.storage.from("attachments").download(f.storage_path);
      if (data) images.set(id, new Uint8Array(await data.arrayBuffer()));
    }),
  );
  return images;
}

export async function buildModelMessages(
  supabase: SupabaseClient,
  history: HistoryMessage[],
  files: Map<string, FileRecord>,
  model: ModelConfig,
): Promise<ModelMessage[]> {
  const images = model.vision ? await loadImages(supabase, history, files) : new Map<string, Uint8Array>();

  return history.map((m): ModelMessage => {
    if (m.role === "assistant") return { role: "assistant", content: m.content || "(trống)" };

    const imageAtts = m.attachments.filter((a) => a.kind === "image" && images.has(a.id));
    const text = userTextWithDocs(m, files, imageAtts.length === 0);

    if (imageAtts.length === 0) return { role: "user", content: text || "(trống)" };

    const content: UserContent = [
      ...imageAtts.map((a) => ({
        type: "image" as const,
        image: images.get(a.id)!,
        mediaType: files.get(a.id)?.mime,
      })),
      { type: "text" as const, text: text || "Hãy xem ảnh đính kèm." },
    ];
    return { role: "user", content };
  });
}

export interface ContextResult {
  history: HistoryMessage[];
  summary: string | null;
  notice?: string;
}

/**
 * Quản lý context dài: nếu ước lượng vượt 80% context window thì tóm tắt các tin cũ
 * (giữ KEEP_RECENT tin gần nhất), lưu tóm tắt vào conversations.summary.
 */
export async function manageContext(opts: {
  supabase: SupabaseClient;
  conversationId: string;
  model: ModelConfig;
  /** Model đã gắn API key, dùng cho lượt tóm tắt */
  languageModel: LanguageModel;
  systemPrompt: string;
  summary: string | null;
  history: HistoryMessage[];
  files: Map<string, FileRecord>;
  abortSignal?: AbortSignal;
}): Promise<ContextResult> {
  const { supabase, conversationId, model, systemPrompt, files } = opts;
  let { history, summary } = opts;

  const budget = Math.floor(model.contextWindow * SUMMARY_THRESHOLD) - model.maxOutputTokens;
  const fixed = estimateTokens(systemPrompt) + (summary ? estimateTokens(summary) : 0);
  const total = fixed + estimateHistory(history, files);

  if (total <= budget) return { history, summary };

  let notice: string | undefined;

  if (history.length > KEEP_RECENT) {
    const older = history.slice(0, -KEEP_RECENT);
    const recent = history.slice(-KEEP_RECENT);

    const transcript = older
      .map((m) => `${m.role === "user" ? "NGƯỜI DÙNG" : "TRỢ LÝ"}: ${m.role === "user" ? userTextWithDocs(m, files, true) : m.content}`)
      .join("\n\n");

    // Giới hạn đầu vào cho lượt tóm tắt để chính nó không vượt context
    const maxChars = Math.floor(budget * 3 * 0.9);
    const clipped = transcript.length > maxChars ? transcript.slice(-maxChars) : transcript;

    try {
      const result = await generateText({
        model: opts.languageModel,
        maxRetries: 1,
        maxOutputTokens: 4000,
        abortSignal: opts.abortSignal,
        instructions:
          "Bạn tóm tắt hội thoại để làm bộ nhớ cho lượt sau. Viết tiếng Việt, súc tích, giữ đủ: yêu cầu của người dùng, thông tin sản phẩm/khách hàng/số liệu, quyết định đã chốt, nội dung đã tạo (ý chính), việc còn dang dở. Không bịa thêm.",
        prompt: `${summary ? `TÓM TẮT TRƯỚC ĐÓ:\n${summary}\n\n` : ""}PHẦN HỘI THOẠI CẦN TÓM TẮT THÊM:\n${clipped}`,
      });
      summary = result.text.trim();
      const lastOlder = older[older.length - 1];
      await supabase
        .from("conversations")
        .update({ summary, summarized_until: lastOlder.created_at })
        .eq("id", conversationId);
      history = recent;
      notice = "Hội thoại dài nên các tin cũ đã được tóm tắt để tiết kiệm ngữ cảnh.";
    } catch {
      // Tóm tắt thất bại → bỏ bớt tin cũ (không ghi DB) để vẫn trả lời được
      history = recent;
      notice = "Hội thoại quá dài: các tin cũ tạm thời không được gửi kèm.";
    }
  }

  // Nếu vẫn quá dài (vd. 1 tệp rất lớn) → bỏ dần tin cũ nhất, luôn giữ tin cuối
  while (history.length > 1 && fixed + estimateHistory(history, files) > budget) {
    history = history.slice(1);
    notice = "Hội thoại quá dài: một số tin cũ không được gửi kèm.";
  }

  return { history, summary, notice };
}
