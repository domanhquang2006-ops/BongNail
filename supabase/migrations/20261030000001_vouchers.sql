-- ============================================================================
-- BONG BEAUTY — VOUCHER (mã ưu đãi) cho khách đăng nhập
-- Chạy SAU 20261029000001_accounts_roles.sql. Chạy lại không lỗi (idempotent).
--
-- Mô hình:
--   * vouchers           : chiến dịch/mã do admin tạo (giảm % hoặc số tiền, hạn dùng, đơn tối thiểu, tổng lượt dùng).
--   * customer_vouchers  : "ví voucher" — mỗi dòng là MỘT phiếu của MỘT khách, dùng được đúng 1 lần.
--   * Khách chọn tối đa 1 voucher/lịch. Server tự tính giảm giá; TIỀN CỌC tính trên giá đã giảm.
--   * Hủy lịch chưa có tiền về (kể cả hết hạn giữ chỗ) => phiếu được trả lại vào ví.
--   * Voucher chào mừng (auto_grant) tự vào ví khi tài khoản khách được liên kết hồ sơ khách hàng lần đầu.
-- Khách KHÔNG đọc bảng trực tiếp: chỉ qua get_my_vouchers() (admin dùng bảng qua RLS).
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Bảng
-- ----------------------------------------------------------------------------
create table if not exists public.vouchers (
  id             text primary key,
  code           text not null,
  name           text not null check (length(trim(name)) > 0),
  description    text not null default '',
  discount_type  text not null check (discount_type in ('percent', 'fixed')),
  discount_value int  not null check (discount_value > 0),
  max_discount   int  check (max_discount is null or max_discount > 0),
  min_order      int  not null default 0 check (min_order >= 0),
  valid_from     date,
  valid_to       date,
  usage_limit    int  check (usage_limit is null or usage_limit > 0),
  used_count     int  not null default 0 check (used_count >= 0),
  auto_grant     boolean not null default false,
  status         text not null default 'active' check (status in ('active', 'inactive')),
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  constraint vouchers_code_format  check (code ~ '^[A-Z0-9_-]{3,20}$'),
  constraint vouchers_percent_range check (discount_type <> 'percent' or discount_value <= 100),
  constraint vouchers_cap_percent_only check (discount_type = 'percent' or max_discount is null),
  constraint vouchers_dates check (valid_from is null or valid_to is null or valid_from <= valid_to)
);
create unique index if not exists vouchers_code_uniq on public.vouchers (code);

create or replace function public.vouchers_before_write()
returns trigger language plpgsql as $$
begin
  new.code := upper(trim(new.code));
  new.updated_at := now();
  return new;
end $$;

drop trigger if exists vouchers_bw on public.vouchers;
create trigger vouchers_bw before insert or update on public.vouchers
  for each row execute function public.vouchers_before_write();

create table if not exists public.customer_vouchers (
  id             text primary key,
  voucher_id     text not null references public.vouchers (id) on delete restrict,
  customer_id    text not null references public.customers (id) on delete cascade,
  status         text not null default 'available' check (status in ('available', 'used')),
  granted_at     timestamptz not null default now(),
  used_at        timestamptz,
  appointment_id text,
  constraint customer_vouchers_once unique (voucher_id, customer_id)
);
create index if not exists customer_vouchers_customer_idx on public.customer_vouchers (customer_id);

-- Lịch hẹn lưu "ảnh chụp" giảm giá: total_price giờ là giá SAU giảm (cọc/thanh toán tính trên đó)
alter table public.appointments add column if not exists subtotal int check (subtotal is null or subtotal >= 0);
alter table public.appointments add column if not exists discount_amount int not null default 0 check (discount_amount >= 0);
alter table public.appointments add column if not exists voucher_code text;
alter table public.appointments add column if not exists customer_voucher_id text
  references public.customer_vouchers (id) on delete set null;

-- ----------------------------------------------------------------------------
-- 2. Hàm tính toán dùng chung (một nguồn sự thật cho cả giao diện và server)
-- ----------------------------------------------------------------------------
create or replace function public._voucher_discount(p_type text, p_value int, p_max int, p_subtotal int)
returns int language sql immutable as $$
  select greatest(0, least(
    p_subtotal,
    case when p_type = 'percent'
         then least(floor(p_subtotal * p_value / 100.0)::int, coalesce(p_max, 2147483647))
         else p_value end
  ))
$$;

-- Trạng thái của một phiếu: used | inactive | not_started | expired | exhausted | min_order | usable
-- (min_order chỉ xét khi truyền p_subtotal). Ngày tính theo giờ salon.
create or replace function public._voucher_state(v public.vouchers, p_cv_status text, p_subtotal int default null)
returns text language plpgsql stable set search_path = public as $$
declare
  v_today date := (now() at time zone 'Asia/Ho_Chi_Minh')::date;
begin
  if p_cv_status = 'used' then return 'used'; end if;
  if v.status <> 'active' then return 'inactive'; end if;
  if v.valid_from is not null and v_today < v.valid_from then return 'not_started'; end if;
  if v.valid_to is not null and v_today > v.valid_to then return 'expired'; end if;
  if v.usage_limit is not null and v.used_count >= v.usage_limit then return 'exhausted'; end if;
  if p_subtotal is not null and p_subtotal < v.min_order then return 'min_order'; end if;
  return 'usable';
end $$;

-- ----------------------------------------------------------------------------
-- 3. Ví voucher của tôi
-- ----------------------------------------------------------------------------
create or replace function public.get_my_vouchers()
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
    select jsonb_agg(item order by sort_key)
      from (
        select
          jsonb_build_object(
            'id', cv.id, 'code', v.code, 'name', v.name, 'description', v.description,
            'discountType', v.discount_type, 'discountValue', v.discount_value, 'maxDiscount', v.max_discount,
            'minOrder', v.min_order,
            'validFrom', to_char(v.valid_from, 'YYYY-MM-DD'), 'validTo', to_char(v.valid_to, 'YYYY-MM-DD'),
            'state', public._voucher_state(v, cv.status),
            'grantedAt', cv.granted_at, 'usedAt', cv.used_at
          ) as item,
          -- dùng được trước, rồi theo hạn gần nhất; đã dùng/hết hạn xuống cuối
          (case when public._voucher_state(v, cv.status) = 'usable' then 0 else 1 end,
           coalesce(v.valid_to, date '9999-12-31'), cv.granted_at) as sort_key
        from public.customer_vouchers cv
        join public.vouchers v on v.id = cv.voucher_id
        where cv.customer_id = v_cid
        order by 2 limit 100
      ) t
  ), '[]'::jsonb);
end $$;

-- ----------------------------------------------------------------------------
-- 4. Tặng voucher (admin) và voucher chào mừng (tự động)
-- ----------------------------------------------------------------------------
create or replace function public._grant_voucher(p_voucher_id text, p_customer_id text)
returns int language plpgsql security definer set search_path = public as $$
declare
  v_n int;
begin
  insert into public.customer_vouchers (id, voucher_id, customer_id)
  values ('cv_' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 12), p_voucher_id, p_customer_id)
  on conflict (voucher_id, customer_id) do nothing;
  get diagnostics v_n = row_count;
  return v_n;
end $$;

create or replace function public._grant_welcome_vouchers(p_customer_id text)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_id text;
  v_today date := (now() at time zone 'Asia/Ho_Chi_Minh')::date;
begin
  for v_id in
    select id from public.vouchers
     where auto_grant and status = 'active' and (valid_to is null or valid_to >= v_today)
  loop
    perform public._grant_voucher(v_id, p_customer_id);
  end loop;
end $$;

create or replace function public.admin_grant_voucher(p_voucher_id text, p_customer_id text)
returns int language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then
    raise exception 'Không có quyền.' using errcode = '42501';
  end if;
  if not exists (select 1 from public.vouchers where id = p_voucher_id) then
    raise exception 'Voucher không tồn tại.' using errcode = 'P0001', detail = 'VOUCHER_NOT_FOUND';
  end if;
  if not exists (select 1 from public.customers where id = p_customer_id and not is_deleted) then
    raise exception 'Không tìm thấy khách hàng.' using errcode = 'P0001', detail = 'CUSTOMER_NOT_FOUND';
  end if;
  return public._grant_voucher(p_voucher_id, p_customer_id);
end $$;

create or replace function public.admin_grant_voucher_all(p_voucher_id text)
returns int language plpgsql security definer set search_path = public as $$
declare
  v_n int := 0;
  v_cid text;
begin
  if not public.is_admin() then
    raise exception 'Không có quyền.' using errcode = '42501';
  end if;
  if not exists (select 1 from public.vouchers where id = p_voucher_id) then
    raise exception 'Voucher không tồn tại.' using errcode = 'P0001', detail = 'VOUCHER_NOT_FOUND';
  end if;
  for v_cid in select id from public.customers where status = 'active' and not is_deleted loop
    v_n := v_n + public._grant_voucher(p_voucher_id, v_cid);
  end loop;
  return v_n;
end $$;

-- ----------------------------------------------------------------------------
-- 5. Áp voucher vào một lịch VỪA tạo (cùng transaction với create_booking)
-- ----------------------------------------------------------------------------
create or replace function public._apply_voucher(p_apt public.appointments, p_customer_id text, p_code text)
returns public.appointments
language plpgsql security definer set search_path = public as $$
declare
  v_cv       public.customer_vouchers;
  v_v        public.vouchers;
  v_state    text;
  v_disc     int;
  v_total    int;
  v_deposit  int := 0;
  v_set      public.salon_settings;
  v_apt      public.appointments;
begin
  select cv.* into v_cv
    from public.customer_vouchers cv join public.vouchers v on v.id = cv.voucher_id
   where cv.customer_id = p_customer_id and v.code = upper(trim(p_code)) and cv.status = 'available'
   for update of cv;
  if not found then
    raise exception 'Voucher không có trong ví của bạn hoặc đã được dùng.' using errcode = 'P0001', detail = 'VOUCHER_NOT_FOUND';
  end if;
  select * into v_v from public.vouchers where id = v_cv.voucher_id for update;

  v_state := public._voucher_state(v_v, v_cv.status, p_apt.total_price);
  if v_state <> 'usable' then
    case v_state
      when 'inactive'    then raise exception 'Voucher đang tạm ngưng.' using errcode = 'P0001', detail = 'VOUCHER_INACTIVE';
      when 'not_started' then raise exception 'Voucher chưa đến ngày áp dụng.' using errcode = 'P0001', detail = 'VOUCHER_NOT_STARTED';
      when 'expired'     then raise exception 'Voucher đã hết hạn.' using errcode = 'P0001', detail = 'VOUCHER_EXPIRED';
      when 'exhausted'   then raise exception 'Voucher đã hết lượt sử dụng.' using errcode = 'P0001', detail = 'VOUCHER_EXHAUSTED';
      when 'min_order'   then raise exception 'Voucher áp dụng cho đơn từ % đ.', v_v.min_order using errcode = 'P0001', detail = 'VOUCHER_MIN_ORDER';
      else raise exception 'Voucher không dùng được.' using errcode = 'P0001', detail = 'VOUCHER_UNUSABLE';
    end case;
  end if;

  v_disc  := public._voucher_discount(v_v.discount_type, v_v.discount_value, v_v.max_discount, p_apt.total_price);
  v_total := p_apt.total_price - v_disc;

  -- Tiền cọc tính lại trên giá đã giảm (cùng công thức với lõi đặt lịch); không bắt cọc nếu lịch ban đầu không bắt cọc
  if p_apt.deposit_amount > 0 and v_total > 0 then
    select * into v_set from public.salon_settings where id = 'salon_default';
    v_deposit := least(v_total, (ceil(v_total * v_set.deposit_percent / 100.0 / 1000) * 1000)::int);
  end if;

  update public.appointments
     set subtotal = p_apt.total_price,
         discount_amount = v_disc,
         total_price = v_total,
         voucher_code = v_v.code,
         customer_voucher_id = v_cv.id,
         deposit_amount = v_deposit,
         payment_expires_at = case when v_deposit > 0 then payment_expires_at else null end
   where id = p_apt.id
   returning * into v_apt;

  update public.customer_vouchers
     set status = 'used', used_at = now(), appointment_id = p_apt.id
   where id = v_cv.id;
  update public.vouchers set used_count = used_count + 1 where id = v_v.id;

  return v_apt;
end $$;

-- Hủy lịch CHƯA có tiền về (khách hủy, admin hủy, hết hạn giữ chỗ) => trả phiếu về ví
create or replace function public._release_voucher_on_cancel()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_vid text;
begin
  if new.status = 'cancelled' and old.status <> 'cancelled'
     and new.customer_voucher_id is not null and new.paid_amount = 0 then
    update public.customer_vouchers
       set status = 'available', used_at = null, appointment_id = null
     where id = new.customer_voucher_id and appointment_id = new.id and status = 'used'
     returning voucher_id into v_vid;
    if v_vid is not null then
      update public.vouchers set used_count = greatest(used_count - 1, 0) where id = v_vid;
    end if;
  end if;
  return new;
end $$;

drop trigger if exists appointments_release_voucher on public.appointments;
create trigger appointments_release_voucher after update of status on public.appointments
  for each row execute function public._release_voucher_on_cancel();

-- ----------------------------------------------------------------------------
-- 6. JSON lịch hẹn: thêm thông tin giảm giá (hàm này thay thế bản trong file 2)
-- ----------------------------------------------------------------------------
create or replace function public.appointment_to_json(a public.appointments)
returns jsonb language sql stable set search_path = public as $$
  select a.extra || jsonb_build_object(
    'id', a.id,
    'bookingCode', a.booking_code,
    'customerId', a.customer_id,
    'customerName', a.customer_name,
    'phone', a.phone,
    'email', a.email,
    'serviceIds', to_jsonb(a.service_ids),
    'servicesSnapshot', a.services_snapshot,
    'staffId', a.staff_id,
    'staffName', (select s.full_name from public.staff s where s.id = a.staff_id),
    'appointmentDate', to_char(a.appointment_date, 'YYYY-MM-DD'),
    'startTime', a.start_time,
    'endTime', a.end_time,
    'totalDuration', a.total_duration,
    'subtotal', coalesce(a.subtotal, a.total_price),
    'discountAmount', a.discount_amount,
    'voucherCode', a.voucher_code,
    'totalPrice', a.total_price,
    'status', a.status,
    'paymentStatus', a.payment_status,
    'depositAmount', a.deposit_amount,
    'paidAmount', a.paid_amount,
    'paymentExpiresAt', a.payment_expires_at,
    'refundStatus', a.refund_status,
    'notes', a.notes,
    'cancellationReason', a.cancellation_reason,
    'isDeleted', a.is_deleted,
    'createdAt', a.created_at,
    'updatedAt', a.updated_at
  )
$$;

-- ----------------------------------------------------------------------------
-- 7. Liên kết tài khoản khách (thay bản ở file accounts_roles): thêm tặng voucher chào mừng lần đầu liên kết
-- ----------------------------------------------------------------------------
create or replace function public._link_customer_account(p_uid uuid, p_name text, p_phone text, p_email text)
returns text
language plpgsql security definer set search_path = public as $$
declare
  v_prof  public.user_profiles;
  v_cust  public.customers;
  v_name  text := trim(coalesce(p_name, ''));
  v_phone text := trim(coalesce(p_phone, ''));
  v_norm  text := public.normalize_phone(p_phone);
  v_email text := trim(coalesce(p_email, ''));
begin
  if char_length(v_name) < 2 or char_length(v_name) > 100 then
    raise exception 'Vui lòng nhập họ tên hợp lệ.' using errcode = 'P0001', detail = 'INVALID_NAME';
  end if;
  if v_norm !~ '^0\d{9}$' then
    raise exception 'Số điện thoại không hợp lệ (cần 10 chữ số, bắt đầu bằng 0).' using errcode = 'P0001', detail = 'INVALID_PHONE';
  end if;

  select * into v_prof from public.user_profiles where user_id = p_uid for update;
  if not found then
    raise exception 'Vui lòng đăng nhập.' using errcode = 'P0001', detail = 'AUTH_REQUIRED';
  end if;

  if v_prof.customer_id is not null then
    select * into v_cust from public.customers where id = v_prof.customer_id for update;
    if public.normalize_phone(v_cust.phone) <> v_norm
       and exists (select 1 from public.customers where phone_normalized = v_norm and id <> v_cust.id) then
      raise exception 'Số điện thoại này đã thuộc về tài khoản khác.' using errcode = 'P0001', detail = 'PHONE_IN_USE';
    end if;
    update public.customers
       set full_name = v_name, phone = v_phone, is_deleted = false, status = 'active',
           email = coalesce(nullif(v_email, ''), email)
     where id = v_cust.id;
  else
    select * into v_cust from public.customers where phone_normalized = v_norm for update;
    if found then
      if exists (select 1 from public.user_profiles where customer_id = v_cust.id and user_id <> p_uid) then
        raise exception 'Số điện thoại này đã thuộc về tài khoản khác.' using errcode = 'P0001', detail = 'PHONE_IN_USE';
      end if;
      update public.customers
         set is_deleted = false, status = 'active',
             email = coalesce(nullif(v_email, ''), email)
       where id = v_cust.id;
    else
      insert into public.customers (id, full_name, phone, email)
      values ('cus_' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 12), v_name, v_phone, v_email)
      returning * into v_cust;
    end if;
    update public.user_profiles set customer_id = v_cust.id where user_id = p_uid;
    -- Lần đầu tài khoản này có hồ sơ khách hàng => nhận voucher chào mừng (mỗi phiếu chỉ tặng một lần/khách)
    perform public._grant_welcome_vouchers(v_cust.id);
  end if;

  begin
    update public.user_profiles set full_name = v_name, phone = v_phone where user_id = p_uid;
  exception when unique_violation then
    raise exception 'Số điện thoại này đã thuộc về tài khoản khác.' using errcode = 'P0001', detail = 'PHONE_IN_USE';
  end;

  return v_cust.id;
end $$;

-- ----------------------------------------------------------------------------
-- 8. Đặt lịch: thêm voucherCode (hàm bọc thay thế bản ở file accounts_roles)
-- ----------------------------------------------------------------------------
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

  return v_res;
end $$;

-- ----------------------------------------------------------------------------
-- 9. RLS & quyền: chỉ admin đọc/ghi bảng; khách dùng get_my_vouchers()
-- ----------------------------------------------------------------------------
alter table public.vouchers enable row level security;
alter table public.customer_vouchers enable row level security;

revoke all on public.vouchers, public.customer_vouchers from anon, authenticated;
grant select, insert, update, delete on public.vouchers, public.customer_vouchers to authenticated;

drop policy if exists vouchers_admin_all on public.vouchers;
create policy vouchers_admin_all on public.vouchers
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

drop policy if exists customer_vouchers_admin_all on public.customer_vouchers;
create policy customer_vouchers_admin_all on public.customer_vouchers
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

revoke all on function public._voucher_discount(text, int, int, int)           from public, anon, authenticated;
revoke all on function public._voucher_state(public.vouchers, text, int)       from public, anon, authenticated;
revoke all on function public._grant_voucher(text, text)                       from public, anon, authenticated;
revoke all on function public._grant_welcome_vouchers(text)                    from public, anon, authenticated;
revoke all on function public._apply_voucher(public.appointments, text, text)  from public, anon, authenticated;
revoke all on function public._release_voucher_on_cancel()                     from public, anon, authenticated;
revoke all on function public.get_my_vouchers()                                from public, anon;
revoke all on function public.admin_grant_voucher(text, text)                  from public, anon;
revoke all on function public.admin_grant_voucher_all(text)                    from public, anon;
revoke all on function public.create_booking(jsonb)                            from public, anon;
revoke all on function public._link_customer_account(uuid, text, text, text)   from public, anon, authenticated;

grant execute on function public.get_my_vouchers()                             to authenticated;
grant execute on function public.admin_grant_voucher(text, text)               to authenticated;
grant execute on function public.admin_grant_voucher_all(text)                 to authenticated;
grant execute on function public.create_booking(jsonb)                         to authenticated;

-- ----------------------------------------------------------------------------
-- 10. Dữ liệu mẫu: voucher chào mừng TẠM NGƯNG — admin xem lại nội dung rồi bật trong trang Voucher
-- ----------------------------------------------------------------------------
insert into public.vouchers (id, code, name, description, discount_type, discount_value, max_discount, min_order, auto_grant, status)
values ('vch_welcome', 'WELCOME10', 'Chào mừng khách mới', 'Giảm 10% (tối đa 50.000 đ) cho lịch hẹn đầu tiên, đơn từ 200.000 đ.',
        'percent', 10, 50000, 200000, true, 'inactive')
on conflict (id) do nothing;
