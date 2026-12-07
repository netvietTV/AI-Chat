import { redirect } from "next/navigation";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { Logo } from "@/components/logo";

export const dynamic = "force-dynamic";

/** Trang hướng dẫn khi chưa điền biến môi trường Supabase */
export default function SetupPage() {
  if (isSupabaseConfigured) redirect("/");

  return (
    <main className="mx-auto max-w-2xl space-y-6 px-6 py-16">
      <div className="flex items-center gap-3">
        <Logo />
        <h1 className="text-2xl font-bold">Chưa cấu hình xong</h1>
      </div>
      <p className="text-muted-foreground">
        App chưa kết nối được Supabase. Làm theo các bước sau (chi tiết trong file <code>README.md</code>):
      </p>
      <ol className="list-decimal space-y-3 pl-5">
        <li>
          Copy file <code>.env.example</code> thành <code>.env.local</code> ở thư mục gốc dự án.
        </li>
        <li>
          Điền <code>NEXT_PUBLIC_SUPABASE_URL</code> và <code>NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY</code> (lấy trong
          Supabase → Project Settings → API Keys).
        </li>
        <li>Chạy 2 file SQL trong thư mục <code>supabase/migrations</code> bằng SQL Editor của Supabase.</li>
        <li>
          Tắt server (<kbd>Ctrl</kbd>+<kbd>C</kbd>) rồi chạy lại <code>npm run dev</code>.
        </li>
      </ol>
    </main>
  );
}
