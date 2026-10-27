-- ============================================================================
-- BONG BEAUTY — ROW LEVEL SECURITY (RLS) & QUYỀN TRUY CẬP BẢNG
-- Chạy SAU 20261027000002_functions.sql.
--
-- Nguyên tắc:
--   * Khách (role anon): chỉ ĐỌC danh mục/dịch vụ/thợ/cấu hình công khai. Mọi thao tác với lịch hẹn
--     đi qua RPC (create_booking, lookup_booking, cancel_booking, get_busy_slots).
--   * Admin (role authenticated + có dòng trong admin_users): toàn quyền.
--   * Bảng customers / appointments / payments / payment_events: KHÔNG có quyền cho anon.
--   * Webhook SePay dùng service_role (bỏ qua RLS) thông qua process_sepay_payment().
-- QUAN TRỌNG: tắt "Allow new users to sign up" trong Supabase Auth để không ai tự đăng ký tài khoản.
-- ============================================================================

alter table public.salon_settings   enable row level security;
alter table public.categories       enable row level security;
alter table public.services         enable row level security;
alter table public.staff            enable row level security;
alter table public.customers        enable row level security;
alter table public.appointments     enable row level security;
alter table public.payments         enable row level security;
alter table public.payment_events   enable row level security;
alter table public.admin_users      enable row level security;
alter table public.lookup_attempts  enable row level security;
alter table public.booking_attempts enable row level security;

-- Thu hồi quyền mặc định rồi cấp lại đúng phần cần thiết
revoke all on all tables in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;

grant select on public.salon_settings, public.categories, public.services to anon;
-- Thợ: ẩn số điện thoại nhân viên khỏi khách
grant select (id, full_name, position, assigned_service_ids, working_hours, break_time, days_off,
              status, is_deleted, extra, created_at, updated_at)
  on public.staff to anon;

grant select, insert, update, delete on
  public.salon_settings, public.categories, public.services, public.staff,
  public.customers, public.appointments, public.payments, public.payment_events
  to authenticated;
grant select on public.admin_users to authenticated;

-- ---- Chính sách đọc công khai (khách) ----
drop policy if exists categories_public_read on public.categories;
create policy categories_public_read on public.categories
  for select to anon, authenticated using (not is_deleted);

drop policy if exists services_public_read on public.services;
create policy services_public_read on public.services
  for select to anon, authenticated using (not is_deleted);

drop policy if exists staff_public_read on public.staff;
create policy staff_public_read on public.staff
  for select to anon, authenticated using (not is_deleted);

drop policy if exists settings_public_read on public.salon_settings;
create policy settings_public_read on public.salon_settings
  for select to anon, authenticated using (true);

-- ---- Chính sách admin (toàn quyền) ----
do $$
declare
  t text;
begin
  foreach t in array array['salon_settings', 'categories', 'services', 'staff', 'customers',
                           'appointments', 'payments', 'payment_events'] loop
    execute format('drop policy if exists %I_admin_all on public.%I', t, t);
    execute format(
      'create policy %I_admin_all on public.%I for all to authenticated using (public.is_admin()) with check (public.is_admin())',
      t, t);
  end loop;
end $$;

drop policy if exists admin_users_self_read on public.admin_users;
create policy admin_users_self_read on public.admin_users
  for select to authenticated using (user_id = auth.uid());

-- lookup_attempts, booking_attempts: không có policy nào => chỉ hàm SECURITY DEFINER truy cập được
