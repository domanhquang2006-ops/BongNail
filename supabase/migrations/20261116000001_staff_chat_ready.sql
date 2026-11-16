-- ============================================================================
-- Danh sách thợ ĐANG NHẬN TIN NHẮN (để trang công khai chỉ hiện nút "Nhắn tin" khi nhắn được)
-- Một thợ nhắn được khi có tài khoản vai trò 'staff' gắn với hồ sơ thợ đang hoạt động (cùng điều kiện với
-- start_conversation: NOT_AVAILABLE nếu không có). Chỉ trả mã thợ, không lộ email hay tài khoản.
-- Không đổi bảng; chạy lại không lỗi.
-- ============================================================================

create or replace function public.staff_chat_ready()
returns setof text language sql stable security definer set search_path = public as $$
  select p.staff_id
    from public.user_profiles p
    join public.staff s on s.id = p.staff_id
   where p.role = 'staff' and s.status = 'active' and not s.is_deleted
$$;

revoke all on function public.staff_chat_ready() from public;
grant execute on function public.staff_chat_ready() to anon, authenticated;
