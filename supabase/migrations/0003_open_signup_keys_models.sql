-- =====================================================================
-- 0003 — Phân quyền 2 cấp + quản lý API key & model ngay trong app
--   * Ai cũng tự đăng ký được → mặc định là "member" (chỉ dùng).
--   * "admin" (Chủ) = email có role 'admin' trong bảng allowed_emails.
--     Chỉ Chủ được: lưu API key, thêm/sửa/xoá model, chia sẻ trợ lý/prompt cho team.
--   * API key lưu ĐÃ MÃ HOÁ (AES-256-GCM, khoá APP_ENCRYPTION_KEY chỉ nằm ở server).
--     Database chỉ giữ bản mã — lộ database cũng không đọc được key.
-- Chạy lại nhiều lần được.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Bỏ whitelist: không chặn đăng ký nữa
-- ---------------------------------------------------------------------
drop trigger if exists enforce_email_whitelist on auth.users;
drop function if exists public.enforce_email_whitelist();

-- Vai trò: 'admin' nếu email nằm trong allowed_emails với role admin,
-- còn lại mọi người đã đăng nhập là 'member'. Chưa đăng nhập → null.
create or replace function public.current_user_role()
returns text language sql stable security definer set search_path = public as $$
  select case
    when auth.uid() is null then null
    else coalesce(
      (select role from public.allowed_emails
        where email = lower(coalesce(auth.jwt() ->> 'email', ''))),
      'member')
  end
$$;

-- Bảng allowed_emails giờ chỉ dùng để đánh dấu Chủ → bỏ các dòng member cũ
delete from public.allowed_emails where role <> 'admin';

-- ---------------------------------------------------------------------
-- 2. API key của từng hãng (đã mã hoá)
-- ---------------------------------------------------------------------
create table if not exists public.provider_keys (
  provider      text primary key check (provider in ('anthropic', 'openai', 'google')),
  encrypted_key text not null,
  key_hint      text not null,              -- 4 ký tự cuối, để nhận biết key
  updated_by    uuid references auth.users (id) on delete set null,
  updated_at    timestamptz not null default now()
);

alter table public.provider_keys enable row level security;

drop policy if exists provider_keys_admin_all on public.provider_keys;
create policy provider_keys_admin_all on public.provider_keys
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

grant select, insert, update, delete on public.provider_keys to authenticated;

-- Server cần key để gọi AI thay cho member, nhưng member không được đọc bảng.
-- Hàm này chỉ trả BẢN MÃ — không có APP_ENCRYPTION_KEY (chỉ ở server) thì vô dụng.
create or replace function public.get_provider_keys()
returns table (provider text, encrypted_key text)
language sql stable security definer set search_path = public as $$
  select provider, encrypted_key from public.provider_keys
  where public.current_user_role() is not null
$$;
revoke execute on function public.get_provider_keys() from public, anon;
grant execute on function public.get_provider_keys() to authenticated;

-- ---------------------------------------------------------------------
-- 3. Danh sách model (Chủ quản lý trong trang Quản trị)
-- ---------------------------------------------------------------------
create table if not exists public.ai_models (
  id                    text primary key check (length(id) between 1 and 200), -- model ID gửi lên API
  label                 text not null check (length(label) between 1 and 100),  -- tên hiển thị
  provider              text not null check (provider in ('anthropic', 'openai', 'google')),
  description           text check (description is null or length(description) <= 300),
  context_window        integer not null check (context_window > 0),
  max_output_tokens     integer not null check (max_output_tokens > 0),
  input_price_per_mtok  numeric(12, 4) not null default 0 check (input_price_per_mtok >= 0),
  output_price_per_mtok numeric(12, 4) not null default 0 check (output_price_per_mtok >= 0),
  vision                boolean not null default false,
  supports_temperature  boolean not null default true,
  enabled               boolean not null default true,
  is_default            boolean not null default false,
  sort_order            integer not null default 0,
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now()
);

create unique index if not exists ai_models_single_default on public.ai_models (is_default) where is_default;

drop trigger if exists ai_models_updated_at on public.ai_models;
create trigger ai_models_updated_at before update on public.ai_models
  for each row execute function public.set_updated_at();

alter table public.ai_models enable row level security;

drop policy if exists ai_models_select on public.ai_models;
create policy ai_models_select on public.ai_models
  for select to authenticated using (public.current_user_role() is not null);
drop policy if exists ai_models_admin_write on public.ai_models;
create policy ai_models_admin_write on public.ai_models
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

grant select, insert, update, delete on public.ai_models to authenticated;

-- Model khởi tạo (Claude 5.5 — KHÔNG nhận temperature)
insert into public.ai_models
  (id, label, provider, description, context_window, max_output_tokens,
   input_price_per_mtok, output_price_per_mtok, vision, supports_temperature, enabled, is_default, sort_order)
values
  ('claude-opus-5-5',   'Claude Opus 5.5',   'anthropic', 'Mạnh nhất của Claude — viết sâu, lập luận tốt',
   1000000, 32000, 4,   20,  true, false, true, true,  10),
  ('claude-sonnet-5-5', 'Claude Sonnet 5.5', 'anthropic', 'Cân bằng tốc độ và chất lượng',
   1000000, 32000, 2,   10,  true, false, true, false, 20),
  ('claude-haiku-5-5',  'Claude Haiku 5.5',  'anthropic', 'Nhanh và rẻ — việc đơn giản',
   1000000, 16000, 0.1, 0.5, true, false, true, false, 30)
on conflict (id) do nothing;
