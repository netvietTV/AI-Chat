"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { KeyRound, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { verifyRecoveryToken } from "@/app/actions/password-recovery";

export function ConfirmRecovery({ tokenHash }: { tokenHash: string }) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function onContinue() {
    setError(null);
    startTransition(async () => {
      // Thành công thì server tự chuyển sang /reset-password
      const res = await verifyRecoveryToken(tokenHash);
      if (res?.error) setError(res.error);
    });
  }

  return (
    <>
      <p className="text-sm text-muted-foreground">
        Bấm nút bên dưới để xác nhận và đặt mật khẩu mới cho tài khoản của bạn. Link chỉ dùng được một lần.
      </p>
      {error && <p className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p>}
      {error ? (
        <Link href="/login?forgot=1" className="block text-center text-sm font-medium text-primary hover:underline">
          Gửi lại email đặt lại mật khẩu
        </Link>
      ) : (
        <Button className="h-10 w-full" onClick={onContinue} disabled={pending}>
          {pending ? <Loader2 className="animate-spin" /> : <KeyRound />}
          Tiếp tục đặt mật khẩu mới
        </Button>
      )}
    </>
  );
}
