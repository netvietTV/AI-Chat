"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { applyChatModelSync, previewChatModelSync, type SyncPreview } from "@/app/actions/model-sync";
import { formatTokens } from "@/lib/format";
import { cn } from "@/lib/utils";
import { selectClass, type ConnectionRow } from "./shared";

/** Giá / 1M token: $2.88, $0.144 */
const usd = (n: number) => `$${n >= 1 ? n.toFixed(2) : Number(n.toFixed(4)).toString()}`;

function Diff({ before, after, fmt }: { before: number; after: number; fmt: (n: number) => string }) {
  if (before === after) return <span className="text-muted-foreground">{fmt(after)}</span>;
  return (
    <span className="whitespace-nowrap">
      <span className="text-muted-foreground line-through">{fmt(before)}</span>{" "}
      <span className={cn("font-medium", after > before ? "text-destructive" : "text-emerald-600 dark:text-emerald-400")}>
        {fmt(after)}
      </span>
    </span>
  );
}

/** Đồng bộ model chat dùng chung với danh mục của nhà cung cấp (xem trước rồi mới áp dụng) */
export function ModelSyncDialog({ connections, onClose }: { connections: ConnectionRow[]; onClose: () => void }) {
  const router = useRouter();
  const [providerId, setProviderId] = useState(connections[0]?.id ?? "");
  const [preview, setPreview] = useState<SyncPreview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [updatePrices, setUpdatePrices] = useState(true);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!providerId) return;
    let alive = true;
    void previewChatModelSync(providerId).then((r) => {
      if (!alive) return;
      if (!r.ok) return setError(r.error);
      setPreview(r.data);
    });
    return () => {
      alive = false;
    };
  }, [providerId]);

  function selectProvider(id: string) {
    setPreview(null);
    setError(null);
    setPicked(new Set());
    setProviderId(id);
  }

  const toggle = (id: string) =>
    setPicked((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  const nothingToDo = useMemo(
    () => !preview || ((!updatePrices || preview.changes.length === 0) && picked.size === 0),
    [preview, updatePrices, picked],
  );

  async function apply() {
    setSaving(true);
    const r = await applyChatModelSync(providerId, { updatePrices, addApiModelIds: [...picked] });
    setSaving(false);
    if (!r.ok) return void toast.error(r.error);
    const parts = [
      r.data.updated > 0 && `cập nhật giá ${r.data.updated} model`,
      r.data.added > 0 && `thêm ${r.data.added} model mới`,
    ].filter(Boolean);
    toast.success(parts.length ? `Đã ${parts.join(", ")}.` : "Không có gì thay đổi.");
    router.refresh();
    onClose();
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="flex max-h-[90vh] flex-col gap-4 sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>Đồng bộ model chat từ nhà cung cấp</DialogTitle>
          <DialogDescription>
            Lấy danh sách model và giá mới nhất (giá theo tài khoản của bạn). Xem lại bên dưới rồi bấm Áp dụng — chưa có gì
            bị thay đổi cho tới khi đó.
          </DialogDescription>
        </DialogHeader>

        {connections.length > 1 && (
          <select value={providerId} onChange={(e) => selectProvider(e.target.value)} className={cn(selectClass, "max-w-xs")}>
            {connections.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        )}

        <div className="min-h-60 flex-1 space-y-6 overflow-y-auto pr-1">
          {!preview && !error && (
            <div className="flex h-60 items-center justify-center text-sm text-muted-foreground">
              <Loader2 className="mr-2 size-4 animate-spin" /> Đang lấy danh sách model…
            </div>
          )}
          {error && <p className="rounded-xl bg-destructive/10 p-4 text-sm text-destructive">{error}</p>}

          {preview && (
            <>
              {preview.diagnostic && (
                <div className="space-y-2 rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 text-sm">
                  <p className="font-medium">Không đọc được giá model chat nào từ {preview.providerName}.</p>
                  <p className="text-muted-foreground">
                    Chưa có gì bị thay đổi. Bấm “Chép dữ liệu” rồi gửi cho người phát triển để sửa cách đọc.
                  </p>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() =>
                      void navigator.clipboard.writeText(preview.diagnostic ?? "").then(() => toast.success("Đã chép."))
                    }
                  >
                    Chép dữ liệu
                  </Button>
                  <pre className="max-h-40 overflow-auto rounded-lg bg-background p-2 text-xs">{preview.diagnostic}</pre>
                </div>
              )}

              {/* Giá thay đổi */}
              <section className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="font-heading text-sm font-semibold">
                    Model đang dùng có giá/thông số thay đổi ({preview.changes.length})
                  </h3>
                  {preview.changes.length > 0 && (
                    <label className="flex cursor-pointer items-center gap-2 text-sm">
                      <input
                        type="checkbox"
                        checked={updatePrices}
                        onChange={(e) => setUpdatePrices(e.target.checked)}
                        className="size-4 accent-primary"
                      />
                      Cập nhật theo giá mới
                    </label>
                  )}
                </div>
                {preview.changes.length === 0 ? (
                  <p className="rounded-xl border border-dashed p-3 text-sm text-muted-foreground">
                    Giá {preview.unchanged} model đang dùng đã khớp với nhà cung cấp.
                  </p>
                ) : (
                  <div className="overflow-x-auto rounded-xl border">
                    <table className="w-full text-sm">
                      <thead className="bg-muted/60 text-left text-xs text-muted-foreground">
                        <tr>
                          <th className="px-3 py-2 font-medium">Model</th>
                          <th className="px-3 py-2 font-medium">Vào / 1M</th>
                          <th className="px-3 py-2 font-medium">Ra / 1M</th>
                          <th className="px-3 py-2 font-medium">Context</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y">
                        {preview.changes.map((c) => (
                          <tr key={c.id}>
                            <td className="px-3 py-2">
                              <p className="font-medium">{c.label}</p>
                              <p className="text-xs text-muted-foreground">{c.apiModelId}</p>
                            </td>
                            <td className="px-3 py-2">
                              <Diff before={c.before.inputPerMTok} after={c.after.inputPerMTok} fmt={usd} />
                            </td>
                            <td className="px-3 py-2">
                              <Diff before={c.before.outputPerMTok} after={c.after.outputPerMTok} fmt={usd} />
                            </td>
                            <td className="px-3 py-2">
                              <Diff before={c.before.contextWindow} after={c.after.contextWindow} fmt={formatTokens} />
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
                {preview.changes.length > 0 && preview.unchanged > 0 && (
                  <p className="text-xs text-muted-foreground">{preview.unchanged} model khác giữ nguyên giá.</p>
                )}
              </section>

              {/* Model mới */}
              <section className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="font-heading text-sm font-semibold">Model mới chưa có trong app ({preview.newModels.length})</h3>
                  {preview.newModels.length > 0 && (
                    <button
                      type="button"
                      className="text-xs text-muted-foreground hover:text-foreground"
                      onClick={() =>
                        setPicked(
                          picked.size === preview.newModels.length
                            ? new Set()
                            : new Set(preview.newModels.map((m) => m.apiModelId)),
                        )
                      }
                    >
                      {picked.size === preview.newModels.length ? "Bỏ chọn tất cả" : "Chọn tất cả"}
                    </button>
                  )}
                </div>
                {preview.newModels.length === 0 ? (
                  <p className="rounded-xl border border-dashed p-3 text-sm text-muted-foreground">
                    App đã có đủ model chat của nhà cung cấp.
                  </p>
                ) : (
                  <div className="divide-y rounded-xl border">
                    {preview.newModels.map((m) => (
                      <label key={m.apiModelId} className="flex cursor-pointer items-center gap-3 px-3 py-2 hover:bg-muted/50">
                        <input
                          type="checkbox"
                          checked={picked.has(m.apiModelId)}
                          onChange={() => toggle(m.apiModelId)}
                          className="size-4 accent-primary"
                        />
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-medium">
                            {m.name}
                            {m.providerName && <span className="font-normal text-muted-foreground"> · {m.providerName}</span>}
                          </p>
                          <p className="truncate text-xs text-muted-foreground">
                            {m.apiModelId}
                            {m.contextWindow ? ` · context ${formatTokens(m.contextWindow)}` : ""}
                            {m.vision ? " · đọc ảnh" : ""}
                          </p>
                        </div>
                        <span className="shrink-0 text-right text-xs text-muted-foreground">
                          {usd(m.inputPerMTok)} / {usd(m.outputPerMTok)}
                        </span>
                      </label>
                    ))}
                  </div>
                )}
              </section>

              {preview.missing.length > 0 && (
                <section className="space-y-1 text-sm">
                  <h3 className="font-heading font-semibold">Nhà cung cấp không còn bán ({preview.missing.length})</h3>
                  <p className="text-muted-foreground">
                    {preview.missing.map((m) => m.label).join(", ")}. Nên tắt các model này trong danh sách (không tự xoá).
                  </p>
                </section>
              )}

              {preview.unreadable.length > 0 && !preview.diagnostic && (
                <p className="text-xs text-muted-foreground">
                  Bỏ qua {preview.unreadable.length} model không đọc được giá: {preview.unreadable.join(", ")}.
                </p>
              )}
            </>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Đóng
          </Button>
          <Button onClick={apply} disabled={nothingToDo || saving}>
            {saving && <Loader2 className="animate-spin" />}
            Áp dụng
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
