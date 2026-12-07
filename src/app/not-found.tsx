import Link from "next/link";
import { Button } from "@/components/ui/button";

export default function NotFound() {
  return (
    <div className="flex h-full flex-col items-center justify-center gap-4 p-8 text-center">
      <p className="font-heading text-5xl font-extrabold text-primary">404</p>
      <p className="text-muted-foreground">Không tìm thấy trang hoặc cuộc trò chuyện này.</p>
      <Button nativeButton={false} render={<Link href="/" />}>Về trang chat</Button>
    </div>
  );
}
