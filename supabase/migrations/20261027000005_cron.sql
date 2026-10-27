-- ============================================================================
-- BONG BEAUTY — LỊCH TỰ DỌN GIỮ CHỖ QUÁ HẠN (pg_cron)
-- Chạy SAU khi đã bật extension pg_cron: Dashboard > Database > Extensions > pg_cron > Enable.
-- Nếu bỏ qua file này vẫn an toàn: create_booking / lookup_booking / get_busy_slots đều tự
-- dọn hoặc bỏ qua các lịch quá hạn; cron chỉ giúp dữ liệu admin luôn "sạch" theo thời gian thực.
-- ============================================================================

create extension if not exists pg_cron;

do $$
begin
  if exists (select 1 from cron.job where jobname = 'expire-unpaid-bookings') then
    perform cron.unschedule('expire-unpaid-bookings');
  end if;
  perform cron.schedule('expire-unpaid-bookings', '* * * * *', 'select public.expire_unpaid_bookings()');
end $$;
