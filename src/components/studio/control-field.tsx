"use client";

import { useRef, useState } from "react";
import { ImagePlus, Loader2, X } from "lucide-react";
import { toast } from "sonner";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { createClient } from "@/lib/supabase/client";
import { useApp } from "@/components/layout/app-context";
import { controlLabel, type MediaControl, type MediaMode } from "@/lib/media/types";
import { cn } from "@/lib/utils";

/** Tỉ lệ khung hay dùng khi model không khai báo danh sách */
const COMMON_ASPECTS = ["1:1", "16:9", "9:16", "4:3", "3:4", "21:9"];

export interface UploadedFile {
  path: string;
  previewUrl: string;
  name: string;
}

function Chips({
  values,
  value,
  onChange,
  format = String,
}: {
  values: (string | number)[];
  value: unknown;
  onChange: (v: string | number) => void;
  format?: (v: string | number) => string;
}) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {values.map((v) => (
        <button
          key={String(v)}
          type="button"
          onClick={() => onChange(v)}
          className={cn(
            "h-8 min-w-11 rounded-lg border px-2.5 text-sm transition-colors",
            String(value) === String(v)
              ? "border-primary bg-primary/10 font-medium text-primary"
              : "hover:bg-muted",
          )}
        >
          {format(v)}
        </button>
      ))}
    </div>
  );
}

export function ControlField({
  control: c,
  mode,
  value,
  onChange,
}: {
  control: MediaControl;
  mode: MediaMode;
  value: unknown;
  onChange: (v: unknown) => void;
}) {
  const label = controlLabel(c, mode);
  const wrap = (child: React.ReactNode, hint?: string) => (
    <div className="space-y-1.5">
      <div className="flex items-baseline justify-between gap-2">
        <p className="text-sm font-medium">
          {label}
          {c.required && <span className="text-primary"> *</span>}
        </p>
        {hint && <span className="text-xs text-muted-foreground">{hint}</span>}
      </div>
      {child}
    </div>
  );

  switch (c.type) {
    case "aspect": {
      const values = c.values?.length ? c.values : COMMON_ASPECTS;
      return wrap(<Chips values={values} value={value ?? c.default} onChange={onChange} />);
    }
    case "enum": {
      const values = c.values ?? [];
      if (values.length <= 6) {
        return wrap(
          <Chips values={values} value={value ?? c.default} onChange={onChange} format={(v) => String(v).toUpperCase()} />,
        );
      }
      return wrap(
        <select
          value={String(value ?? c.default ?? "")}
          onChange={(e) => onChange(e.target.value)}
          className="h-9 w-full rounded-lg border border-input bg-transparent px-2 text-sm dark:bg-input/30"
        >
          {values.map((v) => (
            <option key={String(v)} value={String(v)}>
              {String(v)}
            </option>
          ))}
        </select>,
      );
    }
    case "count": {
      const max = Math.min(c.max ?? 4, 8);
      const values = Array.from({ length: max - (c.min ?? 1) + 1 }, (_, i) => (c.min ?? 1) + i);
      return wrap(<Chips values={values} value={value ?? c.default ?? 1} onChange={onChange} />);
    }
    case "duration": {
      const min = c.min ?? 1;
      const max = c.max ?? 10;
      const current = typeof value === "number" ? value : typeof c.default === "number" ? c.default : min;
      return wrap(
        <input
          type="range"
          min={min}
          max={max}
          step={Number.isInteger(min) && Number.isInteger(max) ? 1 : 0.1}
          value={current}
          onChange={(e) => onChange(Number(e.target.value))}
          className="w-full accent-primary"
        />,
        `${current}s (${min}–${max}s)`,
      );
    }
    case "bool":
      return (
        <label className="flex cursor-pointer items-center justify-between gap-3 text-sm">
          <span className="font-medium">{label}</span>
          <Switch checked={Boolean(value ?? c.default)} onCheckedChange={(v) => onChange(v)} />
        </label>
      );
    case "seed":
    case "number":
      return wrap(
        <Input
          type="number"
          min={c.min}
          max={c.max}
          value={value === undefined || value === null ? "" : String(value)}
          onChange={(e) => onChange(e.target.value === "" ? undefined : Number(e.target.value))}
          placeholder={c.type === "seed" ? "Để trống = ngẫu nhiên" : undefined}
          className="h-9"
        />,
      );
    case "voice-list":
      return wrap(
        <select
          value={String(value ?? c.default ?? "")}
          onChange={(e) => onChange(e.target.value)}
          className="h-9 w-full rounded-lg border border-input bg-transparent px-2 text-sm dark:bg-input/30"
        >
          {(c.values ?? []).map((v) => (
            <option key={String(v)} value={String(v)}>
              {String(v).replace(/_/g, " ")}
            </option>
          ))}
        </select>,
      );
    case "longtext":
      return wrap(
        <Textarea
          value={typeof value === "string" ? value : ""}
          onChange={(e) => onChange(e.target.value)}
          rows={3}
          maxLength={3500}
          className="resize-y"
        />,
      );
    default:
      return wrap(
        <Input
          value={typeof value === "string" ? value : ""}
          onChange={(e) => onChange(e.target.value)}
          maxLength={3500}
          className="h-9"
        />,
      );
  }
}

const IMAGE_TYPES = ["image/png", "image/jpeg", "image/webp"];
const MAX_IMAGE_BYTES = 20 * 1024 * 1024;

/** Ô tải ảnh tham chiếu: upload thẳng lên bucket riêng tư <user_id>/media/ */
export function ImageFilesField({
  control: c,
  mode,
  files,
  onChange,
}: {
  control: MediaControl;
  mode: MediaMode;
  files: UploadedFile[];
  onChange: (files: UploadedFile[]) => void;
}) {
  const { user } = useApp();
  const inputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(0);
  const max = c.max ?? 1;

  async function upload(list: FileList | null) {
    if (!list) return;
    const picked = Array.from(list).slice(0, max - files.length);
    const supabase = createClient();
    const added: UploadedFile[] = [];
    for (const file of picked) {
      if (!IMAGE_TYPES.includes(file.type)) {
        toast.error(`${file.name}: chỉ nhận ảnh PNG, JPG, WEBP.`);
        continue;
      }
      if (file.size > MAX_IMAGE_BYTES) {
        toast.error(`${file.name}: ảnh tối đa 20 MB.`);
        continue;
      }
      setUploading((n) => n + 1);
      const ext = file.type.split("/")[1].replace("jpeg", "jpg");
      const path = `${user.id}/media/${crypto.randomUUID()}.${ext}`;
      const { error } = await supabase.storage.from("attachments").upload(path, file, { contentType: file.type });
      setUploading((n) => n - 1);
      if (error) {
        toast.error(`Không tải lên được ${file.name}.`);
        continue;
      }
      added.push({ path, previewUrl: URL.createObjectURL(file), name: file.name });
    }
    if (added.length) onChange([...files, ...added]);
  }

  return (
    <div className="space-y-1.5">
      <div className="flex items-baseline justify-between gap-2">
        <p className="text-sm font-medium">
          {controlLabel(c, mode)}
          {c.required && <span className="text-primary"> *</span>}
        </p>
        <span className="text-xs text-muted-foreground">
          {files.length}/{max} ảnh
        </span>
      </div>
      <div className="flex flex-wrap gap-2">
        {files.map((f) => (
          <div key={f.path} className="group relative size-16 overflow-hidden rounded-lg border">
            {/* eslint-disable-next-line @next/next/no-img-element -- ảnh xem trước cục bộ (blob:) */}
            <img src={f.previewUrl} alt={f.name} className="size-full object-cover" />
            <button
              type="button"
              onClick={() => onChange(files.filter((x) => x.path !== f.path))}
              className="absolute top-0.5 right-0.5 rounded-full bg-black/60 p-0.5 text-white opacity-0 transition-opacity group-hover:opacity-100 focus-visible:opacity-100"
              aria-label={`Bỏ ${f.name}`}
            >
              <X className="size-3" />
            </button>
          </div>
        ))}
        {files.length + uploading < max && (
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            className="flex size-16 flex-col items-center justify-center gap-0.5 rounded-lg border border-dashed text-xs text-muted-foreground transition-colors hover:bg-muted"
          >
            <ImagePlus className="size-4" />
            Thêm
          </button>
        )}
        {uploading > 0 && (
          <div className="flex size-16 items-center justify-center rounded-lg border">
            <Loader2 className="size-4 animate-spin text-muted-foreground" />
          </div>
        )}
      </div>
      <input
        ref={inputRef}
        type="file"
        accept={IMAGE_TYPES.join(",")}
        multiple={max > 1}
        hidden
        onChange={(e) => {
          void upload(e.target.files);
          e.target.value = "";
        }}
      />
    </div>
  );
}
