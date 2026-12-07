"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { getCurrentUser } from "@/lib/auth";
import type { ConversationListItem, Message } from "@/lib/types";

type Result = { ok: true } | { ok: false; error: string };

const id = z.uuid();

async function authed() {
  const user = await getCurrentUser();
  if (!user) throw new Error("Bạn cần đăng nhập lại.");
  return createClient();
}

export async function renameConversation(conversationId: string, title: string): Promise<Result> {
  const parsed = z.object({ id, title: z.string().trim().min(1).max(200) }).safeParse({ id: conversationId, title });
  if (!parsed.success) return { ok: false, error: "Tên không hợp lệ (1–200 ký tự)." };
  const supabase = await authed();
  const { error } = await supabase.from("conversations").update({ title: parsed.data.title }).eq("id", parsed.data.id);
  if (error) return { ok: false, error: "Không đổi được tên." };
  revalidatePath("/", "layout");
  return { ok: true };
}

export async function setConversationPinned(conversationId: string, pinned: boolean): Promise<Result> {
  if (!id.safeParse(conversationId).success) return { ok: false, error: "Không hợp lệ." };
  const supabase = await authed();
  const { error } = await supabase.from("conversations").update({ pinned }).eq("id", conversationId);
  if (error) return { ok: false, error: "Không ghim được." };
  revalidatePath("/", "layout");
  return { ok: true };
}

export async function deleteConversation(conversationId: string): Promise<Result> {
  if (!id.safeParse(conversationId).success) return { ok: false, error: "Không hợp lệ." };
  const supabase = await authed();
  const { error } = await supabase.from("conversations").delete().eq("id", conversationId);
  if (error) return { ok: false, error: "Không xoá được." };
  revalidatePath("/", "layout");
  return { ok: true };
}

/** Tìm hội thoại theo tiêu đề hoặc nội dung tin nhắn */
export async function searchConversations(query: string): Promise<ConversationListItem[]> {
  const q = z.string().trim().min(1).max(100).safeParse(query);
  if (!q.success) return [];
  const supabase = await authed();
  const pattern = `%${q.data.replace(/[%_\\]/g, (c) => `\\${c}`)}%`;

  const [byTitle, byContent] = await Promise.all([
    supabase
      .from("conversations")
      .select("id, title, pinned, updated_at")
      .ilike("title", pattern)
      .order("updated_at", { ascending: false })
      .limit(30),
    supabase.from("messages").select("conversation_id").ilike("content", pattern).limit(100),
  ]);

  const results = new Map<string, ConversationListItem>();
  for (const c of (byTitle.data ?? []) as ConversationListItem[]) results.set(c.id, c);

  const extraIds = [...new Set((byContent.data ?? []).map((m: { conversation_id: string }) => m.conversation_id))].filter(
    (cid) => !results.has(cid),
  );
  if (extraIds.length > 0) {
    const { data } = await supabase
      .from("conversations")
      .select("id, title, pinned, updated_at")
      .in("id", extraIds.slice(0, 30));
    for (const c of (data ?? []) as ConversationListItem[]) results.set(c.id, c);
  }

  return [...results.values()].sort((a, b) => b.updated_at.localeCompare(a.updated_at));
}

/** Tải lại tin nhắn của 1 hội thoại (dùng sau khi bấm Stop để lấy id thật từ DB) */
export async function loadMessages(conversationId: string): Promise<Message[]> {
  if (!id.safeParse(conversationId).success) return [];
  const supabase = await authed();
  const { data } = await supabase
    .from("messages")
    .select("*")
    .eq("conversation_id", conversationId)
    .order("created_at", { ascending: true });
  return ((data ?? []) as Message[]).map((m) => ({ ...m, cost_usd: m.cost_usd === null ? null : Number(m.cost_usd) }));
}
