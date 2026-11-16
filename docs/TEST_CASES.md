# DANH MỤC CA KIỂM THỬ (TEST CASES) — BONGBEAUTY

> Cập nhật 29/10/2026 (Pha 2–4 và Pha 3b: hồ sơ thợ tự thiết lập). Cột **Kết quả** chỉ ghi `PASSED` khi đã có bằng chứng chạy thật (test tự động hoặc thao tác thủ công trên trình duyệt trong đợt này).
> `CHƯA CHẠY` = cần người thật thực hiện (thiết bị di động thật, chuyển tiền thật, SePay thật, Supabase thật).
> Tài liệu liên quan: `software_architechure_design.md`, `SUPABASE_SETUP.md` (mục 9: checklist go-live), `REQUIREMENTS_CHECKLIST.md`.

## Cách chạy

```bash
pnpm test                                                # 158 test đơn vị (không cần backend)
# Tích hợp (cần backend): xem SUPABASE_SETUP.md mục 12 — customer.it.js (14), admin.it.js (12), staff.it.js (17), voucher.it.js (22)
# SQL (DB thử nghiệm, cần psql 13+): psql "$DATABASE_URL" -f tests/sql/staff_self_setup.test.sql -v admin_email=... -v grant_email=... -v link_email=... -v plain_email=...
```

Tích hợp Pha 2 chạy trên **stack Supabase thật ở máy local** (image Postgres của Supabase + GoTrue + PostgREST, đăng ký/đăng nhập thật qua GoTrue, đã chạy đủ 5 file migration).
SQL: các kịch bản đợt 27/10 (`tạo/chống trùng/RLS/admin`, `webhook SePay/hết hạn giữ chỗ/ghi nhận tại quầy`, `10 phiên đồng thời`) chạy trước khi có tài khoản/vai trò; phần tra cứu bằng mã + SĐT và đặt lịch không cần đăng nhập **không còn áp dụng** (thay bằng mục H và `customer.it`).

---

## A. Đặt lịch của khách

| ID | Kịch bản | Kết quả mong đợi | Phủ bởi | Kết quả |
|---|---|---|---|---|
| BK-01 | Chọn nhiều dịch vụ | Tổng giá/thời lượng đúng (server tính lại) | `booking-local` (đơn vị), `customer.it` | PASSED |
| BK-02 | Sinh slot theo giờ mở cửa, ca thợ, ngày nghỉ | Slot ngoài ca/ngày nghỉ bị khóa | `booking-local` | PASSED |
| BK-03 | Slot đã trôi qua trong hôm nay (giờ salon) | Không cho chọn | `booking-local` | PASSED |
| BK-04 | Hai khách đặt cùng thợ cùng giờ | Người sau bị từ chối | `booking-local`, `customer.it`, SQL | PASSED |
| BK-05 | Buffer dọn dẹp đối xứng | Lịch kết thúc đúng giờ bắt đầu lịch sau vẫn bị chặn; vừa đủ buffer thì cho | `booking-local`, SQL | PASSED |
| BK-06 | Thợ "bất kỳ" | Tự gán thợ còn trống; hết thợ → báo hết chỗ | `customer.it`, SQL | PASSED |
| BK-07 | 10 phiên đặt đồng thời cùng một slot | Đúng 1 thành công, 9 bị `SLOT_TAKEN`, DB đúng 1 dòng | SQL (10 tiến trình) | PASSED |
| BK-08 | SĐT sai định dạng / ngày quá khứ / ngoài giờ | Báo lỗi theo trường; server cũng từ chối | `booking-local`, `customer.it`, SQL | PASSED |
| BK-09 | SĐT gõ khác định dạng (`0911 222 333`, `+84911222333`) | Cùng một khách, không tạo bản ghi trùng | `booking-local`, `admin.it`, SQL | PASSED |
| BK-10 | Bấm "Xác nhận" hai lần liên tiếp | Chỉ tạo một lịch | UI (cờ `isSubmitting`), `idempotency` trong `customer.it` | PASSED |

## B. Xem và tự hủy lịch

Chế độ **Supabase**: "Lịch của tôi" theo tài khoản (không còn tra cứu bằng mã + SĐT). Chế độ **local/demo**: vẫn tra cứu bằng mã + SĐT.

| ID | Kịch bản | Kết quả mong đợi | Phủ bởi | Kết quả |
|---|---|---|---|---|
| LK-01 | Local: tra cứu đúng mã + SĐT (mã gõ thường, SĐT có khoảng trắng) | Hiện lịch hẹn | `booking-local`, trình duyệt (cổng demo) | PASSED |
| LK-02 | Local: sai SĐT hoặc sai mã | Không hiện gì (không lộ thông tin) | `booking-local` | PASSED |
| LK-03 | Supabase: "Lịch của tôi" liệt kê lịch của chính tài khoản, mã gõ thường vẫn xem được | Chỉ lịch của mình | `booking-remote`, `customer.it`, trình duyệt | PASSED |
| LK-04 | Hủy khi còn ≥ 2 giờ, có lý do | Hủy thành công, slot được nhả | `booking-local`, `booking-remote`, `customer.it`, trình duyệt | PASSED |
| LK-05 | Hủy khi còn < 2 giờ | Từ chối, hướng dẫn gọi hotline | `booking-local`, `booking-remote` (giả lập thông điệp server) | PASSED (phía server `cancel_my_booking` chưa có kịch bản SQL riêng) |
| LK-06 | Hủy không nhập lý do / hủy lần hai | Từ chối | `booking-local`, `booking-remote`, `customer.it`, trình duyệt | PASSED |
| LK-07 | Biết mã lịch của khách khác: xem / hủy | Không thấy, không hủy được; lịch người kia giữ nguyên | `customer.it`, trình duyệt (2 tài khoản) | PASSED |

## C. Bản nháp và rớt mạng

| ID | Kịch bản | Kết quả mong đợi | Phủ bởi | Kết quả |
|---|---|---|---|---|
| DR-01 | Chọn dịch vụ/giờ, nhập thông tin rồi tải lại trang | Khôi phục đúng, hiện thông báo "đã khôi phục" | `draft` (đơn vị), trình duyệt | PASSED |
| DR-02 | Bản nháp quá 24 giờ / JSON hỏng | Bị xóa, không lỗi | `draft` (đơn vị) | PASSED |
| DR-03 | Đặt xong | Bản nháp không còn giữ tên/SĐT lần trước | trình duyệt (sau khi sửa `resetBookingForm`) | PASSED |
| DR-04 | Tắt mạng rồi bấm đặt lịch | Banner mất mạng, dữ liệu giữ nguyên, nút bấm lại được | trình duyệt (tắt proxy) | PASSED |
| DR-05 | Có mạng lại, bấm đặt lịch | Tạo **đúng một** lịch (cùng khóa chống gửi trùng), xóa nháp | trình duyệt + truy vấn DB | PASSED |
| DR-06 | Gửi lại cùng `idempotencyKey` | Trả về lịch cũ, không tạo mới | `customer.it`, SQL | PASSED |

## D. Thanh toán SePay

| ID | Kịch bản | Kết quả mong đợi | Phủ bởi | Kết quả |
|---|---|---|---|---|
| PY-01 | Đặt lịch khi salon đã cấu hình ngân hàng | Có cọc theo `deposit_percent` (bộ test ghim 30%; mặc định thật 50%) làm tròn lên nghìn, hạn giữ chỗ, QR đúng số tiền/nội dung | `customer.it`, trình duyệt | PASSED |
| PY-02 | Webhook thiếu tiền | `underpaid`, lịch vẫn chờ | `customer.it`, SQL | PASSED |
| PY-03 | Webhook đủ cọc (mã viết thường, chèn "MBBank", dấu `-`) | `applied`, lịch → Đã xác nhận, màn hình khách tự cập nhật | `customer.it`, SQL, trình duyệt | PASSED |
| PY-04 | Webhook trùng `id` | `duplicate`, không cộng thêm | `customer.it`, SQL, Edge Function | PASSED |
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
| AD-08 | Chưa đăng nhập / tài khoản khách (không phải `admin`) | Không đọc/ghi được dữ liệu quản trị; `/admin` hiện "không có quyền" | `customer.it`, trình duyệt (GoTrue local) | PASSED |
| AD-09 | Màn hình đăng nhập admin bằng tài khoản admin thật, trang Nhân viên hiện SĐT (đọc từ `staff_contacts`) | Vào được bảng quản trị, SĐT hiển thị | trình duyệt (GoTrue local), `admin.it` | PASSED (cache nhạy cảm khi đăng xuất chưa thử lại) |
| AD-11 | Admin đổi mật khẩu / đổi email trong hộp thoại "Tài khoản" | Kiểm tra độ dài và khớp mật khẩu, gọi đúng API, dịch lỗi thân thiện; đổi email báo cần xác nhận qua thư | `account` (đơn vị, Supabase giả lập) | PASSED |
| AD-12 | Đổi mật khẩu/email với Supabase Auth thật và thư xác nhận thật | Đổi được, đăng nhập lại bằng thông tin mới | — | CHƯA CHẠY (cần mày thử) |
| AD-10 | Admin SPA chế độ local: bảng lịch hẹn, hộp chi tiết, khối thanh toán, console sạch | Hiển thị đúng, không lỗi console | trình duyệt | PASSED |

## F. Bảo mật

| ID | Kịch bản | Kết quả mong đợi | Phủ bởi | Kết quả |
|---|---|---|---|---|
| SC-01 | Khách đọc `appointments`/`customers`/`payments`/`payment_events` | Bị từ chối | `customer.it`, SQL | PASSED |
| SC-02 | Khách đọc cột SĐT nhân viên | Bị từ chối / không có trong dữ liệu tải về | `customer.it`, SQL, trình duyệt | PASSED |
| SC-03 | Khách sửa cấu hình salon / gọi `admin_mark_paid` / `process_sepay_payment` | Bị từ chối | `customer.it`, SQL | PASSED |
| SC-04 | Client gửi tiền/mã/trạng thái thanh toán | Bị loại ở tầng mapper | `draft-and-mapper` | PASSED |
| SC-05 | Chạy lại toàn bộ migration | Không lỗi (idempotent) | SQL | PASSED |
| SC-06 | Spam đặt lịch chiếm khung giờ | Một SĐT tối đa 3 lịch chờ cọc; một IP tối đa 20 lần/10 phút; SĐT/IP khác không bị ảnh hưởng | SQL | PASSED |

## H. Tài khoản & vai trò (Pha 2)

| ID | Kịch bản | Kết quả mong đợi | Phủ bởi | Kết quả |
|---|---|---|---|---|
| AC-01 | Chưa đăng nhập: xem dịch vụ/thợ/giờ trống | Xem được, không cần tài khoản | trình duyệt, `customer.it` (anon đọc `get_busy_slots`) | PASSED |
| AC-02 | Chưa đăng nhập bấm "Xác nhận đặt lịch" | Mở hộp thoại Đăng nhập/Tạo tài khoản; lựa chọn giữ nguyên, tải lại trang vẫn còn | trình duyệt (GoTrue local) | PASSED |
| AC-03 | Anon gọi thẳng RPC `create_booking` / `get_my_booking` | Bị từ chối ở DB (42501) | `customer.it` | PASSED |
| AC-04 | Đăng ký khách mới (tên, SĐT, email, mật khẩu ≥ 8) | Tạo tài khoản `customer`, tự đăng nhập, liên kết hồ sơ khách hàng | `customer-auth`, trình duyệt (GoTrue local, kiểm tra DB) | PASSED |
| AC-05 | Đăng ký: SĐT sai / email sai / mật khẩu ngắn / email đã có | Báo lỗi tiếng Việt, không tạo tài khoản | `customer-auth`, `account-ui` | PASSED |
| AC-06 | Đăng nhập sai mật khẩu / đúng mật khẩu | Thông báo thân thiện / vào được | `account-ui`, trình duyệt | PASSED |
| AC-07 | Đăng nhập xong | Form đặt lịch tự điền họ tên, SĐT, email; không ghi đè ô đang gõ | trình duyệt | PASSED |
| AC-08 | Đăng xuất | Xóa phiên, bản nháp và form (máy dùng chung) | `account-ui`, trình duyệt | PASSED |
| AC-09 | Sửa hồ sơ sang SĐT đã thuộc tài khoản khác | Từ chối "đã thuộc về tài khoản khác" | `account-ui`, trình duyệt, SQL (`40_accounts`, chạy ở Pha 1) | PASSED |
| AC-10 | Khách tự nâng quyền (`update user_profiles set role='admin'`) hoặc gửi `skipDeposit` | Không đổi được vai trò; vẫn bị bắt cọc | `customer.it` | PASSED |
| AC-11 | Khách đọc `staff_contacts`, `payments`, `payment_events`; chỉ thấy hồ sơ của mình | Không thấy dữ liệu của người khác | `customer.it` | PASSED |
| AC-12 | Admin thêm/sửa nhân viên kèm SĐT | SĐT ghi vào `staff_contacts`, **không** nằm trong bảng `staff`/`extra` | `staff-contacts` (đơn vị), `admin.it` | PASSED |
| AC-13 | Tài khoản nhân viên (`staff`) đặt lịch | Bị từ chối (FORBIDDEN) | `staff.it`, SQL (`40_accounts`, Pha 1) | PASSED |
| AC-14 | Đăng ký khi Supabase bật xác nhận email | Báo cần xác nhận, SĐT được lưu ở lần đăng nhập đầu | `customer-auth`, `account-ui` (giả lập) | PASSED (chưa thử với SMTP thật) |
| AC-15 | Trang demo (local): không có tài khoản | Không hiện nút đăng nhập; đặt lịch + tra cứu mã/SĐT như cũ | trình duyệt (cổng demo) | PASSED |
| AC-16 | Đăng ký/đăng nhập với Supabase **thật** (dự án đang dùng) | Đăng ký được, đúng vai trò | — | CHƯA CHẠY (chờ duyệt Pha 2 để áp file SQL và bật đăng ký) |

## I. Nhân viên (Pha 3)

Cổng thợ `/staff/` và việc admin cấp/thu hồi tài khoản. Bằng chứng: `staff.it` (9 test, chạy lại 2 lần đều xanh) trên stack Supabase local, và thao tác trên trình duyệt với GoTrue thật.

| ID | Kịch bản | Kết quả mong đợi | Phủ bởi | Kết quả |
|---|---|---|---|---|
| ST-01 | Admin nhập email thợ đã đăng ký → Cấp quyền nhân viên | Vai trò `staff` gắn hồ sơ thợ; bảng nhân viên hiện 🔑 email | `staff.it`, trình duyệt | PASSED |
| ST-02 | Cấp quyền cho email chưa đăng ký / hồ sơ thợ không tồn tại / hồ sơ đã gắn tài khoản khác | Từ chối với thông điệp rõ (`NOT_FOUND`, `STAFF_NOT_FOUND`, `STAFF_TAKEN`) | `staff.it`, `staff-account` (đơn vị), trình duyệt (email lạ) | PASSED |
| ST-03 | Thợ/khách tự gọi `admin_set_role`; admin tự đổi vai trò mình | Bị từ chối (`42501` / `SELF_CHANGE`) | `staff.it` | PASSED |
| ST-04 | Thợ đăng nhập `/staff/` | Chỉ thấy lịch được giao, chia Hôm nay / Sắp tới / Lịch sử | `staff-portal` (jsdom), `staff.it`, trình duyệt | PASSED |
| ST-05 | Thợ đọc toàn bộ `appointments` | Chỉ thấy `staff_id` của mình | `staff.it` | PASSED |
| ST-06 | Đón khách → Hoàn thành (bấm 2 lần xác nhận) | `confirmed → checked_in → completed`, DB cập nhật | `staff-portal`, `staff.it`, trình duyệt (kiểm tra DB) | PASSED |
| ST-07 | Thợ hủy lịch / nhảy cóc `confirmed → completed` / lùi trạng thái | Bị từ chối (`FORBIDDEN_STATUS`, chuyển trạng thái sai) | `staff.it` | PASSED |
| ST-08 | Thợ đổi lịch của thợ khác | `NOT_FOUND`, lịch giữ nguyên | `staff.it` | PASSED |
| ST-09 | Thợ đặt lịch, đọc `staff_contacts`, đổi cấu hình salon, tự nâng vai trò | Bị từ chối | `staff.it` | PASSED |
| ST-10 | Thu hồi quyền | Mất quyền ngay (không thấy lịch, RPC bị từ chối), nhãn 🔑 biến mất | `staff.it`, trình duyệt | PASSED |
| ST-11 | Khách / admin mở `/staff/` | Báo chưa có quyền nhân viên, có đường sang đặt lịch / quản trị | `staff-portal`, trình duyệt (admin) | PASSED |
| ST-12 | Tài khoản thợ vào `/admin` | Báo không có quyền, có nút "Vào cổng nhân viên" | trình duyệt | PASSED |
| ST-13 | Bấm "Khách đã đến" cho lịch của ngày mai | Nút bị khóa kèm lý do (chỉ ở giao diện, DB không ép theo ngày) | `staff-portal` | PASSED |
| ST-14 | Mất mạng khi đang xem | Giữ dữ liệu cũ, báo "Mất kết nối" | `staff-portal` (giả lập) | PASSED |
| ST-15 | Xóa hồ sơ thợ đang có tài khoản | Chặn, nhắc thu hồi trước | — | CHƯA CHẠY (logic đã viết, chưa có test) |
| ST-16 | Điện thoại thật: thợ đăng nhập `/staff/`, bấm gọi khách | Dùng được trên iOS/Android | — | CHƯA CHẠY (cần thiết bị thật) |
| ST-17 | Tài khoản thợ trên Supabase **thật** | Cấp quyền và dùng được | — | CHƯA CHẠY (chờ mày duyệt triển khai frontend) |

## I2. Hồ sơ thợ tự thiết lập (Pha 3b)

Bằng chứng: `staff.it` (khối Pha 3b, 8 ca, chạy lại 2 lần đều xanh trên stack Supabase local), `staff-profile` (15 test đơn vị, jsdom), kịch bản SQL `tests/sql/staff_self_setup.test.sql` (37 ca, đóng vai admin/thợ/khách/anon, kết thúc bằng `ROLLBACK`; chạy bằng `psql`, xem hướng dẫn ở đầu file), và thao tác trình duyệt (dev server cổng 5110 trỏ stack local, khung 375px và 1280px). Cần file SQL số 7 (`20261031000001_staff_self_setup.sql`).

| ID | Kịch bản | Kết quả mong đợi | Phủ bởi | Kết quả |
|---|---|---|---|---|
| ST-18 | Admin đổi vai trò sang Nhân viên, **không chọn hồ sơ** | Tự tạo hồ sơ thợ `stf_<12 hex>`, `inactive`, chưa dịch vụ, có `staff_contacts`; toast báo hồ sơ đang ẩn | `staff.it`, SQL local, trình duyệt | PASSED |
| ST-19 | Cấp lại vai trò cho tài khoản đã là thợ | Giữ hồ sơ cũ, không tạo hồ sơ trùng | `staff.it`, SQL local | PASSED |
| ST-20 | Gắn vào hồ sơ có sẵn; thu hồi | Gắn đúng hồ sơ (`staffCreated = false`); thu hồi về khách, hồ sơ thợ còn lại | `staff.it`, SQL local | PASSED |
| ST-21 | Tab Hồ sơ: thợ đặt tên, tick dịch vụ, Lưu | Tên cắt khoảng trắng, dịch vụ khử trùng lặp, vẫn `inactive`, giờ làm không đổi, tên tài khoản đồng bộ; tải lại trang vẫn giữ | `staff.it`, `staff-profile`, SQL local, trình duyệt | PASSED |
| ST-22 | Tên quá ngắn / dịch vụ không còn trong danh mục (kể cả tạm ngưng) / quá 100 dịch vụ | `INVALID_NAME` / `SERVICE_NOT_FOUND` / `INVALID_SERVICES`, không ghi dở | `staff.it` (2 ca đầu), `staff-profile`, SQL local | PASSED |
| ST-23 | Thợ sửa giá, trạng thái, giờ làm, ngày nghỉ, ghi thẳng bảng `staff`, thêm danh mục, tự nâng quyền | Bị chặn (0 dòng hoặc `42501`); dữ liệu không đổi | `staff.it`, SQL local | PASSED |
| ST-24 | Admin / khách / anon gọi `staff_update_my_profile` | `42501` | `staff.it` (admin), SQL local (khách, anon) | PASSED |
| ST-25 | Thợ mới còn ẩn: đặt lịch đúng thợ đó | `NO_STAFF`; admin bật hoạt động xong thì đặt được | `staff.it`, SQL local | PASSED |
| ST-26 | Giao diện: banner hồ sơ ẩn/đang hiển thị, nhóm theo danh mục, bỏ dịch vụ tạm ngưng, làm mới nền 20 giây không mất chữ đang gõ | Đúng như mô tả | `staff-profile` (jsdom), trình duyệt | PASSED |
| ST-27 | Thu hồi quyền thợ đã được bật hoạt động | Hồ sơ thợ còn lại; **trạng thái giữ nguyên** (chưa tự ẩn, admin tạm ngưng thủ công) | `staff.it` (chỉ kiểm hồ sơ còn lại) | PASSED (hành vi hiện tại; chưa có tự ẩn) |
| ST-28 | Luồng thợ mới trên Supabase **thật** | Như ST-18…ST-25 | — | CHƯA CHẠY (chờ áp file SQL số 7 lên Supabase thật) |
| ST-29 | Tab Hồ sơ trên điện thoại thật iOS/Android | Dùng được, không tràn ngang | — | CHƯA CHẠY (cần thiết bị thật; mới thử khung 375px) |

## J. Voucher (Pha 4)

Bằng chứng: `voucher.it` (22 test, chạy lại 2 lần đều xanh) trên stack Supabase local; `voucher` (đơn vị: công thức, form, dịch lỗi); trình duyệt với GoTrue thật.

| ID | Kịch bản | Kết quả mong đợi | Phủ bởi | Kết quả |
|---|---|---|---|---|
| VC-01 | Admin tạo voucher (mã chữ thường) | Mã chuẩn hóa chữ HOA, không trùng; DB từ chối giảm > 100%, hạn ngược, mã sai định dạng | `voucher.it`, `voucher` (form), trình duyệt | PASSED |
| VC-02 | Khách đọc/ghi bảng voucher; anon xem ví; khách tự tặng voucher | Bị từ chối | `voucher.it` | PASSED |
| VC-03 | Tặng một khách / tất cả khách; tặng lại | Mỗi khách một phiếu, tặng lại trả 0 | `voucher.it`, trình duyệt (10 khách) | PASSED |
| VC-04 | Đặt lịch với voucher % có trần (10%, trần 20.000, đơn 250.000) | Giảm 20.000, tổng 230.000, **cọc 69.000** tính trên giá sau giảm | `voucher.it`, trình duyệt (giảm 25.000, cọc 68.000, QR đúng) | PASSED |
| VC-05 | Giảm cố định / % không trần / giảm vượt giá trị đơn | 30.000 / 125.000 / giảm bằng giá trị đơn (tổng 0, không cọc, không hạn giữ chỗ) | `voucher.it`, `voucher` (công thức) | PASSED |
| VC-06 | Dùng lại phiếu đã dùng; mã không có trong ví | `VOUCHER_NOT_FOUND`, lịch không được tạo | `voucher.it` | PASSED |
| VC-07 | Voucher hết hạn / chưa đến ngày / tạm ngưng / đơn dưới mức tối thiểu / hết lượt | Từ chối đúng mã lỗi, **cả lịch được hoàn tác** | `voucher.it` | PASSED |
| VC-08 | Gửi lại cùng `idempotencyKey` | Trả đúng lịch cũ, không tiêu thêm phiếu | `voucher.it` | PASSED |
| VC-09 | Client gửi `discountAmount/totalPrice/subtotal`; `skipDeposit` | Bị bỏ qua, giá do server tính | `voucher.it` | PASSED |
| VC-10 | Admin đặt tại quầy kèm voucher | Không giảm, không tiêu phiếu | `voucher.it` | PASSED |
| VC-11 | Khách hủy lịch / hết hạn giữ chỗ khi chưa trả tiền | Phiếu về ví, lượt dùng giảm | `voucher.it` | PASSED |
| VC-12 | Đã nhận cọc rồi hủy | Phiếu **không** trả | `voucher.it` | PASSED |
| VC-13 | Tài khoản mới có hồ sơ khách lần đầu | Nhận voucher tự tặng đang hoạt động (không nhận voucher tạm ngưng), không nhận thêm khi sửa hồ sơ | `voucher.it` (đăng ký thật qua GoTrue) | PASSED |
| VC-14 | Xóa voucher đã tặng / chưa tặng | Chặn (phải Tắt) / xóa được | `voucher.it` | PASSED |
| VC-15 | Giao diện: ô chọn voucher, dòng giảm giá, màn xác nhận, ví "Voucher của tôi" | Hiển thị đúng giá sau giảm (desktop + thanh di động) | trình duyệt | PASSED |
| VC-16 | Trang admin Voucher: tạo (kiểm tra lỗi từng trường), tặng tất cả | Tạo được; tặng đúng số khách | trình duyệt (phát hiện lỗi mất thông báo kết quả ở "Tặng tất cả", đã sửa và thử lại: hiện "Đã tặng mới 0 phiếu." / "…đã có voucher này.") | PASSED |
| VC-17 | Sửa voucher, bật/tắt, xóa trên giao diện admin | Đúng như mô tả | — | CHƯA CHẠY trên giao diện |
| VC-18 | Voucher trên Supabase **thật** | Dùng được | — | CHƯA CHẠY (chưa áp file SQL số 6 lên Supabase thật) |

## K. Tài khoản admin & chuyển giao diện theo vai trò

| ID | Kịch bản | Kết quả mong đợi | Phủ bởi | Kết quả |
|---|---|---|---|---|
| RL-01 | Admin → Tài khoản: danh sách, tìm kiếm, tài khoản của mình bị khóa nút đổi | Hiển thị đúng 8/8 tài khoản; nút khóa ở dòng của mình | trình duyệt | PASSED |
| RL-02 | Đổi khách → nhân viên: giữ mặc định "Tạo hồ sơ thợ mới" / chọn một hồ sơ có sẵn | Mặc định: tự tạo hồ sơ ẩn + toast; chọn hồ sơ: gắn đúng hồ sơ; DB `staff` + `staff_id` đúng | trình duyệt, kiểm tra DB, `voucher` (service) | PASSED |
| RL-03 | Đổi sang admin / về khách; hồ sơ thợ đã có người dùng; tự đổi vai trò | Server chặn các ca sai (`STAFF_TAKEN`, `SELF_CHANGE`) | `staff.it`, `voucher` (service) | PASSED (giao diện chưa thử riêng từng ca) |
| RL-04 | Thợ đăng nhập ở trang đặt lịch | Tự chuyển sang `/staff/`, thấy lịch của mình | `account-ui`, trình duyệt | PASSED |
| RL-05 | Admin đăng nhập ở trang đặt lịch / ở cổng thợ | Tự chuyển sang `/admin` | `account-ui`, `staff-portal`, trình duyệt | PASSED |
| RL-06 | Khách đăng nhập ở trang đặt lịch | Ở lại trang đặt lịch | `account-ui`, trình duyệt | PASSED |
| RL-07 | Thợ / khách đăng nhập ở `/admin` | Chuyển sang `/staff/` / trang đặt lịch | trình duyệt (thợ → `/staff/` đã thử); khách chưa thử riêng; chưa có test tự động cho màn đăng nhập admin | PASSED (thợ), CHƯA CHẠY (khách) |

## G. Giao diện & thiết bị

| ID | Kịch bản | Kết quả mong đợi | Kết quả |
|---|---|---|---|
| UI-01 | Điện thoại thật iOS/Android: đặt lịch, quét QR bằng app ngân hàng | Dùng được, không tràn ngang | CHƯA CHẠY (cần thiết bị thật) |
| UI-02 | Chuyển VI/EN toàn bộ trang | Không còn chuỗi cứng sót | CHƯA CHẠY — nhiều chuỗi mới (đặt cọc, đăng nhập, cấu hình thanh toán) hiện là tiếng Việt cố định |
| UI-03 | Trang gốc `/` | Tự chuyển sang `/booking.html`; nút "Về trang chủ" trỏ landing riêng khi đã cấu hình, ẩn khi landing trùng chính site | `helpers` (đơn vị: `isSameSiteUrl`), trình duyệt | PASSED (chưa thử trên domain thật) |
| UI-04 | Dọn dữ liệu demo trước buổi trình diễn | Không còn lịch test | Chế độ chạy thật không có dữ liệu giả (seed chỉ gồm catalog); chế độ local dùng nút "Đặt lại dữ liệu mẫu" |
