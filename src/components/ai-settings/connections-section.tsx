"use client";

import { useState } from "react";
import { Globe, Pencil, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { deleteConnection, saveConnection, type AiScope, type ConnectionInput } from "@/app/actions/ai-config";
import { CONNECTION_KIND_LABELS, CONNECTION_KINDS, type ConnectionKind } from "@/models.config";
import { dateFmt, Field, selectClass, Toggle, useAction, type ConnectionRow } from "./shared";

const EMPTY: ConnectionInput = {
  name: "",
  kind: "openai_compatible",
  baseUrl: "",
  apiKey: "",
  supportsStreaming: false,
  imageFormat: "openai",
};

export function ConnectionsSection({
  scope,
  connections,
  encryptionReady,
  title,
  description,
}: {
  scope: AiScope;
  connections: ConnectionRow[];
  encryptionReady: boolean;
  title: string;
  description: React.ReactNode;
}) {
  const { pending, act } = useAction();
  const [editing, setEditing] = useState<{ id: string | null; value: ConnectionInput } | null>(null);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-heading text-lg font-semibold">{title}</h2>
          <p className="text-sm text-muted-foreground">{description}</p>
        </div>
        <Button variant="outline" disabled={!encryptionReady} onClick={() => setEditing({ id: null, value: { ...EMPTY } })}>
          <Plus />
          Thêm nhà cung cấp
        </Button>
      </div>

      {!encryptionReady && (
        <p className="rounded-xl border border-brand-secondary/40 bg-brand-secondary/10 p-4 text-sm">
          Server chưa có biến <code>APP_ENCRYPTION_KEY</code> nên chưa lưu key được. Báo Chủ tài khoản.
        </p>
      )}

      {connections.length === 0 ? (
        <p className="rounded-2xl border border-dashed p-6 text-center text-sm text-muted-foreground">
          Chưa có nhà cung cấp nào.
        </p>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {connections.map((c) => (
            <div key={c.id} className="space-y-2 rounded-2xl border bg-card p-4">
              <div className="flex items-start justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2">
                  <Globe className="size-4 shrink-0 text-muted-foreground" />
                  <h3 className="truncate font-semibold">{c.name}</h3>
                </div>
                <div className="flex shrink-0">
                  <Button
                    size="icon-sm"
                    variant="ghost"
                    aria-label={`Sửa ${c.name}`}
                    title="Sửa"
                    onClick={() =>
                      setEditing({
                        id: c.id,
                        value: {
                          name: c.name,
                          kind: c.kind,
                          baseUrl: c.baseUrl ?? "",
                          apiKey: "",
                          supportsStreaming: c.supportsStreaming,
                          imageFormat: c.imageFormat,
                        },
                      })
                    }
                  >
                    <Pencil />
                  </Button>
                  <Button
                    size="icon-sm"
                    variant="ghost"
                    disabled={pending}
                    aria-label={`Xoá ${c.name}`}
                    title="Xoá"
                    onClick={() => {
                      if (confirm(`Xoá nhà cung cấp “${c.name}”? Mọi model dùng nhà cung cấp này cũng bị xoá.`)) {
                        act(() => deleteConnection(c.id, scope), "Đã xoá nhà cung cấp.");
                      }
                    }}
                  >
                    <Trash2 />
                  </Button>
                </div>
              </div>
              <p className="text-xs text-muted-foreground">{CONNECTION_KIND_LABELS[c.kind]}</p>
              {c.baseUrl && (
                <p className="truncate font-mono text-xs text-muted-foreground" title={c.baseUrl}>
                  {c.baseUrl}
                </p>
              )}
              <p className="text-xs">
                <span className="text-emerald-700 dark:text-emerald-400">Key ••••{c.hint}</span>
                <span className="text-muted-foreground">
                  {c.kind === "openai_compatible" && (
                    <>
                      {" "}
                      · {c.supportsStreaming ? "Có streaming" : "Không streaming"} · Ảnh kiểu{" "}
                      {c.imageFormat === "anthropic" ? "Anthropic" : "OpenAI"}
                    </>
                  )}{" "}
                  · {dateFmt.format(new Date(c.updatedAt))}
                </span>
              </p>
            </div>
          ))}
        </div>
      )}

      {editing && (
        <ConnectionDialog
          key={editing.id ?? "new"}
          scope={scope}
          id={editing.id}
          initial={editing.value}
          onClose={() => setEditing(null)}
        />
      )}
    </div>
  );
}

function ConnectionDialog({
  scope,
  id,
  initial,
  onClose,
}: {
  scope: AiScope;
  id: string | null;
  initial: ConnectionInput;
  onClose: () => void;
}) {
  const { pending, act } = useAction();
  const [f, setF] = useState(initial);
  const set = <K extends keyof ConnectionInput>(k: K, v: ConnectionInput[K]) => setF((prev) => ({ ...prev, [k]: v }));
  const thirdParty = f.kind === "openai_compatible";

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{id ? "Sửa nhà cung cấp" : "Thêm nhà cung cấp"}</DialogTitle>
          <DialogDescription>Key được mã hoá trước khi lưu, sau khi lưu chỉ hiện 4 ký tự cuối.</DialogDescription>
        </DialogHeader>
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            act(() => saveConnection({ ...f, id }, scope), "Đã lưu nhà cung cấp.", onClose);
          }}
        >
          <Field label="Loại">
            <select
              value={f.kind}
              disabled={id !== null}
              onChange={(e) => set("kind", e.target.value as ConnectionKind)}
              className={selectClass}
            >
              {CONNECTION_KINDS.map((k) => (
                <option key={k} value={k}>
                  {CONNECTION_KIND_LABELS[k]}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Tên (hiện trong menu chọn model)">
            <Input
              value={f.name}
              onChange={(e) => set("name", e.target.value)}
              placeholder={thirdParty ? "VD: Nexrall" : "VD: Claude của tôi"}
              required
              maxLength={60}
            />
          </Field>
          {thirdParty && (
            <Field label="Base URL (phần trước /chat/completions)">
              <Input
                value={f.baseUrl ?? ""}
                onChange={(e) => set("baseUrl", e.target.value)}
                placeholder="VD: https://api.nexrall.com/api/v1"
                required
                className="font-mono"
              />
            </Field>
          )}
          <Field label={id ? "API key mới (để trống = giữ key cũ)" : "API key"}>
            <Input
              type="password"
              autoComplete="off"
              value={f.apiKey ?? ""}
              onChange={(e) => set("apiKey", e.target.value)}
              required={!id}
            />
          </Field>
          {thirdParty && (
            <>
              <Toggle
                checked={f.supportsStreaming ?? false}
                onChange={(v) => set("supportsStreaming", v)}
                label="Hỗ trợ streaming (chữ chạy dần) — Nexrall: tắt"
              />
              <Field label="Kiểu gửi ảnh">
                <select
                  value={f.imageFormat ?? "openai"}
                  onChange={(e) => set("imageFormat", e.target.value as "openai" | "anthropic")}
                  className={selectClass}
                >
                  <option value="openai">Kiểu OpenAI (image_url) — chuẩn phổ biến</option>
                  <option value="anthropic">Kiểu Anthropic (image + source) — Nexrall dùng kiểu này</option>
                </select>
              </Field>
            </>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Huỷ
            </Button>
            <Button type="submit" disabled={pending}>
              Lưu
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
