-- ============================================================================
-- BONG BEAUTY — HẾT HẠN CẢ LỊCH MỚI CHUYỂN THIẾU CỌC
-- Chạy SAU 20261101000001_media_and_bio.sql. Chạy lại không lỗi (idempotent). Migration TIẾN (forward-only).
--
-- Vấn đề: expire_unpaid_bookings chỉ hủy lịch có paid_amount = 0. Khách chuyển THIẾU cọc thì
-- _apply_payment giữ pending/unpaid và giữ payment_expires_at, nhưng hàm hết hạn bỏ qua (paid_amount > 0)
-- nên lịch giữ khung giờ của thợ vô thời hạn.
--
-- Sửa: hết hạn thì hủy cả lịch đã nhận một phần tiền, nhả slot và gắn refund_status = 'required'
-- để admin hoàn tiền. Lịch đã đủ cọc (confirmed) không bị chạm tới vì điều kiện status = 'pending'.
-- Tiền về thêm sau khi lịch đã hủy vẫn đi qua nhánh late_payment của _apply_payment (gắn cờ hoàn tiền).
-- Giữ nguyên chữ ký hàm nên các quyền execute đã cấp vẫn còn.
-- ============================================================================

create or replace function public.expire_unpaid_bookings()
returns int language plpgsql security definer set search_path = public as $$
declare
  v_n int;
begin
  update public.appointments
     set status = 'cancelled',
         cancellation_reason = case when paid_amount > 0
           then '[Hệ thống] Quá hạn giữ chỗ, mới nhận một phần tiền cọc, cần hoàn tiền'
           else '[Hệ thống] Quá hạn thanh toán giữ chỗ' end,
         refund_status = case when paid_amount > 0 then 'required' else refund_status end
   where status = 'pending'
     and payment_status = 'unpaid'
     and payment_expires_at is not null
     and payment_expires_at < now()
     and not is_deleted;
  get diagnostics v_n = row_count;
  return v_n;
end $$;
