import "server-only";
import type { CustomConnection } from "@/lib/ai/providers";
import type { GenerationStatus, MediaControl, MediaMode, MediaRate, MediaResult } from "@/lib/media/types";
import { MEDIA_MODES } from "@/lib/media/types";

/**
 * Gọi API tạo media của nhà cung cấp (kiểu Livecode: POST /generations → 202 + id, rồi GET /generations/{id}).
 * Chỉ chạy ở server; key lấy từ kết nối đã giải mã, không bao giờ ghi log.
 */

export class MediaApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code: string | null,
  ) {
    super(message);
  }
}

/** Thông báo tiếng Việt dễ hiểu theo mã lỗi của nhà cung cấp */
export function translateMediaError(status: number, code: string | null, raw: string): string {
  switch (code) {
    case "insufficient_funds":
      return "Quỹ API đã hết tiền. Báo Chủ tài khoản nạp thêm.";
    case "monthly_cap_reached":
      return "API key đã chạm hạn mức chi tiêu của tháng. Báo Chủ tài khoản nâng hạn mức.";
    case "invalid_api_key":
      return "API key của nhà cung cấp không hợp lệ hoặc đã bị thu hồi. Báo Chủ tài khoản.";
    case "tenant_unavailable":
      return "Tài khoản nhà cung cấp đang bị tạm khoá. Báo Chủ tài khoản.";
    case "rate_limited":
      return "Đang gửi quá nhiều yêu cầu. Đợi một chút rồi thử lại.";
    case "not_found":
      return "Không tìm thấy lượt tạo này ở nhà cung cấp.";
    case "not_configured":
      return "Nhà cung cấp tạm thời không tạo media được. Thử lại sau.";
    case "upstream_error":
      return "Máy chủ của hãng AI đang lỗi (không bị trừ tiền). Thử lại sau.";
  }
  if (status === 400) return `Yêu cầu không hợp lệ: ${raw}`;
  if (status === 401 || status === 403) return "API key không hợp lệ. Báo Chủ tài khoản.";
  if (status === 402) return "Quỹ API đã hết tiền. Báo Chủ tài khoản nạp thêm.";
  if (status === 429) return "Đang gửi quá nhiều yêu cầu. Đợi một chút rồi thử lại.";
  if (status >= 500) return "Nhà cung cấp đang lỗi. Thử lại sau.";
  return raw || "Có lỗi xảy ra khi gọi nhà cung cấp.";
}

async function call<T>(
  conn: CustomConnection,
  path: string,
  init: { method?: "GET" | "POST"; body?: unknown; idempotencyKey?: string; timeoutMs?: number } = {},
): Promise<T> {
  if (!conn.baseURL || !conn.key) throw new MediaApiError("Nhà cung cấp chưa có Base URL hoặc API key.", 0, null);
  const headers: Record<string, string> = { Authorization: `Bearer ${conn.key}`, Accept: "application/json" };
  if (init.body !== undefined) headers["Content-Type"] = "application/json";
  if (init.idempotencyKey) headers["Idempotency-Key"] = init.idempotencyKey;

  // POST chỉ được thử lại khi có Idempotency-Key (thử lại không mua lần 2)
  const retriable = init.method !== "POST" || Boolean(init.idempotencyKey);
  for (let attempt = 0; ; attempt++) {
    let res: Response;
    try {
      res = await fetch(`${conn.baseURL}${path}`, {
        method: init.method ?? "GET",
        headers,
        body: init.body === undefined ? undefined : JSON.stringify(init.body),
        signal: AbortSignal.timeout(init.timeoutMs ?? 30_000),
        cache: "no-store",
      });
    } catch {
      if (retriable && attempt === 0) continue;
      throw new MediaApiError("Không kết nối được tới nhà cung cấp. Thử lại sau.", 0, null);
    }
    const text = await res.text();
    let json: unknown = null;
    try {
      json = text ? JSON.parse(text) : null;
    } catch {
      /* không phải JSON */
    }
    if (res.ok) return json as T;
    if (retriable && attempt === 0 && (res.status === 429 || res.status >= 500)) {
      await new Promise((r) => setTimeout(r, 1500));
      continue;
    }
    const obj = (json && typeof json === "object" ? json : {}) as { error?: unknown; code?: unknown };
    const code = typeof obj.code === "string" ? obj.code : null;
    const raw = typeof obj.error === "string" ? obj.error : text.slice(0, 200);
    throw new MediaApiError(translateMediaError(res.status, code, raw), res.status, code);
  }
}

// ------------------------------------------------------------------ Danh mục model

export interface CatalogModel {
  id: string;
  name: string;
  mode: MediaMode;
  providerName: string | null;
  unit: string | null;
  priceUsd: number | null;
  priceLabel: string | null;
  rates: MediaRate[];
  controls: MediaControl[];
  capabilities: string[];
  tag: string | null;
}

interface RawModel {
  air?: string;
  name?: string;
  mode?: string;
  provider?: string;
  unit?: string;
  price?: number;
  priceLabel?: string;
  rates?: MediaRate[];
  controls?: MediaControl[];
  capabilities?: string[];
  tag?: string | null;
}

/** Danh sách model thô từ GET /models (cả chat lẫn media), giá theo tài khoản */
export async function fetchRawModels(conn: CustomConnection): Promise<Record<string, unknown>[]> {
  const body = await call<{ data?: unknown[] } | unknown[]>(conn, "/models");
  const list = Array.isArray(body) ? body : (body?.data ?? []);
  return list.filter((m): m is Record<string, unknown> => Boolean(m) && typeof m === "object" && !Array.isArray(m));
}

/** Toàn bộ model media (bỏ model chat) kèm giá theo tài khoản */
export async function fetchMediaCatalog(conn: CustomConnection): Promise<CatalogModel[]> {
  const list = (await fetchRawModels(conn)) as RawModel[];
  return list
    .filter((m): m is RawModel & { air: string; mode: MediaMode } =>
      typeof m.air === "string" && MEDIA_MODES.includes(m.mode as MediaMode),
    )
    .map((m) => ({
      id: m.air,
      name: m.name ?? m.air,
      mode: m.mode,
      providerName: m.provider ?? null,
      unit: m.unit ?? null,
      priceUsd: typeof m.price === "number" ? m.price : null,
      priceLabel: m.priceLabel ?? null,
      rates: Array.isArray(m.rates) ? m.rates : [],
      controls: Array.isArray(m.controls) ? m.controls : [],
      capabilities: Array.isArray(m.capabilities) ? m.capabilities : [],
      tag: m.tag ?? null,
    }));
}

// ------------------------------------------------------------------ Tài khoản

export interface ProviderAccount {
  accountName: string | null;
  workspaceName: string | null;
  keyName: string | null;
  balanceUsd: number | null;
  monthSpendUsd: number | null;
  monthRequests: number | null;
  monthlyCapUsd: number | null;
}

export async function fetchAccount(conn: CustomConnection): Promise<ProviderAccount> {
  const me = await call<{
    account?: { name?: string };
    workspace?: { name?: string };
    key?: { name?: string; monthlyCapUsd?: number | null };
    balance_usd?: number;
    month_spend_usd?: number;
    month_requests?: number;
  }>(conn, "/me");
  const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);
  return {
    accountName: me?.account?.name ?? null,
    workspaceName: me?.workspace?.name ?? null,
    keyName: me?.key?.name ?? null,
    balanceUsd: num(me?.balance_usd),
    monthSpendUsd: num(me?.month_spend_usd),
    monthRequests: num(me?.month_requests),
    monthlyCapUsd: num(me?.key?.monthlyCapUsd),
  };
}

// ------------------------------------------------------------------ Tạo media

export interface RemoteGeneration {
  id: string;
  status: GenerationStatus;
  chargeUsd: number | null;
  chargedUsd: number | null;
  results: MediaResult[];
  warnings: string[];
  error: string | null;
}

interface RawGeneration {
  id?: string;
  status?: string;
  charge_usd?: number | null;
  charged_usd?: number | null;
  results?: { url?: string; mime?: string; width?: number; height?: number; bytes?: number }[];
  warnings?: string[];
  error?: string | null;
}

const REMOTE_STATUSES: GenerationStatus[] = ["processing", "succeeded", "partial", "failed", "expired"];

function normalize(g: RawGeneration): RemoteGeneration {
  const status = REMOTE_STATUSES.includes(g.status as GenerationStatus) ? (g.status as GenerationStatus) : "processing";
  return {
    id: String(g.id ?? ""),
    status,
    chargeUsd: typeof g.charge_usd === "number" ? g.charge_usd : null,
    chargedUsd: typeof g.charged_usd === "number" ? g.charged_usd : null,
    results: (g.results ?? [])
      .filter((r) => typeof r.url === "string" && r.url.startsWith("https://"))
      .map((r) => ({
        url: r.url as string,
        mime: r.mime ?? null,
        width: r.width ?? null,
        height: r.height ?? null,
        bytes: r.bytes ?? null,
      })),
    warnings: Array.isArray(g.warnings) ? g.warnings.filter((w) => typeof w === "string") : [],
    error: typeof g.error === "string" ? g.error : null,
  };
}

export async function startGeneration(
  conn: CustomConnection,
  input: { model: string; prompt: string; params: Record<string, unknown> },
  idempotencyKey: string,
): Promise<RemoteGeneration> {
  const g = await call<RawGeneration>(conn, "/generations", {
    method: "POST",
    body: input,
    idempotencyKey,
    timeoutMs: 60_000,
  });
  return normalize(g);
}

export async function getGeneration(conn: CustomConnection, id: string): Promise<RemoteGeneration> {
  return normalize(await call<RawGeneration>(conn, `/generations/${encodeURIComponent(id)}`));
}
