import { cn } from "@/lib/utils";

export function Logo({ className }: { className?: string }) {
  return (
    <div
      className={cn(
        "flex size-8 shrink-0 items-center justify-center rounded-xl bg-brand font-heading text-sm font-extrabold text-white shadow-sm",
        className,
      )}
      aria-hidden
    >
      <span className="tracking-tighter">N</span>
      <span className="-ml-px text-brand-secondary">.</span>
    </div>
  );
}
