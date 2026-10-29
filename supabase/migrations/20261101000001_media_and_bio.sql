-- ============================================================================
-- BONG BEAUTY — ẢNH & GIỚI THIỆU (Pha 7A)
-- Chạy SAU 20261031000001_staff_self_setup.sql. Chạy lại không lỗi (idempotent). Migration TIẾN (forward-only).
--
-- Thay đổi:
--   * staff.avatar_url (đường dẫn trong bucket media) và staff.bio (tối đa 300 ký tự), khách đọc được qua anon.
--   * Bucket Storage 'media' công khai đọc. Admin ghi mọi file; thợ chỉ ghi trong thư mục staff/<staff_id>/.
--   * RPC staff_update_my_media: thợ đặt ảnh đại diện + giới thiệu của CHÍNH MÌNH (không sửa được giá, giờ làm...).
--   * Ảnh dịch vụ dùng lại cột services.image: admin ghi đường dẫn trong bucket media (services/...).
--   * Phần Storage được bọc kiểm tra tồn tại: stack local không có schema storage thì bỏ qua phần đó.
-- ============================================================================

alter table public.staff add column if not exists avatar_url text;
alter table public.staff add column if not exists bio text not null default '';

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'staff_bio_length') then
    alter table public.staff add constraint staff_bio_length check (char_length(bio) <= 300);
  end if;
end $$;

-- Khách (anon) đọc được ảnh đại diện và giới thiệu, như các cột công khai khác của thợ
grant select (avatar_url, bio) on public.staff to anon;

-- ---------------------------------------------------------------------------
-- Storage (chỉ khi schema storage tồn tại: Supabase thật có, container postgres trần thì không)
-- ---------------------------------------------------------------------------
do $$
begin
  if to_regclass('storage.buckets') is null or to_regclass('storage.objects') is null then
    raise notice 'Bỏ qua phần Storage: không có schema storage trên DB này.';
    return;
  end if;

  insert into storage.buckets (id, name, public) values ('media', 'media', true)
  on conflict (id) do update set public = true;

  execute 'drop policy if exists media_public_read on storage.objects';
  execute 'create policy media_public_read on storage.objects for select to anon, authenticated using (bucket_id = ''media'')';

  execute 'drop policy if exists media_admin_write on storage.objects';
  execute 'create policy media_admin_write on storage.objects for all to authenticated
           using (bucket_id = ''media'' and public.is_admin())
           with check (bucket_id = ''media'' and public.is_admin())';

  execute 'drop policy if exists media_staff_own on storage.objects';
  execute 'create policy media_staff_own on storage.objects for all to authenticated
           using (bucket_id = ''media'' and public.is_staff() and name like ''staff/'' || public.my_staff_id() || ''/%'')
           with check (bucket_id = ''media'' and public.is_staff() and name like ''staff/'' || public.my_staff_id() || ''/%'')';
end $$;

-- ---------------------------------------------------------------------------
-- RPC: thợ đặt ảnh đại diện + giới thiệu của chính mình
-- ---------------------------------------------------------------------------
create or replace function public.staff_update_my_media(p_avatar_url text, p_bio text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_sid    text := public.my_staff_id();
  v_avatar text := nullif(trim(coalesce(p_avatar_url, '')), '');
  v_bio    text := trim(coalesce(p_bio, ''));
  v_row    public.staff;
begin
  if not public.is_staff() or v_sid is null then
    raise exception 'Chỉ nhân viên mới dùng chức năng này.' using errcode = '42501';
  end if;
  if char_length(v_bio) > 300 then
    raise exception 'Giới thiệu tối đa 300 ký tự.' using errcode = 'P0001', detail = 'INVALID_BIO';
  end if;
  -- Ảnh chỉ được trỏ vào thư mục riêng của chính thợ này
  if v_avatar is not null and (char_length(v_avatar) > 300 or v_avatar not like 'staff/' || v_sid || '/%') then
    raise exception 'Ảnh đại diện không hợp lệ.' using errcode = 'P0001', detail = 'INVALID_AVATAR';
  end if;

  update public.staff set avatar_url = v_avatar, bio = v_bio, updated_at = now()
   where id = v_sid and not is_deleted
   returning * into v_row;
  if not found then
    raise exception 'Không tìm thấy hồ sơ thợ.' using errcode = 'P0001', detail = 'NOT_FOUND';
  end if;

  return jsonb_build_object('id', v_row.id, 'avatarUrl', v_row.avatar_url, 'bio', v_row.bio);
end $$;

revoke all on function public.staff_update_my_media(text, text) from public, anon;
grant execute on function public.staff_update_my_media(text, text) to authenticated;
