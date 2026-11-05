-- ============================================================================
-- BONG BEAUTY — KHÓA MÃ HÓA ĐẦU CUỐI CỦA NGƯỜI DÙNG (nền tảng cho chat riêng tư, Phase 3)
-- Chạy SAU 20261105000001_post_interactions.sql. Chạy lại không lỗi (idempotent). Migration TIẾN (forward-only).
--
-- Thay đổi:
--   * user_keys: mỗi người dùng có tối đa MỘT cặp khóa: khóa CÔNG KHAI (ECDH P-256, 87 ký tự base64url) và khóa RIÊNG ĐÃ BỌC
--     bằng mật khẩu chat ở trình duyệt (PBKDF2 + AES-GCM). Máy chủ không bao giờ có mật khẩu chat hay khóa riêng ở dạng rõ.
--   * Bảng bật RLS và KHÔNG cấp quyền trực tiếp: chỉ đọc/ghi qua 3 hàm security definer bên dưới.
--   * publish_my_keys chỉ THÊM (không ghi đè): đổi khóa âm thầm sẽ làm hỏng chat cũ và là hướng tấn công thay khóa.
--     Đặt lại khóa (có cảnh báo mất lịch sử) thuộc phase sau.
--   * Máy chủ kiểm tra HÌNH DẠNG bản bọc (phiên bản, số vòng PBKDF2 trong khoảng cho phép, độ dài salt/iv/bản mã) nhưng không
--     thể và không cần biết nội dung.
-- Chưa có bảng tin nhắn ở migration này (Phase 4).
-- ============================================================================

create table if not exists public.user_keys (
  user_id         uuid primary key references auth.users (id) on delete cascade,
  public_key      text not null check (public_key ~ '^[A-Za-z0-9_-]{87}$'),
  wrapped_private jsonb not null,
  key_version     int not null default 1,
  created_at      timestamptz not null default now()
);

alter table public.user_keys enable row level security;
revoke all on public.user_keys from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Kiểm hình dạng bản bọc khóa riêng (không đọc được nội dung)
-- ---------------------------------------------------------------------------
create or replace function public._wrapped_key_valid(p jsonb)
returns boolean language sql immutable set search_path = public as $$
  select p is not null
    and jsonb_typeof(p) = 'object'
    and (select count(*) from jsonb_object_keys(p)) = 6
    and p ->> 'v' = '1'
    and p ->> 'kdf' = 'PBKDF2-SHA256'
    and jsonb_typeof(p -> 'iterations') = 'number'
    and (p ->> 'iterations') ~ '^[0-9]{6,7}$'
    and (p ->> 'iterations')::int between 300000 and 5000000
    and (p ->> 'salt') ~ '^[A-Za-z0-9_-]{22}$'      -- 16 byte
    and (p ->> 'iv')   ~ '^[A-Za-z0-9_-]{16}$'      -- 12 byte
    and (p ->> 'ct')   ~ '^[A-Za-z0-9_-]{23,255}$'  -- PKCS#8 + thẻ GCM (thực tế ~206); Postgres giới hạn lặp regex tối đa 255
$$;

-- ---------------------------------------------------------------------------
-- RPC
-- ---------------------------------------------------------------------------
-- Đăng ký khóa lần đầu của chính mình. Đã có khóa thì từ chối (KEYS_EXIST).
create or replace function public.publish_my_keys(p_public_key text, p_wrapped jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'Vui lòng đăng nhập.' using errcode = 'P0001', detail = 'AUTH_REQUIRED';
  end if;
  if p_public_key is null or p_public_key !~ '^[A-Za-z0-9_-]{87}$' or not public._wrapped_key_valid(p_wrapped) then
    raise exception 'Dữ liệu khóa không hợp lệ.' using errcode = 'P0001', detail = 'INVALID_KEYS';
  end if;
  insert into public.user_keys (user_id, public_key, wrapped_private) values (v_uid, p_public_key, p_wrapped)
  on conflict (user_id) do nothing;
  if not found then
    raise exception 'Bạn đã thiết lập khóa chat rồi.' using errcode = 'P0001', detail = 'KEYS_EXIST';
  end if;
  return jsonb_build_object('publicKey', p_public_key, 'keyVersion', 1);
end $$;

-- Khóa của chính mình (để mở khóa trên thiết bị mới). Chưa có thì trả null.
create or replace function public.get_my_keys()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_row public.user_keys;
begin
  if v_uid is null then
    raise exception 'Vui lòng đăng nhập.' using errcode = 'P0001', detail = 'AUTH_REQUIRED';
  end if;
  select * into v_row from public.user_keys where user_id = v_uid;
  if not found then
    return null;
  end if;
  return jsonb_build_object('publicKey', v_row.public_key, 'wrapped', v_row.wrapped_private, 'keyVersion', v_row.key_version);
end $$;

-- Khóa CÔNG KHAI của người khác (không phải bí mật). Chỉ người đã đăng nhập; chưa có thì trả null.
-- Phase 4 sẽ thu hẹp thêm: chỉ người có cuộc trò chuyện với nhau.
create or replace function public.get_public_key(p_user_id uuid)
returns text language plpgsql stable security definer set search_path = public as $$
begin
  if auth.uid() is null then
    raise exception 'Vui lòng đăng nhập.' using errcode = 'P0001', detail = 'AUTH_REQUIRED';
  end if;
  return (select public_key from public.user_keys where user_id = p_user_id);
end $$;

revoke all on function public._wrapped_key_valid(jsonb)   from public, anon, authenticated;
revoke all on function public.publish_my_keys(text, jsonb) from public, anon;
revoke all on function public.get_my_keys()               from public, anon;
revoke all on function public.get_public_key(uuid)        from public, anon;
grant execute on function public.publish_my_keys(text, jsonb) to authenticated;
grant execute on function public.get_my_keys()               to authenticated;
grant execute on function public.get_public_key(uuid)        to authenticated;
