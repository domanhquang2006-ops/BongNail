-- ============================================================================
-- Lựa chọn thanh toán khi đặt lịch: cọc theo phần trăm HOẶC trả đủ; giữ chỗ 5 phút
-- 1) salon_settings: cọc mặc định 50%, giữ chỗ mặc định 5 phút (và áp cho cấu hình hiện tại).
-- 2) create_booking (hàm bọc ở vouchers.sql): khách gửi paymentOption = 'full' thì deposit_amount = total_price
--    (tổng SAU voucher). Làm sau bước áp voucher vì _apply_voucher tính lại cọc theo phần trăm.
--    Không đụng _create_booking_core; _apply_payment/webhook giữ nguyên (so tiền với deposit_amount).
--    created_at = now() chặn việc đổi một lịch cũ khi gửi lại cùng idempotencyKey.
-- ============================================================================

alter table public.salon_settings alter column deposit_percent set default 50;
alter table public.salon_settings alter column hold_minutes   set default 5;
update public.salon_settings set deposit_percent = 50, hold_minutes = 5 where id = 'salon_default';

create or replace function public.create_booking(p jsonb)
returns jsonb
language plpgsql security definer set search_path = public, extensions
as $$
declare
  v_uid   uuid := auth.uid();
  v_prof  public.user_profiles;
  v_name  text;
  v_phone text;
  v_code  text := upper(trim(coalesce(p->>'voucherCode', '')));
  v_res   jsonb;
  v_apt   public.appointments;
begin
  if v_uid is null then
    raise exception 'Vui lòng đăng nhập để đặt lịch.' using errcode = 'P0001', detail = 'AUTH_REQUIRED';
  end if;
  select * into v_prof from public.user_profiles where user_id = v_uid;
  if not found then
    raise exception 'Vui lòng đăng nhập để đặt lịch.' using errcode = 'P0001', detail = 'AUTH_REQUIRED';
  end if;
  if v_prof.role = 'staff' then
    raise exception 'Tài khoản nhân viên không dùng để đặt lịch.' using errcode = 'P0001', detail = 'FORBIDDEN';
  end if;

  if v_prof.role = 'customer' then
    v_name  := coalesce(nullif(trim(coalesce(p->>'customerName', '')), ''), v_prof.full_name);
    v_phone := coalesce(nullif(trim(coalesce(p->>'phone', '')), ''), v_prof.phone);
    perform public._link_customer_account(v_uid, v_name, v_phone, p->>'email');
    p := p || jsonb_build_object('customerName', v_name, 'phone', v_phone) - 'skipDeposit';
  end if;

  v_res := public._create_booking_core(p);

  -- Voucher chỉ áp cho KHÁCH và chỉ cho lịch vừa tạo trong chính transaction này
  -- (gửi lại cùng idempotencyKey trả về lịch cũ, không tiêu thêm phiếu). Voucher sai => cả lịch bị hủy bỏ (rollback).
  if v_prof.role = 'customer' and v_code <> '' then
    select * into v_apt from public.appointments where id = v_res->>'id';
    if v_apt.id is not null and v_apt.created_at = now() and v_apt.customer_voucher_id is null then
      v_apt := public._apply_voucher(v_apt, public.my_customer_id(), v_code);
      v_res := public.appointment_to_json(v_apt);
    end if;
  end if;

  -- Khách chọn trả đủ ngay: số tiền cần thanh toán để giữ chỗ = tổng tiền (đã trừ voucher). Chỉ khi lịch đang chờ cọc.
  if v_prof.role = 'customer' and coalesce(p->>'paymentOption', '') = 'full' then
    select * into v_apt from public.appointments where id = v_res->>'id';
    if v_apt.id is not null and v_apt.created_at = now() and v_apt.status = 'pending' and v_apt.deposit_amount > 0 then
      update public.appointments set deposit_amount = total_price where id = v_apt.id returning * into v_apt;
      v_res := public.appointment_to_json(v_apt);
    end if;
  end if;

  return v_res;
end $$;
