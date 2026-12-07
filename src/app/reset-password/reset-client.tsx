"use client";

import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { PasswordForm } from "@/components/auth/password-form";

export function ResetPasswordClient({ email }: { email: string }) {
  const router = useRouter();
  return (
    <div className="rounded-2xl border bg-card p-6 shadow-sm">
      <PasswordForm
        email={email}
        requireCurrent={false}
        submitLabel="Lưu và vào app"
        onDone={() => {
          toast.success("Đã đặt mật khẩu mới.");
          router.replace("/");
          router.refresh();
        }}
      />
    </div>
  );
}
