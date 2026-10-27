-- ============================================================================
-- BONG BEAUTY — DỮ LIỆU KHỞI TẠO (catalog sạch, KHÔNG có khách/lịch hẹn giả)
-- Chạy SAU 20261027000003_rls.sql. An toàn chạy lại (on conflict do nothing).
-- Sau khi chạy: vào Admin > Cấu hình để nhập tài khoản ngân hàng nhận tiền
-- (chưa nhập thì hệ thống tạm tắt thanh toán online, khách đặt lịch bình thường, trả tại quầy).
-- ============================================================================

update public.salon_settings
   set name = 'BongBeauty Spa & Salon',
       hotline = '0988 123 456',
       address = 'Số 88 Phố Vọng, Hai Bà Trưng, Hà Nội'
 where id = 'salon_default' and hotline = '';

insert into public.categories (id, salon_id, name, slug, description, sort_order, status) values
  ('cat_001', 'salon_default', 'Gội đầu Dưỡng sinh',     'hair-spa', 'Massage bấm huyệt đầu, ngâm thảo dược và trị liệu vai gáy', 1, 'active'),
  ('cat_002', 'salon_default', 'Làm móng (Nail)',        'nail',     'Chăm sóc móng nghệ thuật, sơn gel Hàn Quốc và design đính đá', 2, 'active'),
  ('cat_003', 'salon_default', 'Chăm sóc da (Skincare)', 'skincare', 'Điện di tinh chất, làm sạch đa tầng và trẻ hóa làn da', 3, 'active')
on conflict (id) do nothing;

insert into public.services (id, salon_id, category_id, name, category, description, price, duration, image, status) values
  ('srv_001', 'salon_default', 'cat_001', 'Gội đầu dưỡng sinh thảo dược chuyên sâu', 'hair_spa',
   'Massage bấm huyệt đầu, cổ, vai gáy, ngâm tóc thảo dược thiên nhiên và sấy tạo kiểu', 250000, 60, 'assets/images/services/goi-dau-duong-sinh.jpg', 'active'),
  ('srv_002', 'salon_default', 'cat_002', 'Làm móng Gel Hàn Quốc cao cấp', 'nail',
   'Cắt da, tạo form móng chuẩn Hàn, sơn gel 3 lớp dưỡng móng bền đẹp', 320000, 75, 'assets/images/services/nail-gel.jpg', 'active'),
  ('srv_003', 'salon_default', 'cat_003', 'Chăm sóc da mặt căng bóng Bio-Light', 'skincare',
   'Làm sạch sâu đa tầng, điện di tinh chất collagen và chiếu ánh sáng sinh học', 450000, 90, 'assets/images/services/skincare-bio.jpg', 'active'),
  ('srv_004', 'salon_default', 'cat_001', 'Massage trị liệu cổ vai gáy tinh dầu quế', 'hair_spa',
   'Giải tỏa căng cứng cơ, bấm huyệt lưu thông khí huyết kết hợp chườm thảo dược', 280000, 45, 'assets/images/services/massage-co-vai-gay.jpg', 'active'),
  ('srv_005', 'salon_default', 'cat_002', 'Vẽ móng nghệ thuật Design Ombre', 'nail',
   'Phối màu Ombre tinh tế, đính đá phụ kiện phong cách tiểu thư sang trọng', 380000, 60, 'assets/images/services/nail-ombre.jpg', 'active'),
  ('srv_006', 'salon_default', 'cat_003', 'Thải độc da than hoạt tính Carbon', 'skincare',
   'Hút sạch bã nhờn, se khít lỗ chân lông và phục hồi hàng rào bảo vệ da', 390000, 60, 'assets/images/services/skincare-detox.jpg', 'active')
on conflict (id) do nothing;

insert into public.staff (id, full_name, phone, position, assigned_service_ids, working_hours, days_off, status) values
  ('stf_001', 'Nguyễn Thị Ánh', '0901234567', 'Chuyên viên Dưỡng sinh & Nail',
   array['srv_001', 'srv_002', 'srv_004', 'srv_005'], '{"start":"09:00","end":"18:00"}'::jsonb, array[1], 'active'),
  ('stf_002', 'Trần Thu Hà', '0912345678', 'Chuyên viên Da liễu & Skincare',
   array['srv_001', 'srv_003', 'srv_006'], '{"start":"10:00","end":"20:00"}'::jsonb, array[2], 'active'),
  ('stf_003', 'Lê Hoàng Yến', '0923456789', 'Chuyên viên Nail Master',
   array['srv_002', 'srv_004', 'srv_005'], '{"start":"09:00","end":"19:00"}'::jsonb, array[0], 'active')
on conflict (id) do nothing;
