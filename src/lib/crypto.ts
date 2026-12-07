import "server-only";
import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";

/**
 * Mã hoá API key trước khi lưu database (AES-256-GCM).
 * Khoá lấy từ biến môi trường APP_ENCRYPTION_KEY — chỉ có ở server.
 * Đổi APP_ENCRYPTION_KEY = mọi key đã lưu không giải mã được nữa (phải nhập lại).
 */

function getSecret(): Buffer | null {
  const raw = process.env.APP_ENCRYPTION_KEY?.trim();
  if (!raw || raw.length < 32) return null;
  return createHash("sha256").update(raw).digest();
}

export function isEncryptionConfigured() {
  return getSecret() !== null;
}

export function encryptSecret(plain: string): string {
  const key = getSecret();
  if (!key) throw new Error("APP_ENCRYPTION_KEY chưa được cấu hình");
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const data = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return ["v1", iv.toString("base64"), tag.toString("base64"), data.toString("base64")].join(":");
}

/** Trả null nếu không giải mã được (sai khoá / dữ liệu hỏng) */
export function decryptSecret(payload: string): string | null {
  const key = getSecret();
  if (!key) return null;
  const [version, iv, tag, data] = payload.split(":");
  if (version !== "v1" || !iv || !tag || !data) return null;
  try {
    const decipher = createDecipheriv("aes-256-gcm", key, Buffer.from(iv, "base64"));
    decipher.setAuthTag(Buffer.from(tag, "base64"));
    return Buffer.concat([decipher.update(Buffer.from(data, "base64")), decipher.final()]).toString("utf8");
  } catch {
    return null;
  }
}
