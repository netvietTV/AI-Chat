import { Skeleton } from "@/components/ui/skeleton";

/** Hiện ngay khi bấm sang trang khác, trong lúc server đang tải dữ liệu */
export function ListPageSkeleton() {
  return (
    <div className="h-full overflow-hidden" aria-busy="true" aria-label="Đang tải">
      <div className="mx-auto max-w-5xl space-y-6 px-4 py-8 sm:px-6">
        <div className="space-y-2">
          <Skeleton className="h-7 w-48" />
          <Skeleton className="h-4 w-80 max-w-full" />
        </div>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 6 }, (_, i) => (
            <Skeleton key={i} className="h-36 rounded-2xl" />
          ))}
        </div>
      </div>
    </div>
  );
}

export function ChatSkeleton() {
  return (
    <div className="flex h-full flex-col" aria-busy="true" aria-label="Đang tải">
      <div className="mx-auto w-full max-w-3xl flex-1 space-y-6 px-4 py-8">
        <Skeleton className="ml-auto h-12 w-2/3 rounded-2xl" />
        <div className="space-y-2">
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-4 w-11/12" />
          <Skeleton className="h-4 w-4/5" />
        </div>
        <Skeleton className="ml-auto h-10 w-1/2 rounded-2xl" />
        <div className="space-y-2">
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-4 w-3/4" />
        </div>
      </div>
      <div className="mx-auto w-full max-w-3xl px-4 pb-6">
        <Skeleton className="h-28 w-full rounded-2xl" />
      </div>
    </div>
  );
}
