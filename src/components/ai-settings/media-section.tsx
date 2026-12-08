"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Loader2, Plus, RefreshCw, Search, Trash2, Wallet } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  addMediaModels,
  deleteMediaModel,
  getProviderAccount,
  listMediaCatalog,
  refreshMediaModels,
  setMediaModelEnabled,
} from "@/app/actions/media";
import type { CatalogModel, ProviderAccount } from "@/lib/media/provider";
import { formatUsdVnd, MEDIA_MODE_LABELS, MEDIA_MODES, UNIT_LABELS, type MediaMode, type MediaModel } from "@/lib/media/types";
import { selectClass } from "./shared";
import { cn } from "@/lib/utils";

export interface MediaProviderOption {
  id: string;
  name: string;
}

const priceText = (price: number | null, unit: string | null) =>
  price === null ? "—" : `từ ${formatUsdVnd(price)} / ${UNIT_LABELS[unit ?? ""] ?? unit ?? "lượt"}`;

export function MediaSection({
  providers,
  models,
}: {
  providers: MediaProviderOption[];
  models: (MediaModel & { customProviderId: string })[];
}) {
  const [providerId, setProviderId] = useState(providers[0]?.id ?? "");
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState(false);

  if (providers.length === 0) {
    return (
      <p className="rounded-2xl border border-dashed p-6 text-sm text-muted-foreground">
        Chưa có nhà cung cấp bên thứ 3 dùng chung. Vào tab <b>API key</b> → <b>Nhà cung cấp khác</b> để thêm (VD Livecode), rồi quay lại
        đây chọn model tạo ảnh, video, âm thanh.
      </p>
    );
  }

  const list = models.filter((m) => m.customProviderId === providerId);

  async function refresh() {
    setBusy(true);
    const r = await refreshMediaModels(providerId);
    setBusy(false);
    if (!r.ok) return toast.error(r.error);
    const { updated = 0, missing = 0 } = r.data ?? {};
    toast.success(`Đã cập nhật ${updated} model${missing ? ` · ${missing} model không còn được bán` : ""}.`);
  }

  return (
    <div className="space-y-6">
      {providers.length > 1 && (
        <select value={providerId} onChange={(e) => setProviderId(e.target.value)} className={cn(selectClass, "max-w-xs")}>
          {providers.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
      )}

      <AccountCard providerId={providerId} />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-heading text-lg font-semibold">Model media cho team ({list.length})</h2>
          <p className="text-sm text-muted-foreground">Thành viên chỉ thấy các model đang bật trong trang Studio.</p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" onClick={refresh} disabled={busy || list.length === 0} title="Lấy lại giá và tuỳ chọn mới nhất">
            {busy ? <Loader2 className="animate-spin" /> : <RefreshCw />}
            Cập nhật giá
          </Button>
          <Button onClick={() => setAdding(true)}>
            <Plus />
            Thêm model
          </Button>
        </div>
      </div>

      {list.length === 0 ? (
        <p className="rounded-2xl border border-dashed p-6 text-center text-sm text-muted-foreground">
          Chưa chọn model nào. Bấm <b>Thêm model</b> để chọn từ danh mục.
        </p>
      ) : (
        MEDIA_MODES.filter((mode) => list.some((m) => m.mode === mode)).map((mode) => (
          <div key={mode} className="space-y-2">
            <p className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">{MEDIA_MODE_LABELS[mode]}</p>
            <div className="divide-y rounded-2xl border">
              {list
                .filter((m) => m.mode === mode)
                .map((m) => (
                  <MediaModelRow key={m.id} model={m} />
                ))}
            </div>
          </div>
        ))
      )}

      {adding && (
        <AddDialog
          providerId={providerId}
          existing={new Set(models.map((m) => m.id))}
          onClose={() => setAdding(false)}
        />
      )}
    </div>
  );
}

function MediaModelRow({ model: m }: { model: MediaModel }) {
  const [pending, setPending] = useState(false);
  return (
    <div className="flex items-center gap-3 px-4 py-2.5">
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium">
          {m.name}
          {m.providerName && <span className="font-normal text-muted-foreground"> · {m.providerName}</span>}
        </p>
        <p className="truncate font-mono text-xs text-muted-foreground">{m.id}</p>
      </div>
      <p className="hidden shrink-0 text-xs text-muted-foreground sm:block">{priceText(m.priceUsd, m.unit)}</p>
      <Switch
        checked={m.enabled}
        disabled={pending}
        aria-label={`Bật/tắt ${m.name}`}
        onCheckedChange={async (v) => {
          setPending(true);
          const r = await setMediaModelEnabled(m.id, v);
          setPending(false);
          if (!r.ok) toast.error(r.error);
        }}
      />
      <Button
        size="icon-sm"
        variant="ghost"
        disabled={pending}
        aria-label={`Xoá ${m.name}`}
        title="Xoá khỏi danh sách"
        onClick={async () => {
          if (!confirm(`Xoá “${m.name}” khỏi Studio? Kết quả đã tạo vẫn giữ nguyên.`)) return;
          setPending(true);
          const r = await deleteMediaModel(m.id);
          setPending(false);
          if (!r.ok) toast.error(r.error);
        }}
      >
        <Trash2 />
      </Button>
    </div>
  );
}

function AccountCard({ providerId }: { providerId: string }) {
  const [state, setState] = useState<{ loading: boolean; data?: ProviderAccount; error?: string }>({ loading: true });

  const load = useCallback(async () => {
    setState({ loading: true });
    const r = await getProviderAccount(providerId);
    setState(r.ok ? { loading: false, data: r.data } : { loading: false, error: r.error });
  }, [providerId]);

  useEffect(() => {
    // Tải số dư khi mở tab / đổi nhà cung cấp
    // eslint-disable-next-line react-hooks/set-state-in-effect -- gọi server action, cập nhật khi có kết quả
    void load();
  }, [load]);

  const a = state.data;
  const usd = (v: number | null | undefined) => (v === null || v === undefined ? "—" : formatUsdVnd(v));
  const cap = a?.monthlyCapUsd ?? null;
  const capUsed = cap && a?.monthSpendUsd !== null && a?.monthSpendUsd !== undefined ? Math.min(1, a.monthSpendUsd / cap) : null;

  return (
    <div className="rounded-2xl border p-4">
      <div className="mb-3 flex items-center justify-between gap-2">
        <p className="flex items-center gap-2 text-sm font-medium">
          <Wallet className="size-4 text-muted-foreground" />
          Tài khoản API {a?.workspaceName ? `· ${a.workspaceName}` : ""}
        </p>
        <Button size="icon-sm" variant="ghost" onClick={() => void load()} disabled={state.loading} aria-label="Tải lại số dư" title="Tải lại">
          {state.loading ? <Loader2 className="animate-spin" /> : <RefreshCw />}
        </Button>
      </div>
      {state.error ? (
        <p className="text-sm text-destructive">{state.error}</p>
      ) : (
        <div className="grid gap-4 sm:grid-cols-3">
          <Stat label="Số dư" value={usd(a?.balanceUsd)} strong />
          <Stat label="Đã chi tháng này" value={usd(a?.monthSpendUsd)} hint={a?.monthRequests != null ? `${a.monthRequests} lượt gọi` : undefined} />
          <Stat
            label="Hạn mức tháng của key"
            value={cap ? usd(cap) : state.loading ? "—" : "Không đặt"}
            hint={capUsed !== null ? `Đã dùng ${Math.round(capUsed * 100)}%` : "Đặt trong trang quản trị của nhà cung cấp"}
          />
        </div>
      )}
      {capUsed !== null && (
        <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-muted">
          <div
            className={cn("h-full rounded-full", capUsed > 0.9 ? "bg-primary" : capUsed > 0.7 ? "bg-amber-500" : "bg-brand-accent")}
            style={{ width: `${capUsed * 100}%` }}
          />
        </div>
      )}
    </div>
  );
}

function Stat({ label, value, hint, strong }: { label: string; value: string; hint?: string; strong?: boolean }) {
  return (
    <div>
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className={cn("mt-0.5", strong ? "font-heading text-xl font-semibold" : "text-base font-medium")}>{value}</p>
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

function AddDialog({ providerId, existing, onClose }: { providerId: string; existing: Set<string>; onClose: () => void }) {
  const [catalog, setCatalog] = useState<CatalogModel[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [mode, setMode] = useState<MediaMode | "all">("all");
  const [query, setQuery] = useState("");
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void listMediaCatalog(providerId).then((r) => {
      if (cancelled) return;
      if (r.ok) setCatalog(r.data ?? []);
      else setError(r.error);
    });
    return () => {
      cancelled = true;
    };
  }, [providerId]);

  const counts = useMemo(() => {
    const c: Partial<Record<MediaMode, number>> = {};
    for (const m of catalog ?? []) c[m.mode] = (c[m.mode] ?? 0) + 1;
    return c;
  }, [catalog]);

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (catalog ?? [])
      .filter((m) => mode === "all" || m.mode === mode)
      .filter((m) => !q || `${m.name} ${m.id} ${m.providerName ?? ""} ${m.tag ?? ""}`.toLowerCase().includes(q))
      .sort(
        (a, b) =>
          MEDIA_MODES.indexOf(a.mode) - MEDIA_MODES.indexOf(b.mode) || (a.priceUsd ?? 0) - (b.priceUsd ?? 0),
      );
  }, [catalog, mode, query]);

  function toggle(id: string) {
    setPicked((s) => {
      const next = new Set(s);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function save() {
    setSaving(true);
    const r = await addMediaModels(providerId, [...picked]);
    setSaving(false);
    if (!r.ok) return toast.error(r.error);
    toast.success(`Đã thêm ${r.data} model vào Studio.`);
    onClose();
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="flex max-h-[90vh] flex-col gap-4 sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>Thêm model media</DialogTitle>
          <DialogDescription>Giá hiển thị là giá theo tài khoản của bạn. Model đã thêm sẽ bật ngay cho team.</DialogDescription>
        </DialogHeader>

        <div className="flex flex-wrap gap-1.5">
          {(["all", ...MEDIA_MODES] as const).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => setMode(m)}
              className={cn(
                "h-8 rounded-lg border px-2.5 text-sm transition-colors",
                mode === m ? "border-primary bg-primary/10 font-medium text-primary" : "hover:bg-muted",
              )}
            >
              {m === "all" ? `Tất cả (${catalog?.length ?? 0})` : `${MEDIA_MODE_LABELS[m]} (${counts[m] ?? 0})`}
            </button>
          ))}
        </div>
        <div className="relative">
          <Search className="absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Tìm: seedance, kling, veo, nano banana, flux…"
            className="h-9 pl-8"
          />
        </div>

        <div className="min-h-60 flex-1 overflow-y-auto rounded-xl border">
          {!catalog && !error && (
            <div className="flex h-60 items-center justify-center text-sm text-muted-foreground">
              <Loader2 className="mr-2 size-4 animate-spin" /> Đang tải danh mục…
            </div>
          )}
          {error && <p className="p-4 text-sm text-destructive">{error}</p>}
          {catalog && shown.length === 0 && <p className="p-6 text-center text-sm text-muted-foreground">Không có model phù hợp.</p>}
          <div className="divide-y">
            {shown.map((m) => {
              const added = existing.has(m.id);
              return (
                <label
                  key={m.id}
                  className={cn("flex cursor-pointer items-center gap-3 px-3 py-2 hover:bg-muted/50", added && "cursor-default opacity-60")}
                >
                  <input
                    type="checkbox"
                    checked={added || picked.has(m.id)}
                    disabled={added}
                    onChange={() => toggle(m.id)}
                    className="size-4 accent-primary"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">
                      {m.name}
                      {m.providerName && <span className="font-normal text-muted-foreground"> · {m.providerName}</span>}
                      {m.tag && <span className="ml-1.5 rounded bg-muted px-1.5 py-0.5 text-[11px] font-normal">{m.tag}</span>}
                    </p>
                    <p className="truncate text-xs text-muted-foreground">
                      {MEDIA_MODE_LABELS[m.mode]} · {m.capabilities.slice(0, 4).join(", ")}
                    </p>
                  </div>
                  <span className="shrink-0 text-right text-xs text-muted-foreground">
                    {added ? "Đã thêm" : priceText(m.priceUsd, m.unit)}
                  </span>
                </label>
              );
            })}
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Huỷ
          </Button>
          <Button onClick={save} disabled={picked.size === 0 || saving}>
            {saving && <Loader2 className="animate-spin" />}
            Thêm {picked.size > 0 ? picked.size : ""} model
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
