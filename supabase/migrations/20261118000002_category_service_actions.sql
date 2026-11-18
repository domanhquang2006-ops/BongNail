-- ============================================================================
-- Admin tắt / bật lại / xóa MỘT danh mục kèm các dịch vụ được chọn, trong MỘT giao dịch
-- Chạy SAU 20261118000001_service_categories.sql. Chạy lại không lỗi (idempotent). Migration TIẾN (forward-only).
--
--   admin_category_action(p_category_id, p_action, p_service_ids):
--     * Chỉ admin (public.is_admin()). Chỉ nhận id dịch vụ THỰC SỰ thuộc danh mục (category_ids) và chưa xóa; id lạ bị bỏ qua.
--     * 'disable': danh mục -> inactive; dịch vụ được chọn (đang active) -> inactive. Dịch vụ không chọn giữ nguyên (vẫn giữ tag).
--     * 'enable' : danh mục -> active;   dịch vụ được chọn (đang inactive) -> active.
--     * 'delete' : dịch vụ được chọn: đã có lịch hẹn -> xóa mềm (is_deleted + inactive), chưa có -> xóa cứng.
--                  Dịch vụ không chọn: gỡ tag danh mục này khỏi category_ids (và xóa slug cũ ở cột category nếu trùng).
--                  Danh mục -> xóa mềm (is_deleted + inactive); slug được giải phóng vì chỉ mục slug chỉ tính danh mục chưa xóa.
--   Trả: { action, categoryId, changed, deletedSoft, deletedHard, kept }.
--   Không dọn id dịch vụ đã xóa cứng khỏi staff.assigned_service_ids (giống cách xóa dịch vụ hiện tại).
-- ============================================================================

create or replace function public.admin_category_action(p_category_id text, p_action text, p_service_ids text[] default '{}')
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_cat     public.categories;
  v_ids     text[];
  v_changed int := 0;
  v_soft    int := 0;
  v_hard    int := 0;
  v_kept    int := 0;
begin
  if not public.is_admin() then
    raise exception 'Không có quyền.' using errcode = '42501';
  end if;
  if p_action not in ('disable', 'enable', 'delete') then
    raise exception 'Hành động không hợp lệ.' using errcode = 'P0001', detail = 'INVALID_ACTION';
  end if;

  select * into v_cat from public.categories where id = p_category_id and not is_deleted for update;
  if not found then
    raise exception 'Không tìm thấy danh mục.' using errcode = 'P0001', detail = 'NOT_FOUND';
  end if;

  -- chỉ nhận dịch vụ thật sự thuộc danh mục này (bỏ qua id lạ)
  select coalesce(array_agg(s.id), '{}') into v_ids
    from public.services s
   where s.id = any (coalesce(p_service_ids, '{}'))
     and not s.is_deleted
     and p_category_id = any (s.category_ids);

  if p_action = 'disable' then
    update public.categories set status = 'inactive' where id = p_category_id;
    update public.services set status = 'inactive' where id = any (v_ids) and status = 'active';
    get diagnostics v_changed = row_count;
  elsif p_action = 'enable' then
    update public.categories set status = 'active' where id = p_category_id;
    update public.services set status = 'active' where id = any (v_ids) and status = 'inactive';
    get diagnostics v_changed = row_count;
  else
    update public.services s set is_deleted = true, status = 'inactive'
     where s.id = any (v_ids)
       and exists (select 1 from public.appointments a where s.id = any (a.service_ids));
    get diagnostics v_soft = row_count;

    delete from public.services s
     where s.id = any (v_ids)
       and not exists (select 1 from public.appointments a where s.id = any (a.service_ids));
    get diagnostics v_hard = row_count;

    update public.services
       set category_ids = array_remove(category_ids, p_category_id),
           category = case when category = v_cat.slug then '' else category end
     where p_category_id = any (category_ids) and not is_deleted;
    get diagnostics v_kept = row_count;

    update public.categories set is_deleted = true, status = 'inactive' where id = p_category_id;
  end if;

  return jsonb_build_object('action', p_action, 'categoryId', p_category_id,
    'changed', v_changed, 'deletedSoft', v_soft, 'deletedHard', v_hard, 'kept', v_kept);
end $$;

revoke all on function public.admin_category_action(text, text, text[]) from public, anon;
grant execute on function public.admin_category_action(text, text, text[]) to authenticated;
