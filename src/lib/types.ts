export type Role = "admin" | "member";

export interface Attachment {
  id: string;
  name: string;
  mime: string;
  size: number;
  kind: "image" | "document";
}

export interface Conversation {
  id: string;
  user_id: string;
  title: string;
  assistant_id: string | null;
  model: string | null;
  pinned: boolean;
  summary: string | null;
  summarized_until: string | null;
  created_at: string;
  updated_at: string;
}

export type ConversationListItem = Pick<Conversation, "id" | "title" | "pinned" | "updated_at">;

export interface Message {
  id: string;
  conversation_id: string;
  role: "user" | "assistant";
  content: string;
  attachments: Attachment[];
  model: string | null;
  input_tokens: number | null;
  output_tokens: number | null;
  cost_usd: number | null;
  status: "complete" | "stopped" | "error";
  error: string | null;
  created_at: string;
}

export interface Assistant {
  id: string;
  owner_id: string | null;
  name: string;
  description: string;
  icon: string;
  system_prompt: string;
  default_model: string | null;
  temperature: number;
  suggestions: string[];
  is_shared: boolean;
  created_at: string;
  updated_at: string;
}

export interface Prompt {
  id: string;
  owner_id: string | null;
  title: string;
  description: string;
  category: string;
  content: string;
  is_shared: boolean;
  created_at: string;
  updated_at: string;
}

export interface Profile {
  id: string;
  email: string;
  full_name: string | null;
  avatar_url: string | null;
  created_at: string;
}

export interface CurrentUser {
  id: string;
  email: string;
  name: string;
  avatarUrl: string | null;
  role: Role;
}

/** Thông tin model gửi xuống client (không có gì bí mật) */
export interface PublicModel {
  id: string;
  label: string;
  /** Tên model gửi lên API — dùng để nhóm theo hãng (claude-…, gpt-…) */
  apiModelId: string;
  provider: "anthropic" | "openai" | "google" | "custom";
  inputPricePerMTok: number;
  outputPricePerMTok: number;
  /** Tên nhà cung cấp để nhóm trong menu chọn model */
  providerLabel: string;
  /** Model riêng của user hiện tại (dùng key của chính họ) */
  personal: boolean;
  description?: string;
  vision: boolean;
  supportsTemperature: boolean;
  contextWindow: number;
  isDefault: boolean;
  available: boolean;
  unavailableReason?: string;
}

/** Sự kiện stream NDJSON của /api/chat */
export type ChatStreamEvent =
  | { type: "meta"; conversationId: string; userMessageId: string | null; model: string; isNew: boolean }
  | { type: "text"; text: string }
  | { type: "notice"; message: string }
  | { type: "done"; message: Message }
  | { type: "error"; message: string; savedMessage?: Message };
