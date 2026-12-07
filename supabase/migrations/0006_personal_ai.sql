-- =====================================================================
-- 0006 — API key + model RIÊNG cho từng người
--   * custom_providers.owner_id: null = của Chủ, dùng chung cả team;
--                                có giá trị = riêng của user đó (chỉ họ thấy, tính tiền vào key của họ).
--   * custom_providers.kind: 'openai_compatible' (bên thứ 3, cần Base URL) hoặc hãng chính thức
--                            'anthropic' | 'openai' | 'google' (không cần Base URL).
--   * ai_models.owner_id: null = model chung; có giá trị = model riêng, chỉ dùng kết nối riêng của chính họ.
-- Chạy lại nhiều lần được.
-- =====================================================================

-- ---------------------------------------------------------------- custom_providers
alter table public.custom_providers
  add column if not exists owner_id uuid references auth.users (id) on delete cascade;
alter table public.custom_providers
  add column if not exists kind text not null default 'openai_compatible';
alter table public.custom_providers alter column base_url drop not null;

alter table public.custom_providers drop constraint if exists custom_providers_kind_check;
alter table public.custom_providers add constraint custom_providers_kind_check
  check (kind in ('openai_compatible', 'anthropic', 'openai', 'google'));
alter table public.custom_providers drop constraint if exists custom_providers_base_url_kind_check;
alter table public.custom_providers add constraint custom_providers_base_url_kind_check
  check ((kind = 'openai_compatible') = (base_url is not null));

create index if not exists custom_providers_owner_idx on public.custom_providers (owner_id);

drop policy if exists custom_providers_admin_all on public.custom_providers;
drop policy if exists custom_providers_access on public.custom_providers;
create policy custom_providers_access on public.custom_providers
  for all to authenticated
  using (
    public.current_user_role() is not null
    and (owner_id = auth.uid() or (owner_id is null and public.is_admin()))
  )
  with check (
    public.current_user_role() is not null
    and (owner_id = auth.uid() or (owner_id is null and public.is_admin()))
  );

-- Kết nối dùng được cho user hiện tại: của chung + của riêng mình (key vẫn là bản mã)
drop function if exists public.get_custom_provider_secrets();
create function public.get_custom_provider_secrets()
returns table (
  id uuid, name text, kind text, base_url text, encrypted_key text,
  supports_streaming boolean, image_format text, owner_id uuid
)
language sql stable security definer set search_path = public as $$
  select id, name, kind, base_url, encrypted_key, supports_streaming, image_format, owner_id
  from public.custom_providers
  where public.current_user_role() is not null
    and (owner_id is null or owner_id = auth.uid())
$$;
revoke execute on function public.get_custom_provider_secrets() from public, anon;
grant execute on function public.get_custom_provider_secrets() to authenticated;

-- ---------------------------------------------------------------- ai_models
alter table public.ai_models
  add column if not exists owner_id uuid references auth.users (id) on delete cascade;
create index if not exists ai_models_owner_idx on public.ai_models (owner_id);

-- Model riêng: luôn qua kết nối riêng, không được làm mặc định của team
alter table public.ai_models drop constraint if exists ai_models_personal_check;
alter table public.ai_models add constraint ai_models_personal_check
  check (owner_id is null or (provider = 'custom' and not is_default));

-- Kết nối của model phải cùng chủ sở hữu với model (model chung ↔ kết nối chung, model riêng ↔ kết nối của chính mình)
create or replace function public.ai_model_connection_ok(p_custom_provider_id uuid, p_owner_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select p_custom_provider_id is null
    or exists (
      select 1 from public.custom_providers cp
      where cp.id = p_custom_provider_id
        and cp.owner_id is not distinct from p_owner_id
    )
$$;
revoke execute on function public.ai_model_connection_ok(uuid, uuid) from public, anon;
grant execute on function public.ai_model_connection_ok(uuid, uuid) to authenticated;

drop policy if exists ai_models_select on public.ai_models;
drop policy if exists ai_models_admin_write on public.ai_models;
drop policy if exists ai_models_write on public.ai_models;

create policy ai_models_select on public.ai_models
  for select to authenticated
  using (public.current_user_role() is not null and (owner_id is null or owner_id = auth.uid()));

create policy ai_models_write on public.ai_models
  for all to authenticated
  using (
    public.current_user_role() is not null
    and (owner_id = auth.uid() or (owner_id is null and public.is_admin()))
  )
  with check (
    public.current_user_role() is not null
    and (owner_id = auth.uid() or (owner_id is null and public.is_admin()))
    and public.ai_model_connection_ok(custom_provider_id, owner_id)
  );
