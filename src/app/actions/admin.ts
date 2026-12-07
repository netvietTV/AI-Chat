"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { getCurrentUser } from "@/lib/auth";
import { encryptSecret, isEncryptionConfigured } from "@/lib/crypto";
import { PROVIDERS } from "@/models.config";

type Result = { ok: true } | { ok: false; error: string };

const NOT_OWNER = "Chỉ Chủ tài khoản được thao tác.";

async function ownerClient() {
  const user = await getCurrentUser();
  if (!user || user.role !== "admin") return null;
  return { user, supabase: await createClient() };
}

function done(): Result {
  // Danh sách model/key ảnh hưởng mọi trang trong app
  revalidatePath("/", "layout");
  return { ok: true };
}

// ------------------------------------------------------------------ API key

const providerSchema = z.enum(PROVIDERS);

export async function saveProviderKey(provider: string, apiKey: string): Promise<Result> {
  const ctx = await ownerClient();
  if (!ctx) return { ok: false, error: NOT_OWNER };

  const p = providerSchema.safeParse(provider);
  if (!p.success) return { ok: false, error: "Hãng AI không hợp lệ." };
  const key = apiKey.trim();
  if (key.length < 20 || key.length > 500 || /\s/.test(key)) {
    return { ok: false, error: "API key không đúng định dạng (dán nguyên key, không có khoảng trắng)." };
  }
  if (!isEncryptionConfigured()) {
    return {
      ok: false,
      error: "Server chưa có APP_ENCRYPTION_KEY nên chưa lưu key được. Xem hướng dẫn trong README.",
    };
  }

  const { error } = await ctx.supabase.from("provider_keys").upsert({
    provider: p.data,
    encrypted_key: encryptSecret(key),
    key_hint: key.slice(-4),
    updated_by: ctx.user.id,
    updated_at: new Date().toISOString(),
  });
  if (error) return { ok: false, error: "Không lưu được API key." };
  return done();
}

export async function deleteProviderKey(provider: string): Promise<Result> {
  const ctx = await ownerClient();
  if (!ctx) return { ok: false, error: NOT_OWNER };
  const p = providerSchema.safeParse(provider);
  if (!p.success) return { ok: false, error: "Hãng AI không hợp lệ." };
  const { error } = await ctx.supabase.from("provider_keys").delete().eq("provider", p.data);
  if (error) return { ok: false, error: "Không xoá được API key." };
  return done();
}
