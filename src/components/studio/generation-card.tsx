"use client";

import { useEffect, useState } from "react";
import { AlertCircle, Download, Loader2, RotateCcw, Share2, Trash2, Users, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { formatUsdVnd, isTerminal, MEDIA_MODE_LABELS, type MediaGeneration, type MediaResult } from "@/lib/media/types";
import { cn } from "@/lib/utils";

function useElapsed(from: string, running: boolean) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!running) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [running]);
  const s = Math.max(0, Math.floor((now - Date.parse(from)) / 1000));
  return { text: `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`, seconds: s };
}

// Cố định múi giờ để server (UTC) và trình duyệt hiển thị giống nhau
const timeFmt = new Intl.DateTimeFormat("vi-VN", {
  hour: "2-digit",
  minute: "2-digit",
  day: "2-digit",
  month: "2-digit",
  timeZone: "Asia/Ho_Chi_Minh",
});

function kindOf(r: MediaResult, mode: MediaGeneration["mode"]) {
  const mime = r.mime ?? "";
  if (mime.startsWith("image/")) return "image";
  if (mime.startsWith("video/")) return "video";
  if (mime.startsWith("audio/")) return "audio";
  return mode === "image" ? "image" : mode === "video" ? "video" : "audio";
}

function ResultView({ result, mode, alt }: { result: MediaResult; mode: MediaGeneration["mode"]; alt: string }) {
  const kind = kindOf(result, mode);
  if (kind === "image") {
    return (
      <a href={result.url} target="_blank" rel="noopener noreferrer" className="block overflow-hidden rounded-lg bg-muted">
        {/* eslint-disable-next-line @next/next/no-img-element -- ảnh trên CDN của nhà cung cấp */}
        <img src={result.url} alt={alt} loading="lazy" className="h-auto w-full object-contain" />
      </a>
    );
  }
  if (kind === "video") {
    return <video src={result.url} controls playsInline preload="metadata" className="w-full rounded-lg bg-black" />;
  }
  return <audio src={result.url} controls preload="metadata" className="w-full" />;
}

export function GenerationCard({
  generation: g,
  mine,
  onReuse,
  onToggleShare,
  onDelete,
  onCancel,
}: {
  generation: MediaGeneration;
  mine: boolean;
  onReuse: (g: MediaGeneration) => void;
  onToggleShare: (g: MediaGeneration) => void;
  onDelete: (g: MediaGeneration) => void;
  onCancel: (g: MediaGeneration) => void;
}) {
  const running = !isTerminal(g.status);
  const elapsed = useElapsed(g.createdAt, running);
  const failed = g.status === "failed" || g.status === "expired";
  // Lượt hỏng: chỉ hiện số tiền thật (nếu có), không hiện ước tính
  const cost = failed ? (g.chargedUsd || null) : (g.chargedUsd ?? g.chargeEstimateUsd);

  return (
    <article className="flex flex-col gap-3 rounded-2xl border bg-card p-3">
      <header className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
        <span className="min-w-0 truncate">
          <span className="font-medium text-foreground">{g.modelName}</span> · {MEDIA_MODE_LABELS[g.mode]}
          {!mine && g.creatorName && <> · {g.creatorName}</>}
        </span>
        <span className="shrink-0">{timeFmt.format(new Date(g.createdAt))}</span>
      </header>

      {running && (
        <div className="flex aspect-video flex-col items-center justify-center gap-2 rounded-lg bg-muted text-sm text-muted-foreground">
          <Loader2 className="size-5 animate-spin" />
          <span suppressHydrationWarning>Đang tạo… {elapsed.text}</span>
          {elapsed.seconds > (g.mode === "video" ? 480 : 180) ? (
            <span className="max-w-64 px-2 text-center text-xs" suppressHydrationWarning>
              Nhà cung cấp đang xử lý chậm. Kết quả tự hiện khi xong; quá {g.mode === "video" ? 30 : 20} phút app sẽ
              ngừng chờ.
            </span>
          ) : (
            g.mode === "video" && <span className="text-xs">Video thường mất 1–5 phút</span>
          )}
          {mine && (
            <Button size="xs" variant="outline" onClick={() => onCancel(g)} className="mt-1 bg-background">
              <X />
              Huỷ
            </Button>
          )}
        </div>
      )}

      {failed && (
        <div className="flex items-start gap-2 rounded-lg bg-destructive/10 p-3 text-sm text-destructive">
          <AlertCircle className="mt-0.5 size-4 shrink-0" />
          <div>
            <p>{g.error || (g.status === "expired" ? "Hết thời gian chờ — nhà cung cấp không trả kết quả." : "Tạo không thành công.")}</p>
            {g.chargedUsd === 0 && <p className="mt-1 text-xs opacity-80">Không bị trừ tiền.</p>}
          </div>
        </div>
      )}

      {g.results.length > 0 && (
        <div className={cn("grid gap-2", g.results.length > 1 && g.mode === "image" && "grid-cols-2")}>
          {g.results.map((r) => (
            <ResultView key={r.url} result={r} mode={g.mode} alt={g.prompt.slice(0, 100)} />
          ))}
        </div>
      )}
      {g.status === "partial" && <p className="text-xs text-amber-600">Chỉ tạo được một phần kết quả.</p>}

      {g.prompt && (
        <p className="line-clamp-3 text-sm whitespace-pre-wrap" title={g.prompt}>
          {g.prompt}
        </p>
      )}
      {g.warnings.length > 0 && (
        <p className="text-xs text-amber-600" title={g.warnings.join("\n")}>
          Lưu ý: {g.warnings[0]}
        </p>
      )}

      <footer className="mt-auto flex items-center gap-1 border-t pt-2">
        <span className="mr-auto text-xs text-muted-foreground" title={g.chargedUsd === null ? "Ước tính" : "Chi phí thật"}>
          {cost !== null ? `${g.chargedUsd === null ? "≈ " : ""}${formatUsdVnd(cost)}` : ""}
        </span>
        {g.results.map((r, i) => (
          <Button
            key={r.url}
            size="icon-sm"
            variant="ghost"
            nativeButton={false}
            render={<a href={r.url} target="_blank" rel="noopener noreferrer" download />}
            title={g.results.length > 1 ? `Tải về #${i + 1}` : "Tải về"}
            aria-label="Tải về"
          >
            <Download />
          </Button>
        ))}
        <Button size="icon-sm" variant="ghost" onClick={() => onReuse(g)} title="Dùng lại prompt & tuỳ chọn" aria-label="Dùng lại">
          <RotateCcw />
        </Button>
        {mine && (
          <>
            <Button
              size="icon-sm"
              variant="ghost"
              onClick={() => onToggleShare(g)}
              disabled={running}
              title={g.shared ? "Đang chia sẻ cho team — bấm để huỷ" : "Chia sẻ cho team"}
              aria-label={g.shared ? "Huỷ chia sẻ" : "Chia sẻ cho team"}
              className={g.shared ? "text-brand-accent" : undefined}
            >
              {g.shared ? <Users /> : <Share2 />}
            </Button>
            <Button size="icon-sm" variant="ghost" onClick={() => onDelete(g)} disabled={running} title="Xoá" aria-label="Xoá">
              <Trash2 />
            </Button>
          </>
        )}
      </footer>
    </article>
  );
}
