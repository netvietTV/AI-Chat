"use client";

import { toast } from "sonner";
import { PageHeader } from "@/components/page-header";
import { PasswordForm } from "@/components/auth/password-form";

export function AccountClient({ email, role }: { email: string; role: string }) {
  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-5xl space-y-8 px-4 py-8 sm:px-6">
        <PageHeader title="Tài khoản" description={`${email} · ${role === "admin" ? "Chủ" : "Thành viên"}`} />
        <section className="max-w-md space-y-4 rounded-2xl border p-6">
          <div>
            <h2 className="font-heading text-lg font-semibold">Đổi mật khẩu</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Nhập mật khẩu hiện tại để xác minh, rồi đặt mật khẩu mới.
            </p>
          </div>
          <PasswordForm email={email} requireCurrent onDone={() => void toast.success("Đã đổi mật khẩu.")} />
        </section>
      </div>
    </div>
  );
}
