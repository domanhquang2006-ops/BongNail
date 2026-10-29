# DANH MỤC CA KIỂM THỬ (TEST CASES) — BONGBEAUTY

> Cập nhật 27/10/2026. Cột **Kết quả** chỉ ghi `PASSED` khi đã có bằng chứng chạy thật (test tự động hoặc thao tác thủ công trên trình duyệt trong đợt này).
> `CHƯA CHẠY` = cần người thật thực hiện (thiết bị di động thật, chuyển tiền thật, SePay thật).
> Tài liệu liên quan: `ARCHITECTURE.md`, `SUPABASE_SETUP.md` (mục 9: checklist go-live), `REQUIREMENTS_CHECKLIST.md`.

## Cách chạy

```bash
pnpm test                                                # 45 test đơn vị (không cần backend)
# Tích hợp (cần backend): xem SUPABASE_SETUP.md mục 12 — public.it.js (10 test) và admin.it.js (12 test)
```

SQL: 3 kịch bản (`tạo/chống trùng/RLS/admin`, `webhook SePay/hết hạn giữ chỗ/ghi nhận tại quầy`, `10 phiên đồng thời`) chạy trên PostgreSQL 16 thật ở đợt này.

---

## A. Đặt lịch của khách

| ID | Kịch bản | Kết quả mong đợi | Phủ bởi | Kết quả |
|---|---|---|---|---|
| BK-01 | Chọn nhiều dịch vụ | Tổng giá/thời lượng đúng (server tính lại) | `booking-local` (đơn vị), `public.it` | PASSED |
| BK-02 | Sinh slot theo giờ mở cửa, ca thợ, ngày nghỉ | Slot ngoài ca/ngày nghỉ bị khóa | `booking-local` | PASSED |
| BK-03 | Slot đã trôi qua trong hôm nay (giờ salon) | Không cho chọn | `booking-local` | PASSED |
| BK-04 | Hai khách đặt cùng thợ cùng giờ | Người sau bị từ chối | `booking-local`, `public.it`, SQL | PASSED |
| BK-05 | Buffer dọn dẹp đối xứng | Lịch kết thúc đúng giờ bắt đầu lịch sau vẫn bị chặn; vừa đủ buffer thì cho | `booking-local`, SQL | PASSED |
| BK-06 | Thợ "bất kỳ" | Tự gán thợ còn trống; hết thợ → báo hết chỗ | `public.it`, SQL | PASSED |
| BK-07 | 10 phiên đặt đồng thời cùng một slot | Đúng 1 thành công, 9 bị `SLOT_TAKEN`, DB đúng 1 dòng | SQL (10 tiến trình) | PASSED |
| BK-08 | SĐT sai định dạng / ngày quá khứ / ngoài giờ | Báo lỗi theo trường; server cũng từ chối | `booking-local`, `public.it`, SQL | PASSED |
| BK-09 | SĐT gõ khác định dạng (`0911 222 333`, `+84911222333`) | Cùng một khách, không tạo bản ghi trùng | `booking-local`, `admin.it`, SQL | PASSED |
| BK-10 | Bấm "Xác nhận" hai lần liên tiếp | Chỉ tạo một lịch | UI (cờ `isSubmitting`), `idempotency` trong `public.it` | PASSED |

## B. Tra cứu và tự hủy

| ID | Kịch bản | Kết quả mong đợi | Phủ bởi | Kết quả |
|---|---|---|---|---|
| LK-01 | Tra cứu đúng mã + SĐT (mã gõ thường, SĐT có khoảng trắng) | Hiện lịch hẹn | `booking-local`, `public.it`, trình duyệt | PASSED |
| LK-02 | Sai SĐT hoặc sai mã | Không hiện gì (không lộ thông tin) | `booking-local`, `public.it`, SQL | PASSED |
| LK-03 | Dò mã nhiều lần | Bị chặn tạm thời (RATE_LIMITED) | `public.it`, SQL | PASSED |
| LK-04 | Hủy khi còn ≥ 2 giờ, có lý do | Hủy thành công, slot được nhả | `booking-local`, `public.it`, trình duyệt | PASSED |
| LK-05 | Hủy khi còn < 2 giờ | Từ chối, hướng dẫn gọi hotline | `booking-local`, SQL (`TOO_LATE`) | PASSED |
| LK-06 | Hủy không nhập lý do / hủy lần hai | Từ chối | `booking-local`, `public.it`, SQL | PASSED |

## C. Bản nháp và rớt mạng

| ID | Kịch bản | Kết quả mong đợi | Phủ bởi | Kết quả |
|---|---|---|---|---|
| DR-01 | Chọn dịch vụ/giờ, nhập thông tin rồi tải lại trang | Khôi phục đúng, hiện thông báo "đã khôi phục" | `draft` (đơn vị), trình duyệt | PASSED |
| DR-02 | Bản nháp quá 24 giờ / JSON hỏng | Bị xóa, không lỗi | `draft` (đơn vị) | PASSED |
| DR-03 | Đặt xong | Bản nháp không còn giữ tên/SĐT lần trước | trình duyệt (sau khi sửa `resetBookingForm`) | PASSED |
| DR-04 | Tắt mạng rồi bấm đặt lịch | Banner mất mạng, dữ liệu giữ nguyên, nút bấm lại được | trình duyệt (tắt proxy) | PASSED |
| DR-05 | Có mạng lại, bấm đặt lịch | Tạo **đúng một** lịch (cùng khóa chống gửi trùng), xóa nháp | trình duyệt + truy vấn DB | PASSED |
| DR-06 | Gửi lại cùng `idempotencyKey` | Trả về lịch cũ, không tạo mới | `public.it`, SQL | PASSED |

## D. Thanh toán SePay

| ID | Kịch bản | Kết quả mong đợi | Phủ bởi | Kết quả |
|---|---|---|---|---|
| PY-01 | Đặt lịch khi salon đã cấu hình ngân hàng | Có cọc 30% (làm tròn nghìn), hạn giữ chỗ, QR đúng số tiền/nội dung | `public.it`, trình duyệt | PASSED |
| PY-02 | Webhook thiếu tiền | `underpaid`, lịch vẫn chờ | `public.it`, SQL | PASSED |
| PY-03 | Webhook đủ cọc (mã viết thường, chèn "MBBank", dấu `-`) | `applied`, lịch → Đã xác nhận, màn hình khách tự cập nhật | `public.it`, SQL, trình duyệt | PASSED |
| PY-04 | Webhook trùng `id` | `duplicate`, không cộng thêm | `public.it`, SQL, Edge Function | PASSED |
| PY-05 | Tiền ra / sai tài khoản / không có mã / thiếu `id` | `ignored` / `wrong_account` / `unmatched` / `invalid` | SQL | PASSED |
| PY-06 | Hết hạn giữ chỗ | Lịch tự hủy, slot nhả; người khác đặt được ngay | SQL | PASSED |
| PY-07 | Tiền về sau khi lịch đã hủy | `late_payment`, gắn "cần hoàn tiền", không hồi sinh lịch | SQL | PASSED |
| PY-08 | Edge Function: sai/thiếu API key, sai phương thức, JSON hỏng | 401 / 401 / 405 / 400 | Deno + curl (Docker) | PASSED |
| PY-09 | Edge Function: payload hợp lệ | 200 `{"success":true}` và lịch được cập nhật | Deno + curl (Docker) | PASSED |
| PY-10 | **Chuyển khoản thật** một số tiền nhỏ qua SePay | Lịch tự xác nhận trong vài giây | — | CHƯA CHẠY (cần chủ salon) |
| PY-11 | Nút "Gửi thử" của SePay tới URL thật | Có dòng mới trong `payment_events` | — | CHƯA CHẠY (cần SePay + Supabase thật) |
| PY-12 | Admin ghi nhận thanh toán tại quầy | Cộng tiền, đủ cọc thì tự xác nhận | `admin.it`, trình duyệt (local) | PASSED |

## E. Quản trị (Admin)

| ID | Kịch bản | Kết quả mong đợi | Phủ bởi | Kết quả |
|---|---|---|---|---|
| AD-01 | CRUD danh mục/dịch vụ/thợ/khách | Lưu, sửa, xóa đúng; mảng kỹ năng/ngày nghỉ giữ nguyên kiểu | `admin.it` | PASSED |
| AD-02 | Trùng slug danh mục / trùng SĐT khách | DB từ chối, thông báo "trùng" | `admin.it` | PASSED |
| AD-03 | Chuyển trạng thái đúng quy trình | pending→confirmed→checked_in→completed | `booking-local`, `admin.it`, SQL | PASSED |
| AD-04 | Nhảy cóc trạng thái (cả khi cache lỗi thời) | Bị chặn (client + trigger DB) | `booking-local`, `admin.it`, SQL | PASSED |
| AD-05 | Đổi giờ đè lên lịch khác | Bị chặn (client, và DB `EXCLUDE` khi cache lỗi thời) | `booking-local`, `admin.it` | PASSED |
| AD-06 | Admin đặt tại quầy | Không bắt cọc, không hạn giữ chỗ | `admin.it` | PASSED |
| AD-07 | Cấu hình salon: giá trị vô lý (cọc 150%) | DB từ chối | `admin.it` | PASSED |
| AD-08 | Chưa đăng nhập / tài khoản không thuộc `admin_users` | Không đọc/ghi được dữ liệu | SQL (RLS), `public.it` | PASSED |
| AD-09 | Màn hình đăng nhập admin, đăng xuất xóa cache nhạy cảm | Đúng như mô tả | — | CHƯA CHẠY (cần Supabase Auth thật) |
| AD-11 | Admin đổi mật khẩu / đổi email trong hộp thoại "Tài khoản" | Kiểm tra độ dài và khớp mật khẩu, gọi đúng API, dịch lỗi thân thiện; đổi email báo cần xác nhận qua thư | `account` (đơn vị, Supabase giả lập) | PASSED |
| AD-12 | Đổi mật khẩu/email với Supabase Auth thật và thư xác nhận thật | Đổi được, đăng nhập lại bằng thông tin mới | — | CHƯA CHẠY (cần mày thử) |
| AD-10 | Admin SPA chế độ local: bảng lịch hẹn, hộp chi tiết, khối thanh toán, console sạch | Hiển thị đúng, không lỗi console | trình duyệt | PASSED |

## F. Bảo mật

| ID | Kịch bản | Kết quả mong đợi | Phủ bởi | Kết quả |
|---|---|---|---|---|
| SC-01 | Khách đọc `appointments`/`customers`/`payments`/`payment_events` | Bị từ chối | `public.it`, SQL | PASSED |
| SC-02 | Khách đọc cột SĐT nhân viên | Bị từ chối / không có trong dữ liệu tải về | `public.it`, SQL, trình duyệt | PASSED |
| SC-03 | Khách sửa cấu hình salon / gọi `admin_mark_paid` / `process_sepay_payment` | Bị từ chối | `public.it`, SQL | PASSED |
| SC-04 | Client gửi tiền/mã/trạng thái thanh toán | Bị loại ở tầng mapper | `draft-and-mapper` | PASSED |
| SC-05 | Chạy lại toàn bộ migration | Không lỗi (idempotent) | SQL | PASSED |
| SC-06 | Spam đặt lịch chiếm khung giờ | Một SĐT tối đa 3 lịch chờ cọc; một IP tối đa 20 lần/10 phút; SĐT/IP khác không bị ảnh hưởng | SQL | PASSED |

## G. Giao diện & thiết bị

| ID | Kịch bản | Kết quả mong đợi | Kết quả |
|---|---|---|---|
| UI-01 | Điện thoại thật iOS/Android: đặt lịch, quét QR bằng app ngân hàng | Dùng được, không tràn ngang | CHƯA CHẠY (cần thiết bị thật) |
| UI-02 | Chuyển VI/EN toàn bộ trang | Không còn chuỗi cứng sót | CHƯA CHẠY — nhiều chuỗi mới (đặt cọc, đăng nhập, cấu hình thanh toán) hiện là tiếng Việt cố định |
| UI-03 | Trang gốc `/` | Tự chuyển sang `/booking.html`; nút "Về trang chủ" trỏ landing riêng khi đã cấu hình, ẩn khi landing trùng chính site | `helpers` (đơn vị: `isSameSiteUrl`), trình duyệt | PASSED (chưa thử trên domain thật) |
| UI-04 | Dọn dữ liệu demo trước buổi trình diễn | Không còn lịch test | Chế độ chạy thật không có dữ liệu giả (seed chỉ gồm catalog); chế độ local dùng nút "Đặt lại dữ liệu mẫu" |
