import Image from "next/image";
import { cn } from "@/lib/utils";

/** Logo chữ N của NetVietTV (ảnh public/logo-mark.png, cắt từ logo gốc) */
export function Logo({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        "flex size-8 shrink-0 items-center justify-center rounded-xl border bg-white p-1 shadow-sm",
        className,
      )}
      aria-hidden
    >
      <Image src="/logo-mark.png" alt="" width={128} height={128} className="size-full object-contain" />
    </span>
  );
}
