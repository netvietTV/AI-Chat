-- =====================================================================
-- NetViet AI Studio — schema, RLS, storage
-- Chạy file này trong Supabase Dashboard → SQL Editor (chạy 1 lần).
-- =====================================================================

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------
-- Hàm tiện ích: tự cập nhật updated_at
-- ---------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end $$;

-- ---------------------------------------------------------------------
-- Whitelist email + vai trò (nguồn duy nhất quyết định ai được vào)
-- ---------------------------------------------------------------------
create table public.allowed_emails (
  email      text primary key check (email = lower(email) and position('@' in email) > 1),
  role       text not null default 'member' check (role in ('admin', 'member')),
  note       text,
  created_at timestamptz not null default now()
);

-- Vai trò của user đang đăng nhập (null = không nằm trong whitelist)
create or replace function public.current_user_role()
returns text language sql stable security definer set search_path = public as $$
  select role from public.allowed_emails
  where email = lower(coalesce(auth.jwt() ->> 'email', ''))
$$;

create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(public.current_user_role() = 'admin', false)
$$;

-- ---------------------------------------------------------------------
-- Profiles (thông tin hiển thị, tạo tự động khi user đăng ký)
-- ---------------------------------------------------------------------
create table public.profiles (
  id         uuid primary key references auth.users (id) on delete cascade,
  email      text not null,
  full_name  text,
  avatar_url text,
  created_at timestamptz not null default now()
);

-- Chặn đăng ký với email không có trong whitelist (áp dụng cả email lẫn Google)
create or replace function public.enforce_email_whitelist()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if not exists (
    select 1 from public.allowed_emails where email = lower(coalesce(new.email, ''))
  ) then
    raise exception 'EMAIL_NOT_ALLOWED';
  end if;
  return new;
end $$;

create trigger enforce_email_whitelist
  before insert on auth.users
  for each row execute function public.enforce_email_whitelist();

create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, email, full_name, avatar_url)
  values (
    new.id,
    lower(coalesce(new.email, '')),
    coalesce(new.raw_user_meta_data ->> 'full_name', new.raw_user_meta_data ->> 'name'),
    new.raw_user_meta_data ->> 'avatar_url'
  )
  on conflict (id) do nothing;
  return new;
end $$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------
-- Trợ lý (assistants)
-- owner_id null = trợ lý hệ thống (seed); is_shared = cả team thấy
-- ---------------------------------------------------------------------
create table public.assistants (
  id            uuid primary key default gen_random_uuid(),
  owner_id      uuid references auth.users (id) on delete cascade default auth.uid(),
  name          text not null check (char_length(name) between 1 and 100),
  description   text not null default '' check (char_length(description) <= 500),
  icon          text not null default '🤖' check (char_length(icon) <= 16),
  system_prompt text not null default '' check (char_length(system_prompt) <= 30000),
  default_model text,
  temperature   numeric(3, 2) not null default 0.7 check (temperature between 0 and 2),
  suggestions   text[] not null default '{}',
  is_shared     boolean not null default false,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create trigger assistants_updated_at before update on public.assistants
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------
-- Thư viện prompt
-- ---------------------------------------------------------------------
create table public.prompts (
  id          uuid primary key default gen_random_uuid(),
  owner_id    uuid references auth.users (id) on delete cascade default auth.uid(),
  title       text not null check (char_length(title) between 1 and 200),
  description text not null default '' check (char_length(description) <= 500),
  category    text not null default 'Chung' check (char_length(category) <= 50),
  content     text not null check (char_length(content) between 1 and 30000),
  is_shared   boolean not null default false,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create trigger prompts_updated_at before update on public.prompts
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------
-- Hội thoại + tin nhắn
-- ---------------------------------------------------------------------
create table public.conversations (
  id               uuid primary key default gen_random_uuid(),
  user_id          uuid not null references auth.users (id) on delete cascade default auth.uid(),
  title            text not null default 'Cuộc trò chuyện mới' check (char_length(title) <= 200),
  assistant_id     uuid references public.assistants (id) on delete set null,
  model            text,
  pinned           boolean not null default false,
  summary          text,
  summarized_until timestamptz,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);

create index conversations_user_updated_idx on public.conversations (user_id, pinned desc, updated_at desc);

create trigger conversations_updated_at before update on public.conversations
  for each row execute function public.set_updated_at();

create table public.messages (
  id              uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  user_id         uuid not null references auth.users (id) on delete cascade default auth.uid(),
  role            text not null check (role in ('user', 'assistant')),
  content         text not null default '',
  attachments     jsonb not null default '[]'::jsonb,
  model           text,
  input_tokens    integer,
  output_tokens   integer,
  cost_usd        numeric(12, 6),
  status          text not null default 'complete' check (status in ('complete', 'stopped', 'error')),
  error           text,
  -- clock_timestamp: các tin chèn trong cùng 1 transaction vẫn có thứ tự đúng
  created_at      timestamptz not null default clock_timestamp()
);

create index messages_conversation_created_idx on public.messages (conversation_id, created_at);
create index messages_user_idx on public.messages (user_id);

-- ---------------------------------------------------------------------
-- File đính kèm
-- ---------------------------------------------------------------------
create table public.files (
  id             uuid primary key default gen_random_uuid(),
  user_id        uuid not null references auth.users (id) on delete cascade default auth.uid(),
  name           text not null,
  mime           text not null,
  size           bigint not null,
  kind           text not null check (kind in ('image', 'document')),
  storage_path   text not null unique,
  extracted_text text,
  created_at     timestamptz not null default now()
);

create index files_user_idx on public.files (user_id);

-- ---------------------------------------------------------------------
-- Rate limit cho /api/chat
-- ---------------------------------------------------------------------
create table public.rate_limit_events (
  id         bigserial primary key,
  user_id    uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);

create index rate_limit_events_user_created_idx on public.rate_limit_events (user_id, created_at);

-- Trả về true nếu còn lượt (và ghi nhận 1 lượt), false nếu đã vượt giới hạn
create or replace function public.check_rate_limit(p_limit integer, p_window_seconds integer)
returns boolean language plpgsql security definer set search_path = public as $$
declare
  v_user uuid := auth.uid();
  v_count integer;
begin
  if v_user is null then
    return false;
  end if;

  delete from public.rate_limit_events
  where user_id = v_user and created_at < now() - interval '1 day';

  select count(*) into v_count
  from public.rate_limit_events
  where user_id = v_user
    and created_at > now() - make_interval(secs => p_window_seconds);

  if v_count >= p_limit then
    return false;
  end if;

  insert into public.rate_limit_events (user_id) values (v_user);
  return true;
end $$;

-- =====================================================================
-- Row Level Security
-- =====================================================================
alter table public.allowed_emails    enable row level security;
alter table public.profiles          enable row level security;
alter table public.assistants        enable row level security;
alter table public.prompts           enable row level security;
alter table public.conversations     enable row level security;
alter table public.messages          enable row level security;
alter table public.files             enable row level security;
alter table public.rate_limit_events enable row level security; -- không policy: chỉ truy cập qua hàm

-- allowed_emails: chỉ admin
create policy allowed_emails_admin_all on public.allowed_emails
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- profiles: xem của mình; admin xem tất cả
create policy profiles_select on public.profiles
  for select to authenticated using (id = auth.uid() or public.is_admin());
create policy profiles_update_own on public.profiles
  for update to authenticated using (id = auth.uid()) with check (id = auth.uid());

-- assistants: thấy trợ lý được chia sẻ + của mình. Chỉ admin được chia sẻ.
create policy assistants_select on public.assistants
  for select to authenticated
  using (public.current_user_role() is not null and (is_shared or owner_id = auth.uid()));
create policy assistants_insert on public.assistants
  for insert to authenticated
  with check (
    public.current_user_role() is not null
    and owner_id = auth.uid()
    and (not is_shared or public.is_admin())
  );
create policy assistants_update on public.assistants
  for update to authenticated
  using (owner_id = auth.uid() or (public.is_admin() and is_shared))
  with check ((owner_id = auth.uid() or public.is_admin()) and (not is_shared or public.is_admin()));
create policy assistants_delete on public.assistants
  for delete to authenticated
  using (owner_id = auth.uid() or (public.is_admin() and is_shared));

-- prompts: cùng quy tắc với assistants
create policy prompts_select on public.prompts
  for select to authenticated
  using (public.current_user_role() is not null and (is_shared or owner_id = auth.uid()));
create policy prompts_insert on public.prompts
  for insert to authenticated
  with check (
    public.current_user_role() is not null
    and owner_id = auth.uid()
    and (not is_shared or public.is_admin())
  );
create policy prompts_update on public.prompts
  for update to authenticated
  using (owner_id = auth.uid() or (public.is_admin() and is_shared))
  with check ((owner_id = auth.uid() or public.is_admin()) and (not is_shared or public.is_admin()));
create policy prompts_delete on public.prompts
  for delete to authenticated
  using (owner_id = auth.uid() or (public.is_admin() and is_shared));

-- conversations: chỉ của mình (và phải còn trong whitelist)
create policy conversations_own on public.conversations
  for all to authenticated
  using (user_id = auth.uid() and public.current_user_role() is not null)
  with check (user_id = auth.uid() and public.current_user_role() is not null);

-- messages: chỉ của mình, trong hội thoại của mình
create policy messages_own on public.messages
  for all to authenticated
  using (user_id = auth.uid() and public.current_user_role() is not null)
  with check (
    user_id = auth.uid()
    and public.current_user_role() is not null
    and exists (
      select 1 from public.conversations c
      where c.id = conversation_id and c.user_id = auth.uid()
    )
  );

-- files: chỉ của mình
create policy files_own on public.files
  for all to authenticated
  using (user_id = auth.uid() and public.current_user_role() is not null)
  with check (user_id = auth.uid() and public.current_user_role() is not null);

-- Quyền bảng cho role authenticated (RLS vẫn lọc từng dòng)
grant usage on schema public to authenticated;
grant select, insert, update, delete on
  public.allowed_emails, public.profiles, public.assistants, public.prompts,
  public.conversations, public.messages, public.files
  to authenticated;
revoke all on public.rate_limit_events from anon, authenticated;
grant execute on function public.check_rate_limit(integer, integer) to authenticated;
grant execute on function public.current_user_role() to authenticated;
grant execute on function public.is_admin() to authenticated;

-- =====================================================================
-- Storage: bucket riêng tư "attachments", mỗi user 1 thư mục <user_id>/
-- =====================================================================
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'attachments', 'attachments', false, 20971520,
  array[
    'image/png', 'image/jpeg', 'image/webp', 'image/gif',
    'application/pdf',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'text/plain', 'text/markdown', 'text/csv'
  ]
)
on conflict (id) do nothing;

create policy attachments_select_own on storage.objects
  for select to authenticated
  using (bucket_id = 'attachments' and (storage.foldername(name))[1] = auth.uid()::text);
create policy attachments_insert_own on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'attachments'
    and (storage.foldername(name))[1] = auth.uid()::text
    and public.current_user_role() is not null
  );
create policy attachments_delete_own on storage.objects
  for delete to authenticated
  using (bucket_id = 'attachments' and (storage.foldername(name))[1] = auth.uid()::text);
