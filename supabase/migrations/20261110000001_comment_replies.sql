-- ============================================================================
-- BONG BEAUTY — TRẢ LỜI BÌNH LUẬN (một cấp lồng, kiểu Facebook)
-- Chạy SAU 20261105000001_post_interactions.sql. Chạy lại không lỗi (idempotent). Migration TIẾN (forward-only).
--
-- Thay đổi:
--   * post_comments: thêm parent_id (bình luận GỐC), reply_to_name (tên người được trả lời, ảnh chụp lúc đăng) và
--     reply_to_user_id (để báo đúng người). Trả lời một phản hồi thì vẫn xếp dưới bình luận gốc (không lồng sâu hơn).
--   * add_post_comment(p_post_id, p_body, p_parent_id default null): bản cũ 2 tham số bị xóa (để lại cả hai sẽ trùng nghĩa khi gọi
--     theo tên tham số); gọi kiểu cũ (2 tham số) vẫn chạy nhờ giá trị mặc định.
--   * list_post_comments: "comments" chỉ gồm bình luận gốc (phân trang như cũ); "replies" là phản hồi của các gốc vừa trả về
--     (cũ trước). Bản web cũ không đọc "replies" nên không bị vỡ trong lúc deploy.
--   * delete_post_comment: xóa gốc thì xóa mềm luôn các phản hồi; trả về "removed" (số bình luận bị xóa).
--   * Thông báo: phản hồi báo người được trả lời (kind 'comment_reply'); thợ chủ bài vẫn nhận 'post_comment' như cũ,
--     trừ khi chính họ là người được trả lời (tránh nhận hai thông báo cho một hành động).
--   * Số bình luận của bài (post_stats) đếm cả phản hồi.
-- ============================================================================

-- ---------------------------------------------------------------------------
-- Bảng
-- ---------------------------------------------------------------------------
alter table public.post_comments
  add column if not exists parent_id        text references public.post_comments (id) on delete cascade,
  add column if not exists reply_to_name    text check (char_length(reply_to_name) between 1 and 100),
  add column if not exists reply_to_user_id uuid references auth.users (id) on delete set null;

create index if not exists post_comments_parent_idx on public.post_comments (parent_id, created_at) where parent_id is not null;

-- ---------------------------------------------------------------------------
-- JSON một bình luận: thêm parentId và replyToName
-- ---------------------------------------------------------------------------
create or replace function public._comment_json(p_comment public.post_comments)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'id', p_comment.id,
    'postId', p_comment.post_id,
    'parentId', p_comment.parent_id,
    'replyToName', p_comment.reply_to_name,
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
-- Danh sách: bình luận gốc (phân trang) + phản hồi của các gốc đó
-- ---------------------------------------------------------------------------
create or replace function public.list_post_comments(p_post_id text, p_before timestamptz default null, p_limit int default 20)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_limit int := least(greatest(coalesce(p_limit, 20), 1), 50);
  v_rows  public.post_comments[];
  v_ids   text[];
begin
  if not public._post_visible(p_post_id) then
    raise exception 'Không tìm thấy bài đăng.' using errcode = 'P0001', detail = 'NOT_FOUND';
  end if;
  select coalesce(array_agg(c order by c.created_at desc), '{}') into v_rows from (
    select * from public.post_comments
     where post_id = p_post_id and parent_id is null and not is_deleted and (p_before is null or created_at < p_before)
     order by created_at desc limit v_limit + 1
  ) c;
  select coalesce(array_agg(r.id), '{}') into v_ids from unnest(v_rows[1:v_limit]) r;
  return jsonb_build_object(
    'comments', coalesce((select jsonb_agg(public._comment_json(r) order by r.created_at desc) from unnest(v_rows[1:v_limit]) r), '[]'::jsonb),
    'hasMore', coalesce(array_length(v_rows, 1), 0) > v_limit,
    'replies', coalesce((
      select jsonb_agg(public._comment_json(c) order by c.created_at asc) from (
        select * from public.post_comments
         where parent_id = any (v_ids) and not is_deleted
         order by created_at asc limit 300
      ) c
    ), '[]'::jsonb)
  );
end $$;

-- ---------------------------------------------------------------------------
-- Gửi bình luận hoặc phản hồi
-- ---------------------------------------------------------------------------
drop function if exists public.add_post_comment(text, text);

create or replace function public.add_post_comment(p_post_id text, p_body text, p_parent_id text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_uid    uuid := auth.uid();
  v_body   text := trim(coalesce(p_body, ''));
  v_name   text;
  v_parent public.post_comments;
  v_row    public.post_comments;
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
  if p_parent_id is not null then
    select * into v_parent from public.post_comments where id = p_parent_id and post_id = p_post_id and not is_deleted;
    if not found then
      raise exception 'Bình luận cần trả lời không còn tồn tại.' using errcode = 'P0001', detail = 'INVALID_PARENT';
    end if;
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
  -- Trả lời một phản hồi thì xếp dưới bình luận gốc của nó (một cấp lồng), nhưng vẫn ghi nhớ ai được trả lời
  insert into public.post_comments (post_id, user_id, author_name, body, parent_id, reply_to_name, reply_to_user_id)
  values (p_post_id, v_uid, coalesce(v_name, 'Người dùng'), v_body,
          case when p_parent_id is null then null else coalesce(v_parent.parent_id, v_parent.id) end,
          v_parent.author_name, v_parent.user_id)
  returning * into v_row;
  return public._comment_json(v_row);
end $$;

-- ---------------------------------------------------------------------------
-- Xóa: xóa gốc thì xóa luôn phản hồi
-- ---------------------------------------------------------------------------
create or replace function public.delete_post_comment(p_comment_id text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_uid  uuid := auth.uid();
  v_row  public.post_comments;
  v_post public.staff_posts;
  v_n    int;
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
  update public.post_comments set is_deleted = true, deleted_by = v_uid
   where not is_deleted and (id = p_comment_id or parent_id = p_comment_id);
  get diagnostics v_n = row_count;
  return jsonb_build_object('id', p_comment_id, 'removed', v_n);
end $$;

-- ---------------------------------------------------------------------------
-- Thông báo: phản hồi báo người được trả lời; thợ chủ bài vẫn được báo bình luận mới
-- ---------------------------------------------------------------------------
create or replace function public.trg_notify_post_comment()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_post public.staff_posts;
  r      record;
begin
  select * into v_post from public.staff_posts where id = NEW.post_id;
  if NEW.parent_id is not null and NEW.reply_to_user_id is not null and NEW.reply_to_user_id <> NEW.user_id then
    perform public.notify(NEW.reply_to_user_id, 'comment_reply', NEW.author_name || ' đã trả lời bình luận của bạn', left(NEW.body, 160),
      '/team?s=' || v_post.staff_id, jsonb_build_object('postId', NEW.post_id, 'commentId', NEW.id, 'parentId', NEW.parent_id));
  end if;
  for r in select user_id from public.user_profiles
            where staff_id = v_post.staff_id and user_id <> NEW.user_id and user_id is distinct from NEW.reply_to_user_id loop
    perform public.notify(r.user_id, 'post_comment', 'Bình luận mới trên bài của bạn', left(NEW.author_name || ': ' || NEW.body, 160),
      '/team?s=' || v_post.staff_id, jsonb_build_object('postId', NEW.post_id, 'commentId', NEW.id));
  end loop;
  return NEW;
end $$;

-- ---------------------------------------------------------------------------
-- Quyền hàm (hàm mới tạo lại quyền; các hàm khác giữ quyền cũ)
-- ---------------------------------------------------------------------------
revoke all on function public.add_post_comment(text, text, text) from public, anon;
grant execute on function public.add_post_comment(text, text, text) to authenticated;
