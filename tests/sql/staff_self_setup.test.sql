-- ============================================================================
-- BONG BEAUTY — TEST SQL: hồ sơ thợ tự tạo + thợ tự thiết lập (migration 20261031000001)
--
-- CHỈ chạy trên DB THỬ NGHIỆM (stack local hoặc project test), KHÔNG chạy trên project có khách thật.
-- Toàn bộ chạy trong MỘT transaction và kết thúc bằng ROLLBACK nên không để lại dữ liệu.
--
-- Yêu cầu: đã áp đủ 7 file migration; DB có seed (>= 3 dịch vụ đang hoạt động, >= 1 hồ sơ thợ đang hoạt động
-- chưa gắn tài khoản) và 4 tài khoản đã đăng ký:
--   admin_email  : vai trò 'admin'
--   grant_email  : vai trò 'customer' — sẽ được đổi thành thợ và TỰ TẠO hồ sơ ("thợ mới")
--   link_email   : vai trò 'customer' — dùng thử gắn hồ sơ có sẵn, thu hồi, và "tài khoản khác"
--   plain_email  : vai trò 'customer', đã có họ tên + SĐT hợp lệ (0xxxxxxxxx) — đóng vai khách
--
-- Cách chạy (psql, kết nối bằng quyền postgres/superuser):
--   psql "$DATABASE_URL" -f tests/sql/staff_self_setup.test.sql \
--        -v admin_email=admin@example.com -v grant_email=a@example.com \
--        -v link_email=b@example.com -v plain_email=c@example.com
--
-- Kết quả: mỗi ca in một dòng "NOTICE:  PASS | tên ca" hoặc "NOTICE:  FAIL | tên ca | chi tiết".
-- Mong đợi: 37 dòng PASS và không có FAIL (nếu DB không có hồ sơ thợ trống để gắn thì 2 ca T3/T8 báo SKIP).
-- ============================================================================
\set ON_ERROR_STOP off
\set VERBOSITY terse

\if :{?admin_email}
\else
  \echo 'Thiếu -v admin_email=... (xem hướng dẫn ở đầu file)'
  \quit
\endif
\if :{?grant_email}
\else
  \echo 'Thiếu -v grant_email=...'
  \quit
\endif
\if :{?link_email}
\else
  \echo 'Thiếu -v link_email=...'
  \quit
\endif
\if :{?plain_email}
\else
  \echo 'Thiếu -v plain_email=...'
  \quit
\endif

-- ---- Tra dữ liệu thử (trước transaction; chỉ đọc) ----
select user_id::text as admin_uid from public.user_profiles where lower(email) = lower(:'admin_email') and role = 'admin' \gset
select user_id::text as grant_uid from public.user_profiles where lower(email) = lower(:'grant_email') and role = 'customer' \gset
select user_id::text as plain_uid, phone as plain_phone, full_name as plain_name
  from public.user_profiles where lower(email) = lower(:'plain_email') and role = 'customer' and phone ~ '^0[0-9]{9}$' and full_name <> '' \gset
select (array_agg(id order by id))[1] as svc1, (array_agg(id order by id))[2] as svc2, (array_agg(id order by id))[3] as svc3
  from public.services where status = 'active' and not is_deleted \gset
select id as link_staff from public.staff s
 where not s.is_deleted and s.status = 'active' and not exists (select 1 from public.user_profiles p where p.staff_id = s.id)
 order by id limit 1 \gset

\if :{?admin_uid}
\else
  \echo 'Không tìm thấy admin_email với vai trò admin.'
  \quit
\endif
\if :{?grant_uid}
\else
  \echo 'Không tìm thấy grant_email với vai trò customer.'
  \quit
\endif
\if :{?plain_uid}
\else
  \echo 'Không tìm thấy plain_email (customer có họ tên và SĐT dạng 0xxxxxxxxx).'
  \quit
\endif
\if :{?svc3}
\else
  \echo 'DB cần ít nhất 3 dịch vụ đang hoạt động.'
  \quit
\endif

\o /dev/null
begin;

create function public.__t(name text, ok boolean, info text default '') returns void language plpgsql as $$
begin raise notice '% | % | %', case when ok then 'PASS' else 'FAIL' end, name, left(coalesce(info, ''), 220); end $$;

-- want: chi tiết lỗi (detail), sqlstate, hoặc '*' = bất kỳ lỗi nào
create function public.__expect(q text, want text, name text) returns void language plpgsql as $$
declare d text;
begin
  begin
    execute q;
    perform public.__t(name, false, 'không có lỗi nào được ném ra');
  exception when others then
    get stacked diagnostics d = pg_exception_detail;
    perform public.__t(name, want = '*' or coalesce(d, '') = want or sqlstate = want,
                       'sqlstate=' || sqlstate || ' detail=' || coalesce(d, '') || ' msg=' || sqlerrm);
  end;
end $$;

create function public.__as(uid text, r text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', uid, 'role', r)::text, true);
  perform set_config('request.jwt.claim.sub', coalesce(uid, ''), true);
  execute format('set local role %I', r);
end $$;
grant execute on function public.__t(text, boolean, text), public.__expect(text, text, text), public.__as(text, text) to public;

-- Truyền tham số cho các câu lệnh động (psql không thay biến bên trong chuỗi dollar-quote)
select set_config('t.admin_email', :'admin_email', true), set_config('t.grant_email', :'grant_email', true),
       set_config('t.link_email', :'link_email', true), set_config('t.plain_email', :'plain_email', true),
       set_config('t.plain_phone', :'plain_phone', true), set_config('t.plain_name', :'plain_name', true),
       set_config('t.svc1', :'svc1', true), set_config('t.svc2', :'svc2', true), set_config('t.svc3', :'svc3', true),
       set_config('t.date', to_char((now() at time zone 'Asia/Ho_Chi_Minh')::date + 30, 'YYYY-MM-DD'), true);

\if :{?link_staff}
select set_config('t.link_staff', :'link_staff', true);
\endif

-- Fixture (bằng quyền postgres, được ROLLBACK): dịch vụ thứ 3 tạm ngưng
update public.services set status = 'inactive' where id = :'svc3';

-- ============================ ADMIN ============================
select public.__as(:'admin_uid', 'authenticated');
do $$
declare r jsonb; sid text; n0 int;
begin
  select count(*) into n0 from public.staff;
  r := public.admin_set_role(current_setting('t.grant_email'), 'staff', null);
  sid := r->>'staffId';
  perform set_config('t.sid', sid, true);
  perform public.__t('T1 tự tạo hồ sơ: staffCreated = true', (r->>'staffCreated')::boolean, r::text);
  perform public.__t('T1 id dạng stf_<12 hex>', sid ~ '^stf_[0-9a-f]{12}$', sid);
  perform public.__t('T1 hồ sơ ẩn (inactive), chưa dịch vụ, giờ làm mặc định 09:00',
    exists (select 1 from public.staff where id = sid and status = 'inactive' and assigned_service_ids = '{}' and not is_deleted and working_hours->>'start' = '09:00'), '');
  perform public.__t('T1 tên lấy từ hồ sơ tài khoản',
    (select full_name from public.staff where id = sid) = coalesce(nullif((select full_name from public.user_profiles where lower(email) = lower(current_setting('t.grant_email'))), ''), split_part(current_setting('t.grant_email'), '@', 1)),
    (select full_name from public.staff where id = sid));
  perform public.__t('T1 có dòng staff_contacts', exists (select 1 from public.staff_contacts where staff_id = sid), '');
  perform public.__t('T1 tài khoản thành staff + gắn hồ sơ',
    exists (select 1 from public.user_profiles where lower(email) = lower(current_setting('t.grant_email')) and role = 'staff' and staff_id = sid), '');

  r := public.admin_set_role(current_setting('t.grant_email'), 'staff', null);
  perform public.__t('T2 gọi lại: giữ hồ sơ cũ, không tạo trùng',
    r->>'staffId' = sid and not (r->>'staffCreated')::boolean and (select count(*) from public.staff) = n0 + 1, r::text);
exception when others then
  perform public.__t('T1-2 (lỗi bất ngờ)', false, sqlerrm);
end $$;

\if :{?link_staff}
do $$
declare r jsonb;
begin
  r := public.admin_set_role(current_setting('t.link_email'), 'staff', current_setting('t.link_staff'));
  perform public.__t('T3 gắn hồ sơ có sẵn: staffCreated = false, đúng hồ sơ',
    r->>'staffId' = current_setting('t.link_staff') and not (r->>'staffCreated')::boolean, r::text);
  r := public.admin_set_role(current_setting('t.link_email'), 'customer', null);
  perform public.__t('T8 thu hồi: về customer, bỏ liên kết, hồ sơ thợ vẫn còn',
    r->>'role' = 'customer' and r->>'staffId' is null and exists (select 1 from public.staff where id = current_setting('t.link_staff')), r::text);
exception when others then
  perform public.__t('T3,T8 (lỗi bất ngờ)', false, sqlerrm);
end $$;
\else
  select public.__t('T3 gắn hồ sơ có sẵn (SKIP: DB không có hồ sơ thợ trống để gắn)', true, '');
  select public.__t('T8 thu hồi (SKIP: phụ thuộc T3)', true, '');
\endif

select public.__expect($q$select public.admin_set_role(current_setting('t.link_email'),'staff','stf_khong_co')$q$, 'STAFF_NOT_FOUND', 'T4 hồ sơ không tồn tại -> STAFF_NOT_FOUND');
select public.__expect($q$select public.admin_set_role(current_setting('t.link_email'),'staff',current_setting('t.sid'))$q$, 'STAFF_TAKEN', 'T5 hồ sơ đã gắn tài khoản khác -> STAFF_TAKEN');
select public.__expect($q$select public.admin_set_role(current_setting('t.admin_email'),'staff',null)$q$, 'SELF_CHANGE', 'T6 tự đổi vai trò -> SELF_CHANGE');
select public.__expect($q$select public.admin_set_role('khong-dang-ky@example.invalid','staff',null)$q$, 'NOT_FOUND', 'T7 email chưa đăng ký -> NOT_FOUND');

-- ============================ THỢ MỚI ============================
reset role;
select public.__as(:'grant_uid', 'authenticated');
select set_config('t.wh', (select working_hours::text from public.staff where id = current_setting('t.sid')), true);
do $$
declare r jsonb; sid text := current_setting('t.sid');
begin
  r := public.staff_update_my_profile('  Tho Test Moi  ', array[current_setting('t.svc2'), current_setting('t.svc1'), current_setting('t.svc2')]);
  perform public.__t('T10 thợ tự đặt tên (cắt khoảng trắng)', r->>'fullName' = 'Tho Test Moi', r::text);
  perform public.__t('T10 dịch vụ khử trùng lặp + đúng',
    (select assigned_service_ids from public.staff where id = sid) = array[current_setting('t.svc1'), current_setting('t.svc2')],
    (select assigned_service_ids::text from public.staff where id = sid));
  perform public.__t('T10 vẫn inactive, giờ làm không đổi',
    (select status from public.staff where id = sid) = 'inactive' and (select working_hours::text from public.staff where id = sid) = current_setting('t.wh'), '');
  perform public.__t('T10 đồng bộ user_profiles.full_name', (select full_name from public.user_profiles where user_id = auth.uid()) = 'Tho Test Moi', '');
  perform public.staff_update_my_profile('Tho Test Moi', null);
  perform public.__t('T11 mảng null -> bỏ hết dịch vụ', (select assigned_service_ids from public.staff where id = sid) = '{}', '');
  perform public.staff_update_my_profile('Tho Test Moi', array[current_setting('t.svc1'), current_setting('t.svc2')]);
exception when others then
  perform public.__t('T10-11 (lỗi bất ngờ)', false, sqlerrm);
end $$;

select public.__expect($q$select public.staff_update_my_profile('x', array[current_setting('t.svc1')])$q$, 'INVALID_NAME', 'T12 tên quá ngắn -> INVALID_NAME');
select public.__expect($q$select public.staff_update_my_profile(null, array[current_setting('t.svc1')])$q$, 'INVALID_NAME', 'T13 tên null -> INVALID_NAME');
select public.__expect($q$select public.staff_update_my_profile('Tên hợp lệ', array[current_setting('t.svc1'),'srv_khong_co_that'])$q$, 'SERVICE_NOT_FOUND', 'T14 dịch vụ không tồn tại -> SERVICE_NOT_FOUND');
select public.__expect($q$select public.staff_update_my_profile('Tên hợp lệ', array[current_setting('t.svc3')])$q$, 'SERVICE_NOT_FOUND', 'T15 dịch vụ tạm ngưng -> SERVICE_NOT_FOUND');
select public.__expect($q$select public.staff_update_my_profile('Tên hợp lệ', array(select 'srv_' || g from generate_series(1, 101) g))$q$, 'INVALID_SERVICES', 'T16 quá 100 dịch vụ -> INVALID_SERVICES');

do $$
declare n int; sid text := current_setting('t.sid');
begin
  update public.services set price = 1 where id = current_setting('t.svc1'); get diagnostics n = row_count;
  perform public.__t('T20 thợ không sửa được giá dịch vụ', n = 0, 'rows=' || n);
  update public.staff set status = 'active' where id = sid; get diagnostics n = row_count;
  perform public.__t('T21 thợ không tự bật hoạt động', n = 0, 'rows=' || n);
  update public.staff set working_hours = '{"start":"00:00","end":"23:00"}' where id = sid; get diagnostics n = row_count;
  perform public.__t('T22 thợ không đổi giờ làm', n = 0, 'rows=' || n);
  update public.staff set days_off = '{1,2}' where id = sid; get diagnostics n = row_count;
  perform public.__t('T23 thợ không đổi ngày nghỉ', n = 0, 'rows=' || n);
  update public.staff set assigned_service_ids = array[current_setting('t.svc3')] where id = sid; get diagnostics n = row_count;
  perform public.__t('T24 thợ không ghi thẳng bảng staff (phải qua RPC)', n = 0, 'rows=' || n);
end $$;
select public.__expect($q$insert into public.categories(id, salon_id, name, slug, description, sort_order, status) values ('cat_x','salon_default','X','x','',99,'active')$q$, '42501', 'T25 thợ không thêm danh mục');
select public.__expect($q$update public.user_profiles set role = 'admin' where user_id = auth.uid()$q$, '42501', 'T26 thợ không tự nâng quyền');
select public.__expect($q$select public.admin_set_role(current_setting('t.plain_email'),'staff',null)$q$, '42501', 'T27 thợ không gọi admin_set_role');

-- ============================ KHÁCH + ĐẶT LỊCH ============================
reset role;
select public.__as(:'plain_uid', 'authenticated');
select public.__expect($q$select public.staff_update_my_profile('Hacker', array[]::text[])$q$, '42501', 'T30 khách không gọi staff_update_my_profile');
select public.__expect($q$select public.admin_set_role(current_setting('t.link_email'),'staff',null)$q$, '42501', 'T31 khách không gọi admin_set_role');
select public.__expect(
  format($q$select public.create_booking(%L::jsonb)$q$, jsonb_build_object('serviceIds', jsonb_build_array(current_setting('t.svc1')), 'staffId', current_setting('t.sid'),
    'date', current_setting('t.date'), 'startTime', '10:00', 'customerName', current_setting('t.plain_name'), 'phone', current_setting('t.plain_phone'), 'email', '', 'notes', '')::text),
  '*', 'T40 thợ mới đang ẨN (inactive) không đặt được, dù đã có dịch vụ');

reset role;
select public.__as(:'admin_uid', 'authenticated');
update public.staff set status = 'active' where id = current_setting('t.sid');

reset role;
select public.__as(:'plain_uid', 'authenticated');
do $$
declare r jsonb;
begin
  r := public.create_booking(jsonb_build_object('serviceIds', jsonb_build_array(current_setting('t.svc1')), 'staffId', current_setting('t.sid'),
    'date', current_setting('t.date'), 'startTime', '10:00', 'customerName', current_setting('t.plain_name'), 'phone', current_setting('t.plain_phone'), 'email', '', 'notes', ''));
  perform public.__t('T41 sau khi admin BẬT hoạt động: đặt được đúng thợ mới', r->>'staffId' = current_setting('t.sid'), left(r::text, 120));
exception when others then
  perform public.__t('T41 sau khi admin BẬT hoạt động: đặt được đúng thợ mới', false, sqlerrm);
end $$;

-- ============================ ANON ============================
reset role;
select public.__as(null, 'anon');
select public.__expect($q$select public.staff_update_my_profile('Hacker', array[]::text[])$q$, '42501', 'T32 anon không gọi được staff_update_my_profile');
select public.__expect($q$select public.admin_set_role('x@example.invalid','staff',null)$q$, '42501', 'T33 anon không gọi được admin_set_role');

reset role;
rollback;
\o
