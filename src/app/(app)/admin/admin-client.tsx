"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Crown, Globe, KeyRound, Pencil, Plus, Star, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { PageHeader } from "@/components/page-header";
import {
  deleteCustomProvider,
  deleteModel,
  deleteProviderKey,
  saveCustomProvider,
  saveModel,
  saveProviderKey,
  setModelEnabled,
  type CustomProviderInput,
  type ModelInput,
} from "@/app/actions/admin";
import { PROVIDER_LABELS, PROVIDERS, type ModelConfig, type Provider } from "@/models.config";
import { formatTokens } from "@/lib/format";

export interface KeyStatus {
  provider: Provider;
  hint: string | null;
  updatedAt: string | null;
  hasEnvKey: boolean;
}

export interface CustomProviderRow {
  id: string;
  name: string;
  baseUrl: string;
  hint: string;
  supportsStreaming: boolean;
  imageFormat: "openai" | "anthropic";
  updatedAt: string;
}

export interface MemberRow {
  id: string;
  email: string;
  name: string | null;
  createdAt: string;
  isOwner: boolean;
}

type ActionResult = { ok: boolean; error?: string };

function useAction() {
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

const dateFmt = new Intl.DateTimeFormat("vi-VN", { dateStyle: "medium" });

export function AdminClient({
  keys,
  customProviders,
  models,
  members,
  encryptionReady,
}: {
  keys: KeyStatus[];
  customProviders: CustomProviderRow[];
  models: ModelConfig[];
  members: MemberRow[];
  encryptionReady: boolean;
}) {
  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-5xl space-y-6 px-4 py-8 sm:px-6">
        <PageHeader
          title="Quản trị"
          description="Chỉ tài khoản Chủ thấy trang này. Thành viên chỉ dùng các model bạn bật ở đây."
        />
        <Tabs defaultValue="keys">
          <TabsList>
            <TabsTrigger value="keys">API key</TabsTrigger>
            <TabsTrigger value="models">Model</TabsTrigger>
            <TabsTrigger value="members">Thành viên ({members.length})</TabsTrigger>
          </TabsList>
          <TabsContent value="keys" className="pt-4">
            <KeysSection keys={keys} encryptionReady={encryptionReady} />
            <CustomProvidersSection providers={customProviders} encryptionReady={encryptionReady} />
          </TabsContent>
          <TabsContent value="models" className="pt-4">
            <ModelsSection models={models} keys={keys} customProviders={customProviders} />
          </TabsContent>
          <TabsContent value="members" className="pt-4">
            <MembersSection members={members} />
          </TabsContent>
        </Tabs>
      </div>
    </div>
  );
}

// ================================================================== API key

function KeysSection({ keys, encryptionReady }: { keys: KeyStatus[]; encryptionReady: boolean }) {
  return (
    <div className="space-y-4">
      {!encryptionReady && (
        <p className="rounded-xl border border-brand-secondary/40 bg-brand-secondary/10 p-4 text-sm">
          Server chưa có biến <code>APP_ENCRYPTION_KEY</code> nên chưa lưu key trong app được. Xem mục “API key” trong
          README.
        </p>
      )}
      <p className="text-sm text-muted-foreground">
        Key được mã hoá trước khi lưu và chỉ server giải mã khi gọi AI. Sau khi lưu, app chỉ hiện 4 ký tự cuối — không ai
        (kể cả bạn) xem lại được key đầy đủ.
      </p>
      <div className="grid gap-4 md:grid-cols-3">
        {keys.map((k) => (
          <KeyCard key={k.provider} status={k} disabled={!encryptionReady} />
        ))}
      </div>
    </div>
  );
}

function KeyCard({ status, disabled }: { status: KeyStatus; disabled: boolean }) {
  const { pending, act } = useAction();
  const [value, setValue] = useState("");

  let state: React.ReactNode;
  if (status.hint) {
    state = (
      <span className="text-emerald-700 dark:text-emerald-400">
        Đã lưu ••••{status.hint}
        {status.updatedAt && <> · {dateFmt.format(new Date(status.updatedAt))}</>}
      </span>
    );
  } else if (status.hasEnvKey) {
    state = <span className="text-muted-foreground">Đang dùng key trong biến môi trường</span>;
  } else {
    state = <span className="text-muted-foreground">Chưa có key</span>;
  }

  return (
    <form
      className="flex flex-col gap-3 rounded-2xl border bg-card p-4"
      onSubmit={(e) => {
        e.preventDefault();
        act(() => saveProviderKey(status.provider, value), "Đã lưu API key.", () => setValue(""));
      }}
    >
      <div className="flex items-center gap-2">
        <KeyRound className="size-4 text-muted-foreground" />
        <h3 className="font-semibold">{PROVIDER_LABELS[status.provider]}</h3>
      </div>
      <p className="text-xs">{state}</p>
      <Input
        type="password"
        autoComplete="off"
        placeholder={status.hint ? "Dán key mới để thay" : "Dán API key"}
        value={value}
        onChange={(e) => setValue(e.target.value)}
        disabled={disabled}
      />
      <div className="flex gap-2">
        <Button type="submit" size="sm" className="flex-1" disabled={pending || disabled || !value.trim()}>
          Lưu key
        </Button>
        {status.hint && (
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={pending}
            onClick={() => {
              if (confirm(`Xoá API key ${PROVIDER_LABELS[status.provider]}? Các model của hãng này sẽ ngừng hoạt động.`)) {
                act(() => deleteProviderKey(status.provider), "Đã xoá API key.");
              }
            }}
          >
            Xoá
          </Button>
        )}
      </div>
    </form>
  );
}

// ================================================================== Nhà cung cấp bên thứ 3

function CustomProvidersSection({
  providers,
  encryptionReady,
}: {
  providers: CustomProviderRow[];
  encryptionReady: boolean;
}) {
  const { pending, act } = useAction();
  const [editing, setEditing] = useState<{ id: string | null; value: CustomProviderInput } | null>(null);

  return (
    <div className="mt-10 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-heading text-lg font-semibold">Nhà cung cấp khác</h2>
          <p className="text-sm text-muted-foreground">
            Bên thứ 3 có API kiểu OpenAI (<code>/chat/completions</code>), VD Nexrall. Thêm xong thì vào tab Model để
            thêm model của họ.
          </p>
        </div>
        <Button
          variant="outline"
          disabled={!encryptionReady}
          onClick={() =>
            setEditing({
              id: null,
              value: { name: "", baseUrl: "", apiKey: "", supportsStreaming: false, imageFormat: "openai" },
            })
          }
        >
          <Plus />
          Thêm nhà cung cấp
        </Button>
      </div>

      {providers.length === 0 ? (
        <p className="rounded-2xl border border-dashed p-6 text-center text-sm text-muted-foreground">
          Chưa có nhà cung cấp nào.
        </p>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {providers.map((p) => (
            <div key={p.id} className="space-y-2 rounded-2xl border bg-card p-4">
              <div className="flex items-start justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2">
                  <Globe className="size-4 shrink-0 text-muted-foreground" />
                  <h3 className="truncate font-semibold">{p.name}</h3>
                </div>
                <div className="flex shrink-0">
                  <Button
                    size="icon-sm"
                    variant="ghost"
                    aria-label={`Sửa ${p.name}`}
                    title="Sửa"
                    onClick={() =>
                      setEditing({
                        id: p.id,
                        value: {
                          name: p.name,
                          baseUrl: p.baseUrl,
                          apiKey: "",
                          supportsStreaming: p.supportsStreaming,
                          imageFormat: p.imageFormat,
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
                    aria-label={`Xoá ${p.name}`}
                    title="Xoá"
                    onClick={() => {
                      if (confirm(`Xoá nhà cung cấp “${p.name}”? Mọi model của nhà cung cấp này cũng bị xoá.`)) {
                        act(() => deleteCustomProvider(p.id), "Đã xoá nhà cung cấp.");
                      }
                    }}
                  >
                    <Trash2 />
                  </Button>
                </div>
              </div>
              <p className="truncate font-mono text-xs text-muted-foreground" title={p.baseUrl}>
                {p.baseUrl}
              </p>
              <p className="text-xs">
                <span className="text-emerald-700 dark:text-emerald-400">Key ••••{p.hint}</span>
                <span className="text-muted-foreground">
                  {" "}
                  · {p.supportsStreaming ? "Có streaming" : "Không streaming"} · Ảnh kiểu{" "}
                  {p.imageFormat === "anthropic" ? "Anthropic" : "OpenAI"} · {dateFmt.format(new Date(p.updatedAt))}
                </span>
              </p>
            </div>
          ))}
        </div>
      )}

      {editing && (
        <CustomProviderDialog
          key={editing.id ?? "new"}
          id={editing.id}
          initial={editing.value}
          onClose={() => setEditing(null)}
        />
      )}
    </div>
  );
}

function CustomProviderDialog({
  id,
  initial,
  onClose,
}: {
  id: string | null;
  initial: CustomProviderInput;
  onClose: () => void;
}) {
  const { pending, act } = useAction();
  const [f, setF] = useState(initial);
  const set = <K extends keyof CustomProviderInput>(k: K, v: CustomProviderInput[K]) =>
    setF((prev) => ({ ...prev, [k]: v }));

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{id ? "Sửa nhà cung cấp" : "Thêm nhà cung cấp"}</DialogTitle>
          <DialogDescription>Key được mã hoá trước khi lưu, sau khi lưu chỉ hiện 4 ký tự cuối.</DialogDescription>
        </DialogHeader>
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            act(() => saveCustomProvider({ ...f, id }), "Đã lưu nhà cung cấp.", onClose);
          }}
        >
          <Field label="Tên (hiển thị trong menu chọn model)">
            <Input value={f.name} onChange={(e) => set("name", e.target.value)} placeholder="VD: Nexrall" required maxLength={60} />
          </Field>
          <Field label="Base URL">
            <Input
              value={f.baseUrl}
              onChange={(e) => set("baseUrl", e.target.value)}
              placeholder="VD: https://api.nexrall.com/api/v1"
              required
              className="font-mono"
            />
          </Field>
          <Field label={id ? "API key mới (để trống = giữ key cũ)" : "API key"}>
            <Input
              type="password"
              autoComplete="off"
              value={f.apiKey ?? ""}
              onChange={(e) => set("apiKey", e.target.value)}
              required={!id}
            />
          </Field>
          <Toggle
            checked={f.supportsStreaming}
            onChange={(v) => set("supportsStreaming", v)}
            label="Hỗ trợ streaming (chữ chạy dần) — Nexrall hiện chưa hỗ trợ: tắt"
          />
          <Field label="Kiểu gửi ảnh">
            <select
              value={f.imageFormat ?? "openai"}
              onChange={(e) => set("imageFormat", e.target.value as "openai" | "anthropic")}
              className={selectClass}
            >
              <option value="openai">Kiểu OpenAI (image_url) — chuẩn phổ biến</option>
              <option value="anthropic">Kiểu Anthropic (image + source) — Nexrall dùng kiểu này</option>
            </select>
          </Field>
          <DialogFooter>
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

// ================================================================== Model

const EMPTY_MODEL: ModelInput = {
  apiModelId: "",
  label: "",
  provider: "anthropic",
  customProviderId: null,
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

function ModelsSection({
  models,
  keys,
  customProviders,
}: {
  models: ModelConfig[];
  keys: KeyStatus[];
  customProviders: CustomProviderRow[];
}) {
  const { pending, act } = useAction();
  const [editing, setEditing] = useState<{ modelId: string | null; value: ModelInput } | null>(null);
  const hasKey = (m: ModelConfig) =>
    m.provider === "custom"
      ? customProviders.some((c) => c.id === m.customProviderId)
      : keys.some((k) => k.provider === m.provider && (k.hint || k.hasEnvKey));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">
          Model ID phải đúng tên trên trang tài liệu của hãng. Tên hiển thị thì đặt tuỳ ý.
        </p>
        <Button onClick={() => setEditing({ modelId: null, value: { ...EMPTY_MODEL } })}>
          <Plus />
          Thêm model
        </Button>
      </div>

      <div className="overflow-x-auto rounded-2xl border">
        <table className="w-full text-sm">
          <thead className="bg-muted/60 text-left text-xs text-muted-foreground uppercase">
            <tr>
              <th className="px-4 py-3 font-medium">Model</th>
              <th className="px-4 py-3 font-medium">Hãng</th>
              <th className="px-4 py-3 font-medium">Giá / 1M token</th>
              <th className="px-4 py-3 font-medium">Bật</th>
              <th className="px-4 py-3" />
            </tr>
          </thead>
          <tbody className="divide-y">
            {models.length === 0 && (
              <tr>
                <td colSpan={5} className="px-4 py-6 text-center text-muted-foreground">
                  Chưa có model nào. Bấm “Thêm model”.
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
                    onCheckedChange={(v) => act(() => setModelEnabled(m.id, v), v ? "Đã bật model." : "Đã tắt model.")}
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
                        act(() => deleteModel(m.id), "Đã xoá model.");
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
          modelId={editing.modelId}
          initial={editing.value}
          customProviders={customProviders}
          onClose={() => setEditing(null)}
        />
      )}
    </div>
  );
}

const selectClass = "h-9 w-full rounded-lg border border-input bg-transparent px-2 text-sm dark:bg-input/30";

function ModelDialog({
  modelId,
  initial,
  customProviders,
  onClose,
}: {
  modelId: string | null;
  initial: ModelInput;
  customProviders: CustomProviderRow[];
  onClose: () => void;
}) {
  const { pending, act } = useAction();
  const [f, setF] = useState(initial);
  const set = <K extends keyof ModelInput>(k: K, v: ModelInput[K]) => setF((prev) => ({ ...prev, [k]: v }));
  const num = (v: string) => (v === "" ? 0 : Number(v));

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
            act(() => saveModel(f, modelId), "Đã lưu model.", onClose);
          }}
        >
          <Field label="Tên hiển thị" className="sm:col-span-2">
            <Input value={f.label} onChange={(e) => set("label", e.target.value)} placeholder="VD: Claude viết kịch bản" required maxLength={100} />
          </Field>
          <Field label="Nhà cung cấp">
            <select
              value={f.provider === "custom" ? `custom:${f.customProviderId ?? ""}` : f.provider}
              disabled={modelId !== null}
              onChange={(e) => {
                const v = e.target.value;
                if (v.startsWith("custom:")) {
                  setF((prev) => ({ ...prev, provider: "custom", customProviderId: v.slice(7), supportsTemperature: false, vision: false }));
                } else {
                  setF((prev) => ({ ...prev, provider: v as Provider, customProviderId: null }));
                }
              }}
              className={selectClass}
            >
              {PROVIDERS.map((p) => (
                <option key={p} value={p}>
                  {PROVIDER_LABELS[p]}
                </option>
              ))}
              {customProviders.map((c) => (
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
            <Input type="number" min={0} step="any" value={f.inputPricePerMTok} onChange={(e) => set("inputPricePerMTok", num(e.target.value))} />
          </Field>
          <Field label="Giá output (USD / 1M token)">
            <Input type="number" min={0} step="any" value={f.outputPricePerMTok} onChange={(e) => set("outputPricePerMTok", num(e.target.value))} />
          </Field>
          <Field label="Thứ tự hiển thị (số nhỏ đứng trước)">
            <Input type="number" value={f.sortOrder} onChange={(e) => set("sortOrder", num(e.target.value))} />
          </Field>
          <div className="space-y-2.5 sm:col-span-2">
            <Toggle checked={f.enabled} onChange={(v) => set("enabled", v)} label="Bật — thành viên chọn được model này" />
            <Toggle checked={f.isDefault} onChange={(v) => set("isDefault", v)} label="Đặt làm model mặc định khi chat mới" />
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

function Field({ label, className, children }: { label: string; className?: string; children: React.ReactNode }) {
  return (
    <div className={`space-y-1.5 ${className ?? ""}`}>
      <Label>{label}</Label>
      {children}
    </div>
  );
}

function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <label className="flex cursor-pointer items-center gap-3 text-sm">
      <Switch checked={checked} onCheckedChange={(v) => onChange(v)} />
      {label}
    </label>
  );
}

// ================================================================== Thành viên

function MembersSection({ members }: { members: MemberRow[] }) {
  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">
        Ai cũng tự đăng ký được và có quyền Thành viên: chat, dùng trợ lý, tạo trợ lý/prompt riêng. Chỉ Chủ quản lý API
        key, model và trợ lý/prompt chung của team.
      </p>
      <div className="overflow-x-auto rounded-2xl border">
        <table className="w-full text-sm">
          <thead className="bg-muted/60 text-left text-xs text-muted-foreground uppercase">
            <tr>
              <th className="px-4 py-3 font-medium">Email</th>
              <th className="px-4 py-3 font-medium">Vai trò</th>
              <th className="px-4 py-3 font-medium">Ngày đăng ký</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {members.map((m) => (
              <tr key={m.id}>
                <td className="px-4 py-3">
                  <p className="font-medium">{m.email}</p>
                  {m.name && <p className="text-xs text-muted-foreground">{m.name}</p>}
                </td>
                <td className="px-4 py-3">
                  {m.isOwner ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary">
                      <Crown className="size-3" /> Chủ
                    </span>
                  ) : (
                    <span className="rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground">Thành viên</span>
                  )}
                </td>
                <td className="px-4 py-3 text-muted-foreground">{dateFmt.format(new Date(m.createdAt))}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
