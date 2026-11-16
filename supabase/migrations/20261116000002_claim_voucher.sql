-- ============================================================================
-- Khách tự nhập mã voucher để đưa vào ví (trước đây chỉ admin tặng được)
-- Chạy SAU 20261030000001_vouchers.sql. Chạy lại không lỗi (idempotent). Migration TIẾN (forward-only).
--
--   * claim_voucher(p_code): khách đã đăng nhập (có hồ sơ khách hàng) nhập mã; nếu voucher đang hoạt động, còn hạn và còn lượt
--     thì phiếu vào ví của khách (mỗi khách một phiếu cho mỗi voucher, giống _grant_voucher). Dùng phiếu vẫn phải qua create_booking.
--   * Mọi lỗi mã (không có, hết hạn, hết lượt, tạm ngưng) trả CÙNG một thông báo để không dò được mã nào tồn tại.
--   * Chống dò mã: nhập sai quá 8 lần trong 10 phút thì RATE_LIMITED. Bảng nhật ký chỉ lưu lần sai.
--     Mã sai KHÔNG ném lỗi mà trả { ok: false, error: "VOUCHER_INVALID" }: nếu ném lỗi thì cả giao dịch bị hủy và lần sai không được ghi lại.
-- Lưu ý: mọi voucher đang hoạt động đều nhận được bằng mã, kể cả voucher admin định tặng riêng; muốn tặng riêng thì đặt mã khó đoán.
-- ============================================================================

create table if not exists public.voucher_claim_failures (
  id         bigint generated always as identity primary key,
  user_id    uuid not null,
  created_at timestamptz not null default now()
);
create index if not exists voucher_claim_failures_user_idx on public.voucher_claim_failures (user_id, created_at desc);
alter table public.voucher_claim_failures enable row level security;
revoke all on public.voucher_claim_failures from public, anon, authenticated;

create or replace function public.claim_voucher(p_code text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_uid   uuid := auth.uid();
  v_cid   text := public.my_customer_id();
  v_code  text := upper(trim(coalesce(p_code, '')));
  v_v     public.vouchers;
  v_state text;
  v_new   int;
begin
  if v_uid is null then
    raise exception 'Vui lòng đăng nhập.' using errcode = 'P0001', detail = 'AUTH_REQUIRED';
  end if;
  if v_cid is null or public.my_role() <> 'customer' then
    raise exception 'Chỉ tài khoản khách hàng mới nhập được voucher.' using errcode = 'P0001', detail = 'FORBIDDEN';
  end if;
  if (select count(*) from public.voucher_claim_failures
       where user_id = v_uid and created_at > now() - interval '10 minutes') >= 8 then
    raise exception 'Bạn thử quá nhiều lần. Vui lòng đợi vài phút rồi thử lại.' using errcode = 'P0001', detail = 'RATE_LIMITED';
  end if;

  select * into v_v from public.vouchers where code = v_code;
  if found then
    v_state := public._voucher_state(v_v, 'available');
  end if;
  if not found or v_state <> 'usable' then
    insert into public.voucher_claim_failures (user_id) values (v_uid);
    return jsonb_build_object('ok', false, 'error', 'VOUCHER_INVALID', 'message', 'Mã voucher không hợp lệ hoặc đã hết hạn.');
  end if;

  v_new := public._grant_voucher(v_v.id, v_cid);
  return jsonb_build_object('ok', true, 'code', v_v.code, 'name', v_v.name, 'alreadyHad', v_new = 0);
end $$;

revoke all on function public.claim_voucher(text) from public, anon;
grant execute on function public.claim_voucher(text) to authenticated;
