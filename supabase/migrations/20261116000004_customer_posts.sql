-- ============================================================================
-- Khách đăng bài về dịch vụ đã dùng, kèm đánh giá sao
-- Chạy SAU 20261116000003_support_inbox.sql. Chạy lại không lỗi (idempotent). Migration TIẾN (forward-only).
--
-- Quy tắc:
--   * Khách chỉ đăng bài về một dịch vụ trong lịch hẹn CỦA MÌNH đã hoàn thành (completed). Bắt buộc có ảnh và số sao (0,5 đến 5).
--   * Mỗi (lịch hẹn, dịch vụ) chỉ có tối đa MỘT bài còn hiển thị. Xóa bài rồi mới đăng lại được; số sao giữ theo đánh giá hiện có.
--   * Bài hiện trên hồ sơ công khai của thợ đã thực hiện dịch vụ đó, dùng chung bảng staff_posts nên tim, bình luận, báo cáo,
--     bản tin Khám phá và thông báo hoạt động như bài của thợ. Cột author_name khác rỗng = bài của khách.
--   * Đăng bài cũng ghi đánh giá sao vào service_ratings (qua rate_service, giữ quy tắc khóa sau 30 ngày).
--   * Ảnh nằm trong bucket media, thư mục customers/<user_id>/posts/; khách chỉ ghi được vào thư mục của chính mình.
--   * Công khai chỉ gồm tên gọi (từ cuối của họ tên), tên dịch vụ và số sao; không lộ mã người dùng hay mã lịch hẹn.
-- ============================================================================

alter table public.staff_posts add column if not exists author_user_id uuid references auth.users (id) on delete set null;
alter table public.staff_posts add column if not exists author_name    text check (author_name is null or char_length(author_name) <= 40);
alter table public.staff_posts add column if not exists appointment_id  text references public.appointments (id) on delete set null;
alter table public.staff_posts add column if not exists service_id      text;
alter table public.staff_posts add column if not exists service_name    text check (service_name is null or char_length(service_name) <= 120);
alter table public.staff_posts add column if not exists half_stars      smallint check (half_stars is null or half_stars between 1 and 10);

-- Mỗi (lịch hẹn, dịch vụ) một bài còn hiển thị
create unique index if not exists staff_posts_one_per_service
  on public.staff_posts (appointment_id, service_id)
  where appointment_id is not null and not is_deleted;
create index if not exists staff_posts_author_idx on public.staff_posts (author_user_id) where author_user_id is not null;

-- Cột nội bộ không công khai: anon/authenticated chỉ được select các cột công khai (author_user_id, appointment_id bị che)
revoke select on public.staff_posts from anon, authenticated;
grant select (id, staff_id, image_path, caption, is_deleted, created_at, author_name, service_name, service_id, half_stars)
  on public.staff_posts to anon, authenticated;

-- ----------------------------------------------------------------------------
-- Storage: khách ghi vào customers/<user_id>/... của chính mình
-- ----------------------------------------------------------------------------
do $$
begin
  if to_regclass('storage.objects') is null then return; end if;
  execute 'drop policy if exists media_customer_own on storage.objects';
  execute 'create policy media_customer_own on storage.objects for all to authenticated
           using (bucket_id = ''media'' and name like ''customers/'' || auth.uid()::text || ''/%'')
           with check (bucket_id = ''media'' and name like ''customers/'' || auth.uid()::text || ''/%'')';
end $$;

-- ----------------------------------------------------------------------------
-- Dịch vụ tôi đăng bài được: lịch đã hoàn thành, dịch vụ chưa có bài còn hiển thị, kèm số sao hiện có
-- ----------------------------------------------------------------------------
create or replace function public.my_postable_services()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_cid text := public.my_customer_id();
begin
  if auth.uid() is null then
    raise exception 'Vui lòng đăng nhập.' using errcode = 'P0001', detail = 'AUTH_REQUIRED';
  end if;
  if v_cid is null then
    return '[]'::jsonb;
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
             'appointmentId', a.id, 'bookingCode', a.booking_code, 'date', to_char(a.appointment_date, 'YYYY-MM-DD'),
             'serviceId', s.id, 'serviceName', s.name, 'staffId', a.staff_id,
             'staffName', (select full_name from public.staff where id = a.staff_id),
             'halfStars', (select half_stars from public.service_ratings r where r.appointment_id = a.id and r.service_id = s.id)
           ) order by a.appointment_date desc, a.booking_code, s.name)
      from public.appointments a
      cross join lateral unnest(a.service_ids) as sid(id)
      join public.services s on s.id = sid.id
     where a.customer_id = v_cid and a.status = 'completed' and not a.is_deleted and a.staff_id is not null
       and not exists (select 1 from public.staff_posts p where p.appointment_id = a.id and p.service_id = s.id and not p.is_deleted)
  ), '[]'::jsonb);
end $$;

-- ----------------------------------------------------------------------------
-- Đăng bài
-- ----------------------------------------------------------------------------
create or replace function public.customer_create_post(p_appointment_id text, p_service_id text, p_image_path text, p_caption text, p_half_stars int)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_uid     uuid := auth.uid();
  v_apt     public.appointments;
  v_svc     public.services;
  v_path    text := trim(coalesce(p_image_path, ''));
  v_caption text := trim(coalesce(p_caption, ''));
  v_name    text;
  v_row     public.staff_posts;
begin
  if v_uid is null then
    raise exception 'Vui lòng đăng nhập.' using errcode = 'P0001', detail = 'AUTH_REQUIRED';
  end if;
  if public.my_role() <> 'customer' or public.my_customer_id() is null then
    raise exception 'Chỉ tài khoản khách hàng mới đăng bài được.' using errcode = 'P0001', detail = 'FORBIDDEN';
  end if;
  if p_half_stars is null or p_half_stars < 1 or p_half_stars > 10 then
    raise exception 'Vui lòng chọn số sao từ 0,5 đến 5.' using errcode = 'P0001', detail = 'INVALID_RATING';
  end if;
  if v_path = '' or char_length(v_path) > 300 or v_path not like 'customers/' || v_uid::text || '/posts/%' then
    raise exception 'Ảnh bài đăng không hợp lệ.' using errcode = 'P0001', detail = 'INVALID_IMAGE';
  end if;
  if char_length(v_caption) > 300 then
    raise exception 'Chú thích tối đa 300 ký tự.' using errcode = 'P0001', detail = 'INVALID_CAPTION';
  end if;

  select * into v_apt from public.appointments where id = p_appointment_id and not is_deleted;
  if not found or v_apt.customer_id is null or v_apt.customer_id is distinct from public.my_customer_id() then
    raise exception 'Không tìm thấy lịch hẹn của bạn.' using errcode = 'P0001', detail = 'NOT_FOUND';
  end if;
  if v_apt.status <> 'completed' then
    raise exception 'Chỉ đăng bài được sau khi dịch vụ hoàn thành.' using errcode = 'P0001', detail = 'NOT_COMPLETED';
  end if;
  if not (p_service_id = any (v_apt.service_ids)) then
    raise exception 'Dịch vụ này không thuộc lịch hẹn.' using errcode = 'P0001', detail = 'SERVICE_NOT_IN_APPOINTMENT';
  end if;
  if v_apt.staff_id is null then
    raise exception 'Lịch hẹn chưa gán thợ nên chưa đăng bài được.' using errcode = 'P0001', detail = 'NO_STAFF';
  end if;
  if exists (select 1 from public.staff_posts where appointment_id = p_appointment_id and service_id = p_service_id and not is_deleted) then
    raise exception 'Dịch vụ này đã có bài đăng. Mỗi dịch vụ chỉ đăng một bài.' using errcode = 'P0001', detail = 'ALREADY_POSTED';
  end if;
  if (select count(*) from public.staff_posts where author_user_id = v_uid and not is_deleted) >= 30 then
    raise exception 'Bạn đã đạt tối đa 30 bài. Hãy xóa bớt bài cũ.' using errcode = 'P0001', detail = 'TOO_MANY_POSTS';
  end if;

  select * into v_svc from public.services where id = p_service_id;
  -- Ghi đánh giá sao trước (giữ quy tắc của rate_service, kể cả khóa sau 30 ngày); lỗi ở đây hủy cả bài đăng
  perform public.rate_service(p_appointment_id, p_service_id, p_half_stars);

  select coalesce((regexp_match(trim(full_name), '(\S+)$'))[1], 'Khách') into v_name from public.user_profiles where user_id = v_uid;
  insert into public.staff_posts (staff_id, image_path, caption, author_user_id, author_name, appointment_id, service_id, service_name, half_stars)
  values (v_apt.staff_id, v_path, v_caption, v_uid, left(coalesce(v_name, 'Khách'), 40), p_appointment_id, p_service_id, left(coalesce(v_svc.name, ''), 120), p_half_stars)
  returning * into v_row;

  return jsonb_build_object('id', v_row.id, 'staffId', v_row.staff_id, 'imagePath', v_row.image_path, 'caption', v_row.caption,
                            'authorName', v_row.author_name, 'serviceName', v_row.service_name, 'halfStars', v_row.half_stars,
                            'createdAt', v_row.created_at);
end $$;

-- Bài của tôi (kể cả khi hồ sơ thợ đang ẩn với khách)
create or replace function public.my_customer_posts()
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if auth.uid() is null then
    raise exception 'Vui lòng đăng nhập.' using errcode = 'P0001', detail = 'AUTH_REQUIRED';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('id', p.id, 'staffId', p.staff_id, 'imagePath', p.image_path, 'caption', p.caption,
                                        'serviceName', p.service_name, 'halfStars', p.half_stars, 'createdAt', p.created_at,
                                        'staffName', (select full_name from public.staff where id = p.staff_id)) order by p.created_at desc)
      from (select * from public.staff_posts where author_user_id = auth.uid() and not is_deleted order by created_at desc limit 100) p
  ), '[]'::jsonb);
end $$;

-- Xóa bài của chính mình (xóa mềm; mở lại quyền đăng cho dịch vụ đó)
create or replace function public.customer_delete_post(p_id text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_row public.staff_posts;
begin
  if auth.uid() is null then
    raise exception 'Vui lòng đăng nhập.' using errcode = 'P0001', detail = 'AUTH_REQUIRED';
  end if;
  update public.staff_posts set is_deleted = true
   where id = p_id and not is_deleted and author_user_id = auth.uid()
   returning * into v_row;
  if not found then
    raise exception 'Không tìm thấy bài đăng.' using errcode = 'P0001', detail = 'NOT_FOUND';
  end if;
  return jsonb_build_object('id', v_row.id);
end $$;

revoke all on function public.my_postable_services()                                    from public, anon;
revoke all on function public.customer_create_post(text, text, text, text, int)         from public, anon;
revoke all on function public.my_customer_posts()                                       from public, anon;
revoke all on function public.customer_delete_post(text)                                from public, anon;
grant execute on function public.my_postable_services()                                 to authenticated;
grant execute on function public.customer_create_post(text, text, text, text, int)      to authenticated;
grant execute on function public.my_customer_posts()                                    to authenticated;
grant execute on function public.customer_delete_post(text)                             to authenticated;
