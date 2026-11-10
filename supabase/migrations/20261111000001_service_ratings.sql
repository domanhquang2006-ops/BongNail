-- ============================================================================
-- BONG BEAUTY — ĐÁNH GIÁ SAO THEO DỊCH VỤ
-- Chạy SAU 20261110000001_comment_replies.sql. Chạy lại không lỗi (idempotent). Migration TIẾN (forward-only).
--
-- Quy tắc:
--   * Điểm tính THEO DỊCH VỤ: tổng số sao dịch vụ đó nhận được chia cho số lượt đánh giá (không theo khách hay lịch hẹn).
--   * Lịch hẹn chỉ là "giấy phép": khách chỉ đánh giá được dịch vụ nằm trong lịch CỦA CHÍNH MÌNH đã hoàn thành (completed).
--     Mỗi (lịch hẹn, dịch vụ) một lượt đánh giá. Khách vãng lai (lịch không gắn tài khoản) không đánh giá được.
--   * Thang 0,5 đến 5 sao, bước nửa sao: lưu half_stars là số nguyên 1..10 (tránh sai số số thực).
--   * Sửa đánh giá được trong 30 ngày kể từ lần đánh giá đầu; sau đó khóa (LOCKED).
--   * Bảng bật RLS và KHÔNG cấp quyền trực tiếp: chỉ đọc/ghi qua các hàm security definer bên dưới (giống tim và bình luận).
--   * service_id KHÔNG có khóa ngoại: dịch vụ có thể bị xóa mềm sau này, lịch sử đánh giá vẫn giữ.
--   * Thông báo (notify_staff): thợ của lịch hẹn nhận 'service_rated' khi có đánh giá MỚI (sửa đánh giá không báo lại).
-- ============================================================================

create table if not exists public.service_ratings (
  appointment_id text not null references public.appointments (id) on delete cascade,
  service_id     text not null,
  user_id        uuid not null references auth.users (id) on delete cascade,
  half_stars     smallint not null check (half_stars between 1 and 10),
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  primary key (appointment_id, service_id)
);
create index if not exists service_ratings_service_idx on public.service_ratings (service_id);
create index if not exists service_ratings_user_idx on public.service_ratings (user_id);

alter table public.service_ratings enable row level security;
revoke all on public.service_ratings from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Gửi hoặc sửa một đánh giá
-- ---------------------------------------------------------------------------
create or replace function public.rate_service(p_appointment_id text, p_service_id text, p_half_stars int)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_uid  uuid := auth.uid();
  v_apt  public.appointments;
  v_old  public.service_ratings;
  v_cnt  int;
  v_sum  int;
begin
  if v_uid is null then
    raise exception 'Vui lòng đăng nhập.' using errcode = 'P0001', detail = 'AUTH_REQUIRED';
  end if;
  if p_half_stars is null or p_half_stars < 1 or p_half_stars > 10 then
    raise exception 'Điểm đánh giá từ 0,5 đến 5 sao.' using errcode = 'P0001', detail = 'INVALID_RATING';
  end if;
  select * into v_apt from public.appointments where id = p_appointment_id and not is_deleted;
  if not found or v_apt.customer_id is null or v_apt.customer_id is distinct from public.my_customer_id() then
    raise exception 'Không tìm thấy lịch hẹn của bạn.' using errcode = 'P0001', detail = 'NOT_FOUND';
  end if;
  if v_apt.status <> 'completed' then
    raise exception 'Chỉ đánh giá được sau khi dịch vụ hoàn thành.' using errcode = 'P0001', detail = 'NOT_COMPLETED';
  end if;
  if not (p_service_id = any (v_apt.service_ids)) then
    raise exception 'Dịch vụ này không thuộc lịch hẹn.' using errcode = 'P0001', detail = 'SERVICE_NOT_IN_APPOINTMENT';
  end if;

  select * into v_old from public.service_ratings where appointment_id = p_appointment_id and service_id = p_service_id;
  if found then
    if v_old.created_at < now() - interval '30 days' then
      raise exception 'Đã quá 30 ngày, không thể sửa đánh giá.' using errcode = 'P0001', detail = 'LOCKED';
    end if;
    update public.service_ratings set half_stars = p_half_stars, updated_at = now()
     where appointment_id = p_appointment_id and service_id = p_service_id;
  else
    insert into public.service_ratings (appointment_id, service_id, user_id, half_stars)
    values (p_appointment_id, p_service_id, v_uid, p_half_stars);
  end if;

  select count(*)::int, coalesce(sum(half_stars), 0)::int into v_cnt, v_sum from public.service_ratings where service_id = p_service_id;
  return jsonb_build_object('appointmentId', p_appointment_id, 'serviceId', p_service_id, 'halfStars', p_half_stars,
                            'count', v_cnt, 'average', round(v_sum::numeric / v_cnt / 2, 1));
end $$;

-- ---------------------------------------------------------------------------
-- Đánh giá của chính mình (để hiện trong Trang của tôi)
-- ---------------------------------------------------------------------------
create or replace function public.my_service_ratings(p_appointment_ids text[])
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'appointmentId', r.appointment_id, 'serviceId', r.service_id, 'halfStars', r.half_stars,
    'createdAt', r.created_at, 'locked', r.created_at < now() - interval '30 days')), '[]'::jsonb)
  from public.service_ratings r
  where auth.uid() is not null and r.user_id = auth.uid()
    and r.appointment_id = any (coalesce(p_appointment_ids[1:100], '{}'::text[]))
$$;

-- ---------------------------------------------------------------------------
-- Điểm trung bình công khai của dịch vụ (anon cũng đọc được; không lộ danh tính)
-- ---------------------------------------------------------------------------
create or replace function public.service_rating_stats(p_service_ids text[])
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'serviceId', s.service_id, 'count', s.cnt, 'average', round(s.total::numeric / s.cnt / 2, 1))), '[]'::jsonb)
  from (
    select service_id, count(*)::int as cnt, sum(half_stars)::int as total
      from public.service_ratings
     where service_id = any (coalesce(p_service_ids[1:100], '{}'::text[]))
     group by service_id
  ) s
$$;

-- ---------------------------------------------------------------------------
-- Thông báo cho thợ khi có đánh giá mới
-- ---------------------------------------------------------------------------
create or replace function public.trg_notify_service_rated()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_apt  public.appointments;
  v_name text;
begin
  select * into v_apt from public.appointments where id = NEW.appointment_id;
  select s ->> 'name' into v_name from jsonb_array_elements(coalesce(v_apt.services_snapshot, '[]'::jsonb)) s where s ->> 'id' = NEW.service_id limit 1;
  perform public.notify_staff(v_apt.staff_id, NEW.user_id, 'service_rated',
    'Khách đã đánh giá dịch vụ',
    coalesce(v_name, 'Dịch vụ') || ': ' || replace(to_char(NEW.half_stars / 2.0, 'FM0.0'), '.', ',') || ' sao',
    '/staff/', jsonb_build_object('appointmentId', NEW.appointment_id, 'serviceId', NEW.service_id, 'halfStars', NEW.half_stars));
  return NEW;
end $$;

drop trigger if exists service_ratings_notify on public.service_ratings;
create trigger service_ratings_notify after insert on public.service_ratings
  for each row execute function public.trg_notify_service_rated();

-- ---------------------------------------------------------------------------
-- Quyền hàm
-- ---------------------------------------------------------------------------
revoke all on function public.trg_notify_service_rated()                  from public, anon, authenticated;
revoke all on function public.rate_service(text, text, int)               from public, anon;
revoke all on function public.my_service_ratings(text[])                  from public, anon;
revoke all on function public.service_rating_stats(text[])                from public;
grant execute on function public.rate_service(text, text, int)            to authenticated;
grant execute on function public.my_service_ratings(text[])               to authenticated;
grant execute on function public.service_rating_stats(text[])             to anon, authenticated;
