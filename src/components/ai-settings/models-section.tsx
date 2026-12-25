"use client";

import { useState } from "react";
import { Pencil, Plus, RefreshCw, Star, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { deleteModel, saveModel, setModelEnabled, type AiScope, type ModelInput } from "@/app/actions/ai-config";
import { PROVIDER_LABELS, PROVIDERS, type ModelConfig, type Provider } from "@/models.config";
import { formatTokens } from "@/lib/format";
import { Field, selectClass, Toggle, useAction, type ConnectionRow, type KeyStatus } from "./shared";
import { ModelSyncDialog } from "./model-sync-dialog";

function emptyModel(scope: AiScope, connections: ConnectionRow[]): ModelInput {
  const first = connections[0];
  const personal = scope === "personal";
  return {
    apiModelId: "",
    label: "",
    provider: personal ? "custom" : "anthropic",
    customProviderId: personal ? (first?.id ?? null) : null,
    description: "",
    contextWindow: 200_000,
    maxOutputTokens: 16_000,
    inputPricePerMTok: 0,
    outputPricePerMTok: 0,
    vision: true,
    supportsTemperature: true,
    enabled: true,
    isDefault: false,
    sortOrder: 100,
  };
}

export function ModelsSection({
  scope,
  models,
  connections,
  keys = [],
}: {
  scope: AiScope;
  models: ModelConfig[];
  connections: ConnectionRow[];
  /** Key hãng chính thức dùng chung — chỉ dùng ở scope "shared" */
  keys?: KeyStatus[];
}) {
  const { pending, act } = useAction();
  const [editing, setEditing] = useState<{ modelId: string | null; value: ModelInput } | null>(null);
  const personal = scope === "personal";
  const hasKey = (m: ModelConfig) =>
    m.provider === "custom"
      ? connections.some((c) => c.id === m.customProviderId)
      : keys.some((k) => k.provider === m.provider && (k.hint || k.hasEnvKey));
  const canAdd = !personal || connections.length > 0;
  // Đồng bộ giá/model chỉ cho nhà cung cấp kiểu OpenAI (vd. Livecode) dùng chung
  const syncable = personal ? [] : connections.filter((c) => c.kind === "openai_compatible");
  const [syncing, setSyncing] = useState(false);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">
          {personal && connections.length === 0
            ? "Thêm nhà cung cấp (API key) của bạn trước, rồi mới thêm model."
            : "Model ID phải đúng tên nhà cung cấp quy định. Tên hiển thị thì đặt tuỳ ý."}
        </p>
        <div className="flex flex-wrap gap-2">
          {syncable.length > 0 && (
            <Button variant="outline" onClick={() => setSyncing(true)} title="Lấy giá và model chat mới nhất từ nhà cung cấp">
              <RefreshCw />
              Đồng bộ giá & model
            </Button>
          )}
          <Button disabled={!canAdd} onClick={() => setEditing({ modelId: null, value: emptyModel(scope, connections) })}>
            <Plus />
            Thêm model
          </Button>
        </div>
      </div>
      {syncing && <ModelSyncDialog connections={syncable} onClose={() => setSyncing(false)} />}

      <div className="overflow-x-auto rounded-2xl border">
        <table className="w-full text-sm">
          <thead className="bg-muted/60 text-left text-xs text-muted-foreground uppercase">
            <tr>
              <th className="px-4 py-3 font-medium">Model</th>
              <th className="px-4 py-3 font-medium">Nhà cung cấp</th>
              <th className="px-4 py-3 font-medium">Giá / 1M token</th>
              <th className="px-4 py-3 font-medium">Bật</th>
              <th className="px-4 py-3" />
            </tr>
          </thead>
          <tbody className="divide-y">
            {models.length === 0 && (
              <tr>
                <td colSpan={5} className="px-4 py-6 text-center text-muted-foreground">
                  Chưa có model nào.
                </td>
              </tr>
            )}
            {models.map((m) => (
              <tr key={m.id}>
                <td className="px-4 py-3">
                  <p className="flex items-center gap-1.5 font-medium">
                    {m.label}
                    {m.isDefault && (
                      <span className="inline-flex items-center gap-0.5 rounded-full bg-brand-secondary/15 px-1.5 py-0.5 text-[11px] text-amber-700 dark:text-amber-400">
                        <Star className="size-3" /> Mặc định
                      </span>
                    )}
                  </p>
                  <p className="font-mono text-xs text-muted-foreground">{m.apiModelId}</p>
                </td>
                <td className="px-4 py-3">
                  <p>{m.providerLabel}</p>
                  {!hasKey(m) && <p className="text-xs text-destructive">Chưa có API key</p>}
                </td>
                <td className="px-4 py-3 text-xs whitespace-nowrap">
                  <p>Vào ${m.inputPricePerMTok}</p>
                  <p>Ra ${m.outputPricePerMTok}</p>
                  <p className="text-muted-foreground">{formatTokens(m.contextWindow)} context</p>
                </td>
                <td className="px-4 py-3">
                  <Switch
                    checked={m.enabled}
                    disabled={pending}
                    onCheckedChange={(v) =>
                      act(() => setModelEnabled(m.id, v, scope), v ? "Đã bật model." : "Đã tắt model.")
                    }
                    aria-label={`Bật/tắt ${m.label}`}
                  />
                </td>
                <td className="px-4 py-3 text-right whitespace-nowrap">
                  <Button
                    size="icon-sm"
                    variant="ghost"
                    aria-label={`Sửa ${m.label}`}
                    title="Sửa"
                    onClick={() =>
                      setEditing({
                        modelId: m.id,
                        value: {
                          apiModelId: m.apiModelId,
                          label: m.label,
                          provider: m.provider,
                          customProviderId: m.customProviderId,
                          description: m.description ?? "",
                          contextWindow: m.contextWindow,
                          maxOutputTokens: m.maxOutputTokens,
                          inputPricePerMTok: m.inputPricePerMTok,
                          outputPricePerMTok: m.outputPricePerMTok,
                          vision: m.vision,
                          supportsTemperature: m.supportsTemperature,
                          enabled: m.enabled,
                          isDefault: m.isDefault,
                          sortOrder: m.sortOrder,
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
                    aria-label={`Xoá ${m.label}`}
                    title="Xoá"
                    onClick={() => {
                      if (confirm(`Xoá model “${m.label}”? Lịch sử chat cũ vẫn giữ nguyên.`)) {
                        act(() => deleteModel(m.id, scope), "Đã xoá model.");
                      }
                    }}
                  >
                    <Trash2 />
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {editing && (
        <ModelDialog
          key={editing.modelId ?? "new"}
          scope={scope}
          modelId={editing.modelId}
          initial={editing.value}
          connections={connections}
          onClose={() => setEditing(null)}
        />
      )}
    </div>
  );
}

function ModelDialog({
  scope,
  modelId,
  initial,
  connections,
  onClose,
}: {
  scope: AiScope;
  modelId: string | null;
  initial: ModelInput;
  connections: ConnectionRow[];
  onClose: () => void;
}) {
  const { pending, act } = useAction();
  const [f, setF] = useState(initial);
  const set = <K extends keyof ModelInput>(k: K, v: ModelInput[K]) => setF((prev) => ({ ...prev, [k]: v }));
  const num = (v: string) => (v === "" ? 0 : Number(v));
  const personal = scope === "personal";

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{modelId ? "Sửa model" : "Thêm model"}</DialogTitle>
          <DialogDescription>Giá dùng để tính chi phí mỗi tin nhắn (USD cho 1 triệu token).</DialogDescription>
        </DialogHeader>
        <form
          className="grid gap-4 sm:grid-cols-2"
          onSubmit={(e) => {
            e.preventDefault();
            act(() => saveModel(f, modelId, scope), "Đã lưu model.", onClose);
          }}
        >
          <Field label="Tên hiển thị" className="sm:col-span-2">
            <Input
              value={f.label}
              onChange={(e) => set("label", e.target.value)}
              placeholder="VD: Claude viết kịch bản"
              required
              maxLength={100}
            />
          </Field>
          <Field label="Nhà cung cấp">
            <select
              value={f.provider === "custom" ? `custom:${f.customProviderId ?? ""}` : f.provider}
              disabled={modelId !== null}
              onChange={(e) => {
                const v = e.target.value;
                if (v.startsWith("custom:")) {
                  const c = connections.find((x) => x.id === v.slice(7));
                  setF((prev) => ({
                    ...prev,
                    provider: "custom",
                    customProviderId: v.slice(7),
                    ...(c?.kind === "openai_compatible" ? { supportsTemperature: false } : {}),
                  }));
                } else {
                  setF((prev) => ({ ...prev, provider: v as Provider, customProviderId: null }));
                }
              }}
              className={selectClass}
            >
              {!personal &&
                PROVIDERS.map((p) => (
                  <option key={p} value={p}>
                    {PROVIDER_LABELS[p]} (key dùng chung)
                  </option>
                ))}
              {connections.map((c) => (
                <option key={c.id} value={`custom:${c.id}`}>
                  {c.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Model ID (đúng tên nhà cung cấp quy định)">
            <Input
              value={f.apiModelId}
              onChange={(e) => set("apiModelId", e.target.value)}
              placeholder="VD: claude-haiku-5-5"
              required
              className="font-mono"
            />
          </Field>
          <Field label="Mô tả ngắn" className="sm:col-span-2">
            <Input value={f.description ?? ""} onChange={(e) => set("description", e.target.value)} maxLength={300} />
          </Field>
          <Field label="Context window (token)">
            <Input type="number" min={1000} value={f.contextWindow} onChange={(e) => set("contextWindow", num(e.target.value))} />
          </Field>
          <Field label="Max output (token)">
            <Input type="number" min={100} value={f.maxOutputTokens} onChange={(e) => set("maxOutputTokens", num(e.target.value))} />
          </Field>
          <Field label="Giá input (USD / 1M token)">
            <Input
              type="number"
              min={0}
              step="any"
              value={f.inputPricePerMTok}
              onChange={(e) => set("inputPricePerMTok", num(e.target.value))}
            />
          </Field>
          <Field label="Giá output (USD / 1M token)">
            <Input
              type="number"
              min={0}
              step="any"
              value={f.outputPricePerMTok}
              onChange={(e) => set("outputPricePerMTok", num(e.target.value))}
            />
          </Field>
          <Field label="Thứ tự hiển thị (số nhỏ đứng trước)">
            <Input type="number" value={f.sortOrder} onChange={(e) => set("sortOrder", num(e.target.value))} />
          </Field>
          <div className="space-y-2.5 sm:col-span-2">
            <Toggle
              checked={f.enabled}
              onChange={(v) => set("enabled", v)}
              label={personal ? "Bật — hiện trong menu chọn model của bạn" : "Bật — thành viên chọn được model này"}
            />
            {!personal && (
              <Toggle checked={f.isDefault} onChange={(v) => set("isDefault", v)} label="Đặt làm model mặc định khi chat mới" />
            )}
            <Toggle checked={f.vision} onChange={(v) => set("vision", v)} label="Nhận ảnh (vision)" />
            <Toggle
              checked={f.supportsTemperature}
              onChange={(v) => set("supportsTemperature", v)}
              label="Nhận tham số temperature (Claude 5.x: tắt)"
            />
          </div>
          <DialogFooter className="sm:col-span-2">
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
