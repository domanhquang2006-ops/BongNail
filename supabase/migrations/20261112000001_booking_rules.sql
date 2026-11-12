-- ============================================================================
-- Quy tắc đặt lịch: thời gian đặt trước tối thiểu + bỏ đệm giữa các lịch
-- 1) salon_settings.min_lead_minutes: hôm nay không cho khách đặt giờ gần hơn mốc này (mặc định 60 phút).
-- 2) appointments_before_write: khi TẠO lịch bởi tài khoản không phải admin thì từ chối nếu quá sát giờ (TOO_SOON).
--    Không động vào create_booking (bị bọc hai lớp); admin đặt tại quầy và seed/service role không bị chặn.
-- 3) buffer_time = 0: lịch 10:00 đến 11:00 không còn khóa slot 11:00.
-- ============================================================================

alter table public.salon_settings
  add column if not exists min_lead_minutes int not null default 60
  check (min_lead_minutes between 0 and 1440);

update public.salon_settings set buffer_time = 0 where id = 'salon_default';

create or replace function public.appointments_before_write()
returns trigger language plpgsql as $$
declare
  v_buffer int;
  v_lead   int;
begin
  select buffer_time, min_lead_minutes into v_buffer, v_lead from public.salon_settings where id = 'salon_default';
  v_buffer := coalesce(v_buffer, 10);
  v_lead   := coalesce(v_lead, 60);

  new.slot_start := new.appointment_date + new.start_time::time;
  new.slot_end   := new.appointment_date + new.end_time::time + make_interval(mins => v_buffer);
  new.updated_at := now();

  -- Đặt trước tối thiểu: chỉ khi tạo lịch bởi người dùng đã đăng nhập không phải admin (so theo phút, giờ Việt Nam)
  if tg_op = 'INSERT' and auth.uid() is not null and not public.is_admin()
     and new.slot_start < date_trunc('minute', now() at time zone 'Asia/Ho_Chi_Minh') + make_interval(mins => v_lead) then
    raise exception 'Cần đặt trước tối thiểu % phút.', v_lead
      using errcode = 'P0001', detail = 'TOO_SOON';
  end if;

  -- Quy trình trạng thái nghiêm ngặt (phòng thủ ở tầng DB, giống VALID_STATUS_TRANSITIONS ở JS)
  if tg_op = 'UPDATE' and new.status is distinct from old.status then
    if not (
      (old.status = 'pending'    and new.status in ('confirmed', 'cancelled')) or
      (old.status = 'confirmed'  and new.status in ('checked_in', 'cancelled')) or
      (old.status = 'checked_in' and new.status in ('completed', 'cancelled'))
    ) then
      raise exception 'Không thể chuyển trạng thái từ % sang %', old.status, new.status
        using errcode = 'P0001', detail = 'INVALID_TRANSITION';
    end if;
  end if;
  return new;
end $$;
