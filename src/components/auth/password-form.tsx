"use client";

import { useState } from "react";
import { Loader2 } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

const MIN_LENGTH = 6;

function translateError(message: string) {
  const m = message.toLowerCase();
  if (m.includes("same") || m.includes("different from the old")) return "Mật khẩu mới phải khác mật khẩu cũ.";
  if (m.includes("weak") || m.includes("at least")) return `Mật khẩu quá yếu — cần ít nhất ${MIN_LENGTH} ký tự.`;
  if (m.includes("session") || m.includes("jwt") || m.includes("expired"))
    return "Phiên đặt lại mật khẩu đã hết hạn. Hãy yêu cầu gửi lại email.";
  if (m.includes("rate limit")) return "Thao tác quá nhiều lần. Đợi vài phút rồi thử lại.";
  return "Không đổi được mật khẩu. Vui lòng thử lại.";
}

/**
 * Đặt mật khẩu mới cho user đang đăng nhập.
 *  - requireCurrent: đổi mật khẩu trong app → bắt nhập mật khẩu hiện tại để xác minh.
 *  - không requireCurrent: dùng sau khi bấm link "quên mật khẩu" trong email.
 */
export function PasswordForm({
  email,
  requireCurrent,
  onDone,
  submitLabel = "Lưu mật khẩu mới",
}: {
  email: string;
  requireCurrent: boolean;
  onDone: () => void | Promise<void>;
  submitLabel?: string;
}) {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (next.length < MIN_LENGTH) return setError(`Mật khẩu mới cần ít nhất ${MIN_LENGTH} ký tự.`);
    if (next !== confirm) return setError("Hai lần nhập mật khẩu mới không khớp.");
    if (requireCurrent && next === current) return setError("Mật khẩu mới phải khác mật khẩu cũ.");

    setLoading(true);
    const supabase = createClient();
    if (requireCurrent) {
      const { error } = await supabase.auth.signInWithPassword({
        email,
        password: current,
      });
      if (error) {
        setLoading(false);
        return setError("Mật khẩu hiện tại không đúng.");
      }
    }
    const { error } = await supabase.auth.updateUser({ password: next });
    if (error) {
      setLoading(false);
      return setError(translateError(error.message));
    }
    setCurrent("");
    setNext("");
    setConfirm("");
    await onDone();
    setLoading(false);
  }

  return (
    <form onSubmit={onSubmit} className="space-y-4">
      {requireCurrent && (
        <div className="space-y-1.5">
          <Label htmlFor="current-password">Mật khẩu hiện tại</Label>
          <Input
            id="current-password"
            type="password"
            autoComplete="current-password"
            required
            value={current}
            onChange={(e) => setCurrent(e.target.value)}
            className="h-10"
          />
        </div>
      )}
      <div className="space-y-1.5">
        <Label htmlFor="new-password">Mật khẩu mới</Label>
        <Input
          id="new-password"
          type="password"
          autoComplete="new-password"
          required
          minLength={MIN_LENGTH}
          value={next}
          onChange={(e) => setNext(e.target.value)}
          className="h-10"
        />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="confirm-password">Nhập lại mật khẩu mới</Label>
        <Input
          id="confirm-password"
          type="password"
          autoComplete="new-password"
          required
          minLength={MIN_LENGTH}
          value={confirm}
          onChange={(e) => setConfirm(e.target.value)}
          className="h-10"
        />
      </div>

      {error && <p className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p>}

      <Button type="submit" className="h-10 w-full" disabled={loading}>
        {loading && <Loader2 className="animate-spin" />}
        {submitLabel}
      </Button>
    </form>
  );
}
