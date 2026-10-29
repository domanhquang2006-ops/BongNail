-- ============================================================================
-- BONG BEAUTY — NHÂN VIÊN TỰ THIẾT LẬP HỒ SƠ
-- Chạy SAU 20261030000001_vouchers.sql. Chạy lại không lỗi (idempotent). Migration TIẾN (forward-only).
--
-- Luồng nghiệp vụ:
--   * Admin đổi vai trò một tài khoản sang 'staff' KHÔNG cần chọn hồ sơ thợ: hệ thống tự tạo hồ sơ thợ trống,
--     trạng thái 'inactive' (khách chưa thấy, server cũng không cho đặt thợ không active — xem _create_booking_core)
--     và gắn vào tài khoản. Vẫn có thể gắn vào một hồ sơ thợ có sẵn (truyền p_staff_id).
--   * Thợ đăng nhập cổng /staff/ và tự đặt tên hiển thị + chọn các dịch vụ mình làm (staff_update_my_profile).
--     Thợ KHÔNG đổi được giá/danh mục (bảng services/categories chỉ admin ghi), KHÔNG tự bật hoạt động,
--     KHÔNG đổi giờ làm / ngày nghỉ — các việc đó vẫn do admin ở trang Nhân viên.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. admin_set_role: cấp quyền 'staff' không cần hồ sơ thợ => tự tạo hồ sơ ẩn
-- ----------------------------------------------------------------------------
create or replace function public.admin_set_role(p_email text, p_role text, p_staff_id text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_prof    public.user_profiles;
  v_staff   text;
  v_created boolean := false;
begin
  if not public.is_admin() then
    raise exception 'Không có quyền.' using errcode = '42501';
  end if;
  if p_role not in ('admin', 'staff', 'customer') then
    raise exception 'Vai trò không hợp lệ.' using errcode = 'P0001', detail = 'INVALID_ROLE';
  end if;
  select * into v_prof from public.user_profiles where lower(email) = lower(trim(coalesce(p_email, '')));
  if not found then
    raise exception 'Chưa có tài khoản với email này. Người đó cần đăng ký trước.' using errcode = 'P0001', detail = 'NOT_FOUND';
  end if;
  if v_prof.user_id = auth.uid() then
    raise exception 'Không thể tự đổi vai trò của chính mình.' using errcode = 'P0001', detail = 'SELF_CHANGE';
  end if;

  if p_role = 'staff' then
    v_staff := nullif(trim(coalesce(p_staff_id, '')), '');
    if v_staff is null and v_prof.role = 'staff' then
      v_staff := v_prof.staff_id;  -- đã là thợ: giữ hồ sơ hiện tại, không tạo hồ sơ trùng
    end if;

    if v_staff is not null then
      if not exists (select 1 from public.staff where id = v_staff and not is_deleted) then
        raise exception 'Vui lòng chọn hồ sơ thợ hợp lệ.' using errcode = 'P0001', detail = 'STAFF_NOT_FOUND';
      end if;
    else
      -- Tự tạo hồ sơ thợ trống, ẩn với khách cho tới khi admin bật hoạt động
      v_staff := 'stf_' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 12);
      insert into public.staff (id, full_name, status)
      values (
        v_staff,
        left(coalesce(nullif(trim(v_prof.full_name), ''), nullif(split_part(v_prof.email, '@', 1), ''), 'Nhân viên mới'), 100),
        'inactive'
      );
      insert into public.staff_contacts (staff_id, phone) values (v_staff, coalesce(v_prof.phone, ''));
      v_created := true;
    end if;

    begin
      update public.user_profiles set role = 'staff', staff_id = v_staff where user_id = v_prof.user_id;
    exception when unique_violation then
      raise exception 'Hồ sơ thợ này đã gắn với một tài khoản khác.' using errcode = 'P0001', detail = 'STAFF_TAKEN';
    end;
  else
    update public.user_profiles set role = p_role, staff_id = null where user_id = v_prof.user_id;
  end if;

  select * into v_prof from public.user_profiles where user_id = v_prof.user_id;
  return jsonb_build_object('userId', v_prof.user_id, 'email', v_prof.email, 'role', v_prof.role,
                            'staffId', v_prof.staff_id, 'staffCreated', v_created);
end $$;

-- ----------------------------------------------------------------------------
-- 2. Thợ tự đặt tên hiển thị + chọn dịch vụ mình làm (chỉ hồ sơ của CHÍNH MÌNH)
-- ----------------------------------------------------------------------------
create or replace function public.staff_update_my_profile(p_full_name text, p_service_ids text[])
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_sid  text := public.my_staff_id();
  v_name text := trim(coalesce(p_full_name, ''));
  v_ids  text[];
  v_row  public.staff;
begin
  if not public.is_staff() or v_sid is null then
    raise exception 'Chỉ nhân viên mới dùng chức năng này.' using errcode = '42501';
  end if;
  if char_length(v_name) < 2 or char_length(v_name) > 100 then
    raise exception 'Vui lòng nhập tên hiển thị hợp lệ (2–100 ký tự).' using errcode = 'P0001', detail = 'INVALID_NAME';
  end if;

  select coalesce(array_agg(distinct x order by x), '{}') into v_ids from unnest(coalesce(p_service_ids, '{}')) as x;
  if cardinality(v_ids) > 100 then
    raise exception 'Chọn quá nhiều dịch vụ.' using errcode = 'P0001', detail = 'INVALID_SERVICES';
  end if;
  -- Chỉ được chọn dịch vụ đang hoạt động trong danh mục; thợ không tạo/sửa được dịch vụ hay giá
  if exists (
    select 1 from unnest(v_ids) as x
     where not exists (select 1 from public.services s where s.id = x and s.status = 'active' and not s.is_deleted)
  ) then
    raise exception 'Có dịch vụ không còn trong danh mục hoặc đang tạm ngưng.' using errcode = 'P0001', detail = 'SERVICE_NOT_FOUND';
  end if;

  update public.staff
     set full_name = v_name, assigned_service_ids = v_ids, updated_at = now()
   where id = v_sid and not is_deleted
   returning * into v_row;
  if not found then
    raise exception 'Không tìm thấy hồ sơ thợ.' using errcode = 'P0001', detail = 'NOT_FOUND';
  end if;
  update public.user_profiles set full_name = v_name where user_id = auth.uid();

  return jsonb_build_object('id', v_row.id, 'fullName', v_row.full_name,
                            'assignedServiceIds', to_jsonb(v_row.assigned_service_ids), 'status', v_row.status);
end $$;

-- ----------------------------------------------------------------------------
-- 3. Quyền thực thi (admin_set_role giữ nguyên quyền cũ nhờ create or replace)
-- ----------------------------------------------------------------------------
revoke all on function public.staff_update_my_profile(text, text[]) from public, anon;
grant execute on function public.staff_update_my_profile(text, text[]) to authenticated;
