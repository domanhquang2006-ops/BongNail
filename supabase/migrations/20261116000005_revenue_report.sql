-- ============================================================================
-- Báo cáo doanh thu cho Admin: theo ngày/tháng/năm, toàn thời gian hoặc một khoảng tự chọn
-- Chạy SAU 20261116000004_customer_posts.sql. Chạy lại không lỗi (idempotent). Migration TIẾN (forward-only).
--
--   * revenue_report(p_from, p_to, p_group): chỉ admin. Ngày tính theo giờ salon (Asia/Ho_Chi_Minh).
--     p_from/p_to null = không giới hạn đầu/cuối (toàn thời gian). p_group: 'day' | 'month' | 'year'.
--   * "Thực thu" = tiền thật nhận theo NGÀY THU (payments.paid_at: chuyển khoản SePay, tiền mặt, ghi tay), của lịch KHÔNG thuộc diện hoàn tiền.
--     Tiền của lịch cần hoàn (refund_status = required) tách thành "Cần hoàn"; lịch đã hoàn (refunded) không tính vào đâu cả.
--   * "Giá trị dịch vụ hoàn thành" = tổng tiền các lịch completed theo NGÀY HẸN.
--   * "Còn phải thu" = phần chưa thu của các lịch chưa hủy (không thuộc diện hoàn tiền) có ngày hẹn trong khoảng.
--   * Trả: summary (tổng), rows (theo kỳ), byStaff (theo thợ), byService (theo dịch vụ hoàn thành), details (từng khoản thu,
--     tối đa 5000 dòng mới nhất) và cờ truncated.
--   * Hàm dùng bảng tạm nên phải là VOLATILE (không khai báo stable).
-- ============================================================================

create or replace function public.revenue_report(p_from date default null, p_to date default null, p_group text default 'day')
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_group    text := coalesce(p_group, 'day');
  v_fmt      text;
  v_rows     jsonb;
  v_staff    jsonb;
  v_services jsonb;
  v_details  jsonb;
  v_sum      jsonb;
  v_ndet     int;
  c_limit    constant int := 5000;
begin
  if not public.is_admin() then
    raise exception 'Không có quyền.' using errcode = '42501';
  end if;
  if v_group not in ('day', 'month', 'year') then
    raise exception 'Nhóm báo cáo không hợp lệ.' using errcode = 'P0001', detail = 'INVALID_GROUP';
  end if;
  if p_from is not null and p_to is not null and p_from > p_to then
    raise exception 'Ngày bắt đầu phải trước ngày kết thúc.' using errcode = 'P0001', detail = 'INVALID_RANGE';
  end if;
  v_fmt := case v_group when 'day' then 'YYYY-MM-DD' when 'month' then 'YYYY-MM' else 'YYYY' end;

  create temporary table if not exists _rr_pay (
    paid_day date, amount int, method text, refund_status text, paid_at timestamptz, appointment_id text, staff_id text
  ) on commit drop;
  create temporary table if not exists _rr_apt (
    id text, appointment_date date, status text, total_price int, paid_amount int, refund_status text, staff_id text,
    services_snapshot jsonb, service_ids text[]
  ) on commit drop;
  truncate _rr_pay;
  truncate _rr_apt;

  insert into _rr_pay
    select (p.paid_at at time zone 'Asia/Ho_Chi_Minh')::date, p.amount, p.method, a.refund_status, p.paid_at, p.appointment_id, a.staff_id
      from public.payments p
      join public.appointments a on a.id = p.appointment_id
     where not a.is_deleted
       and (p_from is null or (p.paid_at at time zone 'Asia/Ho_Chi_Minh')::date >= p_from)
       and (p_to   is null or (p.paid_at at time zone 'Asia/Ho_Chi_Minh')::date <= p_to);

  insert into _rr_apt
    select a.id, a.appointment_date, a.status, a.total_price, a.paid_amount, a.refund_status, a.staff_id, a.services_snapshot, a.service_ids
      from public.appointments a
     where not a.is_deleted
       and (p_from is null or a.appointment_date >= p_from)
       and (p_to   is null or a.appointment_date <= p_to);

  -- Theo kỳ: thu tiền (theo ngày thu) ghép với giá trị dịch vụ hoàn thành (theo ngày hẹn)
  select coalesce(jsonb_agg(jsonb_build_object(
           'period', x.period,
           'collected', x.collected, 'sepay', x.sepay, 'cash', x.cash, 'manual', x.manual, 'refundDue', x.refund_due,
           'paymentCount', x.pay_count,
           'completedValue', x.completed_value, 'completedCount', x.completed_count,
           'bookings', x.bookings, 'cancelled', x.cancelled) order by x.period), '[]'::jsonb)
    into v_rows
    from (
      select coalesce(pr.period, ar.period) as period,
             coalesce(pr.collected, 0) as collected, coalesce(pr.sepay, 0) as sepay, coalesce(pr.cash, 0) as cash,
             coalesce(pr.manual, 0) as manual, coalesce(pr.refund_due, 0) as refund_due, coalesce(pr.pay_count, 0) as pay_count,
             coalesce(ar.completed_value, 0) as completed_value, coalesce(ar.completed_count, 0) as completed_count,
             coalesce(ar.bookings, 0) as bookings, coalesce(ar.cancelled, 0) as cancelled
        from (
          select to_char(paid_day, v_fmt) as period,
                 sum(amount) filter (where refund_status = 'none')::int as collected,
                 sum(amount) filter (where refund_status = 'none' and method = 'sepay_transfer')::int as sepay,
                 sum(amount) filter (where refund_status = 'none' and method = 'cash')::int as cash,
                 sum(amount) filter (where refund_status = 'none' and method = 'manual')::int as manual,
                 sum(amount) filter (where refund_status = 'required')::int as refund_due,
                 (count(*) filter (where refund_status = 'none'))::int as pay_count
            from _rr_pay group by 1
        ) pr
        full join (
          select to_char(appointment_date, v_fmt) as period,
                 sum(total_price) filter (where status = 'completed')::int as completed_value,
                 (count(*) filter (where status = 'completed'))::int as completed_count,
                 (count(*) filter (where status <> 'cancelled'))::int as bookings,
                 (count(*) filter (where status = 'cancelled'))::int as cancelled
            from _rr_apt group by 1
        ) ar on ar.period = pr.period
    ) x;

  -- Tổng
  select jsonb_build_object(
           'collected',      coalesce((select sum(amount) from _rr_pay where refund_status = 'none'), 0),
           'sepay',          coalesce((select sum(amount) from _rr_pay where refund_status = 'none' and method = 'sepay_transfer'), 0),
           'cash',           coalesce((select sum(amount) from _rr_pay where refund_status = 'none' and method = 'cash'), 0),
           'manual',         coalesce((select sum(amount) from _rr_pay where refund_status = 'none' and method = 'manual'), 0),
           'refundDue',      coalesce((select sum(amount) from _rr_pay where refund_status = 'required'), 0),
           'paymentCount',   (select count(*) from _rr_pay where refund_status = 'none'),
           'completedValue', coalesce(a.completed_value, 0),
           'completedCount', coalesce(a.completed_count, 0),
           'bookings',       coalesce(a.bookings, 0),
           'cancelled',      coalesce(a.cancelled, 0),
           'outstanding',    coalesce(a.outstanding, 0))
    into v_sum
    from (
      select sum(total_price) filter (where status = 'completed') as completed_value,
             count(*) filter (where status = 'completed') as completed_count,
             count(*) filter (where status <> 'cancelled') as bookings,
             count(*) filter (where status = 'cancelled') as cancelled,
             sum(greatest(total_price - paid_amount, 0)) filter (where status <> 'cancelled' and refund_status = 'none') as outstanding
        from _rr_apt
    ) a;

  -- Theo thợ: tiền thu (theo ngày thu) và giá trị hoàn thành (theo ngày hẹn)
  select coalesce(jsonb_agg(jsonb_build_object(
           'staffId', y.staff_id, 'staffName', y.staff_name, 'collected', y.collected,
           'completedValue', y.completed_value, 'completedCount', y.completed_count, 'bookings', y.bookings)
           order by y.collected desc, y.completed_value desc), '[]'::jsonb)
    into v_staff
    from (
      select coalesce(pr.staff_id, ar.staff_id) as staff_id,
             coalesce((select full_name from public.staff where id = coalesce(pr.staff_id, ar.staff_id)), 'Chưa xếp thợ') as staff_name,
             coalesce(pr.collected, 0) as collected, coalesce(ar.completed_value, 0) as completed_value,
             coalesce(ar.completed_count, 0) as completed_count, coalesce(ar.bookings, 0) as bookings
        from (select coalesce(staff_id, '') as k, max(staff_id) as staff_id, sum(amount)::int as collected
                from _rr_pay where refund_status = 'none' group by 1) pr
        full join (
          select coalesce(staff_id, '') as k, max(staff_id) as staff_id,
                 sum(total_price) filter (where status = 'completed')::int as completed_value,
                 (count(*) filter (where status = 'completed'))::int as completed_count,
                 (count(*) filter (where status <> 'cancelled'))::int as bookings
            from _rr_apt group by 1
        ) ar on ar.k = pr.k
    ) y;

  -- Theo dịch vụ (lịch hoàn thành): dùng giá trong ảnh chụp lúc đặt, thiếu thì lấy giá hiện tại của dịch vụ
  select coalesce(jsonb_agg(jsonb_build_object('name', z.name, 'count', z.cnt, 'value', z.total) order by z.total desc, z.cnt desc), '[]'::jsonb)
    into v_services
    from (
      select name, count(*)::int as cnt, sum(price)::int as total
        from (
          select coalesce(e ->> 'name', e ->> 'serviceName', 'Dịch vụ') as name, coalesce((e ->> 'price')::int, 0) as price
            from _rr_apt a, jsonb_array_elements(case when jsonb_typeof(a.services_snapshot) = 'array' then a.services_snapshot else '[]'::jsonb end) e
           where a.status = 'completed'
          union all
          select s.name, s.price
            from _rr_apt a join public.services s on s.id = any (a.service_ids)
           where a.status = 'completed'
             and (case when jsonb_typeof(a.services_snapshot) = 'array' then jsonb_array_length(a.services_snapshot) else 0 end) = 0
        ) u
       group by name
       order by sum(price) desc, count(*) desc
       limit 50
    ) z;

  -- Chi tiết từng khoản thu (mới nhất trước)
  select count(*) into v_ndet from _rr_pay;
  select coalesce(jsonb_agg(d.item order by d.paid_at desc), '[]'::jsonb)
    into v_details
    from (
      select r.paid_at,
             jsonb_build_object(
               'paidAt', r.paid_at, 'paidDay', to_char(r.paid_day, 'YYYY-MM-DD'),
               'bookingCode', a.booking_code, 'customerName', a.customer_name, 'phone', a.phone,
               'services', coalesce(
                  (select string_agg(coalesce(e ->> 'name', e ->> 'serviceName'), ', ')
                     from jsonb_array_elements(case when jsonb_typeof(a.services_snapshot) = 'array' then a.services_snapshot else '[]'::jsonb end) e),
                  (select string_agg(s.name, ', ') from public.services s where s.id = any (a.service_ids)), ''),
               'staffName', (select full_name from public.staff where id = a.staff_id),
               'appointmentDate', to_char(a.appointment_date, 'YYYY-MM-DD'), 'status', a.status,
               'totalPrice', a.total_price, 'amount', r.amount, 'method', r.method, 'refundStatus', r.refund_status) as item
        from _rr_pay r
        join public.appointments a on a.id = r.appointment_id
       order by r.paid_at desc
       limit c_limit
    ) d;

  return jsonb_build_object('from', p_from, 'to', p_to, 'group', v_group, 'summary', v_sum, 'rows', v_rows,
                            'byStaff', v_staff, 'byService', v_services, 'details', v_details, 'truncated', v_ndet > c_limit);
end $$;

revoke all on function public.revenue_report(date, date, text) from public, anon;
grant execute on function public.revenue_report(date, date, text) to authenticated;
