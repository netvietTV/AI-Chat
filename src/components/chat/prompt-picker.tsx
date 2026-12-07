"use client";

import { useMemo, useState } from "react";
import { ArrowLeft, BookText, Loader2, Search } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { listPrompts } from "@/app/actions/prompts";
import { extractVariables, fillVariables, humanizeVariable } from "@/lib/prompt-vars";
import type { Prompt } from "@/lib/types";

/** Nút mở thư viện prompt trong khung chat; chọn prompt có biến → hiện form điền biến */
export function PromptPicker({ onInsert, disabled }: { onInsert: (text: string) => void; disabled?: boolean }) {
  const [open, setOpen] = useState(false);
  const [prompts, setPrompts] = useState<Prompt[] | null>(null);
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<Prompt | null>(null);
  const [values, setValues] = useState<Record<string, string>>({});

  async function openDialog() {
    setOpen(true);
    setSelected(null);
    setQuery("");
    setPrompts((await listPrompts()) as Prompt[]);
  }

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!prompts) return [];
    if (!q) return prompts;
    return prompts.filter((p) =>
      [p.title, p.description, p.category, p.content].some((s) => s.toLowerCase().includes(q)),
    );
  }, [prompts, query]);

  const variables = selected ? extractVariables(selected.content) : [];

  function choose(p: Prompt) {
    const vars = extractVariables(p.content);
    if (vars.length === 0) {
      onInsert(p.content);
      setOpen(false);
      return;
    }
    setValues(Object.fromEntries(vars.map((v) => [v, ""])));
    setSelected(p);
  }

  return (
    <>
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        onClick={openDialog}
        disabled={disabled}
        aria-label="Thư viện prompt"
        title="Chèn prompt từ thư viện"
      >
        <BookText />
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[85dvh] overflow-y-auto sm:max-w-xl">
          {!selected ? (
            <>
              <DialogHeader>
                <DialogTitle>Thư viện prompt</DialogTitle>
                <DialogDescription>Chọn một prompt để chèn vào ô nhập.</DialogDescription>
              </DialogHeader>
              <div className="relative">
                <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
                <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Tìm prompt…" className="pl-8" />
              </div>
              <div className="space-y-1.5">
                {prompts === null && (
                  <div className="flex justify-center py-6">
                    <Loader2 className="animate-spin text-muted-foreground" />
                  </div>
                )}
                {prompts !== null && filtered.length === 0 && (
                  <p className="py-6 text-center text-sm text-muted-foreground">
                    Chưa có prompt nào. Tạo ở mục “Thư viện prompt”.
                  </p>
                )}
                {filtered.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => choose(p)}
                    className="w-full rounded-lg border p-3 text-left transition-colors hover:border-primary/40 hover:bg-muted/60"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium">{p.title}</span>
                      <span className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-[11px] text-muted-foreground">
                        {p.category}
                      </span>
                    </div>
                    {p.description && <p className="mt-0.5 text-xs text-muted-foreground">{p.description}</p>}
                  </button>
                ))}
              </div>
            </>
          ) : (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                onInsert(fillVariables(selected.content, values));
                setOpen(false);
              }}
              className="space-y-4"
            >
              <DialogHeader>
                <DialogTitle className="flex items-center gap-2">
                  <button type="button" onClick={() => setSelected(null)} aria-label="Quay lại">
                    <ArrowLeft className="size-4" />
                  </button>
                  {selected.title}
                </DialogTitle>
                <DialogDescription>Điền các biến bên dưới (bỏ trống thì giữ nguyên {"{{biến}}"}).</DialogDescription>
              </DialogHeader>
              {variables.map((v, i) => (
                <div key={v} className="space-y-1.5">
                  <Label htmlFor={`var-${v}`}>{humanizeVariable(v)}</Label>
                  <Textarea
                    id={`var-${v}`}
                    rows={1}
                    autoFocus={i === 0}
                    value={values[v] ?? ""}
                    onChange={(e) => setValues((s) => ({ ...s, [v]: e.target.value }))}
                    className="min-h-9"
                  />
                </div>
              ))}
              <div className="rounded-lg bg-muted/60 p-3 text-sm whitespace-pre-wrap text-muted-foreground">
                {fillVariables(selected.content, values)}
              </div>
              <div className="flex justify-end gap-2">
                <Button type="button" variant="outline" onClick={() => setOpen(false)}>
                  Huỷ
                </Button>
                <Button type="submit">Chèn vào ô nhập</Button>
              </div>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
