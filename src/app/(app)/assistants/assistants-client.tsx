"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { MessageSquarePlus, Pencil, Plus, Trash2, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useApp } from "@/components/layout/app-context";
import { PageHeader } from "@/components/page-header";
import { deleteAssistant, saveAssistant } from "@/app/actions/assistants";
import type { Assistant } from "@/lib/types";

const EMPTY: Omit<Assistant, "id" | "owner_id" | "created_at" | "updated_at"> = {
  name: "",
  description: "",
  icon: "🤖",
  system_prompt: "",
  default_model: null,
  temperature: 0.7,
  suggestions: [],
  is_shared: false,
};

export function AssistantsClient({
  assistants,
  userId,
  isAdmin,
}: {
  assistants: Assistant[];
  userId: string;
  isAdmin: boolean;
}) {
  const [editing, setEditing] = useState<Partial<Assistant> | null>(null);
  const [deleting, setDeleting] = useState<Assistant | null>(null);
  const [pending, startTransition] = useTransition();
  const router = useRouter();

  const canEdit = (a: Assistant) => a.owner_id === userId || (isAdmin && a.is_shared);
  const shared = assistants.filter((a) => a.is_shared);
  const mine = assistants.filter((a) => !a.is_shared);

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-5xl space-y-10 px-4 py-8 sm:px-6">
        <PageHeader
          title="Trợ lý"
          description="Trợ lý là AI đã được cài sẵn vai trò và cách làm việc. Chọn một trợ lý để bắt đầu chat."
          action={
            <Button onClick={() => setEditing({ ...EMPTY })}>
              <Plus />
              Tạo trợ lý
            </Button>
          }
        />

        <Section title="Trợ lý của team" icon={<Users className="size-4" />} empty="Chưa có trợ lý chia sẻ nào.">
          {shared.map((a) => (
            <AssistantCard
              key={a.id}
              a={a}
              canEdit={canEdit(a)}
              onEdit={() => setEditing(a)}
              onDelete={() => setDeleting(a)}
            />
          ))}
        </Section>

        <Section title="Trợ lý của tôi" empty="Bạn chưa tạo trợ lý riêng nào.">
          {mine.map((a) => (
            <AssistantCard
              key={a.id}
              a={a}
              canEdit={canEdit(a)}
              onEdit={() => setEditing(a)}
              onDelete={() => setDeleting(a)}
            />
          ))}
        </Section>
      </div>

      {editing && (
        <AssistantEditor
          initial={editing}
          isAdmin={isAdmin}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            router.refresh();
          }}
        />
      )}

      <Dialog open={deleting !== null} onOpenChange={(o) => !o && setDeleting(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Xoá trợ lý “{deleting?.name}”?</DialogTitle>
            <DialogDescription>Các cuộc trò chuyện cũ vẫn được giữ lại nhưng không còn gắn với trợ lý này.</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleting(null)}>
              Huỷ
            </Button>
            <Button
              variant="destructive"
              disabled={pending}
              onClick={() =>
                startTransition(async () => {
                  if (!deleting) return;
                  const r = await deleteAssistant(deleting.id);
                  if (!r.ok) return void toast.error(r.error);
                  toast.success("Đã xoá trợ lý.");
                  setDeleting(null);
                  router.refresh();
                })
              }
            >
              Xoá
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function Section({
  title,
  icon,
  empty,
  children,
}: {
  title: string;
  icon?: React.ReactNode;
  empty: string;
  children: React.ReactNode[];
}) {
  return (
    <section className="space-y-4">
      <h2 className="flex items-center gap-2 text-sm font-semibold tracking-wide text-muted-foreground uppercase">
        {icon}
        {title}
      </h2>
      {children.length === 0 ? (
        <p className="rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">{empty}</p>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{children}</div>
      )}
    </section>
  );
}

function AssistantCard({
  a,
  canEdit,
  onEdit,
  onDelete,
}: {
  a: Assistant;
  canEdit: boolean;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const { models } = useApp();
  const modelLabel = models.find((m) => m.id === a.default_model)?.label;
  return (
    <div className="flex flex-col rounded-2xl border bg-card p-5 transition-shadow hover:shadow-md">
      <div className="flex items-start gap-3">
        <div className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-muted text-2xl">{a.icon}</div>
        <div className="min-w-0">
          <h3 className="font-semibold leading-snug">{a.name}</h3>
          {modelLabel && <p className="mt-0.5 text-xs text-muted-foreground">{modelLabel}</p>}
        </div>
      </div>
      <p className="mt-3 line-clamp-3 flex-1 text-sm text-muted-foreground">{a.description || "Không có mô tả."}</p>
      <div className="mt-4 flex items-center gap-1">
        <Button size="sm" className="flex-1" nativeButton={false} render={<Link href={`/?assistant=${a.id}`} />}>
          <MessageSquarePlus />
          Bắt đầu chat
        </Button>
        {canEdit && (
          <>
            <Button size="icon-sm" variant="ghost" onClick={onEdit} aria-label="Sửa" title="Sửa">
              <Pencil />
            </Button>
            <Button size="icon-sm" variant="ghost" onClick={onDelete} aria-label="Xoá" title="Xoá">
              <Trash2 />
            </Button>
          </>
        )}
      </div>
    </div>
  );
}

function AssistantEditor({
  initial,
  isAdmin,
  onClose,
  onSaved,
}: {
  initial: Partial<Assistant>;
  isAdmin: boolean;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { models } = useApp();
  const [form, setForm] = useState({
    name: initial.name ?? "",
    description: initial.description ?? "",
    icon: initial.icon ?? "🤖",
    system_prompt: initial.system_prompt ?? "",
    default_model: initial.default_model ?? "",
    temperature: initial.temperature ?? 0.7,
    suggestions: (initial.suggestions ?? []).join("\n"),
    is_shared: initial.is_shared ?? false,
  });
  const [pending, startTransition] = useTransition();
  const set = <K extends keyof typeof form>(k: K, v: (typeof form)[K]) => setForm((f) => ({ ...f, [k]: v }));

  const selectedModel = models.find((m) => m.id === form.default_model);
  const temperatureIgnored = selectedModel ? !selectedModel.supportsTemperature : false;

  function submit(e: React.FormEvent) {
    e.preventDefault();
    startTransition(async () => {
      const r = await saveAssistant({
        id: initial.id ?? null,
        name: form.name,
        description: form.description,
        icon: form.icon,
        system_prompt: form.system_prompt,
        default_model: form.default_model || null,
        temperature: Number(form.temperature),
        suggestions: form.suggestions
          .split("\n")
          .map((s) => s.trim())
          .filter(Boolean)
          .slice(0, 8),
        is_shared: form.is_shared,
      });
      if (!r.ok) return void toast.error(r.error);
      toast.success("Đã lưu trợ lý.");
      onSaved();
    });
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{initial.id ? "Sửa trợ lý" : "Tạo trợ lý mới"}</DialogTitle>
          <DialogDescription>System prompt là “bản mô tả công việc” — càng cụ thể, AI trả lời càng đúng ý.</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-4">
          <div className="grid grid-cols-[5rem_1fr] gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="a-icon">Icon</Label>
              <Input
                id="a-icon"
                value={form.icon}
                onChange={(e) => set("icon", e.target.value)}
                maxLength={16}
                className="text-center text-xl"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="a-name">Tên trợ lý *</Label>
              <Input id="a-name" value={form.name} onChange={(e) => set("name", e.target.value)} maxLength={100} required />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="a-desc">Mô tả ngắn</Label>
            <Input id="a-desc" value={form.description} onChange={(e) => set("description", e.target.value)} maxLength={500} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="a-sys">System prompt</Label>
            <Textarea
              id="a-sys"
              rows={10}
              value={form.system_prompt}
              onChange={(e) => set("system_prompt", e.target.value)}
              maxLength={30000}
              placeholder="Bạn là… Nhiệm vụ của bạn là… Định dạng đầu ra…"
              className="font-mono text-xs"
            />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="a-model">Model mặc định</Label>
              <select
                id="a-model"
                value={form.default_model}
                onChange={(e) => set("default_model", e.target.value)}
                className="h-9 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm dark:bg-input/30"
              >
                <option value="">Theo mặc định của app</option>
                {models.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.label}
                    {m.available ? "" : " (chưa cấu hình)"}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="a-temp">
                Temperature: <span className="font-mono">{Number(form.temperature).toFixed(1)}</span>
              </Label>
              <input
                id="a-temp"
                type="range"
                min={0}
                max={2}
                step={0.1}
                value={form.temperature}
                onChange={(e) => set("temperature", Number(e.target.value))}
                className="w-full accent-primary"
              />
              <p className="text-xs text-muted-foreground">
                {temperatureIgnored
                  ? "Model này không dùng temperature (sẽ được bỏ qua)."
                  : "Thấp = ổn định, cao = sáng tạo. Claude 5.x bỏ qua thông số này."}
              </p>
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="a-sug">Câu gợi ý (mỗi dòng 1 câu, tối đa 8)</Label>
            <Textarea
              id="a-sug"
              rows={3}
              value={form.suggestions}
              onChange={(e) => set("suggestions", e.target.value)}
            />
          </div>
          {isAdmin && (
            <label className="flex items-center justify-between gap-4 rounded-lg border p-3">
              <div>
                <p className="text-sm font-medium">Chia sẻ cho cả team</p>
                <p className="text-xs text-muted-foreground">Mọi thành viên đều thấy và dùng được trợ lý này.</p>
              </div>
              <Switch checked={form.is_shared} onCheckedChange={(v) => set("is_shared", v)} />
            </label>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Huỷ
            </Button>
            <Button type="submit" disabled={pending || !form.name.trim()}>
              Lưu
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
