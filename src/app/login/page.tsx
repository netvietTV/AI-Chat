import { LoginForm } from "./login-form";
import { Logo } from "@/components/logo";

const ERRORS: Record<string, string> = {
  not_allowed: "Email của bạn chưa được cấp quyền truy cập. Liên hệ admin để được thêm vào danh sách.",
  auth_failed: "Đăng nhập không thành công. Vui lòng thử lại.",
};

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  const errorMessage = error ? (ERRORS[error] ?? ERRORS.auth_failed) : null;

  return (
    <main className="flex min-h-full items-center justify-center bg-muted/60 px-4 py-12">
      <div className="w-full max-w-sm space-y-8">
        <div className="flex flex-col items-center gap-3 text-center">
          <Logo className="size-12" />
          <div>
            <h1 className="text-2xl font-bold tracking-tight">NetViet AI Studio</h1>
            <p className="mt-1 text-sm text-muted-foreground">Chat AI đa mô hình cho team marketing & video</p>
          </div>
        </div>
        <LoginForm initialError={errorMessage} />
        <p className="text-center text-xs text-muted-foreground">Ứng dụng nội bộ — chỉ email được cấp quyền mới đăng nhập được.</p>
      </div>
    </main>
  );
}
