-- ============================================================================
-- Nhắc lịch hẹn theo thời gian (không cần cron): hôm nay có lịch, và còn 1 giờ nữa đến giờ hẹn
-- emit_due_reminders(): idempotent (reminder_log chặn tạo trùng) và có chặn gọi dồn (tối đa 1 lần / 20 giây).
--   * Trình duyệt gọi nó mỗi lần chuông thông báo hỏi lại (notification.service.js); khi bật pg_cron thì gọi mỗi phút.
--   * 1 giờ: khách và thợ của lịch (kind 'reminder_1h', data.startAt + audience) -> client hiện khung nổi cố định.
--   * Hôm nay (từ 07:00 giờ salon): khách theo từng lịch đặt TRƯỚC 07:00 hôm đó; thợ và admin nhận MỘT bản tóm tắt mỗi ngày.
--   * Chỉ tính lịch đã xác nhận, hoặc chờ xác nhận nhưng không cần cọc (không nhắc lịch còn chờ thanh toán cọc).
-- trg_clear_reminders: lịch bị hủy / khách đã đến / hoàn thành thì thu nhắc 1 giờ (đánh dấu đã đọc).
-- Không sửa trigger thông báo hay hàm đặt lịch đang chạy.
-- ============================================================================

create table if not exists public.reminder_log (
  kind    text not null,
  key     text not null,
  sent_at timestamptz not null default now(),
  primary key (kind, key)
);

create table if not exists public.reminder_state (
  id       int primary key default 1 check (id = 1),
  last_run timestamptz not null default 'epoch'
);
insert into public.reminder_state (id) values (1) on conflict (id) do nothing;

alter table public.reminder_log   enable row level security;
alter table public.reminder_state enable row level security;
revoke all on public.reminder_log, public.reminder_state from public, anon, authenticated;

create or replace function public.emit_due_reminders()
returns int language plpgsql security definer set search_path = public as $$
declare
  v_now   timestamp := now() at time zone 'Asia/Ho_Chi_Minh';
  v_today date      := (now() at time zone 'Asia/Ho_Chi_Minh')::date;
  v_n     int := 0;
  v_hit   int;
  r       record;
begin
  -- Chặn gọi dồn: chỉ một lượt chạy trong mỗi 20 giây
  update public.reminder_state set last_run = now() where id = 1 and last_run < now() - interval '20 seconds';
  if not found then return 0; end if;

  -- 1) Còn tối đa 60 phút nữa đến giờ hẹn: khách và thợ nhận nhắc (một lần cho mỗi lịch)
  for r in
    select a.* from public.appointments a
     where not a.is_deleted
       and (a.status = 'confirmed' or (a.status = 'pending' and a.deposit_amount = 0))
       and a.slot_start > v_now and a.slot_start <= v_now + interval '60 minutes'
  loop
    insert into public.reminder_log (kind, key) values ('h1', r.id) on conflict do nothing;
    get diagnostics v_hit = row_count;
    if v_hit = 1 then
      perform public.notify_customer(r.customer_id, 'reminder_1h', 'Sắp đến giờ hẹn lúc ' || r.start_time,
        'Lịch ' || r.booking_code || ' bắt đầu sau khoảng 1 giờ. Mời bạn đến đúng giờ.', '/me',
        jsonb_build_object('appointmentId', r.id, 'bookingCode', r.booking_code, 'audience', 'customer',
                           'startTime', r.start_time, 'startAt', r.slot_start at time zone 'Asia/Ho_Chi_Minh'));
      perform public.notify_staff(r.staff_id, null, 'reminder_1h', 'Chuẩn bị đón ' || r.customer_name || ' lúc ' || r.start_time,
        'Lịch ' || r.booking_code || ' bắt đầu sau khoảng 1 giờ.', '/staff/',
        jsonb_build_object('appointmentId', r.id, 'bookingCode', r.booking_code, 'audience', 'staff',
                           'customerName', r.customer_name, 'startTime', r.start_time,
                           'startAt', r.slot_start at time zone 'Asia/Ho_Chi_Minh'));
      v_n := v_n + 1;
    end if;
  end loop;

  -- 2) Hôm nay có lịch (từ 07:00 giờ salon). Chỉ lịch chưa bắt đầu.
  if v_now::time >= time '07:00' then
    -- Khách: từng lịch đã đặt trước 07:00 hôm nay (lịch đặt trong ngày đã có thông báo "Đã giữ chỗ")
    for r in
      select a.* from public.appointments a
       where not a.is_deleted and a.appointment_date = v_today
         and (a.status = 'confirmed' or (a.status = 'pending' and a.deposit_amount = 0))
         and a.slot_start > v_now
         and a.created_at < ((v_today + time '07:00') at time zone 'Asia/Ho_Chi_Minh')
    loop
      insert into public.reminder_log (kind, key) values ('today_c', r.id) on conflict do nothing;
      get diagnostics v_hit = row_count;
      if v_hit = 1 then
        perform public.notify_customer(r.customer_id, 'booking_today', 'Hôm nay bạn có lịch hẹn lúc ' || r.start_time,
          'Lịch ' || r.booking_code || '. Hẹn gặp bạn tại salon.', '/me',
          jsonb_build_object('appointmentId', r.id, 'bookingCode', r.booking_code));
        v_n := v_n + 1;
      end if;
    end loop;

    -- Thợ: một bản tóm tắt mỗi ngày
    for r in
      select a.staff_id, count(*) as n, min(a.start_time) as first_at
        from public.appointments a
       where not a.is_deleted and a.appointment_date = v_today
         and (a.status = 'confirmed' or (a.status = 'pending' and a.deposit_amount = 0))
         and a.slot_start > v_now
       group by a.staff_id
    loop
      insert into public.reminder_log (kind, key) values ('today_s', r.staff_id || ':' || v_today) on conflict do nothing;
      get diagnostics v_hit = row_count;
      if v_hit = 1 then
        perform public.notify_staff(r.staff_id, null, 'booking_today', 'Hôm nay bạn có ' || r.n || ' lịch hẹn',
          'Lịch đầu tiên lúc ' || r.first_at, '/staff/', jsonb_build_object('date', v_today, 'count', r.n));
        v_n := v_n + 1;
      end if;
    end loop;

    -- Admin: một bản tóm tắt mỗi ngày
    select count(*) as n, min(a.start_time) as first_at into r
      from public.appointments a
     where not a.is_deleted and a.appointment_date = v_today
       and (a.status = 'confirmed' or (a.status = 'pending' and a.deposit_amount = 0))
       and a.slot_start > v_now;
    if r.n > 0 then
      insert into public.reminder_log (kind, key) values ('today_a', v_today::text) on conflict do nothing;
      get diagnostics v_hit = row_count;
      if v_hit = 1 then
        perform public.notify_admins(null, 'booking_today', 'Hôm nay có ' || r.n || ' lịch hẹn',
          'Lịch đầu tiên lúc ' || r.first_at, '/admin/appointments', jsonb_build_object('date', v_today, 'count', r.n));
        v_n := v_n + 1;
      end if;
    end if;
  end if;

  return v_n;
end $$;

-- Lịch hủy / khách đã đến / hoàn thành: thu nhắc 1 giờ để khung nổi biến mất
create or replace function public.trg_clear_reminders()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if NEW.status in ('cancelled', 'checked_in', 'completed') and NEW.status is distinct from OLD.status then
    update public.notifications set read_at = now()
     where read_at is null and kind = 'reminder_1h' and data ->> 'appointmentId' = NEW.id;
  end if;
  return NEW;
end $$;

drop trigger if exists appointments_clear_reminders on public.appointments;
create trigger appointments_clear_reminders after update of status on public.appointments
  for each row execute function public.trg_clear_reminders();

revoke all on function public.emit_due_reminders()    from public, anon;
revoke all on function public.trg_clear_reminders()   from public, anon, authenticated;
grant execute on function public.emit_due_reminders() to authenticated, service_role;
