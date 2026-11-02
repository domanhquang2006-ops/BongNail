-- ============================================================================
-- BONG BEAUTY — HỒ SƠ CÔNG KHAI KIỂU MẠNG XÃ HỘI (bài đăng của thợ, theo dõi)
-- Chạy SAU 20261102000001_expire_underpaid.sql. Chạy lại không lỗi (idempotent). Migration TIẾN (forward-only).
--
-- Thay đổi:
--   * staff_posts: bài đăng (ảnh + chú thích) của thợ. Khách (anon) đọc được bài chưa xóa của thợ đang hoạt động.
--     Ghi CHỈ qua hàm security definer: thợ chỉ đăng vào thư mục của chính mình trong bucket media.
--   * staff_follows: khách đã đăng nhập theo dõi thợ. Mỗi người chỉ đọc được danh sách của chính mình.
--   * staff_public_stats: số bài và số người theo dõi (công khai, không lộ danh tính người theo dõi).
-- Ảnh dùng bucket 'media' và quyền thư mục thợ đã có ở 20261101000001 (staff/<staff_id>/...), không đổi Storage.
-- ============================================================================

-- ---------------------------------------------------------------------------
-- Bảng
-- ---------------------------------------------------------------------------
create table if not exists public.staff_posts (
  id          text primary key default ('pst_' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 12)),
  staff_id    text not null references public.staff(id) on delete cascade,
  image_path  text not null check (char_length(image_path) between 1 and 300),
  caption     text not null default '' check (char_length(caption) <= 300),
  is_deleted  boolean not null default false,
  created_at  timestamptz not null default now()
);
create index if not exists staff_posts_staff_idx on public.staff_posts (staff_id, created_at desc) where not is_deleted;

create table if not exists public.staff_follows (
  user_id     uuid not null references auth.users(id) on delete cascade,
  staff_id    text not null references public.staff(id) on delete cascade,
  created_at  timestamptz not null default now(),
  primary key (user_id, staff_id)
);
create index if not exists staff_follows_staff_idx on public.staff_follows (staff_id);

-- ---------------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------------
alter table public.staff_posts   enable row level security;
alter table public.staff_follows enable row level security;

grant select on public.staff_posts to anon, authenticated;
grant select on public.staff_follows to authenticated;

drop policy if exists staff_posts_public_read on public.staff_posts;
create policy staff_posts_public_read on public.staff_posts
  for select to anon, authenticated
  using (
    not is_deleted
    and exists (select 1 from public.staff s where s.id = staff_posts.staff_id and not s.is_deleted and s.status = 'active')
  );

drop policy if exists staff_posts_admin_all on public.staff_posts;
create policy staff_posts_admin_all on public.staff_posts
  for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- Thợ luôn thấy bài của chính mình (kể cả khi hồ sơ thợ đang ẩn với khách), để quản lý/xóa bài trong cổng nhân viên
drop policy if exists staff_posts_own_read on public.staff_posts;
create policy staff_posts_own_read on public.staff_posts
  for select to authenticated
  using (not is_deleted and public.is_staff() and staff_id = public.my_staff_id());

drop policy if exists staff_follows_own_read on public.staff_follows;
create policy staff_follows_own_read on public.staff_follows
  for select to authenticated
  using (user_id = auth.uid());

-- ---------------------------------------------------------------------------
-- RPC: thợ đăng bài / xóa bài của mình (admin ẩn được bài bất kỳ)
-- ---------------------------------------------------------------------------
create or replace function public.staff_create_post(p_image_path text, p_caption text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_sid     text := public.my_staff_id();
  v_path    text := trim(coalesce(p_image_path, ''));
  v_caption text := trim(coalesce(p_caption, ''));
  v_row     public.staff_posts;
begin
  if not public.is_staff() or v_sid is null then
    raise exception 'Chỉ nhân viên mới đăng bài được.' using errcode = '42501';
  end if;
  if v_path = '' or char_length(v_path) > 300 or v_path not like 'staff/' || v_sid || '/posts/%' then
    raise exception 'Ảnh bài đăng không hợp lệ.' using errcode = 'P0001', detail = 'INVALID_IMAGE';
  end if;
  if char_length(v_caption) > 300 then
    raise exception 'Chú thích tối đa 300 ký tự.' using errcode = 'P0001', detail = 'INVALID_CAPTION';
  end if;
  if (select count(*) from public.staff_posts where staff_id = v_sid and not is_deleted) >= 60 then
    raise exception 'Đã đạt tối đa 60 bài. Hãy xóa bớt bài cũ.' using errcode = 'P0001', detail = 'TOO_MANY_POSTS';
  end if;

  insert into public.staff_posts (staff_id, image_path, caption)
  values (v_sid, v_path, v_caption)
  returning * into v_row;

  return jsonb_build_object('id', v_row.id, 'staffId', v_row.staff_id, 'imagePath', v_row.image_path,
                            'caption', v_row.caption, 'createdAt', v_row.created_at);
end $$;

create or replace function public.staff_delete_post(p_id text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_sid text := public.my_staff_id();
  v_row public.staff_posts;
begin
  if not (public.is_admin() or (public.is_staff() and v_sid is not null)) then
    raise exception 'Không có quyền xóa bài.' using errcode = '42501';
  end if;

  update public.staff_posts
     set is_deleted = true
   where id = p_id and not is_deleted
     and (public.is_admin() or staff_id = v_sid)
   returning * into v_row;
  if not found then
    raise exception 'Không tìm thấy bài đăng.' using errcode = 'P0001', detail = 'NOT_FOUND';
  end if;
  return jsonb_build_object('id', v_row.id);
end $$;

-- ---------------------------------------------------------------------------
-- RPC: theo dõi / bỏ theo dõi thợ (cần đăng nhập)
-- ---------------------------------------------------------------------------
create or replace function public.follow_staff(p_staff_id text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'Cần đăng nhập để theo dõi.' using errcode = '42501', detail = 'AUTH_REQUIRED';
  end if;
  if not exists (select 1 from public.staff where id = p_staff_id and not is_deleted and status = 'active') then
    raise exception 'Không tìm thấy nhân viên.' using errcode = 'P0001', detail = 'NOT_FOUND';
  end if;
  insert into public.staff_follows (user_id, staff_id) values (v_uid, p_staff_id)
  on conflict (user_id, staff_id) do nothing;
  return jsonb_build_object('staffId', p_staff_id, 'following', true);
end $$;

create or replace function public.unfollow_staff(p_staff_id text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'Cần đăng nhập.' using errcode = '42501', detail = 'AUTH_REQUIRED';
  end if;
  delete from public.staff_follows where user_id = v_uid and staff_id = p_staff_id;
  return jsonb_build_object('staffId', p_staff_id, 'following', false);
end $$;

-- ---------------------------------------------------------------------------
-- RPC: số liệu công khai (không lộ ai theo dõi)
-- ---------------------------------------------------------------------------
create or replace function public.staff_public_stats(p_staff_ids text[])
returns table (staff_id text, post_count int, follower_count int)
language sql stable security definer set search_path = public as $$
  select s.id,
         (select count(*)::int from public.staff_posts p where p.staff_id = s.id and not p.is_deleted),
         (select count(*)::int from public.staff_follows f where f.staff_id = s.id)
    from public.staff s
   where s.id = any(p_staff_ids) and not s.is_deleted and s.status = 'active'
$$;

-- ---------------------------------------------------------------------------
-- Quyền gọi hàm
-- ---------------------------------------------------------------------------
revoke all on function public.staff_create_post(text, text)  from public, anon;
revoke all on function public.staff_delete_post(text)        from public, anon;
revoke all on function public.follow_staff(text)             from public, anon;
revoke all on function public.unfollow_staff(text)           from public, anon;
revoke all on function public.staff_public_stats(text[])     from public;

grant execute on function public.staff_create_post(text, text) to authenticated;
grant execute on function public.staff_delete_post(text)       to authenticated;
grant execute on function public.follow_staff(text)            to authenticated;
grant execute on function public.unfollow_staff(text)          to authenticated;
grant execute on function public.staff_public_stats(text[])    to anon, authenticated;
