"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { getCurrentUser } from "@/lib/auth";
import { getConnections, type CustomConnection } from "@/lib/ai/providers";
import { fetchAccount, fetchMediaCatalog, MediaApiError, type CatalogModel, type ProviderAccount } from "@/lib/media/provider";
import { GENERATION_COLUMNS, toGeneration, type GenerationRow } from "@/lib/media/data";
import type { MediaGeneration } from "@/lib/media/types";

type Result<T = undefined> = { ok: true; data?: T } | { ok: false; error: string };
const fail = (error: string) => ({ ok: false as const, error });

async function adminConnection(providerId: string): Promise<{ ok: true; conn: CustomConnection } | { ok: false; error: string }> {
  const user = await getCurrentUser();
  if (!user || user.role !== "admin") return fail("Chỉ Chủ tài khoản được thao tác.");
  if (!z.uuid().safeParse(providerId).success) return fail("Dữ liệu không hợp lệ.");
  const conns = await getConnections();
  const conn = conns.custom.get(providerId);
  if (!conn || conn.ownerId !== null || conn.kind !== "openai_compatible") return fail("Nhà cung cấp không tồn tại.");
  if (!conn.key) return fail("Nhà cung cấp này chưa có API key (hoặc không giải mã được).");
  return { ok: true, conn };
}

const errMessage = (e: unknown) => (e instanceof MediaApiError ? e.message : "Không kết nối được tới nhà cung cấp.");

// ------------------------------------------------------------------ Chủ: danh mục + tài khoản

/** Toàn bộ model media nhà cung cấp đang bán (giá theo tài khoản) */
export async function listMediaCatalog(providerId: string): Promise<Result<CatalogModel[]>> {
  const ctx = await adminConnection(providerId);
  if (!ctx.ok) return ctx;
  try {
    return { ok: true, data: await fetchMediaCatalog(ctx.conn) };
  } catch (e) {
    return fail(errMessage(e));
  }
}

/** Số dư, chi tiêu tháng, hạn mức key */
export async function getProviderAccount(providerId: string): Promise<Result<ProviderAccount>> {
  const ctx = await adminConnection(providerId);
  if (!ctx.ok) return ctx;
  try {
    return { ok: true, data: await fetchAccount(ctx.conn) };
  } catch (e) {
    return fail(errMessage(e));
  }
}

const toRow = (m: CatalogModel, providerId: string) => ({
  id: m.id,
  custom_provider_id: providerId,
  name: m.name,
  mode: m.mode,
  provider_name: m.providerName,
  unit: m.unit,
  price_usd: m.priceUsd,
  rates: m.rates,
  controls: m.controls,
  capabilities: m.capabilities,
  tag: m.tag,
});

/** Thêm model đã chọn (lấy lại thông tin mới nhất từ nhà cung cấp, không tin dữ liệu client gửi) */
export async function addMediaModels(providerId: string, ids: string[]): Promise<Result<number>> {
  const ctx = await adminConnection(providerId);
  if (!ctx.ok) return ctx;
  const parsed = z.array(z.string().min(1).max(200)).min(1).max(300).safeParse(ids);
  if (!parsed.success) return fail("Chọn ít nhất 1 model.");
  try {
    const catalog = await fetchMediaCatalog(ctx.conn);
    const wanted = new Set(parsed.data);
    const rows = catalog.filter((m) => wanted.has(m.id)).map((m) => toRow(m, providerId));
    if (rows.length === 0) return fail("Không tìm thấy model đã chọn ở nhà cung cấp.");
    const supabase = await createClient();
    const { error } = await supabase.from("media_models").upsert(rows, { onConflict: "id" });
    if (error) return fail("Không lưu được model.");
    revalidatePath("/admin");
    revalidatePath("/studio");
    return { ok: true, data: rows.length };
  } catch (e) {
    return fail(errMessage(e));
  }
}

/** Cập nhật giá, tuỳ chọn của các model đã thêm theo danh mục mới nhất */
export async function refreshMediaModels(providerId: string): Promise<Result<{ updated: number; missing: number }>> {
  const ctx = await adminConnection(providerId);
  if (!ctx.ok) return ctx;
  try {
    const supabase = await createClient();
    const [catalog, { data: existing }] = await Promise.all([
      fetchMediaCatalog(ctx.conn),
      supabase.from("media_models").select("id").eq("custom_provider_id", providerId),
    ]);
    const byId = new Map(catalog.map((m) => [m.id, m]));
    const ids = (existing ?? []).map((r) => r.id as string);
    const rows = ids.flatMap((id) => {
      const m = byId.get(id);
      return m ? [toRow(m, providerId)] : [];
    });
    if (rows.length > 0) {
      const { error } = await supabase.from("media_models").upsert(rows, { onConflict: "id" });
      if (error) return fail("Không cập nhật được model.");
    }
    revalidatePath("/admin");
    revalidatePath("/studio");
    return { ok: true, data: { updated: rows.length, missing: ids.length - rows.length } };
  } catch (e) {
    return fail(errMessage(e));
  }
}

export async function setMediaModelEnabled(id: string, enabled: boolean): Promise<Result> {
  const user = await getCurrentUser();
  if (!user || user.role !== "admin") return fail("Chỉ Chủ tài khoản được thao tác.");
  const supabase = await createClient();
  const { error } = await supabase.from("media_models").update({ enabled }).eq("id", id);
  if (error) return fail("Không cập nhật được model.");
  revalidatePath("/admin");
  revalidatePath("/studio");
  return { ok: true };
}

export async function deleteMediaModel(id: string): Promise<Result> {
  const user = await getCurrentUser();
  if (!user || user.role !== "admin") return fail("Chỉ Chủ tài khoản được thao tác.");
  const supabase = await createClient();
  const { error } = await supabase.from("media_models").delete().eq("id", id);
  if (error) return fail("Không xoá được model.");
  revalidatePath("/admin");
  revalidatePath("/studio");
  return { ok: true };
}

// ------------------------------------------------------------------ Thành viên: kết quả của mình

export async function setGenerationShared(id: string, shared: boolean): Promise<Result> {
  const user = await getCurrentUser();
  if (!user) return fail("Bạn cần đăng nhập lại.");
  if (!z.uuid().safeParse(id).success) return fail("Dữ liệu không hợp lệ.");
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("media_generations")
    .update({ shared })
    .eq("id", id)
    .eq("user_id", user.id)
    .select("id")
    .maybeSingle();
  if (error || !data) return fail("Không cập nhật được.");
  return { ok: true };
}

/** Ngừng chờ 1 lượt đang tạo. Nhà cung cấp không có lệnh huỷ nên chỉ dừng phía app. */
export async function cancelGeneration(id: string): Promise<Result<MediaGeneration>> {
  const user = await getCurrentUser();
  if (!user) return fail("Bạn cần đăng nhập lại.");
  if (!z.uuid().safeParse(id).success) return fail("Dữ liệu không hợp lệ.");
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("media_generations")
    .update({
      status: "failed",
      error: "Đã huỷ — app ngừng chờ kết quả.",
      completed_at: new Date().toISOString(),
    })
    .eq("id", id)
    .eq("user_id", user.id)
    .in("status", ["pending", "processing"])
    .select(GENERATION_COLUMNS)
    .maybeSingle();
  if (error) return fail("Không huỷ được.");
  if (!data) return fail("Lượt này đã xong hoặc không còn nữa.");
  return { ok: true, data: toGeneration(data as GenerationRow) };
}

export async function deleteGeneration(id: string): Promise<Result> {
  const user = await getCurrentUser();
  if (!user) return fail("Bạn cần đăng nhập lại.");
  if (!z.uuid().safeParse(id).success) return fail("Dữ liệu không hợp lệ.");
  const supabase = await createClient();
  const { data: row } = await supabase
    .from("media_generations")
    .select("reference_paths")
    .eq("id", id)
    .eq("user_id", user.id)
    .maybeSingle();
  if (!row) return fail("Không tìm thấy.");
  const { error } = await supabase.from("media_generations").delete().eq("id", id).eq("user_id", user.id);
  if (error) return fail("Không xoá được.");
  // Dọn ảnh tham chiếu đã tải lên (nếu có)
  const paths = ((row.reference_paths as string[] | null) ?? []).filter((p) => p.startsWith(`${user.id}/`));
  if (paths.length) await supabase.storage.from("attachments").remove(paths);
  return { ok: true };
}
