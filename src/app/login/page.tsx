import { LoginForm } from "./login-form";
import Image from "next/image";

const ERRORS: Record<string, string> = {
  not_allowed: "Tài khoản của bạn không truy cập được app. Liên hệ Chủ tài khoản.",
  auth_failed: "Đăng nhập không thành công. Vui lòng thử lại.",
  reset_expired:
    "Link đặt lại mật khẩu đã hết hạn hoặc không hợp lệ (cần mở trên cùng trình duyệt đã yêu cầu). Hãy bấm “Quên mật khẩu?” để gửi lại.",
};

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  const errorMessage = error ? (ERRORS[error] ?? ERRORS.auth_failed) : null;

  return (
    <main className="flex min-h-full items-center justify-center bg-muted/60 px-4 py-12">
      <div className="w-full max-w-sm space-y-8">
        <div className="flex flex-col items-center gap-3 text-center">
          <Image src="/logo-netviet.png" alt="NetVietTV" width={1000} height={216} priority className="h-11 w-auto" />
          <div>
            <h1 className="text-2xl font-bold tracking-tight">NetViet AI Studio</h1>
            <p className="mt-1 text-sm text-muted-foreground">Chat AI đa mô hình cho team marketing & video</p>
          </div>
        </div>
        <LoginForm initialError={errorMessage} />
        <p className="text-center text-xs text-muted-foreground">Chưa có tài khoản? Chọn tab Đăng ký.</p>
      </div>
    </main>
  );
}
