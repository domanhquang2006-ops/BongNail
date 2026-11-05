-- ============================================================================
-- BONG BEAUTY — ĐẶT LẠI KHÓA MÃ HÓA ĐẦU CUỐI (khi khóa cũ không mở được nữa)
-- Chạy SAU 20261107000001_chat.sql. Chạy lại không lỗi (idempotent). Migration TIẾN (forward-only).
--
-- Bối cảnh: khóa riêng được bọc bằng MẬT KHẨU ĐĂNG NHẬP ở trình duyệt (xem src/services/e2ee.service.js). Nếu mật khẩu bị đặt lại
-- ngoài app (quản trị đặt lại, quên mật khẩu) thì bản bọc cũ không mở được; người dùng cần tạo khóa MỚI.
--
-- Thay đổi:
--   * reset_my_keys: người dùng đã đăng nhập ghi đè khóa CỦA CHÍNH MÌNH, key_version tăng 1. Tin nhắn cũ mã hóa bằng khóa cũ
--     sẽ không còn giải mã được (đúng cam kết E2EE: không ai, kể cả máy chủ, khôi phục được).
--   * publish_my_keys vẫn chỉ THÊM lần đầu (không đổi): đổi khóa phải là hành động có chủ đích qua hàm này.
-- ============================================================================

create or replace function public.reset_my_keys(p_public_key text, p_wrapped jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_uid     uuid := auth.uid();
  v_version int;
begin
  if v_uid is null then
    raise exception 'Vui lòng đăng nhập.' using errcode = 'P0001', detail = 'AUTH_REQUIRED';
  end if;
  if p_public_key is null or p_public_key !~ '^[A-Za-z0-9_-]{87}$' or not public._wrapped_key_valid(p_wrapped) then
    raise exception 'Dữ liệu khóa không hợp lệ.' using errcode = 'P0001', detail = 'INVALID_KEYS';
  end if;
  insert into public.user_keys (user_id, public_key, wrapped_private) values (v_uid, p_public_key, p_wrapped)
  on conflict (user_id) do update
    set public_key = excluded.public_key, wrapped_private = excluded.wrapped_private, key_version = public.user_keys.key_version + 1
  returning key_version into v_version;
  return jsonb_build_object('publicKey', p_public_key, 'keyVersion', v_version);
end $$;

revoke all on function public.reset_my_keys(text, jsonb) from public, anon;
grant execute on function public.reset_my_keys(text, jsonb) to authenticated;
