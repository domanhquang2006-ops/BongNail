# Workflow — Luồng nghiệp vụ theo từng chức năng

> Workflow (luồng công việc) mô tả: **ai** làm gì, **hệ thống** phản ứng ra sao, **dữ liệu** đổi thế nào.
> Nguồn đối chiếu: `supabase/migrations/*.sql`, `src/services/*`, `src/pages/*`, `src/staff/portal.js`.
> Ký hiệu: 👤 người dùng · 🖥️ giao diện (UI) · ⚙️ server/DB · 🔔 thông báo.

## Mục lục

1. [Đăng ký, đăng nhập, điều hướng theo vai trò](#1-đăng-ký-đăng-nhập-điều-hướng-theo-vai-trò)
2. [Đặt lịch của khách](#2-đặt-lịch-của-khách)
3. [Tính khung giờ trống](#3-tính-khung-giờ-trống-availability)
4. [Voucher](#4-voucher)
5. [Đặt cọc & thanh toán SePay](#5-đặt-cọc--thanh-toán-sepay)
6. [Khách xem & hủy lịch](#6-khách-xem--hủy-lịch)
7. [Vòng đời trạng thái lịch hẹn](#7-vòng-đời-trạng-thái-lịch-hẹn)
8. [Admin quản lý lịch hẹn](#8-admin-quản-lý-lịch-hẹn)
9. [Admin quản lý danh mục, dịch vụ, nhân viên, khách, cấu hình](#9-admin-quản-lý-danh-mục-dịch-vụ-nhân-viên-khách-cấu-hình)
10. [Cấp quyền thợ & thiết lập hồ sơ thợ](#10-cấp-quyền-thợ--thiết-lập-hồ-sơ-thợ)
11. [Cổng nhân viên: xử lý lịch được giao](#11-cổng-nhân-viên-xử-lý-lịch-được-giao)
12. [Hồ sơ công khai của thợ: bài đăng & theo dõi](#12-hồ-sơ-công-khai-của-thợ-bài-đăng--theo-dõi)
13. [Tương tác bài đăng: tim, bình luận, báo cáo](#13-tương-tác-bài-đăng-tim-bình-luận-báo-cáo)
14. [Thông báo trong app](#14-thông-báo-trong-app)
15. [Đồng bộ dữ liệu & chế độ demo](#15-đồng-bộ-dữ-liệu--chế-độ-demo)

---

## 1. Đăng ký, đăng nhập, điều hướng theo vai trò

**Mục tiêu:** mỗi người đăng nhập xong được đưa tới đúng giao diện của vai trò mình.

```mermaid
flowchart TD
    A([Khách mở trang]) --> B{Có tài khoản?}
    B -- Chưa --> C[Đăng ký: họ tên, SĐT, email, mật khẩu >= 8 ký tự]
    C --> D["Supabase Auth tạo auth.users"]
    D --> E["Trigger handle_new_user tạo user_profiles<br/>role = customer"]
    B -- Rồi --> F[Đăng nhập email + mật khẩu]
    E --> F
    F --> G["getMyProfile đọc user_profiles.role"]
    G --> H{role}
    H -- customer --> I["/booking.html, /me"]
    H -- staff --> J["/staff/"]
    H -- admin --> K["/admin/"]
```

| Bước | Chi tiết | Nơi cài đặt |
|---|---|---|
| Đăng ký | `signUpCustomer` gọi Auth; hồ sơ chờ (pending profile) đồng bộ lại sau khi có phiên | `src/lib/auth.js` |
| Tạo hồ sơ | Trigger `on_auth_user_created` → `handle_new_user()` | migration `20261029000001` |
| Điều hướng | `homePathForRole(role)` | `src/lib/auth.js` |
| Vai trò đọc từ DB mỗi truy vấn | Không nằm trong token ⇒ thu hồi quyền có hiệu lực ngay | `my_role()` |
| Đổi hồ sơ | `update_my_profile(tên, SĐT)`; mỗi SĐT chỉ thuộc một tài khoản (`PHONE_IN_USE`) | SQL |

---

## 2. Đặt lịch của khách

**Tác nhân:** khách (xem được khi chưa đăng nhập, **hoàn tất bắt buộc đăng nhập**).

```mermaid
sequenceDiagram
    autonumber
    actor C as Khách
    participant UI as booking.page.js
    participant LS as LocalStorage (bản nháp)
    participant RPC as create_booking (SQL)
    participant DB as PostgreSQL
    C->>UI: Chọn dịch vụ (1-10)
    UI->>LS: Lưu nháp (TTL 24 giờ)
    C->>UI: Chọn chuyên viên hoặc "bất kỳ"
    C->>UI: Chọn ngày (trong booking_horizon_days)
    UI->>UI: availabilityEngine.generateSlots (xem mục 3)
    C->>UI: Chọn giờ, nhập tên/SĐT/ghi chú, chọn voucher (tuỳ chọn)
    C->>UI: Bấm "Xác nhận đặt lịch"
    alt Chưa đăng nhập
        UI->>C: Mở hộp thoại Đăng nhập/Đăng ký (điền sẵn tên, SĐT từ hồ sơ)
    end
    UI->>RPC: payload + idempotencyKey (+JWT khách)
    RPC->>DB: Kiểm tra, tính lại giá, chọn thợ, INSERT
    DB-->>UI: Lịch pending + tiền cọc + hạn giữ chỗ
    UI-->>C: QR VietQR + đếm ngược (xem mục 5)
```

**Server làm gì trong `create_booking` → `_create_booking_core`** (không tin dữ liệu client):

| # | Kiểm tra / xử lý | Mã lỗi khi sai |
|---|---|---|
| 0 | Chưa đăng nhập; tài khoản `staff` không được đặt | `AUTH_REQUIRED`, `FORBIDDEN` |
| 1 | Cùng `idempotencyKey` ⇒ trả lại lịch cũ, không tạo thêm | — |
| 2 | Họ tên 2–100 ký tự; SĐT dạng `0xxxxxxxxx` (chấp nhận `+84`); email hợp lệ; ghi chú ≤ 500 | `INVALID_NAME/PHONE/EMAIL/NOTES` |
| 3 | Ngày hợp lệ, không quá `booking_horizon_days`, không ở quá khứ | `INVALID_DATE`, `DATE_TOO_FAR`, `PAST_TIME` |
| 4 | 1–10 dịch vụ, tất cả phải `active` và chưa xóa; **giá, thời lượng tính lại từ bảng `services`** | `INVALID_SERVICES`, `SERVICE_UNAVAILABLE` |
| 5 | Trong giờ mở cửa, đúng lưới slot (`slot_interval`) | `OUTSIDE_SALON_HOURS` |
| 6 | Chống spam: ≤ 3 lịch chờ cọc / SĐT; ≤ 20 lần đặt / IP / 10 phút | `TOO_MANY_HOLDS`, `RATE_LIMITED` |
| 7 | Tạo/tái dùng hồ sơ khách theo `phone_normalized` | — |
| 8 | Tính cọc = `ceil(total × deposit_percent / 100 / 1000) × 1000` (chỉ khi salon đã cấu hình tài khoản ngân hàng; khách chọn trả đủ thì cọc = tổng sau voucher); đặt hạn giữ chỗ `hold_minutes` | — |
| 9 | Duyệt từng thợ đủ điều kiện (đủ dịch vụ, không ngày nghỉ, trong ca, ngoài giờ nghỉ) rồi INSERT; **ràng buộc `EXCLUDE` là lớp chống trùng cuối** | `NO_STAFF`, `STAFF_UNAVAILABLE`, `SLOT_TAKEN` |
| 10 | Áp voucher trong **cùng transaction** (mục 4) | `VOUCHER_*` |
| 11 | Trigger sinh thông báo (mục 14) | — |

**Rớt mạng:** UI giữ nguyên dữ liệu và hiện banner; bấm lại sẽ gửi cùng `idempotencyKey` ⇒ không tạo lịch thứ hai.

---

## 3. Tính khung giờ trống (Availability)

Chạy ở client (`availability.service.js`) để hiển thị; server kiểm tra lại cùng quy tắc nên không có slot "ma".

```mermaid
flowchart TD
    A[Đầu vào: ngày, tổng thời lượng, thợ hoặc any, danh sách dịch vụ] --> B[Lọc thợ active có đủ dịch vụ]
    B --> C{Ngày nằm trong days_off?}
    C -- Có --> X[Loại thợ]
    C -- Không --> D[Sinh các slot từ open_time đến close_time theo slot_interval]
    D --> E{Slot trong ca làm và ngoài break_time?}
    E -- Không --> X2[Bỏ slot]
    E -- Có --> F{"Chồng lấn lịch đã có? newStart < existingEnd + buffer<br/>và newEnd > existingStart"}
    F -- Có --> X2
    F -- Không --> G[Slot trống]
    G --> H[Nếu là hôm nay: bỏ slot đã qua]
```

- Lịch **chiếm chỗ**: `pending`, `confirmed`, `checked_in` (lịch `pending` chưa cọc quá hạn không còn chiếm).
- Khách chỉ nhận **khung giờ bận ẩn danh** qua `get_busy_slots` (không có tên/SĐT).
- Trước khi gửi, `revalidateSlot` kiểm tra lại.

---

## 4. Voucher

```mermaid
flowchart LR
    subgraph Admin
      A1[Tạo voucher: mã, loại %/cố định, trần, đơn tối thiểu, hạn, tổng lượt]
      A2[Tặng cho 1 khách hoặc tất cả]
    end
    subgraph Tự động
      W[Khách mới lần đầu gắn hồ sơ: nhận voucher auto_grant]
    end
    A1 --> V[(vouchers)]
    A2 --> CV[(customer_vouchers: ví khách)]
    W --> CV
    CV --> P[Khách chọn 1 voucher khi đặt lịch]
    P --> R["_apply_voucher trong cùng transaction"]
    R --> T["total_price = giá sau giảm<br/>tiền cọc tính lại trên giá sau giảm"]
    T --> Cancel{Lịch bị hủy mà paid_amount = 0?}
    Cancel -- Có --> Back["Trigger trả phiếu: status = available, used_count giảm"]
    Cancel -- Không, đã nhận cọc --> Keep[Giữ trạng thái đã dùng]
```

| Quy tắc | Chi tiết |
|---|---|
| Điều kiện dùng | Phiếu thuộc ví khách, voucher `active`, trong hạn (theo ngày salon), còn lượt, đủ `min_order` |
| Cách giảm | `percent`: làm tròn xuống, có trần `max_discount`; `fixed`: số tiền cố định; không vượt giá trị đơn |
| Voucher sai | Cả lịch bị rollback (mã lỗi `VOUCHER_NOT_FOUND`, `VOUCHER_EXPIRED`, `VOUCHER_EXHAUSTED`, `VOUCHER_MIN_ORDER`…) |
| Gửi lại cùng `idempotencyKey` | Không tiêu thêm phiếu |
| Admin đặt lịch tại quầy | Bỏ qua voucher |
| Hiển thị | `voucher.service.js` tính trước mức giảm bằng công thức trùng SQL; số tiền thật do server trả về |

---

## 5. Đặt cọc & thanh toán SePay

```mermaid
sequenceDiagram
    autonumber
    actor C as Khách
    participant UI as booking.page.js
    participant Bank as Ngân hàng / SePay
    participant WH as Edge Function sepay-webhook
    participant DB as PostgreSQL
    UI->>C: Hiện QR (qr.sepay.vn) đúng số cọc, nội dung = mã booking (BBxxxxxx) + đếm ngược
    C->>Bank: Chuyển khoản
    Bank->>WH: POST webhook (Authorization: Apikey ...)
    WH->>WH: So sánh API key (hằng thời gian)
    WH->>DB: rpc process_sepay_payment(payload) bằng service_role
    DB->>DB: Ghi payment_events (sepay_id UNIQUE) ⇒ trùng thì trả duplicate
    DB->>DB: Kiểm tra chuyển vào, đúng số tài khoản, quét tìm mã booking trong nội dung
    DB->>DB: _apply_payment: ghi payments, cộng paid_amount
    DB-->>WH: result applied / underpaid / overpaid / late_payment / unmatched ...
    WH-->>Bank: 200 {"success": true}
    UI->>DB: get_my_booking mỗi 4 giây
    DB-->>UI: status = confirmed
    UI-->>C: "Đã nhận tiền cọc"
```

**Kết quả của `process_sepay_payment`:**

| `result` | Khi nào | Hệ quả |
|---|---|---|
| `duplicate` | `sepay_id` đã xử lý | Không làm gì (SePay retry an toàn) |
| `invalid` | Thiếu/sai `id`, `transferAmount` | Ghi log, không xử lý |
| `ignored` | Không phải tiền vào hoặc số tiền ≤ 0 | Bỏ qua |
| `wrong_account` | Sai số tài khoản nhận | Bỏ qua, gắn nhãn |
| `unmatched` | Không tìm thấy mã booking | Admin xem `payment_events` xử lý tay |
| `applied` | Đủ cọc | `status = confirmed`; nếu đủ tổng tiền ⇒ `payment_status = paid`, xóa hạn giữ chỗ |
| `underpaid` | Thiếu cọc | Cộng tiền nhưng chưa xác nhận lịch |
| `overpaid` | Vượt tổng tiền | Ghi nhận, admin xử lý |
| `late_payment` | Lịch đã `cancelled` | **Không hồi sinh lịch**; `refund_status = required` |

**Hết hạn giữ chỗ:** `expire_unpaid_bookings()` hủy lịch `pending` + `unpaid` quá `payment_expires_at`. Chạy từ cron mỗi phút (nếu bật `pg_cron`), và được gọi trong `create_booking`, `get_my_booking`, đồng bộ của app (mỗi 60 giây). Theo migration `20261102000001`, lịch đã nhận **một phần** tiền cọc mà quá hạn cũng bị hủy, nhả slot và gắn `refund_status = required` để admin hoàn tiền.

**Thu tiền tại quầy:** admin gọi `admin_mark_paid` (phương thức `cash`/`manual`) — dùng chung `_apply_payment`.

---

## 6. Khách xem & hủy lịch

> **Đã đổi (migration `20261116000003_support_inbox.sql`):** khách không còn tự hủy hoặc dời lịch. Khách bấm "Liên hệ admin" (`support_send`), admin trả lời trong Hộp thư và hủy lịch ở trang Lịch hẹn; lịch đã nhận tiền bị hủy được gắn `refund_status = required` để hoàn tiền thủ công. Sơ đồ dưới đây là luồng tự hủy cũ, giữ để tham khảo.

```mermaid
flowchart TD
    A[Khách vào /me hoặc mục Lịch của tôi] --> B[Đọc lịch của chính mình: RLS appointments_customer_read]
    B --> C[Chọn Hủy lịch, nhập lý do bắt buộc]
    C --> D["cancel_my_booking(code, reason)"]
    D --> E{Lịch thuộc khách này?}
    E -- Không --> N1[NOT_FOUND]
    E -- Có --> F{status là pending hoặc confirmed?}
    F -- Không --> N2[NOT_CANCELLABLE]
    F -- Có --> G{Còn >= cancel_cutoff_hours trước giờ hẹn?}
    G -- Không --> N3[TOO_LATE: gọi hotline]
    G -- Có --> H["status = cancelled, ghi lý do<br/>nếu đã có tiền ⇒ refund_status = required"]
    H --> I[Slot được nhả ngay; voucher chưa nhận cọc được trả]
```

Chế độ demo (LocalStorage) không có tài khoản: tra cứu bằng **khớp chính xác** mã booking + SĐT.

---

## 7. Vòng đời trạng thái lịch hẹn

```mermaid
stateDiagram-v2
    [*] --> pending: create_booking
    pending --> confirmed: đủ cọc (webhook) hoặc admin xác nhận
    pending --> cancelled: khách/admin hủy hoặc quá hạn cọc
    confirmed --> checked_in: thợ/admin bấm "Khách đã đến"
    confirmed --> cancelled
    checked_in --> completed: thợ/admin bấm "Hoàn thành"
    checked_in --> cancelled
    completed --> [*]
    cancelled --> [*]
```

- Trigger `appointments_before_write` chặn mọi chuyển trạng thái ngoài sơ đồ (`INVALID_TRANSITION`), kể cả khi cache client cũ.
- **Thanh toán** độc lập: `unpaid → partially_paid (đủ cọc) → paid (đủ tiền)`; `refunded` do admin đánh dấu. `refund_status`: `none | required | refunded`.

| Ai được chuyển | Sang trạng thái |
|---|---|
| Admin | Mọi bước hợp lệ theo sơ đồ |
| Thợ (qua `staff_set_appointment_status`) | Chỉ `checked_in`, `completed` và chỉ lịch được giao |
| Khách | Không đổi trạng thái lịch (đã thu hồi `cancel_my_booking`); gửi yêu cầu cho admin qua `support_send` |
| Hệ thống | `cancelled` khi quá hạn giữ chỗ; `confirmed` khi webhook đủ cọc |

---

## 8. Admin quản lý lịch hẹn

```mermaid
flowchart TD
    A["Trang /admin/appointments"] --> B[Tìm theo mã/tên/SĐT; lọc theo ngày, trạng thái, thợ]
    B --> C{Hành động}
    C --> D[Tạo lịch trực tiếp cho khách vãng lai/hotline]
    C --> E[Đổi ngày/giờ/thợ - Reschedule]
    C --> F[Đổi trạng thái theo sơ đồ mục 7]
    C --> G[Hủy lịch kèm lý do]
    C --> H[Ghi nhận thanh toán tiền mặt - admin_mark_paid]
    D --> D1["Chọn khách có sẵn hoặc nhập mới → lọc thợ đủ chuyên môn → sinh giờ trống → bookingService.createBooking (skipDeposit = true: không cọc, không giữ chỗ hết hạn)"]
```

Mọi thao tác ghi đi qua RLS (`is_admin()`), trigger kiểm quy trình trạng thái và ràng buộc chống trùng giờ giống luồng của khách.

---

## 9. Admin quản lý danh mục, dịch vụ, nhân viên, khách, cấu hình

| Trang | Việc làm | Quy tắc đáng chú ý |
|---|---|---|
| **Dashboard** | Thống kê theo kỳ: số lịch, doanh thu, top dịch vụ, lịch sắp tới | `statistics.service.js` |
| **Danh mục** (`categories`) | Thêm/sửa/ẩn/xóa mềm | `slug` duy nhất trong danh mục chưa xóa; dịch vụ thuộc danh mục ẩn không đặt được |
| **Dịch vụ** (`services`) | Giá, thời lượng, ảnh (bucket `media`, `services/...`), trạng thái | `price >= 0`, `duration > 0` |
| **Nhân viên** (`staff`) | Giờ làm, giờ nghỉ, ngày nghỉ, dịch vụ phụ trách, bật/tắt hoạt động; SĐT lưu bảng riêng `staff_contacts` | Khách không thấy SĐT thợ |
| **Khách hàng** (`customers`) | Danh bạ, lịch sử | `phone_normalized` UNIQUE (`+84…` = `0…`) |
| **Voucher** (`vouchers`) | Mục 4 | — |
| **Tài khoản** (`accounts`) | Đổi vai trò từng tài khoản (mục 10) | Không tự đổi vai trò của chính mình |
| **Cấu hình salon** | Tên, hotline, giờ mở/đóng, `slot_interval`, `buffer_time`, `deposit_percent`, `hold_minutes`, `cancel_cutoff_hours`, `booking_horizon_days`, tài khoản ngân hàng | Bảng `salon_settings` đúng 1 dòng; giờ đóng phải sau giờ mở |

Khi xóa, các trang Danh mục / Dịch vụ / Nhân viên / Khách hàng có nhánh **xóa mềm** (`isDeleted = true`, kết quả `softDeleted`) để giữ lịch sử khi bản ghi còn liên quan dữ liệu khác.

---

## 10. Cấp quyền thợ & thiết lập hồ sơ thợ

```mermaid
sequenceDiagram
    autonumber
    actor T as Thợ
    actor A as Admin
    participant RPC as SQL RPC
    participant DB as PostgreSQL
    T->>T: Tự đăng ký tài khoản (role = customer)
    A->>RPC: admin_set_role(email, 'staff') tại trang Tài khoản
    RPC->>DB: Tự tạo hồ sơ thợ ẩn (inactive, chưa có dịch vụ) rồi gắn user_profiles.staff_id
    T->>RPC: Đăng nhập /staff/ → tab Hồ sơ: staff_update_my_profile(tên, dịch vụ)
    RPC->>DB: Chỉ hồ sơ của chính mình; dịch vụ phải đang active
    A->>DB: Trang Nhân viên: đặt giờ làm và bật hoạt động
    Note over DB: Chỉ thợ active có đủ dịch vụ mới được xếp lịch ⇒ khách đặt được
```

- Thu hồi quyền (`role = customer`) có hiệu lực ngay, **không tự ẩn** hồ sơ thợ: admin tắt hoạt động tại trang Nhân viên nếu cần.
- Một hồ sơ thợ ↔ một tài khoản (`user_profiles.staff_id` UNIQUE, lỗi `STAFF_TAKEN`).
- Thợ **không** sửa được giá, giờ làm, ngày nghỉ, trạng thái.

---

## 11. Cổng nhân viên: xử lý lịch được giao

```mermaid
flowchart TD
    A[Thợ đăng nhập /staff/] --> B{role = staff?}
    B -- Không --> W[Thông báo sai vai trò, chuyển về trang phù hợp]
    B -- Có --> C[Tải lịch: RLS appointments_staff_read chỉ lịch có staff_id của mình]
    C --> D[Nhóm: hôm nay / sắp tới / gần đây - HISTORY_DAYS = 14]
    D --> E{Hành động kế tiếp - nextActionFor}
    E -- confirmed, đúng ngày --> F["Khách đã đến (bấm 2 lần xác nhận)"]
    E -- checked_in --> G[Hoàn thành]
    F --> H["staff_set_appointment_status(id, 'checked_in')"]
    G --> I["staff_set_appointment_status(id, 'completed')"]
    C --> J[Tự làm mới mỗi 20 giây]
```

Nút bị khóa ở UI (ví dụ lịch của ngày mai) chỉ chống bấm nhầm — **DB không ép ràng buộc theo ngày**; ràng buộc quyền thật nằm ở RPC (`staff_id = my_staff_id()`).

---

## 12. Hồ sơ công khai của thợ: bài đăng & theo dõi

```mermaid
flowchart TD
    subgraph Thợ
      T1[Tab Hồ sơ: ảnh đại diện + giới thiệu ≤ 300 ký tự] --> T2["Nén ảnh WebP ≤ 800px → upload bucket media: staff/ID/..."]
      T2 --> T3[staff_update_my_media]
      T4[Tab Bài đăng: chọn ảnh + chú thích ≤ 300] --> T5[staff_create_post - tối đa 60 bài]
      T5 --> T6[staff_delete_post - xóa mềm]
    end
    subgraph Khách
      K1["Trang /team: danh sách thợ + ảnh xem trước"] --> K2[Xem hồ sơ: giới thiệu, dịch vụ, lịch tuần, ảnh]
      K2 --> K3[follow_staff / unfollow_staff - cần đăng nhập]
      K3 --> K4["Trang /me tab Đang theo dõi"]
    end
    T5 --> K1
```

- Ảnh hiển thị công khai (bucket `media` đọc công khai); **ghi** chỉ admin hoặc đúng thư mục `staff/<staff_id>/` của thợ.
- Số bài và số người theo dõi lấy qua `staff_public_stats` (công khai).

---

## 13. Tương tác bài đăng: tim, bình luận, báo cáo

> Trạng thái: **đang phát triển** — `20261105000001_post_interactions.sql`, `interaction.service.js` chưa được commit.

```mermaid
flowchart TD
    A[Khách mở bài đăng của thợ] --> B["post_stats: số tim, số bình luận, likedByMe"]
    B --> C{Hành động - cần đăng nhập}
    C --> D["toggle_post_like: bật/tắt tim"]
    C --> E["add_post_comment: 1-500 ký tự"]
    C --> F["delete_post_comment: tác giả, chủ bài hoặc admin"]
    C --> G["report_comment: không báo cáo bình luận của chính mình"]
    E --> R{Chống spam}
    R -- "< 10 giây từ bình luận trước hoặc >= 30/giờ" --> X1[RATE_LIMITED]
    R -- "trùng nội dung trong 1 phút" --> X2[DUPLICATE]
    R -- OK --> OK[Lưu + gửi thông báo cho thợ]
    G --> N[Thông báo cho admin kiểm duyệt]
```

Bài chỉ hiển thị/tương tác được khi chưa xóa và thợ đang `active` (`_post_visible`). Danh sách bình luận phân trang (`list_post_comments`, tối đa 50/lần).

---

## 14. Thông báo trong app

```mermaid
flowchart LR
    E1[Lịch tạo/xác nhận/hủy] --> T[Trigger trg_notify_*]
    E2[Tiền về] --> T
    E3[Voucher được tặng] --> T
    E4[Thợ đăng bài, có người follow] --> T
    E5[Tim, bình luận, báo cáo] --> T
    T --> N[(notifications: mỗi dòng 1 người nhận)]
    N --> Bell["Chuông thông báo: poll 45 giây"]
    Bell --> M["mark_notifications_read"]
```

| Sự kiện | Người nhận |
|---|---|
| Đã giữ chỗ lịch | Khách; thợ được giao; admin |
| Lịch xác nhận | Khách; thợ |
| Khách hủy | Thợ; admin |
| Admin/hệ thống hủy | Khách; thợ |
| Nhận tiền | Khách; admin |
| Cần hoàn tiền | Admin |
| Voucher mới, bài mới của thợ đang theo dõi, người theo dõi mới | Khách / thợ tương ứng |

Người thực hiện hành động không tự nhận thông báo của chính mình. Bảng `notifications` chỉ đọc qua RLS (`user_id = auth.uid()`), ghi qua hàm server.

---

## 15. Đồng bộ dữ liệu & chế độ demo

```mermaid
flowchart TD
    subgraph "Chế độ supabase"
      R1[Tải trang] --> R2[Đọc cache LocalStorage - hiện ngay]
      R2 --> R3[sync.service.js tải dữ liệu mới]
      R3 --> R4{Dữ liệu đổi?}
      R4 -- Có --> R5[Ghi cache + phát sự kiện, UI render lại]
      R4 -- Không --> R6[Bỏ qua, không render thừa]
      R3 -.-> P[Poll: khách 20s, admin 10s; thêm khi tab hiện lại, có mạng lại]
    end
    subgraph "Chế độ local - demo"
      L1[Mọi dữ liệu trong LocalStorage] --> L2["Sự kiện storage đồng bộ giữa các tab"]
    end
```

- **Đọc** luôn đồng bộ từ cache; **ghi** luôn bất đồng bộ (ghi server trước, thành công mới cập nhật cache; thất bại trả lỗi thân thiện + cờ `isNetwork`).
- Đổi chế độ local ↔ supabase sẽ xóa cache nghiệp vụ cũ (không hiện nhầm dữ liệu demo).
- Admin đăng xuất ⇒ xóa cache nhạy cảm (khách, lịch hẹn).
- Ở chế độ thật, nút "Đặt lại dữ liệu mẫu" bị gỡ và bị chặn ở tầng store.
