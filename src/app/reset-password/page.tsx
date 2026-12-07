import Image from "next/image";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { ResetPasswordClient } from "./reset-client";

export const metadata = { title: "Đặt mật khẩu mới" };

/** Mở từ link "quên mật khẩu" trong email: /auth/callback đã đổi mã thành phiên đăng nhập trước khi tới đây */
export default async function ResetPasswordPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login?error=reset_expired");

  return (
    <main className="flex min-h-full items-center justify-center bg-muted/60 px-4 py-12">
      <div className="w-full max-w-sm space-y-8">
        <div className="flex flex-col items-center gap-3 text-center">
          <Image src="/logo-netviet.png" alt="NetVietTV" width={1000} height={216} priority className="h-11 w-auto" />
          <div>
            <h1 className="text-2xl font-bold tracking-tight">Đặt mật khẩu mới</h1>
            <p className="mt-1 text-sm text-muted-foreground">Cho tài khoản {user.email}</p>
          </div>
        </div>
        <ResetPasswordClient email={user.email} />
      </div>
    </main>
  );
}
