"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, MailCheck } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { requestPasswordReset } from "@/app/actions/password-recovery";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";

type Mode = "signin" | "signup" | "forgot";

function translateAuthError(message: string) {
  const m = message.toLowerCase();
  if (m.includes("database error") || m.includes("email_not_allowed"))
    return "Không tạo được tài khoản với email này. Thử lại hoặc liên hệ Chủ tài khoản.";
  if (m.includes("invalid login credentials")) return "Email hoặc mật khẩu không đúng.";
  if (m.includes("email not confirmed")) return "Bạn chưa xác nhận email. Kiểm tra hộp thư (cả mục Spam).";
  if (m.includes("already registered")) return "Email này đã có tài khoản — hãy chuyển sang Đăng nhập.";
  if (m.includes("password") && m.includes("6")) return "Mật khẩu cần ít nhất 6 ký tự.";
  const wait = m.match(/after (\d+) seconds?/);
  if (wait) return `Vui lòng đợi ${wait[1]} giây rồi gửi lại.`;
  if (m.includes("rate limit")) return "Gửi quá nhiều email trong thời gian ngắn. Đợi vài phút rồi thử lại.";
  if (m.includes("invalid") && m.includes("email")) return "Email không hợp lệ.";
  return "Có lỗi xảy ra. Vui lòng thử lại.";
}

/** Supabase chỉ cho gửi lại email đặt lại mật khẩu sau ~60 giây */
const RESEND_COOLDOWN = 60;

export function LoginForm({
  initialError,
  initialMode = "signin",
}: {
  initialError: string | null;
  initialMode?: Mode;
}) {
  const router = useRouter();
  const [mode, setMode] = useState<Mode>(initialMode);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [cooldown, setCooldown] = useState(0);

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState<"email" | null>(null);
  const [error, setError] = useState<string | null>(initialError);
  const [info, setInfo] = useState<string | null>(null);

  async function sendResetEmail(target: string) {
    setError(null);
    setInfo(null);
    setLoading("email");
    // Gửi từ server (không PKCE) → email mẫu {{ .RedirectTo }}?token_hash=… → /auth/confirm, mở trên máy nào cũng được
    const { error } = await requestPasswordReset(target).catch(() => ({ error: "network" }));
    setLoading(null);
    if (error) return setError(translateAuthError(error));
    // Không tiết lộ email có tồn tại hay không
    setSentTo(target);
    setCooldown(RESEND_COOLDOWN);
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (mode === "forgot") return sendResetEmail(email.trim());
    setError(null);
    setInfo(null);
    setLoading("email");
    const supabase = createClient();

    if (mode === "signin") {
      const { error } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      });
      setLoading(null);
      if (error) return setError(translateAuthError(error.message));
      router.replace("/");
      router.refresh();
      return;
    }

    const { data, error } = await supabase.auth.signUp({
      email: email.trim(),
      password,
      options: { emailRedirectTo: `${window.location.origin}/auth/callback` },
    });
    setLoading(null);
    if (error) return setError(translateAuthError(error.message));
    if (data.session) {
      router.replace("/");
      router.refresh();
    } else {
      setInfo("Đã gửi email xác nhận. Mở hộp thư và bấm vào liên kết để hoàn tất đăng ký.");
    }
  }

  function switchMode(m: Mode) {
    setMode(m);
    setError(null);
    setInfo(null);
    setSentTo(null);
  }

  if (mode === "forgot" && sentTo) {
    return (
      <div className="space-y-5 rounded-2xl border bg-card p-6 text-center shadow-sm">
        <MailCheck className="mx-auto size-10 text-brand-accent" />
        <div className="space-y-2">
          <h2 className="font-heading text-base font-semibold">Kiểm tra hộp thư của bạn</h2>
          <p className="text-sm text-muted-foreground">
            Nếu <span className="font-medium text-foreground">{sentTo}</span> đã có tài khoản, email đặt lại mật khẩu
            sẽ đến trong vài phút. Xem cả mục Spam/Quảng cáo.
          </p>
          <p className="text-sm text-muted-foreground">
            Link dùng được 1 lần, hết hạn sau 1 giờ, mở trên điện thoại hay máy tính đều được.
          </p>
        </div>
        {error && <p className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p>}
        <Button
          variant="outline"
          className="h-10 w-full"
          disabled={cooldown > 0 || loading !== null}
          onClick={() => sendResetEmail(sentTo)}
        >
          {loading === "email" && <Loader2 className="animate-spin" />}
          {cooldown > 0 ? `Gửi lại sau ${cooldown} giây` : "Gửi lại email"}
        </Button>
        <div className="flex justify-between text-sm">
          <button type="button" onClick={() => setSentTo(null)} className="text-muted-foreground hover:text-foreground">
            Đổi email khác
          </button>
          <button type="button" onClick={() => switchMode("signin")} className="text-muted-foreground hover:text-foreground">
            ← Quay lại đăng nhập
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5 rounded-2xl border bg-card p-6 shadow-sm">
      {mode === "forgot" ? (
        <div>
          <h2 className="font-heading text-base font-semibold">Quên mật khẩu</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Nhập email đã đăng ký, chúng tôi sẽ gửi link đặt mật khẩu mới.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-2 rounded-lg bg-muted p-1 text-sm">
          {(["signin", "signup"] as const).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => switchMode(m)}
              className={cn(
                "rounded-md py-1.5 font-medium transition-colors",
                mode === m ? "bg-background shadow-sm" : "text-muted-foreground hover:text-foreground",
              )}
            >
              {m === "signin" ? "Đăng nhập" : "Đăng ký"}
            </button>
          ))}
        </div>
      )}

      <form onSubmit={onSubmit} className="space-y-4">
        <div className="space-y-1.5">
          <Label htmlFor="email">Email</Label>
          <Input
            id="email"
            type="email"
            autoComplete="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="ten@congty.vn"
            className="h-10"
          />
        </div>
        {mode !== "forgot" && (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <Label htmlFor="password">Mật khẩu</Label>
              {mode === "signin" && (
                <button
                  type="button"
                  onClick={() => switchMode("forgot")}
                  className="text-xs text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
                >
                  Quên mật khẩu?
                </button>
              )}
            </div>
            <Input
              id="password"
              type="password"
              autoComplete={mode === "signin" ? "current-password" : "new-password"}
              required
              minLength={6}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="h-10"
            />
          </div>
        )}

        {error && <p className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p>}
        {info && <p className="rounded-md bg-brand-accent/10 px-3 py-2 text-sm text-brand-accent">{info}</p>}

        <Button type="submit" className="h-10 w-full" disabled={loading !== null}>
          {loading === "email" && <Loader2 className="animate-spin" />}
          {mode === "signin" ? "Đăng nhập" : mode === "signup" ? "Tạo tài khoản" : "Gửi link đặt lại mật khẩu"}
        </Button>
        {mode === "forgot" && (
          <button
            type="button"
            onClick={() => switchMode("signin")}
            className="w-full text-center text-sm text-muted-foreground hover:text-foreground"
          >
            ← Quay lại đăng nhập
          </button>
        )}
      </form>
    </div>
  );
}
