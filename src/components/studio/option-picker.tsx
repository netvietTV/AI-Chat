"use client";

import { useMemo, useState } from "react";
import { Check, ChevronDown, Search } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";

export interface PickerOption {
  value: string;
  label: string;
  /** Dòng phụ dưới tên (VD hãng) */
  hint?: string;
  /** Nhãn nhỏ cạnh tên (VD "Best value") */
  badge?: string;
  /** Thông tin bên phải (VD giá) */
  meta?: string;
}

/**
 * Ô chọn dạng popover — cùng phong cách menu chọn model ở khung chat
 * (thay cho <select> mặc định của trình duyệt). Có ô tìm khi danh sách dài.
 */
export function OptionPicker({
  value,
  options,
  onChange,
  placeholder = "Chọn…",
  searchPlaceholder = "Tìm…",
  ariaLabel,
}: {
  value: string;
  options: PickerOption[];
  onChange: (value: string) => void;
  placeholder?: string;
  searchPlaceholder?: string;
  ariaLabel?: string;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const current = options.find((o) => o.value === value);
  const searchable = options.length > 8;

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options;
    return options.filter((o) => `${o.label} ${o.hint ?? ""} ${o.badge ?? ""}`.toLowerCase().includes(q));
  }, [options, query]);

  function pick(v: string) {
    onChange(v);
    setOpen(false);
    setQuery("");
  }

  return (
    <Popover
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (!o) setQuery("");
      }}
    >
      <PopoverTrigger
        aria-label={ariaLabel}
        className={cn(
          "flex h-11 w-full items-center gap-2 rounded-lg border border-input bg-transparent px-3 text-left text-sm transition-colors",
          "hover:bg-muted/60 focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none",
          "data-[popup-open]:border-ring dark:bg-input/30",
        )}
      >
        <span className="min-w-0 flex-1">
          {current ? (
            <span className="flex items-baseline gap-1.5">
              <span className="truncate font-medium">{current.label}</span>
              {current.hint && <span className="shrink-0 text-xs text-muted-foreground">{current.hint}</span>}
            </span>
          ) : (
            <span className="text-muted-foreground">{placeholder}</span>
          )}
        </span>
        {current?.meta && <span className="shrink-0 text-xs text-muted-foreground">{current.meta}</span>}
        <ChevronDown
          className={cn("size-4 shrink-0 text-muted-foreground transition-transform", open && "rotate-180")}
        />
      </PopoverTrigger>
      <PopoverContent align="start" className="w-(--anchor-width) min-w-64 gap-0 p-0">
        {searchable && (
          <div className="flex items-center gap-2 border-b px-3">
            <Search className="size-4 shrink-0 text-muted-foreground" />
            <input
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && filtered[0]) {
                  e.preventDefault();
                  pick(filtered[0].value);
                }
              }}
              placeholder={searchPlaceholder}
              className="h-10 w-full bg-transparent text-sm outline-none placeholder:text-muted-foreground"
            />
          </div>
        )}
        <div className="max-h-[min(50vh,360px)] overflow-y-auto p-1">
          {filtered.length === 0 && <p className="px-2 py-6 text-center text-sm text-muted-foreground">Không tìm thấy.</p>}
          {filtered.map((o) => {
            const selected = o.value === value;
            return (
              <button
                key={o.value}
                type="button"
                onClick={() => pick(o.value)}
                className={cn(
                  "flex w-full items-center gap-2 rounded-md px-2 py-2 text-left text-sm transition-colors",
                  "hover:bg-muted focus-visible:bg-muted focus-visible:outline-none",
                  selected && "bg-muted",
                )}
              >
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-1.5">
                    <span className={cn("truncate", selected && "font-medium")}>{o.label}</span>
                    {o.badge && (
                      <span className="shrink-0 rounded bg-brand-secondary/15 px-1.5 py-px text-[10px] font-medium text-amber-700 dark:text-amber-400">
                        {o.badge}
                      </span>
                    )}
                  </span>
                  {o.hint && <span className="block truncate text-xs text-muted-foreground">{o.hint}</span>}
                </span>
                {o.meta && <span className="shrink-0 text-xs text-muted-foreground tabular-nums">{o.meta}</span>}
                <Check className={cn("size-4 shrink-0 text-primary", !selected && "invisible")} />
              </button>
            );
          })}
        </div>
      </PopoverContent>
    </Popover>
  );
}
