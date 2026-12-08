-- =====================================================================
-- 0005 — Kiểu gửi ảnh của nhà cung cấp bên thứ 3
--   'openai'    : {"type":"image_url","image_url":{"url":"data:..."}}  (chuẩn OpenAI)
--   'anthropic' : {"type":"image","source":{"type":"base64",...}}      (Livecode chỉ nhận kiểu này)
-- Chạy lại nhiều lần được.
-- =====================================================================

alter table public.custom_providers add column if not exists image_format text not null default 'openai';
alter table public.custom_providers drop constraint if exists custom_providers_image_format_check;
alter table public.custom_providers add constraint custom_providers_image_format_check
  check (image_format in ('openai', 'anthropic'));

-- Đổi kiểu trả về → phải xoá hàm cũ rồi tạo lại
drop function if exists public.get_custom_provider_secrets();
create function public.get_custom_provider_secrets()
returns table (id uuid, name text, base_url text, encrypted_key text, supports_streaming boolean, image_format text)
language sql stable security definer set search_path = public as $$
  select id, name, base_url, encrypted_key, supports_streaming, image_format from public.custom_providers
  where public.current_user_role() is not null
$$;
revoke execute on function public.get_custom_provider_secrets() from public, anon;
grant execute on function public.get_custom_provider_secrets() to authenticated;
