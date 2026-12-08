import "server-only";
import { createClient } from "@/lib/supabase/server";
import type { GenerationStatus, MediaGeneration, MediaMode, MediaModel, MediaResult } from "@/lib/media/types";

export const MEDIA_MODEL_COLUMNS =
  "id, custom_provider_id, name, mode, provider_name, unit, price_usd, rates, controls, capabilities, tag, enabled, sort_order";

export const GENERATION_COLUMNS =
  "id, user_id, creator_name, model_id, model_name, mode, prompt, params, status, charge_estimate_usd, charged_usd, results, warnings, error, shared, created_at, completed_at, provider_generation_id, reference_paths, custom_provider_id, updated_at";

const num = (v: unknown) => (v === null || v === undefined ? null : Number(v));

export interface MediaModelRow {
  id: string;
  custom_provider_id: string;
  name: string;
  mode: string;
  provider_name: string | null;
  unit: string | null;
  price_usd: number | string | null;
  rates: unknown;
  controls: unknown;
  capabilities: string[] | null;
  tag: string | null;
  enabled: boolean;
  sort_order: number;
}

export function toMediaModel(r: MediaModelRow): MediaModel {
  return {
    id: r.id,
    name: r.name,
    mode: r.mode as MediaMode,
    providerName: r.provider_name,
    unit: r.unit,
    priceUsd: num(r.price_usd),
    rates: Array.isArray(r.rates) ? r.rates : [],
    controls: Array.isArray(r.controls) ? r.controls : [],
    capabilities: r.capabilities ?? [],
    tag: r.tag,
    enabled: r.enabled,
    sortOrder: r.sort_order,
  };
}

export interface GenerationRow {
  id: string;
  user_id: string;
  creator_name: string | null;
  model_id: string;
  model_name: string;
  mode: string;
  prompt: string;
  params: Record<string, unknown> | null;
  status: string;
  charge_estimate_usd: number | string | null;
  charged_usd: number | string | null;
  results: unknown;
  warnings: string[] | null;
  error: string | null;
  shared: boolean;
  created_at: string;
  completed_at: string | null;
  provider_generation_id: string | null;
  reference_paths: string[] | null;
  custom_provider_id: string | null;
  updated_at: string;
}

export function toGeneration(r: GenerationRow): MediaGeneration {
  return {
    id: r.id,
    userId: r.user_id,
    creatorName: r.creator_name,
    modelId: r.model_id,
    modelName: r.model_name,
    mode: r.mode as MediaMode,
    prompt: r.prompt,
    params: r.params ?? {},
    status: r.status as GenerationStatus,
    chargeEstimateUsd: num(r.charge_estimate_usd),
    chargedUsd: num(r.charged_usd),
    results: Array.isArray(r.results) ? (r.results as MediaResult[]) : [],
    warnings: r.warnings ?? [],
    error: r.error,
    shared: r.shared,
    createdAt: r.created_at,
    completedAt: r.completed_at,
  };
}

/** Model media đang bật (thành viên) — Chủ dùng includeDisabled để quản lý */
export async function getMediaModels(includeDisabled = false): Promise<(MediaModel & { customProviderId: string })[]> {
  const supabase = await createClient();
  let q = supabase.from("media_models").select(MEDIA_MODEL_COLUMNS).order("mode").order("sort_order").order("name");
  if (!includeDisabled) q = q.eq("enabled", true);
  const { data } = await q;
  return ((data ?? []) as MediaModelRow[]).map((r) => ({ ...toMediaModel(r), customProviderId: r.custom_provider_id }));
}
