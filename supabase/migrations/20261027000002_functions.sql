-- ============================================================================
-- BONG BEAUTY — HÀM NGHIỆP VỤ (RPC) chạy phía server
-- Chạy SAU 20261027000001_schema.sql.
-- Mọi hàm public-facing đều SECURITY DEFINER + set search_path để chống leo thang đặc quyền.
-- Lỗi nghiệp vụ: raise exception ... using errcode='P0001', detail='<MÃ_LỖI>' (client đọc `details`).
-- ============================================================================

-- ----------------------------------------------------------------------------
-- Quyền admin
-- ----------------------------------------------------------------------------
create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.admin_users where user_id = auth.uid())
$$;

-- ----------------------------------------------------------------------------
-- Helpers nội bộ
-- ----------------------------------------------------------------------------
create or replace function public._gen_booking_code()
returns text language plpgsql volatile set search_path = public, extensions as $$
declare
  v_alphabet constant text := '23456789ABCDEFGHJKMNPQRSTUVWXYZ';  -- bỏ 0 1 I L O cho dễ đọc
  v_bytes bytea := extensions.gen_random_bytes(6);
  v_out text := 'BB';
  i int;
begin
  for i in 0..5 loop
    v_out := v_out || substr(v_alphabet, (get_byte(v_bytes, i) % length(v_alphabet)) + 1, 1);
  end loop;
  return v_out;  -- ví dụ: BB7K3QX2 (không có dấu '-', an toàn khi ngân hàng cắt ký tự đặc biệt)
end $$;

create or replace function public._client_ip()
returns text language sql stable as $$
  select nullif(trim(split_part(coalesce(nullif(current_setting('request.headers', true), '')::jsonb ->> 'x-forwarded-for', ''), ',', 1)), '')
$$;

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
-- Nhả slot của các lịch giữ chỗ quá hạn thanh toán (an toàn cho anon gọi)
-- Không hủy lịch đã có tiền về (paid_amount > 0): admin xử lý tay.
-- ----------------------------------------------------------------------------
create or replace function public.expire_unpaid_bookings()
returns int language plpgsql security definer set search_path = public as $$
declare
  v_n int;
begin
  update public.appointments
     set status = 'cancelled',
         cancellation_reason = '[Hệ thống] Quá hạn thanh toán giữ chỗ'
   where status = 'pending'
     and payment_status = 'unpaid'
     and paid_amount = 0
     and payment_expires_at is not null
     and payment_expires_at < now()
     and not is_deleted;
  get diagnostics v_n = row_count;
  return v_n;
end $$;

-- ----------------------------------------------------------------------------
-- Khung giờ đã bị chiếm (KHÔNG chứa thông tin cá nhân) — cho trang đặt lịch của khách
-- ----------------------------------------------------------------------------
create or replace function public.get_busy_slots(p_from date, p_to date)
returns table (staff_id text, appointment_date text, start_time text, end_time text)
language plpgsql stable security definer set search_path = public as $$
begin
  if p_to - p_from > 120 then
    raise exception 'Khoảng ngày quá dài' using errcode = 'P0001', detail = 'RANGE_TOO_LARGE';
  end if;
  return query
    select a.staff_id, to_char(a.appointment_date, 'YYYY-MM-DD'), a.start_time, a.end_time
      from public.appointments a
     where a.appointment_date between p_from and p_to
       and a.status in ('pending', 'confirmed', 'checked_in')
       and not a.is_deleted
       and not (a.status = 'pending' and a.payment_status = 'unpaid' and a.paid_amount = 0
                and a.payment_expires_at is not null and a.payment_expires_at < now());
end $$;

-- ----------------------------------------------------------------------------
-- Tạo lịch hẹn (khách đặt online). Server tự TÍNH LẠI giá/thời lượng, kiểm tra
-- thợ/ca/ngày nghỉ/giờ nghỉ/giờ mở cửa, chống trùng bằng EXCLUDE constraint.
-- Idempotent theo idempotencyKey (client gửi lại khi rớt mạng => không tạo trùng).
-- ----------------------------------------------------------------------------
create or replace function public.create_booking(p jsonb)
returns jsonb
language plpgsql security definer set search_path = public, extensions
as $$
declare
  v_set        public.salon_settings;
  v_key        text := nullif(trim(coalesce(p->>'idempotencyKey', '')), '');
  v_exist      public.appointments;
  v_ids        text[];
  v_req_staff  text := coalesce(nullif(trim(coalesce(p->>'staffId', '')), ''), 'any');
  v_date       date;
  v_start      text := trim(coalesce(p->>'startTime', ''));
  v_name       text := trim(coalesce(p->>'customerName', ''));
  v_phone      text := trim(coalesce(p->>'phone', ''));
  v_pnorm      text;
  v_email      text := trim(coalesce(p->>'email', ''));
  v_notes      text := trim(coalesce(p->>'notes', ''));
  v_total      int;
  v_dur        int;
  v_cnt        int;
  v_snap       jsonb;
  v_start_min  int;
  v_end_min    int;
  v_end        text;
  v_local_now  timestamp := (now() at time zone 'Asia/Ho_Chi_Minh');
  v_cust       public.customers;
  v_staff      public.staff;
  v_apt        public.appointments;
  v_deposit    int := 0;
  v_expires    timestamptz;
  v_open       int;
  v_close      int;
  v_shift_s    int;
  v_shift_e    int;
  v_brk_s      int;
  v_brk_e      int;
  v_cname      text;
  v_any_cand   boolean := false;
  v_any_valid  boolean := false;
  v_ip         text := public._client_ip();
  v_holds      int;
  v_recent     int;
begin
  perform public.expire_unpaid_bookings();

  -- 0. Idempotency: cùng khóa => trả lại lịch đã tạo
  if v_key is not null then
    select * into v_exist from public.appointments where idempotency_key = v_key;
    if found then
      return public.appointment_to_json(v_exist);
    end if;
  end if;

  select * into v_set from public.salon_settings where id = 'salon_default';

  -- 1. Kiểm tra dữ liệu đầu vào
  if char_length(v_name) < 2 or char_length(v_name) > 100 then
    raise exception 'Vui lòng nhập họ tên hợp lệ.' using errcode = 'P0001', detail = 'INVALID_NAME';
  end if;
  v_pnorm := public.normalize_phone(v_phone);
  if v_pnorm !~ '^0\d{9}$' then
    raise exception 'Số điện thoại không hợp lệ (cần 10 chữ số, bắt đầu bằng 0).' using errcode = 'P0001', detail = 'INVALID_PHONE';
  end if;
  if v_email <> '' and v_email !~ '^[^\s@]+@[^\s@]+\.[^\s@]+$' then
    raise exception 'Email không hợp lệ.' using errcode = 'P0001', detail = 'INVALID_EMAIL';
  end if;
  if char_length(v_notes) > 500 then
    raise exception 'Ghi chú quá dài (tối đa 500 ký tự).' using errcode = 'P0001', detail = 'INVALID_NOTES';
  end if;

  begin
    v_date := (p->>'date')::date;
  exception when others then
    raise exception 'Ngày hẹn không hợp lệ.' using errcode = 'P0001', detail = 'INVALID_DATE';
  end;
  if v_date is null then
    raise exception 'Ngày hẹn không hợp lệ.' using errcode = 'P0001', detail = 'INVALID_DATE';
  end if;
  if v_date > v_local_now::date + v_set.booking_horizon_days then
    raise exception 'Chỉ nhận đặt lịch trong vòng % ngày tới.', v_set.booking_horizon_days using errcode = 'P0001', detail = 'DATE_TOO_FAR';
  end if;
  if v_start !~ '^([01]\d|2[0-3]):[0-5]\d$' then
    raise exception 'Khung giờ không hợp lệ.' using errcode = 'P0001', detail = 'INVALID_TIME';
  end if;
  if (v_date + v_start::time) <= v_local_now then
    raise exception 'Không thể đặt lịch trong quá khứ.' using errcode = 'P0001', detail = 'PAST_TIME';
  end if;

  select array_agg(distinct x) into v_ids
    from jsonb_array_elements_text(coalesce(p->'serviceIds', '[]'::jsonb)) as x;
  if v_ids is null or cardinality(v_ids) = 0 or cardinality(v_ids) > 10 then
    raise exception 'Vui lòng chọn từ 1 đến 10 dịch vụ.' using errcode = 'P0001', detail = 'INVALID_SERVICES';
  end if;

  -- 2. TÍNH LẠI giá/thời lượng từ bảng services (không tin số liệu từ client)
  select count(*), coalesce(sum(s.price), 0), coalesce(sum(s.duration), 0),
         coalesce(jsonb_agg(jsonb_build_object(
           'id', s.id, 'categoryId', coalesce(s.category_id, ''), 'name', s.name,
           'price', s.price, 'duration', s.duration, 'category', s.category) order by s.id), '[]'::jsonb)
    into v_cnt, v_total, v_dur, v_snap
    from public.services s
    left join public.categories c on c.id = s.category_id
   where s.id = any (v_ids)
     and s.status = 'active' and not s.is_deleted
     and (c.id is null or (c.status = 'active' and not c.is_deleted));
  if v_cnt <> cardinality(v_ids) or v_dur <= 0 then
    raise exception 'Có dịch vụ không còn khả dụng. Vui lòng chọn lại.' using errcode = 'P0001', detail = 'SERVICE_UNAVAILABLE';
  end if;

  -- 3. Giờ mở cửa & lưới slot
  v_open  := public.time_to_min(v_set.open_time);
  v_close := public.time_to_min(v_set.close_time);
  v_start_min := public.time_to_min(v_start);
  v_end_min   := v_start_min + v_dur;
  if v_start_min < v_open or v_end_min > v_close or ((v_start_min - v_open) % v_set.slot_interval) <> 0 then
    raise exception 'Khung giờ nằm ngoài giờ hoạt động của salon.' using errcode = 'P0001', detail = 'OUTSIDE_SALON_HOURS';
  end if;
  v_end := lpad((v_end_min / 60)::text, 2, '0') || ':' || lpad((v_end_min % 60)::text, 2, '0');

  -- 3b. Chống spam chiếm khung giờ: giới hạn số lịch đang chờ cọc của một SĐT và số lần đặt theo IP
  select count(*) into v_holds
    from public.appointments a
   where public.normalize_phone(a.phone) = v_pnorm
     and a.status = 'pending' and a.payment_status = 'unpaid' and a.paid_amount = 0
     and a.payment_expires_at is not null and a.payment_expires_at > now()
     and not a.is_deleted;
  if v_holds >= 3 then
    raise exception 'Số điện thoại này đang có quá nhiều lịch chờ thanh toán cọc. Vui lòng hoàn tất hoặc đợi hết hạn giữ chỗ.'
      using errcode = 'P0001', detail = 'TOO_MANY_HOLDS';
  end if;
  if v_ip is not null then
    select count(*) into v_recent from public.booking_attempts where ip = v_ip and at > now() - interval '10 minutes';
    if v_recent >= 20 then
      raise exception 'Bạn thao tác quá nhanh. Vui lòng đợi vài phút rồi thử lại.' using errcode = 'P0001', detail = 'RATE_LIMITED';
    end if;
  end if;

  -- 4. Khách hàng (tái kích hoạt nếu từng xóa mềm; KHÔNG ghi đè tên khách đang hoạt động)
  select * into v_cust from public.customers where phone_normalized = v_pnorm;
  if found then
    if v_cust.is_deleted then
      update public.customers
         set is_deleted = false, status = 'active', full_name = v_name, phone = v_phone,
             email = coalesce(nullif(v_email, ''), email)
       where id = v_cust.id
       returning * into v_cust;
    end if;
  else
    insert into public.customers (id, full_name, phone, email, notes)
    values ('cus_' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 12), v_name, v_phone, v_email, v_notes)
    on conflict (phone_normalized) do nothing
    returning * into v_cust;
    if v_cust.id is null then
      select * into v_cust from public.customers where phone_normalized = v_pnorm;
    end if;
  end if;

  -- 5. Tiền cọc & thời hạn giữ chỗ (chỉ khi salon đã cấu hình tài khoản nhận tiền)
  -- Admin đặt lịch tại quầy/điện thoại (skipDeposit=true) thì không bắt cọc, không giữ chỗ hết hạn.
  if v_set.deposit_percent > 0 and coalesce(v_set.bank_account, '') <> '' and v_total > 0
     and not (coalesce(p->>'skipDeposit', '') = 'true' and public.is_admin()) then
    v_deposit := least(v_total, (ceil(v_total * v_set.deposit_percent / 100.0 / 1000) * 1000)::int);
    v_expires := now() + make_interval(mins => v_set.hold_minutes);
  end if;

  -- 6. Chọn thợ & ghi lịch; EXCLUDE constraint là lớp chống trùng cuối cùng
  for v_staff in
    select s.* from public.staff s
     where s.status = 'active' and not s.is_deleted
       and s.assigned_service_ids @> v_ids
       and (v_req_staff = 'any' or s.id = v_req_staff)
     order by s.id
  loop
    v_any_cand := true;

    if extract(dow from v_date)::int = any (v_staff.days_off) then continue; end if;

    v_shift_s := public.time_to_min(coalesce(v_staff.working_hours->>'start', '09:00'));
    v_shift_e := public.time_to_min(coalesce(v_staff.working_hours->>'end', '19:00'));
    if v_start_min < v_shift_s or v_end_min > v_shift_e then continue; end if;

    if v_staff.break_time is not null and v_staff.break_time->>'start' is not null and v_staff.break_time->>'end' is not null then
      v_brk_s := public.time_to_min(v_staff.break_time->>'start');
      v_brk_e := public.time_to_min(v_staff.break_time->>'end');
      if v_start_min < v_brk_e and v_end_min > v_brk_s then continue; end if;
    end if;

    v_any_valid := true;
    begin
      insert into public.appointments (
        id, booking_code, customer_id, customer_name, phone, email, service_ids, services_snapshot,
        staff_id, appointment_date, start_time, end_time, total_duration, total_price,
        status, payment_status, deposit_amount, payment_expires_at, notes, idempotency_key
      ) values (
        'apt_' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 12),
        public._gen_booking_code(), v_cust.id, v_cust.full_name, v_cust.phone, coalesce(nullif(v_email, ''), v_cust.email, ''),
        v_ids, v_snap, v_staff.id, v_date, v_start, v_end, v_dur, v_total,
        'pending', 'unpaid', v_deposit, v_expires, v_notes, v_key
      ) returning * into v_apt;
      exit;
    exception
      when exclusion_violation then
        continue;
      when unique_violation then
        get stacked diagnostics v_cname = constraint_name;
        if v_cname = 'appointments_idempotency_key_key' then
          select * into v_exist from public.appointments where idempotency_key = v_key;
          return public.appointment_to_json(v_exist);
        end if;
        raise;
    end;
  end loop;

  if v_apt.id is null then
    if not v_any_cand then
      raise exception 'Chưa có chuyên viên phù hợp cho các dịch vụ đã chọn.' using errcode = 'P0001', detail = 'NO_STAFF';
    elsif not v_any_valid then
      raise exception 'Chuyên viên không làm việc vào khung giờ này.' using errcode = 'P0001', detail = 'STAFF_UNAVAILABLE';
    else
      raise exception 'Khung giờ này vừa có khách đặt trước. Vui lòng chọn giờ khác.' using errcode = 'P0001', detail = 'SLOT_TAKEN';
    end if;
  end if;

  insert into public.booking_attempts (ip) values (v_ip);
  if random() < 0.02 then
    delete from public.booking_attempts where at < now() - interval '1 day';
  end if;

  return public.appointment_to_json(v_apt);
end $$;

-- ----------------------------------------------------------------------------
-- Tra cứu & tự hủy (khớp CHÍNH XÁC mã + SĐT, có giới hạn số lần thử sai)
-- ----------------------------------------------------------------------------
create or replace function public._find_booking(p_code text, p_phone text)
returns public.appointments
language plpgsql security definer set search_path = public as $$
declare
  v_ip    text := public._client_ip();
  v_norm  text := public.normalize_phone(p_phone);
  v_code  text := upper(trim(coalesce(p_code, '')));
  v_apt   public.appointments;
  v_fail_ip int;
  v_fail_ph int;
  v_ok    boolean;
begin
  select count(*) filter (where ip = v_ip and v_ip is not null),
         count(*) filter (where phone_norm = v_norm)
    into v_fail_ip, v_fail_ph
    from public.lookup_attempts
   where at > now() - interval '10 minutes' and not ok;
  if v_fail_ip >= 20 or v_fail_ph >= 8 then
    raise exception 'Bạn thử quá nhiều lần. Vui lòng đợi vài phút rồi thử lại.' using errcode = 'P0001', detail = 'RATE_LIMITED';
  end if;

  select * into v_apt from public.appointments a
   where a.booking_code = v_code
     and public.normalize_phone(a.phone) = v_norm
     and not a.is_deleted;
  v_ok := found;  -- phải chụp ngay: INSERT/DELETE bên dưới sẽ ghi đè FOUND

  insert into public.lookup_attempts (ip, phone_norm, ok) values (v_ip, v_norm, v_ok);
  if random() < 0.02 then
    delete from public.lookup_attempts where at < now() - interval '1 day';
  end if;

  if not v_ok then
    return null;
  end if;
  return v_apt;
end $$;

create or replace function public.lookup_booking(p_code text, p_phone text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_apt public.appointments;
begin
  perform public.expire_unpaid_bookings();
  v_apt := public._find_booking(p_code, p_phone);
  if v_apt.id is null then
    return null;
  end if;
  return public.appointment_to_json(v_apt);
end $$;

create or replace function public.cancel_booking(p_code text, p_phone text, p_reason text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_apt    public.appointments;
  v_set    public.salon_settings;
  v_reason text := trim(coalesce(p_reason, ''));
  v_start  timestamp;
  v_now    timestamp := (now() at time zone 'Asia/Ho_Chi_Minh');
begin
  v_apt := public._find_booking(p_code, p_phone);
  if v_apt.id is null then
    raise exception 'Không tìm thấy lịch hẹn phù hợp. Vui lòng kiểm tra lại Mã đặt lịch và Số điện thoại.' using errcode = 'P0001', detail = 'NOT_FOUND';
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
-- Ghi nhận thanh toán (dùng chung cho webhook SePay và admin ghi tiền mặt)
-- ----------------------------------------------------------------------------
create or replace function public._apply_payment(
  p_apt_id text, p_amount int, p_method text, p_sepay_id bigint, p_note text, p_user uuid
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_apt        public.appointments;
  v_threshold  int;
  v_paid       int;
  v_ps         text;
  v_status     text;
  v_result     text;
begin
  select * into v_apt from public.appointments where id = p_apt_id for update;
  if not found then
    raise exception 'Không tìm thấy lịch hẹn.' using errcode = 'P0001', detail = 'NOT_FOUND';
  end if;

  insert into public.payments (appointment_id, amount, method, sepay_tx_id, note, created_by)
  values (p_apt_id, p_amount, p_method, p_sepay_id, p_note, p_user);

  v_paid := v_apt.paid_amount + p_amount;

  -- Tiền về sau khi lịch đã bị hủy: không "hồi sinh" lịch (slot có thể đã có người đặt), gắn cờ hoàn tiền.
  if v_apt.status = 'cancelled' then
    update public.appointments set paid_amount = v_paid, refund_status = 'required' where id = p_apt_id;
    return jsonb_build_object('result', 'late_payment', 'appointmentId', p_apt_id, 'bookingCode', v_apt.booking_code);
  end if;

  v_threshold := case when v_apt.deposit_amount > 0 then v_apt.deposit_amount else v_apt.total_price end;
  v_ps := case
            when v_paid >= v_apt.total_price then 'paid'
            when v_paid >= v_threshold then 'partially_paid'
            else v_apt.payment_status
          end;
  v_status := case when v_apt.status = 'pending' and v_paid >= v_threshold then 'confirmed' else v_apt.status end;

  update public.appointments
     set paid_amount = v_paid,
         payment_status = v_ps,
         status = v_status,
         payment_expires_at = case when v_paid >= v_threshold then null else payment_expires_at end
   where id = p_apt_id;

  v_result := case
                when v_paid < v_threshold then 'underpaid'
                when v_paid > v_apt.total_price then 'overpaid'
                else 'applied'
              end;
  return jsonb_build_object('result', v_result, 'appointmentId', p_apt_id, 'bookingCode', v_apt.booking_code,
                            'paidAmount', v_paid, 'status', v_status, 'paymentStatus', v_ps);
end $$;

-- Webhook SePay -> (Edge Function) -> hàm này. IDEMPOTENT theo sepay_id.
create or replace function public.process_sepay_payment(p jsonb)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_id       bigint;
  v_type     text := lower(coalesce(p->>'transferType', ''));
  v_amount   numeric;
  v_text     text;
  v_squashed text;
  v_ev_id    bigint;
  v_set      public.salon_settings;
  v_cand     text;
  v_apt      public.appointments;
  v_res      jsonb;
begin
  begin
    v_id := nullif(p->>'id', '')::bigint;
    v_amount := coalesce(nullif(p->>'transferAmount', '')::numeric, 0);
  exception when others then
    insert into public.payment_events (payload, result, note) values (p, 'invalid', 'id/transferAmount không hợp lệ');
    return jsonb_build_object('result', 'invalid');
  end;

  insert into public.payment_events (sepay_id, transfer_type, amount, content, payload)
  values (v_id, v_type, v_amount, p->>'content', p)
  on conflict (sepay_id) do nothing
  returning id into v_ev_id;

  if v_ev_id is null and v_id is not null then
    return jsonb_build_object('result', 'duplicate');
  end if;

  if v_id is null then
    update public.payment_events set result = 'invalid', note = 'thiếu id giao dịch' where id = v_ev_id;
    return jsonb_build_object('result', 'invalid');
  end if;

  if v_type <> 'in' or v_amount <= 0 then
    update public.payment_events set result = 'ignored' where id = v_ev_id;
    return jsonb_build_object('result', 'ignored');
  end if;

  select * into v_set from public.salon_settings where id = 'salon_default';
  if coalesce(v_set.bank_account, '') <> ''
     and regexp_replace(coalesce(p->>'accountNumber', ''), '\D', '', 'g') <> ''
     and regexp_replace(coalesce(p->>'accountNumber', ''), '\D', '', 'g') <> regexp_replace(v_set.bank_account, '\D', '', 'g') then
    update public.payment_events set result = 'wrong_account' where id = v_ev_id;
    return jsonb_build_object('result', 'wrong_account');
  end if;

  -- Tìm mã booking trong code / content / description (ngân hàng có thể chèn/cắt khoảng trắng, dấu)
  v_text := coalesce(p->>'code', '') || ' ' || coalesce(p->>'content', '') || ' ' || coalesce(p->>'description', '');
  v_squashed := upper(regexp_replace(v_text, '[^A-Za-z0-9]', '', 'g'));

  -- Quét TỪNG vị trí (cửa sổ 8 ký tự) thay vì regexp_matches 'g': regex không chồng lấn sẽ nuốt mất
  -- mã khi nội dung có chữ "BB" ngay trước đó (ví dụ "MBBank BB7K3QX2").
  for v_cand in
    select distinct substr(v_squashed, g, 8)
      from generate_series(1, greatest(length(v_squashed) - 7, 0)) as g
     where substr(v_squashed, g, 8) ~ '^BB[2-9A-HJKMNP-Z]{6}$'
  loop
    select * into v_apt from public.appointments where booking_code = v_cand and not is_deleted;
    exit when found;
  end loop;

  if v_apt.id is null then
    update public.payment_events set result = 'unmatched' where id = v_ev_id;
    return jsonb_build_object('result', 'unmatched');
  end if;

  v_res := public._apply_payment(v_apt.id, v_amount::int, 'sepay_transfer', v_id, p->>'content', null);

  update public.payment_events
     set matched_appointment_id = v_apt.id, result = v_res->>'result'
   where id = v_ev_id;
  return v_res;
end $$;

-- Admin ghi nhận thanh toán tại quầy
create or replace function public.admin_mark_paid(p_appointment_id text, p_amount int, p_method text default 'cash', p_note text default null)
returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then
    raise exception 'Không có quyền.' using errcode = '42501';
  end if;
  if p_amount is null or p_amount <= 0 then
    raise exception 'Số tiền không hợp lệ.' using errcode = 'P0001', detail = 'INVALID_AMOUNT';
  end if;
  if p_method not in ('cash', 'manual') then
    raise exception 'Phương thức không hợp lệ.' using errcode = 'P0001', detail = 'INVALID_METHOD';
  end if;
  return public._apply_payment(p_appointment_id, p_amount, p_method, null, p_note, auth.uid());
end $$;

-- ----------------------------------------------------------------------------
-- Phân quyền thực thi: mặc định KHÓA hết, chỉ mở đúng hàm cần mở
-- ----------------------------------------------------------------------------
revoke all on function public.is_admin()                                         from public;
revoke all on function public._gen_booking_code()                                from public, anon, authenticated;
revoke all on function public._client_ip()                                       from public, anon, authenticated;
revoke all on function public.appointment_to_json(public.appointments)           from public, anon, authenticated;
revoke all on function public._find_booking(text, text)                          from public, anon, authenticated;
revoke all on function public._apply_payment(text, int, text, bigint, text, uuid) from public, anon, authenticated;
revoke all on function public.process_sepay_payment(jsonb)                       from public, anon, authenticated;
revoke all on function public.admin_mark_paid(text, int, text, text)             from public, anon;
revoke all on function public.expire_unpaid_bookings()                           from public;
revoke all on function public.get_busy_slots(date, date)                         from public;
revoke all on function public.create_booking(jsonb)                              from public;
revoke all on function public.lookup_booking(text, text)                         from public;
revoke all on function public.cancel_booking(text, text, text)                   from public;

grant execute on function public.is_admin()                              to anon, authenticated;
grant execute on function public.expire_unpaid_bookings()                to anon, authenticated, service_role;
grant execute on function public.get_busy_slots(date, date)              to anon, authenticated;
grant execute on function public.create_booking(jsonb)                   to anon, authenticated;
grant execute on function public.lookup_booking(text, text)              to anon, authenticated;
grant execute on function public.cancel_booking(text, text, text)        to anon, authenticated;
grant execute on function public.admin_mark_paid(text, int, text, text)  to authenticated;
grant execute on function public.process_sepay_payment(jsonb)            to service_role;
