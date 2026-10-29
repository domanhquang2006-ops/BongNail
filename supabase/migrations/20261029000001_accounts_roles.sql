-- ============================================================================
-- BONG BEAUTY — TÀI KHOẢN & VAI TRÒ (admin / staff / customer)
-- Chạy SAU 20261027000004_seed.sql (và 000005_cron nếu dùng). Migration TIẾN (forward-only): chạy một lần,
-- KHÔNG chạy lại các file cũ (000002/000004) sau file này vì chúng khôi phục hàm/cột phiên bản cũ.
--
-- Thay đổi chính:
--   * Bảng user_profiles là NGUỒN SỰ THẬT về vai trò (thay admin_users). Tài khoản đăng ký mới luôn là 'customer'.
--   * Đặt lịch BẮT BUỘC đăng nhập: create_booking chỉ cấp cho người đã đăng nhập; khách vãng lai không đặt được.
--   * Khách chỉ thấy lịch của MÌNH; nhân viên chỉ thấy lịch được GIAO cho mình; admin toàn quyền.
--   * SĐT nhân viên chuyển sang bảng staff_contacts (chỉ admin đọc) vì khách giờ là role "authenticated".
--   * Thay lookup/cancel bằng mã+SĐT bằng get_my_booking / cancel_my_booking theo tài khoản.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Hồ sơ tài khoản (vai trò)
-- ----------------------------------------------------------------------------
create table if not exists public.user_profiles (
  user_id      uuid primary key references auth.users (id) on delete cascade,
  role         text not null default 'customer' check (role in ('admin', 'staff', 'customer')),
  full_name    text not null default '',
  phone        text not null default '',
  email        text not null default '',
  staff_id     text unique references public.staff (id),
  customer_id  text unique references public.customers (id),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  constraint user_profiles_staff_link check ((role = 'staff') = (staff_id is not null))
);
create index if not exists user_profiles_role_idx on public.user_profiles (role);
create index if not exists user_profiles_email_idx on public.user_profiles (lower(email));
-- Mỗi SĐT chỉ thuộc một tài khoản
create unique index if not exists user_profiles_phone_uniq
  on public.user_profiles (public.normalize_phone(phone)) where phone <> '';

drop trigger if exists user_profiles_updated_at on public.user_profiles;
create trigger user_profiles_updated_at before update on public.user_profiles
  for each row execute function public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 2. Tự tạo hồ sơ 'customer' khi có tài khoản mới; đồng bộ email khi đổi
--    (CHỈ đọc tên/SĐT từ metadata do người dùng nhập; KHÔNG bao giờ đọc vai trò từ đó => chống leo thang quyền)
-- ----------------------------------------------------------------------------
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.user_profiles (user_id, role, full_name, email)
  values (new.id, 'customer', left(trim(coalesce(new.raw_user_meta_data->>'full_name', '')), 100), coalesce(new.email, ''))
  on conflict (user_id) do nothing;
  return new;
end $$;

create or replace function public.handle_user_email_change()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  update public.user_profiles set email = coalesce(new.email, '') where user_id = new.id;
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

drop trigger if exists on_auth_user_email_changed on auth.users;
create trigger on_auth_user_email_changed after update of email on auth.users
  for each row when (old.email is distinct from new.email)
  execute function public.handle_user_email_change();

-- Điền hồ sơ cho tài khoản đã có; admin cũ (bảng admin_users) giữ nguyên quyền admin
insert into public.user_profiles (user_id, role, email)
select u.id, 'customer', coalesce(u.email, '') from auth.users u
on conflict (user_id) do nothing;

update public.user_profiles p set role = 'admin'
  from public.admin_users a where a.user_id = p.user_id and p.role <> 'admin';

-- ----------------------------------------------------------------------------
-- 3. Hàm tra vai trò (is_admin() giờ dựa trên user_profiles)
-- ----------------------------------------------------------------------------
create or replace function public.my_role()
returns text language sql stable security definer set search_path = public as $$
  select role from public.user_profiles where user_id = auth.uid()
$$;

create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(public.my_role() = 'admin', false)
$$;

create or replace function public.is_staff()
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(public.my_role() = 'staff', false)
$$;

create or replace function public.my_staff_id()
returns text language sql stable security definer set search_path = public as $$
  select staff_id from public.user_profiles where user_id = auth.uid()
$$;

create or replace function public.my_customer_id()
returns text language sql stable security definer set search_path = public as $$
  select customer_id from public.user_profiles where user_id = auth.uid()
$$;

-- ----------------------------------------------------------------------------
-- 4. SĐT nhân viên -> bảng riêng chỉ admin đọc
-- ----------------------------------------------------------------------------
create table if not exists public.staff_contacts (
  staff_id  text primary key references public.staff (id) on delete cascade,
  phone     text not null default ''
);

do $$
begin
  if exists (select 1 from information_schema.columns
              where table_schema = 'public' and table_name = 'staff' and column_name = 'phone') then
    insert into public.staff_contacts (staff_id, phone)
    select id, coalesce(phone, '') from public.staff where coalesce(phone, '') <> ''
    on conflict (staff_id) do nothing;
    alter table public.staff drop column phone;
  end if;
end $$;

-- ----------------------------------------------------------------------------
-- 5. Liên kết tài khoản khách với hồ sơ khách hàng (CRM)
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
  end if;

  begin
    update public.user_profiles set full_name = v_name, phone = v_phone where user_id = p_uid;
  exception when unique_violation then
    raise exception 'Số điện thoại này đã thuộc về tài khoản khác.' using errcode = 'P0001', detail = 'PHONE_IN_USE';
  end;

  return v_cust.id;
end $$;

-- ----------------------------------------------------------------------------
-- 6. Đặt lịch: BẮT BUỘC đăng nhập. Hàm cũ đổi tên thành lõi nội bộ, hàm mới bọc ngoài.
-- ----------------------------------------------------------------------------
do $$
begin
  if not exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                  where n.nspname = 'public' and p.proname = '_create_booking_core') then
    alter function public.create_booking(jsonb) rename to _create_booking_core;
  end if;
end $$;

create or replace function public.create_booking(p jsonb)
returns jsonb
language plpgsql security definer set search_path = public, extensions
as $$
declare
  v_uid   uuid := auth.uid();
  v_prof  public.user_profiles;
  v_name  text;
  v_phone text;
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
    -- Khách: lấy tên/SĐT từ form, thiếu thì dùng hồ sơ; gắn với hồ sơ khách hàng của chính tài khoản này
    v_name  := coalesce(nullif(trim(coalesce(p->>'customerName', '')), ''), v_prof.full_name);
    v_phone := coalesce(nullif(trim(coalesce(p->>'phone', '')), ''), v_prof.phone);
    perform public._link_customer_account(v_uid, v_name, v_phone, p->>'email');
    p := p || jsonb_build_object('customerName', v_name, 'phone', v_phone) - 'skipDeposit';
  end if;

  return public._create_booking_core(p);
end $$;

-- ----------------------------------------------------------------------------
-- 7. Lịch của tôi: xem / hủy theo tài khoản (thay tra cứu mã + SĐT)
-- ----------------------------------------------------------------------------
drop function if exists public.lookup_booking(text, text);
drop function if exists public.cancel_booking(text, text, text);
drop function if exists public._find_booking(text, text);

create or replace function public.get_my_booking(p_code text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_apt  public.appointments;
  v_role text := public.my_role();
begin
  if auth.uid() is null then
    raise exception 'Vui lòng đăng nhập.' using errcode = 'P0001', detail = 'AUTH_REQUIRED';
  end if;
  perform public.expire_unpaid_bookings();
  select * into v_apt from public.appointments
   where booking_code = upper(trim(coalesce(p_code, ''))) and not is_deleted;
  if not found then
    return null;
  end if;
  if v_role = 'admin'
     or (v_role = 'customer' and v_apt.customer_id is not null and v_apt.customer_id = public.my_customer_id())
     or (v_role = 'staff' and v_apt.staff_id is not null and v_apt.staff_id = public.my_staff_id()) then
    return public.appointment_to_json(v_apt);
  end if;
  return null;
end $$;

create or replace function public.cancel_my_booking(p_code text, p_reason text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_apt    public.appointments;
  v_set    public.salon_settings;
  v_reason text := trim(coalesce(p_reason, ''));
  v_start  timestamp;
  v_now    timestamp := (now() at time zone 'Asia/Ho_Chi_Minh');
begin
  if auth.uid() is null then
    raise exception 'Vui lòng đăng nhập.' using errcode = 'P0001', detail = 'AUTH_REQUIRED';
  end if;
  select * into v_apt from public.appointments
   where booking_code = upper(trim(coalesce(p_code, ''))) and not is_deleted;
  if not found
     or public.my_role() <> 'customer'
     or v_apt.customer_id is null
     or v_apt.customer_id is distinct from public.my_customer_id() then
    raise exception 'Không tìm thấy lịch hẹn của bạn.' using errcode = 'P0001', detail = 'NOT_FOUND';
  end if;
  if v_reason = '' then
    raise exception 'Vui lòng nhập lý do hủy lịch hẹn.' using errcode = 'P0001', detail = 'REASON_REQUIRED';
  end if;
  if v_apt.status not in ('pending', 'confirmed') then
    raise exception 'Lịch hẹn ở trạng thái "%" không được phép tự hủy trực tuyến.', v_apt.status using errcode = 'P0001', detail = 'NOT_CANCELLABLE';
  end if;

  select * into v_set from public.salon_settings where id = 'salon_default';
  v_start := v_apt.appointment_date + v_apt.start_time::time;
  if v_now >= v_start - make_interval(hours => v_set.cancel_cutoff_hours) then
    raise exception 'Chỉ được tự hủy trước giờ hẹn tối thiểu % giờ. Vui lòng liên hệ hotline.', v_set.cancel_cutoff_hours
      using errcode = 'P0001', detail = 'TOO_LATE';
  end if;

  update public.appointments
     set status = 'cancelled',
         cancellation_reason = '[Khách tự hủy]: ' || left(v_reason, 300),
         refund_status = case when paid_amount > 0 then 'required' else refund_status end
   where id = v_apt.id
   returning * into v_apt;

  return public.appointment_to_json(v_apt);
end $$;

-- ----------------------------------------------------------------------------
-- 8. Nhân viên: chỉ xử lý lịch ĐƯỢC GIAO cho mình (đón khách, hoàn thành)
-- ----------------------------------------------------------------------------
create or replace function public.staff_set_appointment_status(p_appointment_id text, p_status text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_apt public.appointments;
begin
  if not public.is_staff() then
    raise exception 'Chỉ nhân viên mới dùng chức năng này.' using errcode = '42501';
  end if;
  if p_status not in ('checked_in', 'completed') then
    raise exception 'Nhân viên chỉ được chuyển sang "Khách đã đến" hoặc "Hoàn thành".' using errcode = 'P0001', detail = 'FORBIDDEN_STATUS';
  end if;
  select * into v_apt from public.appointments
   where id = p_appointment_id and staff_id = public.my_staff_id() and not is_deleted for update;
  if not found then
    raise exception 'Không tìm thấy lịch hẹn được giao cho bạn.' using errcode = 'P0001', detail = 'NOT_FOUND';
  end if;
  update public.appointments set status = p_status where id = v_apt.id returning * into v_apt;  -- trigger kiểm tra quy trình
  return public.appointment_to_json(v_apt);
end $$;

-- ----------------------------------------------------------------------------
-- 9. Hồ sơ cá nhân & phân vai trò
-- ----------------------------------------------------------------------------
create or replace function public.update_my_profile(p_full_name text, p_phone text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_uid  uuid := auth.uid();
  v_prof public.user_profiles;
  v_name text := trim(coalesce(p_full_name, ''));
  v_phone text := trim(coalesce(p_phone, ''));
begin
  if v_uid is null then
    raise exception 'Vui lòng đăng nhập.' using errcode = 'P0001', detail = 'AUTH_REQUIRED';
  end if;
  select * into v_prof from public.user_profiles where user_id = v_uid;
  if not found then
    raise exception 'Vui lòng đăng nhập.' using errcode = 'P0001', detail = 'AUTH_REQUIRED';
  end if;

  if v_prof.role = 'customer' then
    perform public._link_customer_account(v_uid, v_name, v_phone, null);
  else
    if char_length(v_name) < 2 or char_length(v_name) > 100 then
      raise exception 'Vui lòng nhập họ tên hợp lệ.' using errcode = 'P0001', detail = 'INVALID_NAME';
    end if;
    if v_phone <> '' and public.normalize_phone(v_phone) !~ '^0\d{9}$' then
      raise exception 'Số điện thoại không hợp lệ (cần 10 chữ số, bắt đầu bằng 0).' using errcode = 'P0001', detail = 'INVALID_PHONE';
    end if;
    begin
      update public.user_profiles set full_name = v_name, phone = v_phone where user_id = v_uid;
    exception when unique_violation then
      raise exception 'Số điện thoại này đã thuộc về tài khoản khác.' using errcode = 'P0001', detail = 'PHONE_IN_USE';
    end;
  end if;

  select * into v_prof from public.user_profiles where user_id = v_uid;
  return jsonb_build_object('userId', v_prof.user_id, 'role', v_prof.role, 'fullName', v_prof.full_name,
                            'phone', v_prof.phone, 'email', v_prof.email);
end $$;

create or replace function public.admin_set_role(p_email text, p_role text, p_staff_id text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_prof public.user_profiles;
begin
  if not public.is_admin() then
    raise exception 'Không có quyền.' using errcode = '42501';
  end if;
  if p_role not in ('admin', 'staff', 'customer') then
    raise exception 'Vai trò không hợp lệ.' using errcode = 'P0001', detail = 'INVALID_ROLE';
  end if;
  select * into v_prof from public.user_profiles where lower(email) = lower(trim(coalesce(p_email, '')));
  if not found then
    raise exception 'Chưa có tài khoản với email này. Người đó cần đăng ký trước.' using errcode = 'P0001', detail = 'NOT_FOUND';
  end if;
  if v_prof.user_id = auth.uid() then
    raise exception 'Không thể tự đổi vai trò của chính mình.' using errcode = 'P0001', detail = 'SELF_CHANGE';
  end if;

  if p_role = 'staff' then
    if p_staff_id is null or not exists (select 1 from public.staff where id = p_staff_id and not is_deleted) then
      raise exception 'Vui lòng chọn hồ sơ thợ hợp lệ.' using errcode = 'P0001', detail = 'STAFF_NOT_FOUND';
    end if;
    begin
      update public.user_profiles set role = 'staff', staff_id = p_staff_id where user_id = v_prof.user_id;
    exception when unique_violation then
      raise exception 'Hồ sơ thợ này đã gắn với một tài khoản khác.' using errcode = 'P0001', detail = 'STAFF_TAKEN';
    end;
  else
    update public.user_profiles set role = p_role, staff_id = null where user_id = v_prof.user_id;
  end if;

  select * into v_prof from public.user_profiles where user_id = v_prof.user_id;
  return jsonb_build_object('userId', v_prof.user_id, 'email', v_prof.email, 'role', v_prof.role, 'staffId', v_prof.staff_id);
end $$;

-- ----------------------------------------------------------------------------
-- 10. RLS & quyền thực thi
-- ----------------------------------------------------------------------------
alter table public.user_profiles enable row level security;
alter table public.staff_contacts enable row level security;

-- Thu hồi quyền mặc định (nếu dự án còn bật "Automatically expose new tables") rồi cấp lại đúng phần cần thiết
revoke all on public.user_profiles, public.staff_contacts from anon, authenticated;
grant select on public.user_profiles to authenticated;
grant select, insert, update, delete on public.staff_contacts to authenticated;

drop policy if exists user_profiles_self_read on public.user_profiles;
create policy user_profiles_self_read on public.user_profiles
  for select to authenticated using (user_id = auth.uid());

drop policy if exists user_profiles_admin_read on public.user_profiles;
create policy user_profiles_admin_read on public.user_profiles
  for select to authenticated using (public.is_admin());

drop policy if exists staff_contacts_admin_all on public.staff_contacts;
create policy staff_contacts_admin_all on public.staff_contacts
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- Khách xem lịch & hồ sơ khách của CHÍNH MÌNH
drop policy if exists appointments_customer_read on public.appointments;
create policy appointments_customer_read on public.appointments
  for select to authenticated using (customer_id is not null and customer_id = public.my_customer_id());

drop policy if exists customers_self_read on public.customers;
create policy customers_self_read on public.customers
  for select to authenticated using (id = public.my_customer_id());

-- Nhân viên xem lịch được giao và khách của những lịch đó
drop policy if exists appointments_staff_read on public.appointments;
create policy appointments_staff_read on public.appointments
  for select to authenticated using (staff_id is not null and staff_id = public.my_staff_id());

drop policy if exists customers_staff_read on public.customers;
create policy customers_staff_read on public.customers
  for select to authenticated using (
    public.is_staff() and id in (select customer_id from public.appointments where staff_id = public.my_staff_id())
  );

-- Hàm tra vai trò: ai gọi cũng được (trả null nếu chưa đăng nhập)
revoke all on function public.my_role()           from public;
revoke all on function public.is_staff()          from public;
revoke all on function public.my_staff_id()       from public;
revoke all on function public.my_customer_id()    from public;
grant execute on function public.my_role()        to anon, authenticated;
grant execute on function public.is_staff()       to anon, authenticated;
grant execute on function public.my_staff_id()    to anon, authenticated;
grant execute on function public.my_customer_id() to anon, authenticated;

-- Nội bộ: không ai gọi trực tiếp
revoke all on function public._create_booking_core(jsonb)                         from public, anon, authenticated;
revoke all on function public._link_customer_account(uuid, text, text, text)      from public, anon, authenticated;
revoke all on function public.handle_new_user()                                   from public, anon, authenticated;
revoke all on function public.handle_user_email_change()                          from public, anon, authenticated;

-- Hàm công khai theo vai trò: yêu cầu ĐĂNG NHẬP (không còn cấp cho anon)
revoke all on function public.create_booking(jsonb)                               from public, anon;
revoke all on function public.get_my_booking(text)                                from public, anon;
revoke all on function public.cancel_my_booking(text, text)                       from public, anon;
revoke all on function public.staff_set_appointment_status(text, text)            from public, anon;
revoke all on function public.update_my_profile(text, text)                       from public, anon;
revoke all on function public.admin_set_role(text, text, text)                    from public, anon;

grant execute on function public.create_booking(jsonb)                            to authenticated;
grant execute on function public.get_my_booking(text)                             to authenticated;
grant execute on function public.cancel_my_booking(text, text)                    to authenticated;
grant execute on function public.staff_set_appointment_status(text, text)         to authenticated;
grant execute on function public.update_my_profile(text, text)                    to authenticated;
grant execute on function public.admin_set_role(text, text, text)                 to authenticated;
