"use client";

import { Check, ChevronDown, ImageIcon } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useApp } from "@/components/layout/app-context";
import { PROVIDER_LABELS, type Provider } from "@/models.config";
import { cn } from "@/lib/utils";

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
  const current = models.find((m) => m.id === value);
  const providers = (["anthropic", "openai", "google"] as Provider[]).filter((p) => models.some((m) => m.provider === p));

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        disabled={disabled}
        className="flex h-8 max-w-56 items-center gap-1.5 rounded-lg px-2.5 text-sm font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:opacity-50"
      >
        <span className="truncate">{current?.label ?? "Chọn model"}</span>
        <ChevronDown className="size-3.5 shrink-0" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" side="top" className="w-72">
        {models.length === 0 && (
          <p className="px-2 py-3 text-sm text-muted-foreground">Chưa có model nào. Chủ tài khoản thêm model ở trang Quản trị.</p>
        )}
        {providers.map((p, i) => (
          <DropdownMenuGroup key={p}>
            {i > 0 && <DropdownMenuSeparator />}
            <DropdownMenuLabel>{PROVIDER_LABELS[p]}</DropdownMenuLabel>
            {models
              .filter((m) => m.provider === p)
              .map((m) => (
                <DropdownMenuItem
                  key={m.id}
                  disabled={!m.available}
                  onClick={() => onChange(m.id)}
                  className="items-start py-1.5"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 font-medium">
                      {m.label}
                      {m.vision && <ImageIcon className="size-3 text-muted-foreground" aria-label="Hỗ trợ ảnh" />}
                    </div>
                    <div className={cn("text-xs text-muted-foreground", !m.available && "text-destructive")}>
                      {m.available ? m.description : m.unavailableReason}
                    </div>
                  </div>
                  {m.id === value && <Check className="mt-0.5 text-primary" />}
                </DropdownMenuItem>
              ))}
          </DropdownMenuGroup>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
