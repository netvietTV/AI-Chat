-- =====================================================================
-- 0004 — Nhà cung cấp bên thứ 3 (API kiểu OpenAI /chat/completions)
--   VD: Livecode — Base URL lấy trong trang tài liệu API của Livecode, key nx_live_…
--   * custom_providers: tên, Base URL, key đã mã hoá, có hỗ trợ streaming không.
--   * ai_models: thêm provider 'custom' + custom_provider_id,
--     tách "id trong app" (khoá chính, không đổi) và "api_model_id" (tên gửi lên API)
--     để cùng 1 model (vd claude-haiku-5-5) có thể dùng qua nhiều nhà cung cấp.
-- Chạy lại nhiều lần được.
-- =====================================================================

create table if not exists public.custom_providers (
  id                 uuid primary key default gen_random_uuid(),
  name               text not null check (length(name) between 1 and 60),
  base_url           text not null check (base_url ~ '^https?://' and length(base_url) <= 300),
  encrypted_key      text not null,
  key_hint           text not null,
  supports_streaming boolean not null default false,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);

drop trigger if exists custom_providers_updated_at on public.custom_providers;
create trigger custom_providers_updated_at before update on public.custom_providers
  for each row execute function public.set_updated_at();

alter table public.custom_providers enable row level security;

drop policy if exists custom_providers_admin_all on public.custom_providers;
create policy custom_providers_admin_all on public.custom_providers
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

grant select, insert, update, delete on public.custom_providers to authenticated;

-- Server cần Base URL + bản mã key để gọi AI thay cho member (bản mã vô dụng nếu thiếu APP_ENCRYPTION_KEY)
create or replace function public.get_custom_provider_secrets()
returns table (id uuid, name text, base_url text, encrypted_key text, supports_streaming boolean)
language sql stable security definer set search_path = public as $$
  select id, name, base_url, encrypted_key, supports_streaming from public.custom_providers
  where public.current_user_role() is not null
$$;
revoke execute on function public.get_custom_provider_secrets() from public, anon;
grant execute on function public.get_custom_provider_secrets() to authenticated;

-- ai_models: hỗ trợ provider 'custom'
alter table public.ai_models add column if not exists api_model_id text;
update public.ai_models set api_model_id = id where api_model_id is null;
alter table public.ai_models alter column api_model_id set not null;
alter table public.ai_models drop constraint if exists ai_models_api_model_id_check;
alter table public.ai_models add constraint ai_models_api_model_id_check check (length(api_model_id) between 1 and 200);

alter table public.ai_models add column if not exists custom_provider_id uuid
  references public.custom_providers (id) on delete cascade;

alter table public.ai_models drop constraint if exists ai_models_provider_check;
alter table public.ai_models add constraint ai_models_provider_check
  check (provider in ('anthropic', 'openai', 'google', 'custom'));

alter table public.ai_models drop constraint if exists ai_models_custom_provider_check;
alter table public.ai_models add constraint ai_models_custom_provider_check
  check ((provider = 'custom') = (custom_provider_id is not null));
