"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import type { ConnectionKind } from "@/models.config";

/** Kết nối (nhà cung cấp + key) gửi xuống client — không có key thật, chỉ 4 ký tự cuối */
export interface ConnectionRow {
  id: string;
  name: string;
  kind: ConnectionKind;
  baseUrl: string | null;
  hint: string;
  supportsStreaming: boolean;
  imageFormat: "openai" | "anthropic";
  updatedAt: string;
}

/** Trạng thái key hãng chính thức dùng chung (chỉ trang Quản trị) */
export interface KeyStatus {
  provider: "anthropic" | "openai" | "google";
  hint: string | null;
  updatedAt: string | null;
  hasEnvKey: boolean;
}

type ActionResult = { ok: boolean; error?: string };

export function useAction() {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  function act(fn: () => Promise<ActionResult>, success: string, after?: () => void) {
    startTransition(async () => {
      const r = await fn();
      if (!r.ok) return void toast.error(r.error ?? "Có lỗi xảy ra.");
      toast.success(success);
      after?.();
      router.refresh();
    });
  }
  return { pending, act };
}

export const dateFmt = new Intl.DateTimeFormat("vi-VN", { dateStyle: "medium" });

export const selectClass = "h-9 w-full rounded-lg border border-input bg-transparent px-2 text-sm dark:bg-input/30";

export function Field({ label, className, children }: { label: string; className?: string; children: React.ReactNode }) {
  return (
    <div className={`space-y-1.5 ${className ?? ""}`}>
      <Label>{label}</Label>
      {children}
    </div>
  );
}

export function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <label className="flex cursor-pointer items-center gap-3 text-sm">
      <Switch checked={checked} onCheckedChange={(v) => onChange(v)} />
      {label}
    </label>
  );
}
