"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { RECOVERY_COOKIE, recoveryCookieOptions } from "@/lib/password-recovery";

const tokenSchema = z.string().trim().min(10).max(500);

/**
 * Xác minh link quên mật khẩu (token_hash trong email) → tạo phiên đăng nhập → sang /reset-password.
 * Chạy khi người dùng BẤM NÚT (không chạy khi mở link) để máy quét link của Gmail/Outlook không làm link hết hạn.
 * Không cần PKCE nên mở link trên máy/trình duyệt khác vẫn được.
 */
export async function verifyRecoveryToken(tokenHash: string): Promise<{ error: string }> {
  const parsed = tokenSchema.safeParse(tokenHash);
  if (!parsed.success) return { error: "Link không hợp lệ. Hãy yêu cầu gửi lại email." };

  const supabase = await createClient();
  const { error } = await supabase.auth.verifyOtp({ type: "recovery", token_hash: parsed.data });
  if (error) {
    // Ghi lý do thật (không có token/mật khẩu) để chẩn đoán trên Vercel Logs
    const code = "code" in error && typeof error.code === "string" ? error.code : undefined;
    console.error(
      `[auth/confirm] verifyOtp failed: status=${error.status ?? "-"} code=${code ?? "-"} message="${error.message.slice(0, 200)}"`,
    );
    const tag = ` (Mã lỗi: ${[error.status, code].filter(Boolean).join(" ") || "không rõ"})`;
    const m = error.message.toLowerCase();
    if (m.includes("rate limit") || code === "over_request_rate_limit")
      return { error: "Thao tác quá nhiều lần. Đợi vài phút rồi thử lại." + tag };
    return { error: "Link đã hết hạn hoặc đã được dùng. Hãy yêu cầu gửi lại email đặt lại mật khẩu." + tag };
  }

  (await cookies()).set(RECOVERY_COOKIE, "1", recoveryCookieOptions);
  redirect("/reset-password");
}

/** Gọi sau khi đặt mật khẩu mới thành công: đăng xuất các thiết bị khác, xoá cookie đặt lại mật khẩu */
export async function finishRecovery(): Promise<void> {
  const supabase = await createClient();
  await supabase.auth.signOut({ scope: "others" });
  (await cookies()).delete(RECOVERY_COOKIE);
}
