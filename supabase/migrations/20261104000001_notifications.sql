-- ============================================================================
-- BONG BEAUTY — THÔNG BÁO TRONG ỨNG DỤNG (cho khách, nhân viên, admin)
-- Chạy SAU 20261103000001_social_profiles.sql. Chạy lại không lỗi (idempotent). Migration TIẾN (forward-only).
--
-- Thay đổi:
--   * notifications: mỗi dòng là một thông báo cho MỘT người dùng (auth.users). RLS: chủ sở hữu chỉ ĐỌC dòng của mình.
--     Không ai ghi/sửa/xóa trực tiếp từ trình duyệt; dòng chỉ do các hàm security definer bên dưới tạo ra.
--   * notify(): ghi thông báo và tự giữ tối đa 100 dòng mới nhất cho mỗi người (không cần cron).
--   * Trigger phát sinh thông báo từ sự kiện nghiệp vụ, KHÔNG sửa các hàm đặt lịch / thanh toán đang chạy:
--       appointments (đặt lịch, xác nhận, hủy, nhận tiền, cần hoàn tiền), payment_events (chuyển khoản không khớp mã),
--       customer_vouchers (được tặng voucher), staff_posts (bài mới cho người theo dõi), staff_follows (người theo dõi mới).
--   * mark_notifications_read(): người dùng đánh dấu đã đọc thông báo của chính mình.
-- Khách đặt lịch không có tài khoản (customer_id không gắn user) thì không có người nhận trong app.
-- Thông báo không bao giờ chứa nội dung chat (chat được mã hóa đầu cuối ở phase sau).
-- ============================================================================

-- ---------------------------------------------------------------------------
-- Bảng
-- ---------------------------------------------------------------------------
create table if not exists public.notifications (
  id         bigserial primary key,
  user_id    uuid not null references auth.users (id) on delete cascade,
  kind       text not null check (char_length(kind) between 1 and 40),
  title      text not null check (char_length(title) between 1 and 120),
  body       text not null default '' check (char_length(body) <= 300),
  link       text not null default '' check (char_length(link) <= 200),
  data       jsonb not null default '{}'::jsonb,
  read_at    timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists notifications_user_idx   on public.notifications (user_id, id desc);
create index if not exists notifications_unread_idx on public.notifications (user_id) where read_at is null;

alter table public.notifications enable row level security;
drop policy if exists notifications_own_read on public.notifications;
create policy notifications_own_read on public.notifications for select to authenticated using (user_id = auth.uid());

revoke all on public.notifications from public, anon, authenticated;
grant select on public.notifications to authenticated;

-- ---------------------------------------------------------------------------
-- Hàm nội bộ (chỉ trigger gọi; không cấp quyền cho anon/authenticated)
-- ---------------------------------------------------------------------------
create or replace function public.notify(p_user uuid, p_kind text, p_title text, p_body text default '', p_link text default '', p_data jsonb default '{}'::jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_cut bigint;
begin
  if p_user is null then return; end if;
  insert into public.notifications (user_id, kind, title, body, link, data)
  values (p_user, left(p_kind, 40), left(p_title, 120), left(coalesce(p_body, ''), 300), left(coalesce(p_link, ''), 200), coalesce(p_data, '{}'::jsonb));
  -- Giữ tối đa 100 thông báo mới nhất của mỗi người
  select id into v_cut from public.notifications where user_id = p_user order by id desc offset 100 limit 1;
  if v_cut is not null then
    delete from public.notifications where user_id = p_user and id <= v_cut;
  end if;
end $$;

create or replace function public.notify_customer(p_customer_id text, p_kind text, p_title text, p_body text default '', p_link text default '', p_data jsonb default '{}'::jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare
  r record;
begin
  if p_customer_id is null then return; end if;
  for r in select user_id from public.user_profiles where customer_id = p_customer_id loop
    perform public.notify(r.user_id, p_kind, p_title, p_body, p_link, p_data);
  end loop;
end $$;

create or replace function public.notify_staff(p_staff_id text, p_except uuid, p_kind text, p_title text, p_body text default '', p_link text default '', p_data jsonb default '{}'::jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare
  r record;
begin
  if p_staff_id is null then return; end if;
  for r in select user_id from public.user_profiles where staff_id = p_staff_id and user_id is distinct from p_except loop
    perform public.notify(r.user_id, p_kind, p_title, p_body, p_link, p_data);
  end loop;
end $$;

create or replace function public.notify_admins(p_except uuid, p_kind text, p_title text, p_body text default '', p_link text default '', p_data jsonb default '{}'::jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare
  r record;
begin
  for r in select user_id from public.user_profiles where role = 'admin' and user_id is distinct from p_except loop
    perform public.notify(r.user_id, p_kind, p_title, p_body, p_link, p_data);
  end loop;
end $$;

-- Ai đang thực hiện thay đổi: 'customer' (khách có tài khoản hoặc khách vãng lai dùng khóa anon),
-- 'salon' (admin/nhân viên), 'system' (webhook SePay, cron, quyền quản trị DB).
create or replace function public.notify_actor()
returns text language plpgsql security definer set search_path = public as $$
declare
  v_uid  uuid := auth.uid();
  v_role text;
  v_prof text;
begin
  if v_uid is not null then
    select role into v_prof from public.user_profiles where user_id = v_uid;
    return case when v_prof in ('admin', 'staff') then 'salon' else 'customer' end;
  end if;
  begin
    v_role := coalesce(nullif(current_setting('request.jwt.claim.role', true), ''),
                       (nullif(current_setting('request.jwt.claims', true), '')::jsonb) ->> 'role');
  exception when others then
    v_role := null;
  end;
  if v_role = 'anon' then return 'customer'; end if;
  return 'system';
end $$;

-- Số tiền dạng 250.000 đ
create or replace function public.notify_money(p_amount numeric)
returns text language sql immutable as $$
  select replace(to_char(coalesce(p_amount, 0), 'FM999,999,999,999'), ',', '.') || ' đ'
$$;

-- ---------------------------------------------------------------------------
-- Trigger: lịch hẹn
-- ---------------------------------------------------------------------------
create or replace function public.trg_notify_appointment()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_actor text := public.notify_actor();
  v_uid   uuid := auth.uid();
  v_when  text := to_char(NEW.appointment_date, 'DD/MM/YYYY') || ' lúc ' || NEW.start_time;
  v_code  text := NEW.booking_code;
  v_data  jsonb := jsonb_build_object('appointmentId', NEW.id, 'bookingCode', NEW.booking_code);
  v_delta int;
begin
  if NEW.is_deleted then return NEW; end if;

  if TG_OP = 'INSERT' then
    perform public.notify_customer(NEW.customer_id, 'booking_created', 'Đã giữ chỗ lịch ' || v_code,
      v_when || case when NEW.deposit_amount > 0 and NEW.payment_expires_at is not null
                     then ', cọc trước ' || to_char(NEW.payment_expires_at at time zone 'Asia/Ho_Chi_Minh', 'HH24:MI DD/MM') else '' end,
      '/me', v_data);
    perform public.notify_staff(NEW.staff_id, v_uid, 'booking_assigned', 'Có lịch mới giao cho bạn',
      NEW.customer_name || ' - ' || v_when, '/staff/', v_data);
    perform public.notify_admins(v_uid, 'booking_new', 'Lịch mới ' || v_code,
      NEW.customer_name || ' - ' || v_when, '/admin/appointments', v_data);
    return NEW;
  end if;

  -- UPDATE
  if NEW.status is distinct from OLD.status then
    if NEW.status = 'confirmed' then
      perform public.notify_customer(NEW.customer_id, 'booking_confirmed', 'Lịch ' || v_code || ' đã được xác nhận', v_when, '/me', v_data);
      perform public.notify_staff(NEW.staff_id, v_uid, 'booking_confirmed', 'Lịch ' || v_code || ' đã xác nhận',
        NEW.customer_name || ' - ' || v_when, '/staff/', v_data);
    elsif NEW.status = 'cancelled' then
      if v_actor = 'customer' then
        perform public.notify_staff(NEW.staff_id, v_uid, 'booking_cancelled', 'Khách hủy lịch ' || v_code,
          NEW.customer_name || ' - ' || v_when, '/staff/', v_data);
        perform public.notify_admins(v_uid, 'booking_cancelled', 'Khách hủy lịch ' || v_code,
          NEW.customer_name || ' - ' || v_when, '/admin/appointments', v_data);
      else
        perform public.notify_customer(NEW.customer_id, 'booking_cancelled', 'Lịch ' || v_code || ' đã bị hủy',
          coalesce(NEW.cancellation_reason, v_when), '/me', v_data);
        perform public.notify_staff(NEW.staff_id, v_uid, 'booking_cancelled', 'Lịch ' || v_code || ' đã bị hủy',
          NEW.customer_name || ' - ' || v_when, '/staff/', v_data);
      end if;
    end if;
  end if;

  v_delta := NEW.paid_amount - OLD.paid_amount;
  if v_delta > 0 and NEW.status <> 'cancelled' then
    perform public.notify_customer(NEW.customer_id, 'payment_received', 'Đã nhận ' || public.notify_money(v_delta) || ' cho lịch ' || v_code,
      case when NEW.payment_status = 'paid' then 'Đã thanh toán đủ' else 'Đã nhận cọc' end, '/me', v_data);
    perform public.notify_admins(v_uid, 'payment_received', 'Đã nhận ' || public.notify_money(v_delta) || ' cho lịch ' || v_code,
      NEW.customer_name, '/admin/appointments', v_data);
  end if;

  if NEW.refund_status = 'required' and OLD.refund_status is distinct from 'required' then
    perform public.notify_admins(v_uid, 'refund_required', 'Cần hoàn tiền lịch ' || v_code,
      'Đã nhận ' || public.notify_money(NEW.paid_amount) || ' - ' || NEW.customer_name, '/admin/appointments', v_data);
  end if;

  return NEW;
end $$;

drop trigger if exists appointments_notify on public.appointments;
create trigger appointments_notify after insert or update on public.appointments
  for each row execute function public.trg_notify_appointment();

-- ---------------------------------------------------------------------------
-- Trigger: chuyển khoản không khớp mã (admin phải xử lý tay)
-- ---------------------------------------------------------------------------
create or replace function public.trg_notify_payment_event()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if NEW.result = 'unmatched' and (TG_OP = 'INSERT' or OLD.result is distinct from 'unmatched') then
    perform public.notify_admins(null, 'payment_unmatched', 'Chuyển khoản không khớp mã',
      'Số tiền ' || public.notify_money(NEW.amount) || ' - ' || left(coalesce(NEW.content, ''), 80),
      '/admin/appointments', jsonb_build_object('paymentEventId', NEW.id));
  end if;
  return NEW;
end $$;

drop trigger if exists payment_events_notify on public.payment_events;
create trigger payment_events_notify after insert or update of result on public.payment_events
  for each row execute function public.trg_notify_payment_event();

-- ---------------------------------------------------------------------------
-- Trigger: voucher được tặng
-- ---------------------------------------------------------------------------
create or replace function public.trg_notify_customer_voucher()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_name text;
begin
  select name into v_name from public.vouchers where id = NEW.voucher_id;
  perform public.notify_customer(NEW.customer_id, 'voucher_granted', 'Bạn có voucher mới', coalesce(v_name, ''), '/me#vouchers',
    jsonb_build_object('voucherId', NEW.voucher_id));
  return NEW;
end $$;

drop trigger if exists customer_vouchers_notify on public.customer_vouchers;
create trigger customer_vouchers_notify after insert on public.customer_vouchers
  for each row execute function public.trg_notify_customer_voucher();

-- ---------------------------------------------------------------------------
-- Trigger: bài đăng mới (cho người đang theo dõi thợ, tối đa 500 người mỗi bài) và người theo dõi mới
-- ---------------------------------------------------------------------------
create or replace function public.trg_notify_staff_post()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_name text;
  r record;
begin
  if NEW.is_deleted then return NEW; end if;
  select full_name into v_name from public.staff where id = NEW.staff_id;
  for r in select user_id from public.staff_follows where staff_id = NEW.staff_id limit 500 loop
    perform public.notify(r.user_id, 'post_new', coalesce(v_name, 'Thợ') || ' vừa đăng bài mới', left(NEW.caption, 120),
      '/team?s=' || NEW.staff_id, jsonb_build_object('postId', NEW.id, 'staffId', NEW.staff_id));
  end loop;
  return NEW;
end $$;

drop trigger if exists staff_posts_notify on public.staff_posts;
create trigger staff_posts_notify after insert on public.staff_posts
  for each row execute function public.trg_notify_staff_post();

create or replace function public.trg_notify_staff_follow()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_key  text := md5(NEW.user_id::text);
  r      record;
begin
  for r in select user_id from public.user_profiles where staff_id = NEW.staff_id loop
    -- Chống lặp khi khách theo dõi/bỏ theo dõi liên tục: một người chỉ báo một lần trong 7 ngày
    if not exists (select 1 from public.notifications
                    where user_id = r.user_id and kind = 'follow_new' and data ->> 'k' = v_key
                      and created_at > now() - interval '7 days') then
      perform public.notify(r.user_id, 'follow_new', 'Có người theo dõi bạn', '', '/team?s=' || NEW.staff_id, jsonb_build_object('k', v_key));
    end if;
  end loop;
  return NEW;
end $$;

drop trigger if exists staff_follows_notify on public.staff_follows;
create trigger staff_follows_notify after insert on public.staff_follows
  for each row execute function public.trg_notify_staff_follow();

-- ---------------------------------------------------------------------------
-- RPC: đánh dấu đã đọc (NULL = tất cả thông báo chưa đọc của chính mình)
-- ---------------------------------------------------------------------------
create or replace function public.mark_notifications_read(p_ids bigint[] default null)
returns int language plpgsql security definer set search_path = public as $$
declare
  v_n int;
begin
  if auth.uid() is null then
    raise exception 'Cần đăng nhập.' using errcode = '42501';
  end if;
  update public.notifications set read_at = now()
   where user_id = auth.uid() and read_at is null and (p_ids is null or id = any (p_ids));
  get diagnostics v_n = row_count;
  return v_n;
end $$;

-- ---------------------------------------------------------------------------
-- Quyền hàm
-- ---------------------------------------------------------------------------
revoke all on function public.notify(uuid, text, text, text, text, jsonb)                          from public, anon, authenticated;
revoke all on function public.notify_customer(text, text, text, text, text, jsonb)                 from public, anon, authenticated;
revoke all on function public.notify_staff(text, uuid, text, text, text, text, jsonb)              from public, anon, authenticated;
revoke all on function public.notify_admins(uuid, text, text, text, text, jsonb)                   from public, anon, authenticated;
revoke all on function public.notify_actor()                                                       from public, anon, authenticated;
revoke all on function public.notify_money(numeric)                                                from public, anon, authenticated;
revoke all on function public.trg_notify_appointment()                                             from public, anon, authenticated;
revoke all on function public.trg_notify_payment_event()                                           from public, anon, authenticated;
revoke all on function public.trg_notify_customer_voucher()                                        from public, anon, authenticated;
revoke all on function public.trg_notify_staff_post()                                              from public, anon, authenticated;
revoke all on function public.trg_notify_staff_follow()                                            from public, anon, authenticated;
revoke all on function public.mark_notifications_read(bigint[])                                    from public, anon;
grant execute on function public.mark_notifications_read(bigint[])                                 to authenticated;
