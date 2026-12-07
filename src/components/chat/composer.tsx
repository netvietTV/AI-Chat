"use client";

import { forwardRef, useImperativeHandle, useRef, useState } from "react";
import { toast } from "sonner";
import { ArrowUp, FileText, ImageIcon, Loader2, Paperclip, Square, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { createClient } from "@/lib/supabase/client";
import { useApp } from "@/components/layout/app-context";
import { ModelPicker } from "./model-picker";
import { PromptPicker } from "./prompt-picker";
import { formatBytes } from "@/lib/format";
import type { Attachment } from "@/lib/types";
import { cn } from "@/lib/utils";

const MAX_BYTES = 20 * 1024 * 1024;
const MAX_FILES = 10;
const ACCEPT = ".png,.jpg,.jpeg,.webp,.gif,.pdf,.docx,.txt,.md,.csv";

interface PendingFile {
  key: string;
  name: string;
  size: number;
  status: "uploading" | "ready";
  attachment?: Attachment;
}

export interface ComposerHandle {
  setText: (text: string) => void;
  focus: () => void;
}

interface Props {
  model: string;
  onModelChange: (id: string) => void;
  onSend: (content: string, attachments: Attachment[]) => void;
  onStop: () => void;
  streaming: boolean;
}

export const Composer = forwardRef<ComposerHandle, Props>(function Composer(
  { model, onModelChange, onSend, onStop, streaming },
  ref,
) {
  const { user, models } = useApp();
  const [text, setText] = useState("");
  const [files, setFiles] = useState<PendingFile[]>([]);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const currentModel = models.find((m) => m.id === model);
  const uploading = files.some((f) => f.status === "uploading");
  const hasImages = files.some((f) => f.attachment?.kind === "image");
  const visionWarning = hasImages && currentModel && !currentModel.vision;
  const canSend =
    !streaming && !uploading && !visionWarning && Boolean(currentModel?.available) && (text.trim().length > 0 || files.length > 0);

  function resize() {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 280)}px`;
  }

  useImperativeHandle(ref, () => ({
    setText(value: string) {
      setText(value);
      requestAnimationFrame(() => {
        resize();
        textareaRef.current?.focus();
      });
    },
    focus() {
      textareaRef.current?.focus();
    },
  }));

  async function uploadOne(file: File) {
    const key = crypto.randomUUID();
    if (file.size > MAX_BYTES) {
      toast.error(`"${file.name}" vượt quá 20MB.`);
      return;
    }
    setFiles((f) => [...f, { key, name: file.name, size: file.size, status: "uploading" }]);

    const supabase = createClient();
    const safeName = file.name.replace(/[^\w.\-]+/g, "_").slice(-100);
    const path = `${user.id}/${key}-${safeName}`;
    const mime = file.type || (file.name.toLowerCase().endsWith(".md") ? "text/markdown" : "");

    const { error: upErr } = await supabase.storage
      .from("attachments")
      .upload(path, file, { contentType: mime || undefined, upsert: false });
    if (upErr) {
      setFiles((f) => f.filter((x) => x.key !== key));
      const msg = upErr.message.toLowerCase();
      toast.error(
        msg.includes("mime") || msg.includes("type")
          ? `Định dạng của "${file.name}" chưa được hỗ trợ.`
          : `Không tải lên được "${file.name}".`,
      );
      return;
    }

    const res = await fetch("/api/files/process", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ path, name: file.name, mime, size: file.size }),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      setFiles((f) => f.filter((x) => x.key !== key));
      toast.error(json.error ?? `Không xử lý được "${file.name}".`);
      return;
    }
    if (json.truncated) {
      toast.warning(`"${file.name}" quá dài — chỉ dùng khoảng ${Math.round(json.chars / 1000)}K ký tự đầu.`);
    }
    setFiles((f) => f.map((x) => (x.key === key ? { ...x, status: "ready", attachment: json.file as Attachment } : x)));
  }

  function onPickFiles(list: FileList | null) {
    if (!list) return;
    const room = MAX_FILES - files.length;
    const picked = Array.from(list).slice(0, Math.max(0, room));
    if (list.length > room) toast.warning(`Tối đa ${MAX_FILES} tệp mỗi tin nhắn.`);
    picked.forEach((f) => void uploadOne(f));
    if (fileInputRef.current) fileInputRef.current.value = "";
  }

  function submit() {
    if (!canSend) return;
    const attachments = files.map((f) => f.attachment).filter((a): a is Attachment => Boolean(a));
    onSend(text.trim(), attachments);
    setText("");
    setFiles([]);
    requestAnimationFrame(resize);
  }

  return (
    <div
      className="rounded-2xl border bg-card shadow-sm transition-shadow focus-within:shadow-md focus-within:ring-1 focus-within:ring-primary/20"
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        onPickFiles(e.dataTransfer.files);
      }}
    >
      {files.length > 0 && (
        <div className="flex flex-wrap gap-2 px-3 pt-3">
          {files.map((f) => {
            const isImage = f.attachment?.kind === "image" || /\.(png|jpe?g|webp|gif)$/i.test(f.name);
            return (
              <div key={f.key} className="flex max-w-60 items-center gap-2 rounded-lg border bg-muted/50 py-1.5 pr-1.5 pl-2 text-xs">
                {f.status === "uploading" ? (
                  <Loader2 className="size-4 shrink-0 animate-spin text-muted-foreground" />
                ) : isImage ? (
                  <ImageIcon className="size-4 shrink-0 text-brand-accent" />
                ) : (
                  <FileText className="size-4 shrink-0 text-primary" />
                )}
                <div className="min-w-0">
                  <p className="truncate font-medium">{f.name}</p>
                  <p className="text-muted-foreground">{f.status === "uploading" ? "Đang xử lý…" : formatBytes(f.size)}</p>
                </div>
                <button
                  type="button"
                  onClick={() => setFiles((all) => all.filter((x) => x.key !== f.key))}
                  className="rounded p-0.5 text-muted-foreground hover:bg-background hover:text-foreground"
                  aria-label={`Bỏ ${f.name}`}
                >
                  <X className="size-3.5" />
                </button>
              </div>
            );
          })}
        </div>
      )}

      <textarea
        ref={textareaRef}
        value={text}
        rows={1}
        onChange={(e) => {
          setText(e.target.value);
          resize();
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
            e.preventDefault();
            submit();
          }
        }}
        onPaste={(e) => {
          if (e.clipboardData.files.length > 0) {
            e.preventDefault();
            onPickFiles(e.clipboardData.files);
          }
        }}
        placeholder="Nhập tin nhắn… (Enter để gửi, Shift+Enter xuống dòng)"
        className="block max-h-72 min-h-14 w-full resize-none bg-transparent px-4 pt-3.5 pb-2 text-[15px] outline-none placeholder:text-muted-foreground"
      />

      {visionWarning && (
        <p className="px-4 pb-1 text-xs text-destructive">
          {currentModel?.label} không hỗ trợ đọc ảnh — hãy đổi sang model có biểu tượng ảnh hoặc bỏ ảnh đi.
        </p>
      )}

      <div className="flex items-center gap-1 px-2 pb-2">
        <input
          ref={fileInputRef}
          type="file"
          multiple
          accept={ACCEPT}
          className="hidden"
          onChange={(e) => onPickFiles(e.target.files)}
        />
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          onClick={() => fileInputRef.current?.click()}
          disabled={streaming}
          aria-label="Đính kèm tệp"
          title="Đính kèm ảnh, PDF, DOCX, TXT"
        >
          <Paperclip />
        </Button>
        <PromptPicker
          disabled={streaming}
          onInsert={(p) => {
            setText((t) => (t.trim() ? `${t}\n\n${p}` : p));
            requestAnimationFrame(() => {
              resize();
              textareaRef.current?.focus();
            });
          }}
        />
        <ModelPicker value={model} onChange={onModelChange} disabled={streaming} />
        <div className="flex-1" />
        {streaming ? (
          <Button type="button" size="icon" onClick={onStop} className="rounded-full" aria-label="Dừng" title="Dừng">
            <Square className="size-3.5 fill-current" />
          </Button>
        ) : (
          <Button
            type="button"
            size="icon"
            onClick={submit}
            disabled={!canSend}
            className={cn("rounded-full", !canSend && "opacity-40")}
            aria-label="Gửi"
            title="Gửi"
          >
            <ArrowUp />
          </Button>
        )}
      </div>
    </div>
  );
});
