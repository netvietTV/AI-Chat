"use client";

import { useMemo, useState } from "react";
import { Check, ChevronDown, ImageIcon, Search } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useApp } from "@/components/layout/app-context";
import { estimateMessageVnd, formatVndEstimate, MODEL_FAMILIES, modelFamily, priceTier } from "@/lib/model-groups";
import type { PublicModel } from "@/lib/types";
import { cn } from "@/lib/utils";

const TIER_HINT = ["", "Rẻ", "Vừa", "Cao", "Đắt"];

function PriceTier({ model }: { model: PublicModel }) {
  const tier = priceTier(model);
  if (tier === 0) return null;
  return (
    <span className="shrink-0 font-mono text-[11px] tracking-tight" aria-label={`Mức giá: ${TIER_HINT[tier]}`}>
      <span className={tier >= 4 ? "text-primary" : tier === 3 ? "text-amber-600 dark:text-amber-400" : "text-foreground/70"}>
        {"$".repeat(tier)}
      </span>
      <span className="text-muted-foreground/30">{"$".repeat(4 - tier)}</span>
    </span>
  );
}

function tooltip(m: PublicModel) {
  const lines = [m.description?.trim()].filter(Boolean) as string[];
  if (priceTier(m) > 0) lines.push(`≈ ${formatVndEstimate(estimateMessageVnd(m))} / tin thông thường`);
  if (!m.vision) lines.push("Không nhận ảnh");
  if (!m.available && m.unavailableReason) lines.push(m.unavailableReason);
  return lines.join("\n");
}

export function ModelPicker({
  value,
  onChange,
  disabled,
}: {
  value: string;
  onChange: (id: string) => void;
  disabled?: boolean;
}) {
  const { models } = useApp();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const current = models.find((m) => m.id === value);

  const groups = useMemo(() => {
    const q = query.trim().toLowerCase();
    const filtered = q
      ? models.filter((m) => `${m.label} ${m.apiModelId} ${m.description ?? ""}`.toLowerCase().includes(q))
      : models;
    return MODEL_FAMILIES.map((family) => ({
      family,
      items: filtered.filter((m) => modelFamily(m) === family),
    })).filter((g) => g.items.length > 0);
  }, [models, query]);

  function pick(id: string) {
    onChange(id);
    setOpen(false);
    setQuery("");
  }

  const firstAvailable = groups.flatMap((g) => g.items).find((m) => m.available);

  return (
    <Popover
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (!o) setQuery("");
      }}
    >
      <PopoverTrigger
        disabled={disabled}
        className="flex h-8 max-w-56 items-center gap-1.5 rounded-lg px-2.5 text-sm font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:opacity-50"
      >
        <span className="truncate">{current?.label ?? "Chọn model"}</span>
        <ChevronDown className="size-3.5 shrink-0" />
      </PopoverTrigger>
      <PopoverContent align="start" side="top" className="w-80 gap-0 p-0">
        {models.length === 0 ? (
          <p className="px-3 py-4 text-sm text-muted-foreground">
            Chưa có model nào. Chủ tài khoản thêm model ở trang Quản trị.
          </p>
        ) : (
          <>
            <div className="flex items-center gap-2 border-b px-3">
              <Search className="size-4 shrink-0 text-muted-foreground" />
              <input
                autoFocus
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && firstAvailable) {
                    e.preventDefault();
                    pick(firstAvailable.id);
                  }
                }}
                placeholder="Tìm model…"
                className="h-10 w-full bg-transparent text-sm outline-none placeholder:text-muted-foreground"
              />
            </div>

            <div className="max-h-[min(60vh,420px)] overflow-y-auto p-1">
              {groups.length === 0 && (
                <p className="px-2 py-6 text-center text-sm text-muted-foreground">Không tìm thấy model.</p>
              )}
              {groups.map((g) => (
                <div key={g.family} className="pb-1">
                  <p className="px-2 pt-2 pb-1 text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">
                    {g.family}
                  </p>
                  {g.items.map((m) => {
                    const selected = m.id === value;
                    return (
                      <button
                        key={m.id}
                        type="button"
                        disabled={!m.available}
                        title={tooltip(m)}
                        onClick={() => pick(m.id)}
                        className={cn(
                          "flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm transition-colors",
                          "hover:bg-muted focus-visible:bg-muted focus-visible:outline-none",
                          selected && "bg-muted font-medium",
                          !m.available && "cursor-not-allowed opacity-50 hover:bg-transparent",
                        )}
                      >
                        <span className="min-w-0 flex-1 truncate">{m.label}</span>
                        {m.vision && <ImageIcon className="size-3.5 shrink-0 text-muted-foreground/70" aria-label="Nhận ảnh" />}
                        <PriceTier model={m} />
                        <Check className={cn("size-4 shrink-0 text-primary", !selected && "invisible")} />
                      </button>
                    );
                  })}
                </div>
              ))}
            </div>

            <div className="flex items-center justify-between gap-2 border-t px-3 py-2 text-[11px] text-muted-foreground">
              <span>
                <span className="font-mono">$</span> rẻ → <span className="font-mono text-primary">$$$$</span> đắt
              </span>
              <span className="flex items-center gap-1">
                <ImageIcon className="size-3" /> nhận ảnh · rê chuột xem chi tiết
              </span>
            </div>
          </>
        )}
      </PopoverContent>
    </Popover>
  );
}
