import Image from "next/image";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ConfirmRecovery } from "./confirm-recovery";

export const metadata = { title: "Đặt lại mật khẩu" };

/**
 * Link trong email quên mật khẩu trỏ về đây: /auth/confirm?token_hash=…&type=recovery
 * Trang chỉ hiện nút xác nhận; token chỉ bị dùng khi người dùng bấm nút.
 */
export default async function ConfirmPage({
  searchParams,
}: {
  searchParams: Promise<{ token_hash?: string; type?: string; code?: string; error_description?: string }>;
}) {
  const { token_hash: tokenHash, type, code, error_description: errorDescription } = await searchParams;
  // Mẫu email chưa đổi → Supabase gửi kiểu PKCE (?code=) → xử lý như cũ ở /auth/callback
  if (code) redirect(`/auth/callback?code=${encodeURIComponent(code)}&next=/reset-password`);
  if (errorDescription) redirect("/login?error=reset_expired");
  const valid = Boolean(tokenHash) && type === "recovery";

  return (
    <main className="flex min-h-full items-center justify-center bg-muted/60 px-4 py-12">
      <div className="w-full max-w-sm space-y-8">
        <div className="flex flex-col items-center gap-3 text-center">
          <Image src="/logo-netviet.png" alt="NetVietTV" width={1000} height={216} priority className="h-11 w-auto" />
          <div>
            <h1 className="text-2xl font-bold tracking-tight">Đặt lại mật khẩu</h1>
            <p className="mt-1 text-sm text-muted-foreground">NetViet AI Studio</p>
          </div>
        </div>
        <div className="space-y-4 rounded-2xl border bg-card p-6 shadow-sm">
          {valid ? (
            <ConfirmRecovery tokenHash={tokenHash!} />
          ) : (
            <>
              <p className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">
                Link không hợp lệ hoặc thiếu thông tin. Hãy mở đúng link trong email mới nhất.
              </p>
              <Link href="/login?forgot=1" className="block text-center text-sm font-medium text-primary hover:underline">
                Gửi lại email đặt lại mật khẩu
              </Link>
            </>
          )}
        </div>
      </div>
    </main>
  );
}
