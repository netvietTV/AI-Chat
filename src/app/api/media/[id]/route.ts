import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { getCurrentUser } from "@/lib/auth";
import { getConnections } from "@/lib/ai/providers";
import { GENERATION_COLUMNS, toGeneration, type GenerationRow } from "@/lib/media/data";
import { getGeneration, MediaApiError } from "@/lib/media/provider";
import { isTerminal, type GenerationStatus } from "@/lib/media/types";

export const runtime = "nodejs";

/** Không hỏi lại nhà cung cấp nếu vừa cập nhật trong khoảng này */
const MIN_REFRESH_MS = 2_000;
/** Yêu cầu chưa gửi được lên nhà cung cấp sau chừng này thì coi như lỗi */
const STALE_PENDING_MS = 3 * 60_000;
/** Nhà cung cấp quá chừng này chưa trả kết quả thì app ngừng chờ (video lâu hơn) */
const GIVE_UP_MS = { video: 30 * 60_000, other: 20 * 60_000 };

const jsonError = (error: string, status: number) => NextResponse.json({ error }, { status });

/** Đọc 1 lượt tạo; nếu của mình và chưa xong thì hỏi nhà cung cấp và cập nhật */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user) return jsonError("Bạn cần đăng nhập lại.", 401);
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) return jsonError("Không tìm thấy.", 404);

  const supabase = await createClient();
  const { data } = await supabase.from("media_generations").select(GENERATION_COLUMNS).eq("id", id).maybeSingle();
  if (!data) return jsonError("Không tìm thấy.", 404);
  const row = data as GenerationRow;
  const status = row.status as GenerationStatus;

  if (isTerminal(status) || row.user_id !== user.id || Date.now() - Date.parse(row.updated_at) < MIN_REFRESH_MS) {
    return NextResponse.json({ generation: toGeneration(row) });
  }

  const update = async (patch: Record<string, unknown>) => {
    const { data: updated } = await supabase
      .from("media_generations")
      .update(patch)
      .eq("id", id)
      .select(GENERATION_COLUMNS)
      .single();
    return NextResponse.json({ generation: toGeneration((updated ?? row) as GenerationRow) });
  };

  if (!row.provider_generation_id) {
    if (Date.now() - Date.parse(row.created_at) > STALE_PENDING_MS) {
      return update({
        status: "failed",
        error: "Yêu cầu không gửi được tới nhà cung cấp.",
        charged_usd: 0,
        completed_at: new Date().toISOString(),
      });
    }
    return NextResponse.json({ generation: toGeneration(row) });
  }

  const giveUpMs = row.mode === "video" ? GIVE_UP_MS.video : GIVE_UP_MS.other;
  if (Date.now() - Date.parse(row.created_at) > giveUpMs) {
    return update({
      status: "expired",
      error: `Quá ${giveUpMs / 60_000} phút nhà cung cấp vẫn chưa trả kết quả nên app đã ngừng chờ.`,
      completed_at: new Date().toISOString(),
    });
  }

  const conns = await getConnections();
  const conn = row.custom_provider_id ? conns.custom.get(row.custom_provider_id) : undefined;
  if (!conn || !conn.key) return NextResponse.json({ generation: toGeneration(row) });

  try {
    const remote = await getGeneration(conn, row.provider_generation_id);
    const terminal = isTerminal(remote.status);
    return update({
      status: remote.status,
      charged_usd: remote.chargedUsd,
      results: remote.results,
      warnings: remote.warnings.length ? remote.warnings : (row.warnings ?? []),
      error: remote.error,
      completed_at: terminal ? new Date().toISOString() : null,
    });
  } catch (e) {
    if (e instanceof MediaApiError && e.code === "not_found") {
      return update({ status: "failed", error: e.message, completed_at: new Date().toISOString() });
    }
    // Lỗi tạm thời: trả trạng thái cũ, trình duyệt hỏi lại sau
    return NextResponse.json({ generation: toGeneration(row) });
  }
}
