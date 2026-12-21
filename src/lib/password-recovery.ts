/**
 * Cookie đánh dấu "đang đặt lại mật khẩu từ link email". Chỉ khi có cookie này mới vào được /reset-password
 * (đặt mật khẩu mới không cần mật khẩu cũ). Sống 15 phút, httpOnly.
 */
export const RECOVERY_COOKIE = "nv_pw_recovery";
export const RECOVERY_COOKIE_MAX_AGE = 15 * 60;

export const recoveryCookieOptions = {
  httpOnly: true,
  sameSite: "lax" as const,
  secure: process.env.NODE_ENV === "production",
  path: "/",
  maxAge: RECOVERY_COOKIE_MAX_AGE,
};
