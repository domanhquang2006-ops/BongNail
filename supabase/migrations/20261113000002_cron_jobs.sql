-- ============================================================================
-- Hẹn giờ chạy nền (pg_cron): hủy lịch giữ chỗ quá hạn và tạo nhắc lịch, mỗi phút một lần
-- Điều kiện: đã bật extension pg_cron (Dashboard > Database > Extensions > pg_cron > Enable).
--   * expire-unpaid-bookings: expire_unpaid_bookings() hủy lịch chờ cọc quá hạn giữ chỗ và nhả slot,
--     kể cả khi không ai mở app (trước đây chỉ chạy khi có người đặt/tra cứu/đồng bộ).
--   * emit-due-reminders: emit_due_reminders() tạo nhắc "hôm nay" và "còn 1 giờ" (idempotent, tự chặn gọi dồn 20 giây).
-- Chạy lại không lỗi: bỏ lịch cũ cùng tên rồi hẹn lại. Thay file 20261027000005_cron.sql (file cũ chưa từng áp lên live).
-- ============================================================================

create extension if not exists pg_cron;

do $$
declare
  r record;
begin
  for r in select jobid from cron.job where jobname in ('expire-unpaid-bookings', 'emit-due-reminders') loop
    perform cron.unschedule(r.jobid);
  end loop;
  perform cron.schedule('expire-unpaid-bookings', '* * * * *', 'select public.expire_unpaid_bookings()');
  perform cron.schedule('emit-due-reminders', '* * * * *', 'select public.emit_due_reminders()');
end $$;
