"use client";

import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { PasswordForm } from "@/components/auth/password-form";
import { finishRecovery } from "@/app/actions/password-recovery";

export function ResetPasswordClient({ email }: { email: string }) {
  const router = useRouter();
  return (
    <div className="rounded-2xl border bg-card p-6 shadow-sm">
      <PasswordForm
        email={email}
        requireCurrent={false}
        submitLabel="Lưu và vào app"
        onDone={async () => {
          await finishRecovery().catch(() => {});
          toast.success("Đã đặt mật khẩu mới. Các thiết bị khác đã được đăng xuất.");
          router.replace("/");
          router.refresh();
        }}
      />
    </div>
  );
}
