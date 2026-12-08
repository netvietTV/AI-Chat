"use client";

import { useState } from "react";
import { toast } from "sonner";
import {
  AlertTriangle,
  Check,
  ChevronDown,
  Copy,
  Download,
  FileText,
  Pencil,
  RefreshCw,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useApp } from "@/components/layout/app-context";
import { Markdown } from "./markdown";
import { downloadDocx, downloadMarkdown } from "@/lib/export/download";
import { formatCost, formatTokens } from "@/lib/format";
import type { Attachment } from "@/lib/types";
import { cn } from "@/lib/utils";

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  attachments: Attachment[];
  model: string | null;
  input_tokens: number | null;
  output_tokens: number | null;
  cost_usd: number | null;
  status: "complete" | "stopped" | "error" | "streaming";
  error: string | null;
  /** id tạm phía client, chưa lưu DB */
  pending?: boolean;
}

function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <Button
      variant="ghost"
      size="icon-sm"
      title="Copy markdown"
      aria-label="Copy markdown"
      onClick={async () => {
        await navigator.clipboard.writeText(text);
        setCopied(true);
        setTimeout(() => setCopied(false), 1500);
      }}
    >
      {copied ? <Check /> : <Copy />}
    </Button>
  );
}

function AttachmentList({ attachments, align }: { attachments: Attachment[]; align: "start" | "end" }) {
  if (attachments.length === 0) return null;
  return (
    <div className={cn("flex flex-wrap gap-2", align === "end" ? "justify-end" : "justify-start")}>
      {attachments.map((a) =>
        a.kind === "image" ? (
          <a key={a.id} href={`/api/files/${a.id}`} target="_blank" rel="noopener noreferrer" title={a.name}>
            {/* eslint-disable-next-line @next/next/no-img-element -- signed URL động, không qua next/image */}
            <img
              src={`/api/files/${a.id}`}
              alt={a.name}
              className="size-24 rounded-lg border object-cover transition-opacity hover:opacity-90"
            />
          </a>
        ) : (
          <a
            key={a.id}
            href={`/api/files/${a.id}`}
            target="_blank"
            rel="noopener noreferrer"
            className="flex max-w-56 items-center gap-2 rounded-lg border bg-card px-2.5 py-2 text-xs hover:bg-muted"
          >
            <FileText className="size-4 shrink-0 text-primary" />
            <span className="truncate">{a.name}</span>
          </a>
        ),
      )}
    </div>
  );
}

export function MessageItem({
  message,
  isLast,
  busy,
  onRegenerate,
  onEdit,
}: {
  message: ChatMessage;
  isLast: boolean;
  busy: boolean;
  onRegenerate: (messageId: string, modelId?: string) => void;
  onEdit: (messageId: string, content: string) => void;
}) {
  const { models } = useApp();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(message.content);

  if (message.role === "user") {
    return (
      <div className="group flex flex-col items-end gap-2">
        <AttachmentList attachments={message.attachments} align="end" />
        {editing ? (
          <div className="w-full max-w-[85%] space-y-2 rounded-2xl border bg-card p-3">
            <textarea
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              rows={Math.min(12, Math.max(3, draft.split("\n").length))}
              className="w-full resize-y bg-transparent text-[15px] outline-none"
              autoFocus
            />
            <div className="flex justify-end gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setDraft(message.content);
                  setEditing(false);
                }}
              >
                Huỷ
              </Button>
              <Button
                size="sm"
                disabled={!draft.trim() || busy}
                onClick={() => {
                  setEditing(false);
                  onEdit(message.id, draft.trim());
                }}
              >
                Gửi lại
              </Button>
            </div>
          </div>
        ) : (
          message.content && (
            <div className="max-w-[85%] rounded-2xl rounded-br-md bg-muted px-4 py-2.5 text-[15px] whitespace-pre-wrap">
              {message.content}
            </div>
          )
        )}
        {!editing && (
          <div className="flex gap-0.5 opacity-100 transition-opacity md:opacity-0 md:group-hover:opacity-100">
            <CopyButton text={message.content} />
            <Button
              variant="ghost"
              size="icon-sm"
              title="Sửa tin nhắn"
              aria-label="Sửa tin nhắn"
              disabled={busy || message.pending}
              onClick={() => {
                setDraft(message.content);
                setEditing(true);
              }}
            >
              <Pencil />
            </Button>
          </div>
        )}
      </div>
    );
  }

  // ------------------------------------------------------------ Tin của AI
  const modelLabel = models.find((m) => m.id === message.model)?.label ?? message.model;
  const streaming = message.status === "streaming";

  return (
    <div className="group space-y-2">
      {message.content ? (
        <Markdown content={message.content} />
      ) : streaming ? (
        <div className="flex items-center gap-1.5 py-2" aria-label="Đang trả lời">
          <span className="size-2 animate-bounce rounded-full bg-primary [animation-delay:-0.3s]" />
          <span className="size-2 animate-bounce rounded-full bg-primary [animation-delay:-0.15s]" />
          <span className="size-2 animate-bounce rounded-full bg-primary" />
        </div>
      ) : null}

      {message.status === "stopped" && <p className="text-xs text-muted-foreground italic">Đã dừng theo yêu cầu.</p>}
      {message.error && (
        <div className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" />
          <span>{message.error}</span>
        </div>
      )}

      {!streaming && (
        <div
          className={cn(
            "flex flex-wrap items-center gap-0.5 transition-opacity",
            isLast ? "opacity-100" : "opacity-100 md:opacity-0 md:group-hover:opacity-100",
          )}
        >
          {message.content && <CopyButton text={message.content} />}

          {message.content && (
            <DropdownMenu>
              <DropdownMenuTrigger
                render={<Button variant="ghost" size="icon-sm" title="Tải xuống" aria-label="Tải xuống" />}
              >
                <Download />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start" className="w-44">
                <DropdownMenuItem onClick={() => downloadMarkdown(message.content)}>Tải file .md</DropdownMenuItem>
                <DropdownMenuItem
                  onClick={async () => {
                    try {
                      await downloadDocx(message.content);
                    } catch {
                      toast.error("Không tạo được file Word.");
                    }
                  }}
                >
                  Tải file .docx (Word)
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          )}

          {!message.pending && (
            <DropdownMenu>
              <DropdownMenuTrigger
                disabled={busy}
                render={
                  <Button variant="ghost" size="sm" className="h-7 gap-1 px-2 text-xs" title="Tạo lại câu trả lời" />
                }
              >
                <RefreshCw className="size-3.5" />
                <ChevronDown className="size-3" />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start" className="max-h-80 w-64">
                <DropdownMenuItem onClick={() => onRegenerate(message.id)}>
                  <RefreshCw />
                  Tạo lại (model đang chọn)
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuLabel>Tạo lại bằng model khác</DropdownMenuLabel>
                {models
                  .filter((m) => m.available)
                  .map((m) => (
                    <DropdownMenuItem key={m.id} onClick={() => onRegenerate(message.id, m.id)}>
                      {m.label}
                    </DropdownMenuItem>
                  ))}
              </DropdownMenuContent>
            </DropdownMenu>
          )}

          {message.model && (
            <span className="ml-2 text-xs text-muted-foreground">
              {modelLabel}
              {message.input_tokens !== null && (
                <>
                  {" · "}
                  <span title="Token vào / ra">
                    {formatTokens(message.input_tokens)} vào · {formatTokens(message.output_tokens)} ra
                  </span>
                  {" · "}
                  <span title="Chi phí ước tính (USD)">{formatCost(message.cost_usd)}</span>
                </>
              )}
            </span>
          )}
        </div>
      )}
    </div>
  );
}
