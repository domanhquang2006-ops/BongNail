-- ============================================================================
-- Dịch vụ có thể thuộc NHIỀU danh mục (nhãn/tag) hoặc KHÔNG thuộc danh mục nào
-- Chạy SAU 20261116000005_revenue_report.sql. Chạy lại không lỗi (idempotent). Migration TIẾN (forward-only).
--
--   * services.category_ids (text[]): danh sách id danh mục của dịch vụ; rỗng = chưa phân loại.
--   * Chép dữ liệu cũ từ services.category_id sang category_ids (chỉ khi category_ids còn rỗng).
--   * services.category_id (cột cũ) không còn dùng: đặt về null để điều kiện danh mục trong create_booking lõi
--     (20261027000002_functions.sql: left join categories ... c.id is null or ...) không còn chặn dịch vụ.
--     Giá trị cũ vẫn còn nguyên trong category_ids. Cột sẽ được bỏ hẳn ở lần dọn dẹp sau.
--   * Không cần chính sách RLS mới: services đã có chính sách đọc công khai và ghi cho admin theo bảng.
-- ============================================================================

alter table public.services
  add column if not exists category_ids text[] not null default '{}';

update public.services
   set category_ids = array[category_id]
 where category_id is not null
   and category_ids = '{}';

create index if not exists services_category_ids_idx
  on public.services using gin (category_ids);

update public.services
   set category_id = null
 where category_id is not null;
