-- =====================================================================
-- 0007: Studio tạo media (ảnh, video, giọng đọc, nhạc, hiệu ứng âm thanh)
--   media_models      : model media Chủ chọn từ danh mục của nhà cung cấp (VD Livecode),
--                       kèm danh sách tuỳ chọn (controls) và bậc giá (rates) lấy từ GET /models.
--   media_generations : mỗi lần tạo. Mặc định chỉ người tạo thấy; bật shared để cả team thấy.
-- Gọi nhà cung cấp chỉ ở server (key giải mã từ custom_providers), mọi truy vấn chạy bằng phiên user → RLS.
-- =====================================================================

create table public.media_models (
  id                 text primary key,               -- mã model của nhà cung cấp (VD bytedance:seedance@2.0)
  custom_provider_id uuid not null references public.custom_providers (id) on delete cascade,
  name               text not null,
  mode               text not null check (mode in ('image', 'video', 'music', 'speech', 'sfx')),
  provider_name      text,                           -- hãng làm model (ByteDance, Google…)
  unit               text,                           -- image | second | run | clip | character | megapixel
  price_usd          numeric(14, 6),                 -- giá tiêu đề cho 1 đơn vị
  rates              jsonb not null default '[]'::jsonb,
  controls           jsonb not null default '[]'::jsonb,
  capabilities       text[] not null default '{}',
  tag                text,
  enabled            boolean not null default true,
  sort_order         integer not null default 100,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);

create index media_models_mode_idx on public.media_models (mode, sort_order);

create trigger media_models_updated_at before update on public.media_models
  for each row execute function public.set_updated_at();

alter table public.media_models enable row level security;

-- Thành viên chỉ thấy model đang bật; Chủ thấy và sửa tất cả
create policy media_models_select on public.media_models
  for select to authenticated using (enabled or public.is_admin());
create policy media_models_admin_write on public.media_models
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- ---------------------------------------------------------------------

create table public.media_generations (
  id                     uuid primary key default gen_random_uuid(),  -- cũng dùng làm Idempotency-Key
  user_id                uuid not null default auth.uid() references auth.users (id) on delete cascade,
  creator_name           text,                                           -- tên hiển thị trong thư viện chia sẻ (không lộ email)
  model_id               text not null,
  model_name             text not null,
  custom_provider_id     uuid references public.custom_providers (id) on delete set null,
  mode                   text not null check (mode in ('image', 'video', 'music', 'speech', 'sfx')),
  prompt                 text not null,
  params                 jsonb not null default '{}'::jsonb,
  reference_paths        text[] not null default '{}',                  -- ảnh tham chiếu trong bucket attachments
  provider_generation_id text,
  status                 text not null default 'pending'
                         check (status in ('pending', 'processing', 'succeeded', 'partial', 'failed', 'expired')),
  charge_estimate_usd    numeric(14, 6),
  charged_usd            numeric(14, 6),
  results                jsonb not null default '[]'::jsonb,            -- [{url, mime, width, height, bytes}]
  warnings               text[] not null default '{}',
  error                  text,
  shared                 boolean not null default false,
  conversation_id        uuid references public.conversations (id) on delete set null,
  completed_at           timestamptz,
  created_at             timestamptz not null default now(),
  updated_at             timestamptz not null default now()
);

create index media_generations_user_idx on public.media_generations (user_id, created_at desc);
create index media_generations_shared_idx on public.media_generations (created_at desc) where shared;

create trigger media_generations_updated_at before update on public.media_generations
  for each row execute function public.set_updated_at();

alter table public.media_generations enable row level security;

create policy media_generations_select on public.media_generations
  for select to authenticated using (user_id = auth.uid() or shared);
create policy media_generations_insert on public.media_generations
  for insert to authenticated with check (user_id = auth.uid());
create policy media_generations_update on public.media_generations
  for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy media_generations_delete on public.media_generations
  for delete to authenticated using (user_id = auth.uid());
