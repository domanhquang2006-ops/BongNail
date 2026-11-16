-- ============================================================================
-- Hộp thư hỗ trợ (khách và thợ liên hệ admin), admin gửi thư tới tài khoản, và bỏ quyền tự hủy lịch của khách
-- Chạy SAU 20261116000002_claim_voucher.sql. Chạy lại không lỗi (idempotent). Migration TIẾN (forward-only).
--
--   * Khách không còn tự hủy hoặc dời lịch: muốn hủy thì liên hệ admin (hoàn cọc do admin quyết định, xử lý tay).
--     cancel_my_booking và cancel_booking bị thu hồi quyền execute ở SERVER (ẩn nút chưa đủ vì gọi thẳng RPC vẫn được).
--     Admin vẫn hủy được qua trang Lịch hẹn.
--   * support_threads / support_messages: cuộc trao đổi giữa MỘT tài khoản (khách hoặc thợ) và admin. Nội dung là văn bản thường
--     (khác chat khách-thợ: không mã hóa đầu cuối) vì admin cần đọc để xử lý. Bảng bật RLS, không cấp quyền trực tiếp.
--   * admin_send_message: admin gửi thư (thông báo trong chuông) tới tất cả tài khoản, theo vai trò, hoặc một email; có nhật ký.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Bảng
-- ----------------------------------------------------------------------------
create table if not exists public.support_threads (
  id               text primary key,
  user_id          uuid not null references auth.users (id) on delete cascade,
  subject          text not null check (char_length(trim(subject)) between 1 and 120),
  appointment_code text,
  status           text not null default 'open' check (status in ('open', 'closed')),
  created_at       timestamptz not null default now(),
  last_message_at  timestamptz not null default now(),
  admin_unread     boolean not null default true,
  user_unread      boolean not null default false
);
create index if not exists support_threads_user_idx on public.support_threads (user_id, last_message_at desc);
create index if not exists support_threads_admin_idx on public.support_threads (last_message_at desc);

create table if not exists public.support_messages (
  id         bigint generated always as identity primary key,
  thread_id  text not null references public.support_threads (id) on delete cascade,
  sender     text not null check (sender in ('user', 'admin')),
  body       text not null check (char_length(trim(body)) between 1 and 2000),
  created_at timestamptz not null default now()
);
create index if not exists support_messages_thread_idx on public.support_messages (thread_id, id);

create table if not exists public.admin_messages (
  id           bigint generated always as identity primary key,
  audience     text not null check (audience in ('all', 'customer', 'staff', 'email')),
  target_email text,
  title        text not null,
  body         text not null,
  recipients   int  not null,
  created_by   uuid,
  created_at   timestamptz not null default now()
);

alter table public.support_threads  enable row level security;
alter table public.support_messages enable row level security;
alter table public.admin_messages   enable row level security;
revoke all on public.support_threads, public.support_messages, public.admin_messages from public, anon, authenticated;

-- ----------------------------------------------------------------------------
-- 2. Phía người dùng (khách, thợ)
-- ----------------------------------------------------------------------------
-- Gửi tin: không có p_thread_id thì mở cuộc trao đổi mới (cần tiêu đề); có thì nối vào cuộc của chính mình (mở lại nếu đã đóng).
-- Xóa chữ ký cũ (chạy lại không lỗi khi đổi giá trị mặc định); PostgREST gọi theo tên tham số nên các tham số tùy chọn cần mặc định
drop function if exists public.support_send(text, text, text, text);
create or replace function public.support_send(p_thread_id text default null, p_subject text default null, p_body text default null, p_appointment_code text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_uid     uuid := auth.uid();
  v_body    text := trim(coalesce(p_body, ''));
  v_subject text := trim(coalesce(p_subject, ''));
  v_code    text := nullif(upper(trim(coalesce(p_appointment_code, ''))), '');
  v_id      text := p_thread_id;
  v_name    text;
begin
  if v_uid is null then
    raise exception 'Vui lòng đăng nhập.' using errcode = 'P0001', detail = 'AUTH_REQUIRED';
  end if;
  if public.my_role() = 'admin' then
    raise exception 'Admin trả lời trong trang Hộp thư hỗ trợ.' using errcode = 'P0001', detail = 'FORBIDDEN';
  end if;
  if char_length(v_body) < 1 or char_length(v_body) > 2000 then
    raise exception 'Nội dung từ 1 đến 2000 ký tự.' using errcode = 'P0001', detail = 'INVALID_BODY';
  end if;
  -- Chống spam: tối đa 10 tin trong 10 phút
  if (select count(*) from public.support_messages m join public.support_threads t on t.id = m.thread_id
       where t.user_id = v_uid and m.sender = 'user' and m.created_at > now() - interval '10 minutes') >= 10 then
    raise exception 'Bạn gửi quá nhanh. Vui lòng đợi vài phút rồi thử lại.' using errcode = 'P0001', detail = 'RATE_LIMITED';
  end if;

  if v_id is null then
    if char_length(v_subject) < 1 then
      raise exception 'Vui lòng nhập tiêu đề.' using errcode = 'P0001', detail = 'INVALID_SUBJECT';
    end if;
    if v_code is not null and not exists (
         select 1 from public.appointments a
          where a.booking_code = v_code and not a.is_deleted
            and a.customer_id is not null and a.customer_id is not distinct from public.my_customer_id()) then
      raise exception 'Không tìm thấy lịch hẹn của bạn.' using errcode = 'P0001', detail = 'NOT_FOUND';
    end if;
    v_id := 'sup_' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 14);
    insert into public.support_threads (id, user_id, subject, appointment_code)
    values (v_id, v_uid, left(v_subject, 120), v_code);
  else
    update public.support_threads
       set status = 'open', last_message_at = now(), admin_unread = true
     where id = v_id and user_id = v_uid;
    if not found then
      raise exception 'Không tìm thấy cuộc trao đổi.' using errcode = 'P0001', detail = 'NOT_FOUND';
    end if;
  end if;

  insert into public.support_messages (thread_id, sender, body) values (v_id, 'user', v_body);
  update public.support_threads set last_message_at = now(), admin_unread = true where id = v_id;

  select coalesce(nullif(full_name, ''), email) into v_name from public.user_profiles where user_id = v_uid;
  perform public.notify_admins(v_uid, 'support_message', 'Tin nhắn hỗ trợ mới' || coalesce(' từ ' || v_name, ''), left(v_body, 120), '/admin/support',
                               jsonb_build_object('threadId', v_id));
  return jsonb_build_object('threadId', v_id);
end $$;

-- Các cuộc trao đổi của tôi (mới nhất trước, tối đa 20; mỗi cuộc 50 tin gần nhất theo thứ tự thời gian)
create or replace function public.support_my_threads()
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if auth.uid() is null then
    raise exception 'Vui lòng đăng nhập.' using errcode = 'P0001', detail = 'AUTH_REQUIRED';
  end if;
  return coalesce((
    select jsonb_agg(item order by last_at desc)
      from (
        select t.last_message_at as last_at,
               jsonb_build_object(
                 'id', t.id, 'subject', t.subject, 'appointmentCode', t.appointment_code, 'status', t.status,
                 'lastMessageAt', t.last_message_at, 'unread', t.user_unread,
                 'messages', coalesce((
                    select jsonb_agg(jsonb_build_object('id', m.id, 'sender', m.sender, 'body', m.body, 'createdAt', m.created_at) order by m.id)
                      from (select * from public.support_messages where thread_id = t.id order by id desc limit 50) m
                 ), '[]'::jsonb)
               ) as item
          from public.support_threads t
         where t.user_id = auth.uid()
         order by t.last_message_at desc limit 20
      ) x
  ), '[]'::jsonb);
end $$;

-- Đánh dấu đã đọc (null = tất cả cuộc của tôi)
create or replace function public.support_mark_read(p_thread_id text default null)
returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then
    raise exception 'Vui lòng đăng nhập.' using errcode = 'P0001', detail = 'AUTH_REQUIRED';
  end if;
  update public.support_threads set user_unread = false
   where user_id = auth.uid() and user_unread and (p_thread_id is null or id = p_thread_id);
end $$;

-- ----------------------------------------------------------------------------
-- 3. Phía admin
-- ----------------------------------------------------------------------------
-- Danh sách cuộc trao đổi (p_status null = tất cả), kèm người gửi và tin cuối
create or replace function public.support_admin_threads(p_status text default null)
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin() then
    raise exception 'Không có quyền.' using errcode = '42501';
  end if;
  return coalesce((
    select jsonb_agg(item order by last_at desc)
      from (
        select t.last_message_at as last_at,
               jsonb_build_object(
                 'id', t.id, 'subject', t.subject, 'appointmentCode', t.appointment_code, 'status', t.status,
                 'lastMessageAt', t.last_message_at, 'unread', t.admin_unread,
                 'userName', coalesce(nullif(p.full_name, ''), p.email), 'userEmail', p.email, 'userRole', p.role, 'userPhone', p.phone,
                 'lastBody', (select left(body, 160) from public.support_messages where thread_id = t.id order by id desc limit 1)
               ) as item
          from public.support_threads t
          left join public.user_profiles p on p.user_id = t.user_id
         where p_status is null or t.status = p_status
         order by t.last_message_at desc limit 200
      ) x
  ), '[]'::jsonb);
end $$;

-- Mở một cuộc trao đổi: trả toàn bộ tin (tối đa 200) và đánh dấu admin đã đọc
create or replace function public.support_admin_thread(p_thread_id text)
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then
    raise exception 'Không có quyền.' using errcode = '42501';
  end if;
  update public.support_threads set admin_unread = false where id = p_thread_id;
  if not found then
    raise exception 'Không tìm thấy cuộc trao đổi.' using errcode = 'P0001', detail = 'NOT_FOUND';
  end if;
  return (
    select jsonb_build_object(
             'id', t.id, 'subject', t.subject, 'appointmentCode', t.appointment_code, 'status', t.status,
             'userName', coalesce(nullif(p.full_name, ''), p.email), 'userEmail', p.email, 'userRole', p.role, 'userPhone', p.phone,
             'messages', coalesce((
                select jsonb_agg(jsonb_build_object('id', m.id, 'sender', m.sender, 'body', m.body, 'createdAt', m.created_at) order by m.id)
                  from (select * from public.support_messages where thread_id = t.id order by id desc limit 200) m
             ), '[]'::jsonb))
      from public.support_threads t left join public.user_profiles p on p.user_id = t.user_id
     where t.id = p_thread_id
  );
end $$;

create or replace function public.support_admin_reply(p_thread_id text, p_body text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_body text := trim(coalesce(p_body, ''));
  v_user uuid;
begin
  if not public.is_admin() then
    raise exception 'Không có quyền.' using errcode = '42501';
  end if;
  if char_length(v_body) < 1 or char_length(v_body) > 2000 then
    raise exception 'Nội dung từ 1 đến 2000 ký tự.' using errcode = 'P0001', detail = 'INVALID_BODY';
  end if;
  select user_id into v_user from public.support_threads where id = p_thread_id for update;
  if not found then
    raise exception 'Không tìm thấy cuộc trao đổi.' using errcode = 'P0001', detail = 'NOT_FOUND';
  end if;
  insert into public.support_messages (thread_id, sender, body) values (p_thread_id, 'admin', v_body);
  update public.support_threads set last_message_at = now(), user_unread = true, admin_unread = false where id = p_thread_id;
  perform public.notify(v_user, 'support_reply', 'Salon đã trả lời yêu cầu hỗ trợ của bạn', left(v_body, 120), '/booking.html?open=support',
                        jsonb_build_object('threadId', p_thread_id));
  return jsonb_build_object('threadId', p_thread_id);
end $$;

create or replace function public.support_admin_set_status(p_thread_id text, p_status text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then
    raise exception 'Không có quyền.' using errcode = '42501';
  end if;
  if coalesce(p_status, '') not in ('open', 'closed') then
    raise exception 'Trạng thái không hợp lệ.' using errcode = 'P0001', detail = 'INVALID_STATUS';
  end if;
  update public.support_threads set status = p_status where id = p_thread_id;
  if not found then
    raise exception 'Không tìm thấy cuộc trao đổi.' using errcode = 'P0001', detail = 'NOT_FOUND';
  end if;
end $$;

-- Admin gửi thư (thông báo trong chuông) tới: tất cả tài khoản, mọi khách, mọi thợ, hoặc một email. Trả số người nhận.
create or replace function public.admin_send_message(p_audience text, p_email text, p_title text, p_body text)
returns int language plpgsql security definer set search_path = public as $$
declare
  v_title text := trim(coalesce(p_title, ''));
  v_body  text := trim(coalesce(p_body, ''));
  v_email text := lower(trim(coalesce(p_email, '')));
  v_n     int := 0;
  r       record;
begin
  if not public.is_admin() then
    raise exception 'Không có quyền.' using errcode = '42501';
  end if;
  if p_audience not in ('all', 'customer', 'staff', 'email') then
    raise exception 'Đối tượng nhận không hợp lệ.' using errcode = 'P0001', detail = 'INVALID_AUDIENCE';
  end if;
  if char_length(v_title) < 1 or char_length(v_title) > 120 then
    raise exception 'Tiêu đề từ 1 đến 120 ký tự.' using errcode = 'P0001', detail = 'INVALID_TITLE';
  end if;
  if char_length(v_body) < 1 or char_length(v_body) > 300 then
    raise exception 'Nội dung từ 1 đến 300 ký tự.' using errcode = 'P0001', detail = 'INVALID_BODY';
  end if;
  if p_audience = 'email' and v_email = '' then
    raise exception 'Vui lòng nhập email người nhận.' using errcode = 'P0001', detail = 'INVALID_EMAIL';
  end if;

  for r in
    select user_id from public.user_profiles
     where (p_audience = 'all')
        or (p_audience = 'customer' and role = 'customer')
        or (p_audience = 'staff' and role = 'staff')
        or (p_audience = 'email' and lower(email) = v_email)
  loop
    perform public.notify(r.user_id, 'admin_message', v_title, v_body, '', '{}'::jsonb);
    v_n := v_n + 1;
  end loop;

  if p_audience = 'email' and v_n = 0 then
    raise exception 'Không có tài khoản nào dùng email này.' using errcode = 'P0001', detail = 'NOT_FOUND';
  end if;
  insert into public.admin_messages (audience, target_email, title, body, recipients, created_by)
  values (p_audience, case when p_audience = 'email' then v_email end, v_title, v_body, v_n, auth.uid());
  return v_n;
end $$;

create or replace function public.admin_sent_messages()
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin() then
    raise exception 'Không có quyền.' using errcode = '42501';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('id', id, 'audience', audience, 'targetEmail', target_email, 'title', title, 'body', body,
                                        'recipients', recipients, 'createdAt', created_at) order by id desc)
      from (select * from public.admin_messages order by id desc limit 50) m
  ), '[]'::jsonb);
end $$;

-- ----------------------------------------------------------------------------
-- 4. Quyền
-- ----------------------------------------------------------------------------
revoke all on function public.support_send(text, text, text, text)  from public, anon;
revoke all on function public.support_my_threads()                  from public, anon;
revoke all on function public.support_mark_read(text)               from public, anon;
revoke all on function public.support_admin_threads(text)           from public, anon;
revoke all on function public.support_admin_thread(text)            from public, anon;
revoke all on function public.support_admin_reply(text, text)       from public, anon;
revoke all on function public.support_admin_set_status(text, text)  from public, anon;
revoke all on function public.admin_send_message(text, text, text, text) from public, anon;
revoke all on function public.admin_sent_messages()                 from public, anon;
grant execute on function public.support_send(text, text, text, text)  to authenticated;
grant execute on function public.support_my_threads()                  to authenticated;
grant execute on function public.support_mark_read(text)               to authenticated;
grant execute on function public.support_admin_threads(text)           to authenticated;
grant execute on function public.support_admin_thread(text)           to authenticated;
grant execute on function public.support_admin_reply(text, text)       to authenticated;
grant execute on function public.support_admin_set_status(text, text)  to authenticated;
grant execute on function public.admin_send_message(text, text, text, text) to authenticated;
grant execute on function public.admin_sent_messages()                 to authenticated;

-- ----------------------------------------------------------------------------
-- 5. Khách không còn tự hủy lịch (kể cả gọi thẳng RPC). Admin hủy qua trang Lịch hẹn.
-- ----------------------------------------------------------------------------
do $$
begin
  if to_regprocedure('public.cancel_my_booking(text, text)') is not null then
    revoke execute on function public.cancel_my_booking(text, text) from public, anon, authenticated;
  end if;
  if to_regprocedure('public.cancel_booking(text, text, text)') is not null then
    revoke execute on function public.cancel_booking(text, text, text) from public, anon, authenticated;
  end if;
end $$;

-- ----------------------------------------------------------------------------
-- 6. Hủy lịch đã nhận tiền (do admin hủy) phải gắn cờ cần hoàn tiền
--    Trước đây chỉ hàm tự hủy của khách và hàm hết hạn đặt cờ này; admin hủy trực tiếp thì không, nên khi khách không còn tự hủy,
--    trigger này giữ cho mọi đường hủy đều để lại dấu vết hoàn tiền (và kích hoạt thông báo "Cần hoàn tiền" có sẵn).
-- ----------------------------------------------------------------------------
create or replace function public.trg_flag_refund_on_cancel()
returns trigger language plpgsql as $$
begin
  if new.status = 'cancelled' and old.status is distinct from 'cancelled'
     and coalesce(new.paid_amount, 0) > 0 and new.refund_status = 'none' then
    new.refund_status := 'required';
  end if;
  return new;
end $$;

drop trigger if exists appointments_flag_refund on public.appointments;
create trigger appointments_flag_refund before update on public.appointments
  for each row execute function public.trg_flag_refund_on_cancel();
revoke all on function public.trg_flag_refund_on_cancel() from public, anon, authenticated;
