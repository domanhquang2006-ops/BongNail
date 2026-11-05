-- ============================================================================
-- BONG BEAUTY — TIM VÀ BÌNH LUẬN BÀI ĐĂNG CỦA THỢ
-- Chạy SAU 20261104000001_notifications.sql. Chạy lại không lỗi (idempotent). Migration TIẾN (forward-only).
--
-- Thay đổi:
--   * post_likes: mỗi người dùng đã đăng nhập thích một bài tối đa một lần.
--   * post_comments: bình luận công khai (1-500 ký tự), tên tác giả lưu theo ảnh chụp lúc đăng, xóa mềm.
--   * comment_reports: người dùng báo cáo bình luận; admin nhận thông báo.
--   * Cả ba bảng bật RLS và KHÔNG cấp quyền trực tiếp cho anon/authenticated: chỉ đọc/ghi qua các hàm security definer bên dưới.
--   * Chỉ bài đang hiển thị (bài chưa xóa của thợ đang hoạt động) mới có tim/bình luận.
--   * Chống spam ở máy chủ: tối đa 1 bình luận mỗi 10 giây và 30 mỗi giờ mỗi người, chặn gửi trùng nội dung cùng bài trong 1 phút.
--   * Thông báo (dùng notify() của migration 20261104000001): tim mới và bình luận mới cho thợ chủ bài, báo cáo cho admin.
-- Nội dung bình luận là công khai nên KHÔNG mã hóa (khác chat riêng tư ở phase sau).
-- ============================================================================

-- ---------------------------------------------------------------------------
-- Bảng
-- ---------------------------------------------------------------------------
create table if not exists public.post_likes (
  post_id    text not null references public.staff_posts (id) on delete cascade,
  user_id    uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (post_id, user_id)
);
create index if not exists post_likes_user_idx on public.post_likes (user_id);

create table if not exists public.post_comments (
  id          text primary key default ('cmt_' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 12)),
  post_id     text not null references public.staff_posts (id) on delete cascade,
  user_id     uuid not null references auth.users (id) on delete cascade,
  author_name text not null check (char_length(author_name) between 1 and 100),
  body        text not null check (char_length(body) between 1 and 500),
  is_deleted  boolean not null default false,
  deleted_by  uuid,
  created_at  timestamptz not null default now()
);
create index if not exists post_comments_post_idx on public.post_comments (post_id, created_at desc) where not is_deleted;
create index if not exists post_comments_user_idx on public.post_comments (user_id, created_at desc);

create table if not exists public.comment_reports (
  comment_id  text not null references public.post_comments (id) on delete cascade,
  reporter_id uuid not null references auth.users (id) on delete cascade,
  reason      text not null default '' check (char_length(reason) <= 200),
  created_at  timestamptz not null default now(),
  primary key (comment_id, reporter_id)
);

alter table public.post_likes      enable row level security;
alter table public.post_comments   enable row level security;
alter table public.comment_reports enable row level security;
revoke all on public.post_likes, public.post_comments, public.comment_reports from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Hàm nội bộ
-- ---------------------------------------------------------------------------
-- Bài đang hiển thị: chưa xóa và thợ đang hoạt động
create or replace function public._post_visible(p_post_id text)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.staff_posts p join public.staff s on s.id = p.staff_id
     where p.id = p_post_id and not p.is_deleted and not s.is_deleted and s.status = 'active')
$$;

-- JSON một bình luận cho người đang đăng nhập (hoặc khách vãng lai): isMine, canDelete do máy chủ quyết định
create or replace function public._comment_json(p_comment public.post_comments)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'id', p_comment.id,
    'postId', p_comment.post_id,
    'authorName', p_comment.author_name,
    'body', p_comment.body,
    'createdAt', p_comment.created_at,
    'isMine', auth.uid() is not null and p_comment.user_id = auth.uid(),
    'canDelete', auth.uid() is not null and (
      p_comment.user_id = auth.uid()
      or public.is_admin()
      or (public.is_staff() and public.my_staff_id() = (select staff_id from public.staff_posts where id = p_comment.post_id))
    )
  )
$$;

-- ---------------------------------------------------------------------------
-- RPC: số liệu công khai (anon cũng gọi được)
-- ---------------------------------------------------------------------------
create or replace function public.post_stats(p_post_ids text[])
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'postId', p.id,
    'likeCount', (select count(*) from public.post_likes l where l.post_id = p.id),
    'commentCount', (select count(*) from public.post_comments c where c.post_id = p.id and not c.is_deleted),
    'likedByMe', coalesce(auth.uid() is not null and exists (select 1 from public.post_likes l where l.post_id = p.id and l.user_id = auth.uid()), false)
  )), '[]'::jsonb)
  from public.staff_posts p
  where p.id = any (coalesce(p_post_ids[1:60], '{}'::text[])) and public._post_visible(p.id)
$$;

create or replace function public.list_post_comments(p_post_id text, p_before timestamptz default null, p_limit int default 20)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_limit int := least(greatest(coalesce(p_limit, 20), 1), 50);
  v_rows  public.post_comments[];
begin
  if not public._post_visible(p_post_id) then
    raise exception 'Không tìm thấy bài đăng.' using errcode = 'P0001', detail = 'NOT_FOUND';
  end if;
  select coalesce(array_agg(c order by c.created_at desc), '{}') into v_rows from (
    select * from public.post_comments
     where post_id = p_post_id and not is_deleted and (p_before is null or created_at < p_before)
     order by created_at desc limit v_limit + 1
  ) c;
  return jsonb_build_object(
    'comments', coalesce((select jsonb_agg(public._comment_json(r) order by r.created_at desc) from unnest(v_rows[1:v_limit]) r), '[]'::jsonb),
    'hasMore', coalesce(array_length(v_rows, 1), 0) > v_limit
  );
end $$;

-- ---------------------------------------------------------------------------
-- RPC: tim, bình luận, xóa, báo cáo (cần đăng nhập)
-- ---------------------------------------------------------------------------
create or replace function public.toggle_post_like(p_post_id text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_uid   uuid := auth.uid();
  v_n     int;
  v_liked boolean;
begin
  if v_uid is null then
    raise exception 'Vui lòng đăng nhập.' using errcode = 'P0001', detail = 'AUTH_REQUIRED';
  end if;
  if not public._post_visible(p_post_id) then
    raise exception 'Không tìm thấy bài đăng.' using errcode = 'P0001', detail = 'NOT_FOUND';
  end if;
  delete from public.post_likes where post_id = p_post_id and user_id = v_uid;
  get diagnostics v_n = row_count;
  if v_n = 0 then
    insert into public.post_likes (post_id, user_id) values (p_post_id, v_uid) on conflict do nothing;
    v_liked := true;
  else
    v_liked := false;
  end if;
  return jsonb_build_object('liked', v_liked, 'likeCount', (select count(*) from public.post_likes where post_id = p_post_id));
end $$;

create or replace function public.add_post_comment(p_post_id text, p_body text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_uid  uuid := auth.uid();
  v_body text := trim(coalesce(p_body, ''));
  v_name text;
  v_row  public.post_comments;
begin
  if v_uid is null then
    raise exception 'Vui lòng đăng nhập.' using errcode = 'P0001', detail = 'AUTH_REQUIRED';
  end if;
  if char_length(v_body) < 1 or char_length(v_body) > 500 then
    raise exception 'Bình luận cần từ 1 đến 500 ký tự.' using errcode = 'P0001', detail = 'INVALID_COMMENT';
  end if;
  if not public._post_visible(p_post_id) then
    raise exception 'Không tìm thấy bài đăng.' using errcode = 'P0001', detail = 'NOT_FOUND';
  end if;
  if exists (select 1 from public.post_comments where user_id = v_uid and created_at > now() - interval '10 seconds')
     or (select count(*) from public.post_comments where user_id = v_uid and created_at > now() - interval '1 hour') >= 30 then
    raise exception 'Bạn bình luận quá nhanh. Vui lòng đợi một chút rồi thử lại.' using errcode = 'P0001', detail = 'RATE_LIMITED';
  end if;
  if exists (select 1 from public.post_comments where user_id = v_uid and post_id = p_post_id and body = v_body and created_at > now() - interval '1 minute') then
    raise exception 'Bạn vừa gửi bình luận này rồi.' using errcode = 'P0001', detail = 'DUPLICATE';
  end if;

  select left(coalesce(nullif(trim(full_name), ''), nullif(split_part(email, '@', 1), ''), 'Người dùng'), 100)
    into v_name from public.user_profiles where user_id = v_uid;
  insert into public.post_comments (post_id, user_id, author_name, body)
  values (p_post_id, v_uid, coalesce(v_name, 'Người dùng'), v_body)
  returning * into v_row;
  return public._comment_json(v_row);
end $$;

create or replace function public.delete_post_comment(p_comment_id text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_uid  uuid := auth.uid();
  v_row  public.post_comments;
  v_post public.staff_posts;
begin
  if v_uid is null then
    raise exception 'Vui lòng đăng nhập.' using errcode = 'P0001', detail = 'AUTH_REQUIRED';
  end if;
  select * into v_row from public.post_comments where id = p_comment_id and not is_deleted;
  if not found then
    raise exception 'Không tìm thấy bình luận.' using errcode = 'P0001', detail = 'NOT_FOUND';
  end if;
  select * into v_post from public.staff_posts where id = v_row.post_id;
  if not (v_row.user_id = v_uid or public.is_admin() or (public.is_staff() and public.my_staff_id() = v_post.staff_id)) then
    raise exception 'Bạn không có quyền xóa bình luận này.' using errcode = '42501';
  end if;
  update public.post_comments set is_deleted = true, deleted_by = v_uid where id = p_comment_id;
  return jsonb_build_object('id', p_comment_id);
end $$;

create or replace function public.report_comment(p_comment_id text, p_reason text default '')
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_row public.post_comments;
begin
  if v_uid is null then
    raise exception 'Vui lòng đăng nhập.' using errcode = 'P0001', detail = 'AUTH_REQUIRED';
  end if;
  select * into v_row from public.post_comments where id = p_comment_id and not is_deleted;
  if not found or not public._post_visible(v_row.post_id) then
    raise exception 'Không tìm thấy bình luận.' using errcode = 'P0001', detail = 'NOT_FOUND';
  end if;
  if v_row.user_id = v_uid then
    raise exception 'Bạn không thể báo cáo bình luận của chính mình.' using errcode = 'P0001', detail = 'OWN_COMMENT';
  end if;
  insert into public.comment_reports (comment_id, reporter_id, reason)
  values (p_comment_id, v_uid, left(trim(coalesce(p_reason, '')), 200))
  on conflict do nothing;
  return jsonb_build_object('reported', true);
end $$;

-- ---------------------------------------------------------------------------
-- Trigger thông báo
-- ---------------------------------------------------------------------------
create or replace function public.trg_notify_post_like()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_post public.staff_posts;
  r      record;
begin
  select * into v_post from public.staff_posts where id = NEW.post_id;
  for r in select user_id from public.user_profiles where staff_id = v_post.staff_id and user_id <> NEW.user_id loop
    -- Một thông báo chưa đọc cho mỗi bài: nhiều lượt thích liên tiếp không dồn thông báo
    if not exists (select 1 from public.notifications
                    where user_id = r.user_id and kind = 'post_liked' and read_at is null and data ->> 'postId' = NEW.post_id) then
      perform public.notify(r.user_id, 'post_liked', 'Có người thích bài của bạn', left(v_post.caption, 80),
        '/team?s=' || v_post.staff_id, jsonb_build_object('postId', NEW.post_id));
    end if;
  end loop;
  return NEW;
end $$;

drop trigger if exists post_likes_notify on public.post_likes;
create trigger post_likes_notify after insert on public.post_likes
  for each row execute function public.trg_notify_post_like();

create or replace function public.trg_notify_post_comment()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_post public.staff_posts;
  r      record;
begin
  select * into v_post from public.staff_posts where id = NEW.post_id;
  for r in select user_id from public.user_profiles where staff_id = v_post.staff_id and user_id <> NEW.user_id loop
    perform public.notify(r.user_id, 'post_comment', 'Bình luận mới trên bài của bạn', left(NEW.author_name || ': ' || NEW.body, 160),
      '/team?s=' || v_post.staff_id, jsonb_build_object('postId', NEW.post_id, 'commentId', NEW.id));
  end loop;
  return NEW;
end $$;

drop trigger if exists post_comments_notify on public.post_comments;
create trigger post_comments_notify after insert on public.post_comments
  for each row execute function public.trg_notify_post_comment();

create or replace function public.trg_notify_comment_report()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_comment public.post_comments;
  v_staff   text;
  r         record;
begin
  select * into v_comment from public.post_comments where id = NEW.comment_id;
  select staff_id into v_staff from public.staff_posts where id = v_comment.post_id;
  for r in select user_id from public.user_profiles where role = 'admin' loop
    -- Mỗi bình luận chỉ báo admin một lần trong 7 ngày dù nhiều người báo cáo
    if not exists (select 1 from public.notifications
                    where user_id = r.user_id and kind = 'comment_reported' and data ->> 'commentId' = NEW.comment_id
                      and created_at > now() - interval '7 days') then
      perform public.notify(r.user_id, 'comment_reported', 'Bình luận bị báo cáo',
        left(v_comment.author_name || ': ' || v_comment.body, 160), '/team?s=' || v_staff,
        jsonb_build_object('commentId', NEW.comment_id, 'postId', v_comment.post_id));
    end if;
  end loop;
  return NEW;
end $$;

drop trigger if exists comment_reports_notify on public.comment_reports;
create trigger comment_reports_notify after insert on public.comment_reports
  for each row execute function public.trg_notify_comment_report();

-- ---------------------------------------------------------------------------
-- Quyền hàm
-- ---------------------------------------------------------------------------
revoke all on function public._post_visible(text)                           from public, anon, authenticated;
revoke all on function public._comment_json(public.post_comments)          from public, anon, authenticated;
revoke all on function public.trg_notify_post_like()                        from public, anon, authenticated;
revoke all on function public.trg_notify_post_comment()                     from public, anon, authenticated;
revoke all on function public.trg_notify_comment_report()                   from public, anon, authenticated;

revoke all on function public.post_stats(text[])                            from public;
revoke all on function public.list_post_comments(text, timestamptz, int)    from public;
revoke all on function public.toggle_post_like(text)                        from public, anon;
revoke all on function public.add_post_comment(text, text)                  from public, anon;
revoke all on function public.delete_post_comment(text)                     from public, anon;
revoke all on function public.report_comment(text, text)                    from public, anon;
grant execute on function public.post_stats(text[])                         to anon, authenticated;
grant execute on function public.list_post_comments(text, timestamptz, int) to anon, authenticated;
grant execute on function public.toggle_post_like(text)                     to authenticated;
grant execute on function public.add_post_comment(text, text)               to authenticated;
grant execute on function public.delete_post_comment(text)                  to authenticated;
grant execute on function public.report_comment(text, text)                 to authenticated;
