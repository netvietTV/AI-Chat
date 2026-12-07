"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Copy, Pencil, Plus, Search, Trash2, Users } from "lucide-react";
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
import { PageHeader } from "@/components/page-header";
import { deletePrompt, savePrompt } from "@/app/actions/prompts";
import { extractVariables } from "@/lib/prompt-vars";
import type { Prompt } from "@/lib/types";

export function PromptsClient({ prompts, userId, isAdmin }: { prompts: Prompt[]; userId: string; isAdmin: boolean }) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<string | null>(null);
  const [editing, setEditing] = useState<Partial<Prompt> | null>(null);
  const [deleting, setDeleting] = useState<Prompt | null>(null);
  const [pending, startTransition] = useTransition();

  const categories = useMemo(() => [...new Set(prompts.map((p) => p.category))].sort(), [prompts]);
  const filtered = prompts.filter((p) => {
    if (category && p.category !== category) return false;
    const q = query.trim().toLowerCase();
    return !q || [p.title, p.description, p.content].some((s) => s.toLowerCase().includes(q));
  });
  const canEdit = (p: Prompt) => p.owner_id === userId || (isAdmin && p.is_shared);

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-5xl space-y-6 px-4 py-8 sm:px-6">
        <PageHeader
          title="Thư viện prompt"
          description="Lưu các prompt hay dùng. Dùng {{ten_bien}} để tạo chỗ trống — khi chèn vào chat sẽ hiện form điền."
          action={
            <Button onClick={() => setEditing({ category: "Chung", is_shared: false })}>
              <Plus />
              Thêm prompt
            </Button>
          }
        />

        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <div className="relative max-w-sm flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Tìm prompt…" className="pl-8" />
          </div>
          <div className="flex flex-wrap gap-1.5">
            {[null, ...categories].map((c) => (
              <button
                key={c ?? "__all"}
                type="button"
                onClick={() => setCategory(c)}
                className={`rounded-full border px-3 py-1 text-xs transition-colors ${
                  category === c ? "border-primary bg-primary text-primary-foreground" : "hover:bg-muted"
                }`}
              >
                {c ?? "Tất cả"}
              </button>
            ))}
          </div>
        </div>

        {filtered.length === 0 ? (
          <p className="rounded-xl border border-dashed p-10 text-center text-sm text-muted-foreground">
            {prompts.length === 0 ? "Chưa có prompt nào — bấm “Thêm prompt” để bắt đầu." : "Không có prompt phù hợp."}
          </p>
        ) : (
          <div className="grid gap-4 md:grid-cols-2">
            {filtered.map((p) => {
              const vars = extractVariables(p.content);
              return (
                <div key={p.id} className="flex flex-col rounded-2xl border bg-card p-5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <h3 className="font-semibold">{p.title}</h3>
                      {p.description && <p className="mt-0.5 text-sm text-muted-foreground">{p.description}</p>}
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      {p.is_shared && (
                        <span className="flex items-center gap-1 rounded-full bg-brand-secondary/15 px-2 py-0.5 text-[11px] font-medium text-amber-700 dark:text-brand-secondary">
                          <Users className="size-3" />
                          Team
                        </span>
                      )}
                      <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] text-muted-foreground">{p.category}</span>
                    </div>
                  </div>
                  <p className="mt-3 line-clamp-4 flex-1 rounded-lg bg-muted/60 p-3 font-mono text-xs whitespace-pre-wrap text-muted-foreground">
                    {p.content}
                  </p>
                  {vars.length > 0 && (
                    <div className="mt-3 flex flex-wrap gap-1">
                      {vars.map((v) => (
                        <code key={v} className="rounded bg-brand-accent/10 px-1.5 py-0.5 text-[11px] text-brand-accent">
                          {`{{${v}}}`}
                        </code>
                      ))}
                    </div>
                  )}
                  <div className="mt-4 flex items-center gap-1">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={async () => {
                        await navigator.clipboard.writeText(p.content);
                        toast.success("Đã copy prompt.");
                      }}
                    >
                      <Copy />
                      Copy
                    </Button>
                    <div className="flex-1" />
                    {canEdit(p) && (
                      <>
                        <Button size="icon-sm" variant="ghost" onClick={() => setEditing(p)} aria-label="Sửa" title="Sửa">
                          <Pencil />
                        </Button>
                        <Button size="icon-sm" variant="ghost" onClick={() => setDeleting(p)} aria-label="Xoá" title="Xoá">
                          <Trash2 />
                        </Button>
                      </>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {editing && (
        <PromptEditor
          initial={editing}
          isAdmin={isAdmin}
          categories={categories}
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
            <DialogTitle>Xoá prompt “{deleting?.title}”?</DialogTitle>
            <DialogDescription>Thao tác này không hoàn tác được.</DialogDescription>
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
                  const r = await deletePrompt(deleting.id);
                  if (!r.ok) return void toast.error(r.error);
                  toast.success("Đã xoá prompt.");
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

function PromptEditor({
  initial,
  isAdmin,
  categories,
  onClose,
  onSaved,
}: {
  initial: Partial<Prompt>;
  isAdmin: boolean;
  categories: string[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const [form, setForm] = useState({
    title: initial.title ?? "",
    description: initial.description ?? "",
    category: initial.category ?? "Chung",
    content: initial.content ?? "",
    is_shared: initial.is_shared ?? false,
  });
  const [pending, startTransition] = useTransition();
  const set = <K extends keyof typeof form>(k: K, v: (typeof form)[K]) => setForm((f) => ({ ...f, [k]: v }));
  const vars = extractVariables(form.content);

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{initial.id ? "Sửa prompt" : "Thêm prompt"}</DialogTitle>
          <DialogDescription>
            Ví dụ: “Viết kịch bản TikTok {"{{thoi_luong}}"} giây cho {"{{san_pham}}"}”.
          </DialogDescription>
        </DialogHeader>
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            startTransition(async () => {
              const r = await savePrompt({ id: initial.id ?? null, ...form });
              if (!r.ok) return void toast.error(r.error);
              toast.success("Đã lưu prompt.");
              onSaved();
            });
          }}
        >
          <div className="grid gap-4 sm:grid-cols-[1fr_12rem]">
            <div className="space-y-1.5">
              <Label htmlFor="p-title">Tiêu đề *</Label>
              <Input id="p-title" value={form.title} onChange={(e) => set("title", e.target.value)} maxLength={200} required />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="p-cat">Danh mục</Label>
              <Input
                id="p-cat"
                list="prompt-categories"
                value={form.category}
                onChange={(e) => set("category", e.target.value)}
                maxLength={50}
              />
              <datalist id="prompt-categories">
                {categories.map((c) => (
                  <option key={c} value={c} />
                ))}
              </datalist>
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="p-desc">Mô tả</Label>
            <Input id="p-desc" value={form.description} onChange={(e) => set("description", e.target.value)} maxLength={500} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="p-content">Nội dung *</Label>
            <Textarea
              id="p-content"
              rows={9}
              value={form.content}
              onChange={(e) => set("content", e.target.value)}
              maxLength={30000}
              required
            />
            <p className="text-xs text-muted-foreground">
              {vars.length > 0 ? `Biến phát hiện: ${vars.map((v) => `{{${v}}}`).join(", ")}` : "Chưa có biến nào."}
            </p>
          </div>
          {isAdmin && (
            <label className="flex items-center justify-between gap-4 rounded-lg border p-3">
              <div>
                <p className="text-sm font-medium">Chia sẻ cho cả team</p>
                <p className="text-xs text-muted-foreground">Mọi thành viên đều thấy prompt này.</p>
              </div>
              <Switch checked={form.is_shared} onCheckedChange={(v) => set("is_shared", v)} />
            </label>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Huỷ
            </Button>
            <Button type="submit" disabled={pending || !form.title.trim() || !form.content.trim()}>
              Lưu
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
