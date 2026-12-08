"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, ImageIcon, Loader2, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { ControlField, ImageFilesField, type UploadedFile } from "@/components/studio/control-field";
import { GenerationCard } from "@/components/studio/generation-card";
import { OptionPicker, type PickerOption } from "@/components/studio/option-picker";
import { cancelGeneration, deleteGeneration, setGenerationShared } from "@/app/actions/media";
import {
  controlLabel,
  estimateCostUsd,
  formatUsdVnd,
  formatVnd,
  isFileControl,
  isImageFileControl,
  isTerminal,
  MEDIA_MODE_LABELS,
  MEDIA_MODES,
  UNIT_LABELS,
  type MediaControl,
  type MediaGeneration,
  type MediaMode,
  type MediaModel,
} from "@/lib/media/types";
import { cn } from "@/lib/utils";

const MAX_PROMPT = 3500;
/** Tuỳ chọn hiện ngay; còn lại nằm trong "Tuỳ chọn nâng cao" */
const PRIMARY_KEYS = new Set(["aspect", "resolution", "duration", "count", "voice", "lyrics", "instrumental", "syncAudio"]);
const POLL_MS = 4000;

function defaultsOf(model: MediaModel | undefined) {
  const v: Record<string, unknown> = {};
  for (const c of model?.controls ?? []) {
    if (c.key !== "prompt" && !isFileControl(c) && c.default !== undefined && c.default !== null) v[c.key] = c.default;
  }
  return v;
}

export function StudioClient({
  models,
  initialMine,
  initialShared,
  userId,
  initialPrompt,
  initialMode,
}: {
  models: MediaModel[];
  initialMine: MediaGeneration[];
  initialShared: MediaGeneration[];
  userId: string;
  initialPrompt: string;
  initialMode: MediaMode | null;
}) {
  const modes = MEDIA_MODES.filter((m) => models.some((x) => x.mode === m));
  const [mode, setMode] = useState<MediaMode | undefined>(
    initialMode && modes.includes(initialMode) ? initialMode : modes[0],
  );
  const modeModels = models.filter((m) => m.mode === mode);
  const [modelId, setModelId] = useState(modeModels[0]?.id ?? "");
  const model = models.find((m) => m.id === modelId);
  const [prompt, setPrompt] = useState(initialPrompt);
  const [values, setValues] = useState<Record<string, unknown>>(() => defaultsOf(model));
  const [files, setFiles] = useState<Record<string, UploadedFile[]>>({});
  const [advanced, setAdvanced] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [tab, setTab] = useState<"mine" | "shared">("mine");
  const [mine, setMine] = useState(initialMine);
  const [shared, setShared] = useState(initialShared);
  const formRef = useRef<HTMLFormElement>(null);

  function selectModel(id: string, keep?: Record<string, unknown>) {
    const m = models.find((x) => x.id === id);
    setModelId(id);
    setValues({ ...defaultsOf(m), ...(keep ?? {}) });
    setFiles({});
  }

  function selectMode(next: MediaMode) {
    setMode(next);
    const first = models.find((m) => m.mode === next);
    if (first) selectModel(first.id);
  }

  // Tự cập nhật các lượt đang chạy của mình
  const pendingIds = useMemo(() => mine.filter((g) => !isTerminal(g.status)).map((g) => g.id), [mine]);
  useEffect(() => {
    if (pendingIds.length === 0) return;
    const timer = setInterval(async () => {
      const updates = await Promise.all(
        pendingIds.map(async (id) => {
          try {
            const res = await fetch(`/api/media/${id}`, { cache: "no-store" });
            if (!res.ok) return null;
            return ((await res.json()) as { generation: MediaGeneration }).generation;
          } catch {
            return null;
          }
        }),
      );
      const byId = new Map(updates.filter(Boolean).map((g) => [g!.id, g!]));
      if (byId.size === 0) return;
      setMine((list) => list.map((g) => byId.get(g.id) ?? g));
      for (const g of byId.values()) {
        if (g.status === "succeeded") toast.success(`${g.modelName}: đã tạo xong.`);
        else if (g.status === "failed" || g.status === "expired") toast.error(`${g.modelName}: tạo không thành công.`);
      }
    }, POLL_MS);
    return () => clearInterval(timer);
  }, [pendingIds]);

  const controls = (model?.controls ?? []).filter((c) => c.key !== "prompt" && (!isFileControl(c) || isImageFileControl(c)));
  const primary = controls.filter((c) => PRIMARY_KEYS.has(c.key) || isImageFileControl(c) || c.required);
  const extra = controls.filter((c) => !primary.includes(c));
  const promptControl = model?.controls.find((c) => c.key === "prompt");
  const unsupportedFiles = (model?.controls ?? []).filter((c) => isFileControl(c) && !isImageFileControl(c));
  const estimate = model ? estimateCostUsd(model, values, prompt) : null;
  const missing = controls.filter((c) =>
    c.required ? (isFileControl(c) ? !(files[c.key]?.length ?? 0) : values[c.key] === undefined) : false,
  );
  const canSubmit =
    Boolean(model) && !submitting && (!promptControl?.required || prompt.trim().length > 0) && missing.length === 0;

  async function submit(e?: React.FormEvent) {
    e?.preventDefault();
    if (!model || !canSubmit) return;
    setSubmitting(true);
    try {
      const res = await fetch("/api/media", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          modelId: model.id,
          prompt: prompt.trim(),
          params: values,
          files: Object.fromEntries(Object.entries(files).map(([k, list]) => [k, list.map((f) => f.path)])),
        }),
      });
      const body = (await res.json().catch(() => ({}))) as { generation?: MediaGeneration; error?: string };
      if (body.generation) {
        setMine((list) => [body.generation!, ...list]);
        setTab("mine");
      }
      if (!res.ok) toast.error(body.error ?? "Không tạo được. Thử lại.");
      else toast.success("Đã gửi yêu cầu — kết quả sẽ hiện ở bên phải.");
    } catch {
      toast.error("Mất kết nối. Kiểm tra mạng rồi thử lại.");
    } finally {
      setSubmitting(false);
    }
  }

  function reuse(g: MediaGeneration) {
    const m = models.find((x) => x.id === g.modelId);
    if (!m) return toast.error("Model này không còn được bật.");
    setMode(m.mode);
    selectModel(m.id, g.params);
    setPrompt(g.prompt);
    formRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  async function toggleShare(g: MediaGeneration) {
    const r = await setGenerationShared(g.id, !g.shared);
    if (!r.ok) return toast.error(r.error);
    const next = { ...g, shared: !g.shared };
    setMine((list) => list.map((x) => (x.id === g.id ? next : x)));
    setShared((list) => (next.shared ? [next, ...list.filter((x) => x.id !== g.id)] : list.filter((x) => x.id !== g.id)));
    toast.success(next.shared ? "Đã chia sẻ cho team." : "Đã huỷ chia sẻ.");
  }

  async function cancel(g: MediaGeneration) {
    const warning =
      "Ngừng chờ lượt này?\n\nNhà cung cấp không cho huỷ từ xa, nên nếu sau đó họ vẫn làm xong thì có thể vẫn bị tính phí.";
    if (!confirm(warning)) return;
    const r = await cancelGeneration(g.id);
    if (!r.ok || !r.data) return toast.error(r.ok ? "Không huỷ được." : r.error);
    const next = r.data;
    setMine((list) => list.map((x) => (x.id === g.id ? next : x)));
    toast.success("Đã huỷ.");
  }

  async function remove(g: MediaGeneration) {
    if (!confirm("Xoá kết quả này khỏi thư viện?")) return;
    const r = await deleteGeneration(g.id);
    if (!r.ok) return toast.error(r.error);
    setMine((list) => list.filter((x) => x.id !== g.id));
    setShared((list) => list.filter((x) => x.id !== g.id));
  }

  const renderControl = (c: MediaControl) =>
    isImageFileControl(c) ? (
      <ImageFilesField
        key={c.key}
        control={c}
        mode={model!.mode}
        files={files[c.key] ?? []}
        onChange={(list) => setFiles((f) => ({ ...f, [c.key]: list }))}
      />
    ) : (
      <ControlField
        key={c.key}
        control={c}
        mode={model!.mode}
        value={values[c.key]}
        onChange={(v) => setValues((prev) => ({ ...prev, [c.key]: v }))}
      />
    );

  const gallery = tab === "mine" ? mine : shared;

  if (models.length === 0) {
    return (
      <div className="flex h-full items-center justify-center p-6 text-center text-sm text-muted-foreground">
        <div className="max-w-sm space-y-2">
          <Sparkles className="mx-auto size-8 text-primary" />
          <p className="font-heading text-lg font-semibold text-foreground">Studio chưa có model nào</p>
          <p>Chủ tài khoản vào Quản trị → Media để chọn model tạo ảnh, video, âm thanh cho team.</p>
        </div>
      </div>
    );
  }

  const modelOptions: PickerOption[] = modeModels.map((m) => ({
    value: m.id,
    label: m.name,
    hint: m.providerName ?? undefined,
    badge: m.tag ?? undefined,
    meta:
      m.priceUsd !== null ? `từ ${formatVnd(m.priceUsd)}/${UNIT_LABELS[m.unit ?? ""] ?? m.unit ?? "lượt"}` : undefined,
  }));

  return (
    <div className="flex h-full flex-col overflow-y-auto lg:flex-row lg:overflow-hidden">
      {/* ------------------------------------------------ Form tạo */}
      <form
        ref={formRef}
        onSubmit={submit}
        className="flex shrink-0 flex-col border-b lg:h-full lg:w-[480px] xl:w-[520px] lg:border-r lg:border-b-0"
      >
        <div className="flex-1 space-y-6 px-5 py-6 [scrollbar-width:thin] sm:px-6 lg:overflow-y-auto">
          <div>
            <h1 className="text-2xl font-bold tracking-tight">Studio</h1>
            <p className="mt-1 text-sm text-muted-foreground">Tạo ảnh, video, giọng đọc và nhạc bằng AI.</p>
          </div>

          <div className="grid gap-1 rounded-xl bg-muted p-1" style={{ gridTemplateColumns: `repeat(${modes.length}, 1fr)` }}>
            {modes.map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => selectMode(m)}
                className={cn(
                  "rounded-lg px-2 py-1.5 text-sm font-medium whitespace-nowrap transition-colors",
                  mode === m ? "bg-background shadow-sm" : "text-muted-foreground hover:text-foreground",
                )}
              >
                {MEDIA_MODE_LABELS[m]}
              </button>
            ))}
          </div>

          <div className="space-y-1.5">
            <p className="text-sm font-medium">Model</p>
            <OptionPicker
              value={modelId}
              options={modelOptions}
              onChange={(id) => selectModel(id)}
              placeholder="Chọn model"
              searchPlaceholder="Tìm model…"
              ariaLabel="Chọn model"
            />
          </div>

          {model && (
            <div className="space-y-1.5">
              <div className="flex items-baseline justify-between">
                <p className="text-sm font-medium">
                  {promptControl ? controlLabel(promptControl, model.mode) : "Mô tả (prompt)"}
                  {promptControl?.required && <span className="text-primary"> *</span>}
                </p>
                <span className="text-xs text-muted-foreground tabular-nums">
                  {prompt.length}/{MAX_PROMPT}
                </span>
              </div>
              <Textarea
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) void submit();
                }}
                rows={5}
                maxLength={MAX_PROMPT}
                placeholder={
                  model.mode === "speech"
                    ? "Dán đoạn kịch bản cần đọc…"
                    : model.mode === "video"
                      ? "VD: Cận cảnh ly cà phê sữa đá trên bàn gỗ, hơi nước ngưng tụ, máy quay lia chậm, ánh nắng sớm…"
                      : "Mô tả chi tiết điều bạn muốn tạo…"
                }
                className="min-h-28 resize-y"
              />
            </div>
          )}

          {primary.map(renderControl)}

          {extra.length > 0 && (
            <div className="space-y-5 rounded-xl border">
              <button
                type="button"
                onClick={() => setAdvanced((v) => !v)}
                className="flex w-full items-center justify-between px-3 py-2.5 text-sm font-medium text-muted-foreground hover:text-foreground"
              >
                Tuỳ chọn nâng cao ({extra.length})
                <ChevronDown className={cn("size-4 transition-transform", advanced && "rotate-180")} />
              </button>
              {advanced && <div className="space-y-5 px-3 pb-3">{extra.map(renderControl)}</div>}
            </div>
          )}

          {unsupportedFiles.length > 0 && (
            <p className="text-xs text-muted-foreground">
              Chưa hỗ trợ tải lên: {unsupportedFiles.map((c) => controlLabel(c, model!.mode)).join(", ")}.
            </p>
          )}
        </div>

        <div className="sticky bottom-0 space-y-2 border-t bg-background/95 px-5 py-4 backdrop-blur sm:px-6 lg:static">
          {missing.length > 0 && (
            <p className="text-xs text-destructive">Cần thêm: {missing.map((c) => controlLabel(c, model!.mode)).join(", ")}</p>
          )}
          <Button type="submit" disabled={!canSubmit} className="h-11 w-full text-base">
            {submitting ? <Loader2 className="animate-spin" /> : <Sparkles />}
            Tạo {mode === "sfx" ? "SFX" : mode ? MEDIA_MODE_LABELS[mode].toLowerCase() : ""}
          </Button>
          <p className="flex justify-between gap-2 text-xs text-muted-foreground">
            <span>
              {estimate !== null ? <>Ước tính ≈ {formatUsdVnd(estimate)}</> : "Chi phí tính theo kết quả thực tế"}
            </span>
            <span className="hidden sm:inline">Ctrl + Enter để tạo</span>
          </p>
        </div>
      </form>

      {/* ------------------------------------------------ Thư viện */}
      <section className="min-w-0 flex-1 px-5 py-6 [scrollbar-width:thin] sm:px-6 lg:overflow-y-auto">
        <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="font-heading text-2xl font-bold tracking-tight">Thư viện</h2>
            <p className="mt-1 text-sm text-muted-foreground">Kết quả tự hiện ở đây khi tạo xong.</p>
          </div>
          <div className="flex items-center gap-1 rounded-xl bg-muted p-1">
            {(
              [
                ["mine", `Của tôi (${mine.length})`],
                ["shared", `Team chia sẻ (${shared.length})`],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setTab(key)}
                className={cn(
                  "rounded-lg px-3 py-1.5 text-sm font-medium whitespace-nowrap transition-colors",
                  tab === key ? "bg-background shadow-sm" : "text-muted-foreground hover:text-foreground",
                )}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {gallery.length === 0 ? (
          <div className="flex min-h-72 flex-col items-center justify-center gap-2 rounded-2xl border border-dashed p-6 text-center text-sm text-muted-foreground">
            <ImageIcon className="size-8 text-muted-foreground/50" />
            {tab === "mine" ? "Chưa có kết quả nào — nhập prompt bên trái và bấm Tạo." : "Chưa ai chia sẻ kết quả nào."}
          </div>
        ) : (
          <div className="grid grid-cols-[repeat(auto-fill,minmax(260px,1fr))] gap-4">
            {gallery.map((g) => (
              <GenerationCard
                key={g.id}
                generation={g}
                mine={g.userId === userId}
                onReuse={reuse}
                onToggleShare={toggleShare}
                onDelete={remove}
                onCancel={cancel}
              />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
