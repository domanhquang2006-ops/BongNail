# Database — Thiết kế cơ sở dữ liệu

> Hệ quản trị: **PostgreSQL** (Supabase). Nguồn sự thật (source of truth — nguồn đúng duy nhất): thư mục `supabase/migrations/` (13 file, chạy theo thứ tự tên).
> Chế độ demo (local) không dùng DB này mà dùng LocalStorage — xem [software_architechure_design.md](software_architechure_design.md).

## 1. Quy ước chung

| Quy ước | Nội dung |
|---|---|
| Đặt tên | Cột `snake_case` trong DB; JS dùng `camelCase`, ánh xạ (mapper) ở `src/repositories/remote.repository.js` |
| Khóa chính | Hầu hết là `text` có tiền tố (`apt_…`, `cus_…`, `stf_…`, `pst_…`, `cmt_…`); `payments.id` là `uuid`; `notifications.id`, `payment_events.id` là `bigserial` |
| Giờ hẹn | Lưu **giờ địa phương salon**: `appointment_date` (`date`) + `start_time`/`end_time` (`text` `HH:mm`), múi giờ cố định `Asia/Ho_Chi_Minh`. Không dùng `timestamptz` cho giờ hẹn để tránh lệch múi giờ |
| Xóa mềm | Cột `is_deleted boolean` (categories, services, staff, customers, appointments, staff_posts, post_comments) |
| Trường mở rộng | Cột `extra jsonb` giữ trường lạ chưa có cột riêng |
| Dấu thời gian | `created_at`, `updated_at` (trigger `set_updated_at`) |
| Lỗi nghiệp vụ | `raise exception … using errcode='P0001', detail='<MÃ_LỖI>'` (client đọc `details`) |
| Bảo mật | Mọi bảng bật RLS; hàm nhạy cảm `SECURITY DEFINER` + `set search_path` |

## 2. Sơ đồ quan hệ (ERD)

```mermaid
erDiagram
    auth_users ||--|| user_profiles : "1-1 (user_id)"
    user_profiles }o--o| staff : "staff_id UNIQUE"
    user_profiles }o--o| customers : "customer_id UNIQUE"
    categories ||--o{ services : "category_id"
    staff ||--o| staff_contacts : "SĐT riêng tư"
    customers ||--o{ appointments : "customer_id"
    staff ||--o{ appointments : "staff_id"
    appointments ||--o{ payments : "appointment_id"
    vouchers ||--o{ customer_vouchers : "voucher_id"
    customers ||--o{ customer_vouchers : "customer_id"
    customer_vouchers ||--o| appointments : "customer_voucher_id"
    staff ||--o{ staff_posts : "staff_id"
    auth_users ||--o{ staff_follows : "user_id"
    staff ||--o{ staff_follows : "staff_id"
    staff_posts ||--o{ post_likes : "post_id"
    staff_posts ||--o{ post_comments : "post_id"
    post_comments ||--o{ comment_reports : "comment_id"
    auth_users ||--o{ notifications : "user_id"
    payment_events }o..o| appointments : "matched_appointment_id (logic)"
```

## 3. Danh sách bảng

| Nhóm | Bảng | Mục đích |
|---|---|---|
| Cấu hình | `salon_settings` | Thông số vận hành salon (đúng 1 dòng) |
| Danh mục | `categories`, `services` | Nhóm dịch vụ, dịch vụ |
| Nhân sự | `staff`, `staff_contacts` | Hồ sơ thợ (công khai), SĐT thợ (riêng tư) |
| Khách | `customers` | Hồ sơ khách (CRM — quản lý quan hệ khách hàng) |
| Tài khoản | `user_profiles`, `admin_users` (legacy) | Vai trò, liên kết tài khoản ↔ thợ/khách |
| Đặt lịch | `appointments` | Lịch hẹn |
| Thanh toán | `payments`, `payment_events` | Giao dịch đã ghi, nhật ký webhook thô |
| Khuyến mãi | `vouchers`, `customer_vouchers` | Chiến dịch, ví phiếu của khách |
| Mạng xã hội | `staff_posts`, `staff_follows`, `post_likes`, `post_comments`, `comment_reports` | Bài đăng, theo dõi, tim, bình luận, báo cáo |
| Thông báo | `notifications` | Thông báo trong app |
| Chống lạm dụng | `booking_attempts`, `lookup_attempts` (legacy) | Giới hạn tốc độ |
| Storage | bucket `media` | Ảnh dịch vụ, ảnh thợ, ảnh bài đăng |

---

## 4. Chi tiết từng bảng

### 4.1 `salon_settings` — cấu hình (đúng 1 dòng, `id = 'salon_default'`)

| Cột | Kiểu | Mặc định / ràng buộc |
|---|---|---|
| `id` | text PK | `'salon_default'`, CHECK chỉ cho phép giá trị này |
| `name`, `hotline`, `address` | text | `'BongBeauty Spa & Salon'`, `''`, `''` |
| `open_time`, `close_time` | text | `'09:00'`, `'20:00'`; dạng `HH:mm` (close cho phép `24:00`) |
| `slot_interval` | int | 30; 5–240 phút |
| `buffer_time` | int | 10 (cấu hình đang chạy đặt 0); 0–120 phút (đệm dọn dẹp giữa hai khách) |
| `min_lead_minutes` | int | 60; 0–1440 (đặt trước tối thiểu, phút; trigger chặn `TOO_SOON`, không áp cho admin) |
| `deposit_percent` | int | 50; 0–100 |
| `hold_minutes` | int | 5; 5–1440 (thời gian giữ chỗ chờ cọc) |
| `cancel_cutoff_hours` | int | 2; 0–72 |
| `booking_horizon_days` | int | 60; 1–365 |
| `bank_name`, `bank_account`, `bank_account_name` | text null | Tài khoản nhận cọc; **không có `bank_account` ⇒ không bắt cọc** |

### 4.2 `categories`

| Cột | Kiểu | Ràng buộc |
|---|---|---|
| `id` | text PK | |
| `salon_id` | text | mặc định `salon_default` |
| `name` | text | không rỗng |
| `slug` | text null | UNIQUE theo `(salon_id, lower(slug))` khi chưa xóa |
| `description`, `sort_order` | text, int | |
| `status` | text | `active`/`inactive` |
| `is_deleted`, `extra`, `created_at`, `updated_at` | | |

### 4.3 `services`

| Cột | Kiểu | Ràng buộc |
|---|---|---|
| `id` | text PK | |
| `category_id` | text FK → `categories.id` | index `services_category_idx` |
| `category` | text | slug cũ (legacy, giữ để tương thích) |
| `name` | text | không rỗng |
| `price` | int | `>= 0` (VND) |
| `duration` | int | `> 0` (phút) |
| `image` | text | đường dẫn trong bucket `media` (`services/...`) |
| `status`, `is_deleted`, `extra`, … | | |

### 4.4 `staff`

| Cột | Kiểu | Ghi chú |
|---|---|---|
| `id` | text PK | `stf_…` |
| `full_name` | text | không rỗng |
| `position` | text | chức danh |
| `assigned_service_ids` | text[] | dịch vụ thợ nhận làm (xếp lịch dùng `@>`) |
| `working_hours` | jsonb | `{"start":"09:00","end":"19:00"}` |
| `break_time` | jsonb null | `{"start":..,"end":..}` |
| `days_off` | int[] | 0 = Chủ nhật … 6 = Thứ bảy |
| `status` | text | `active`/`inactive` (chỉ `active` mới được xếp lịch) |
| `avatar_url` | text null | đường dẫn trong bucket `media` |
| `bio` | text | ≤ 300 ký tự (CHECK `staff_bio_length`) |
| `is_deleted`, `extra`, `created_at`, `updated_at` | | |

`anon` chỉ được `SELECT` các cột công khai (không có SĐT).

### 4.5 `staff_contacts` — SĐT thợ (riêng tư)

| Cột | Kiểu | Ghi chú |
|---|---|---|
| `staff_id` | text PK, FK → `staff.id` ON DELETE CASCADE | |
| `phone` | text | Chỉ admin đọc/ghi (policy `staff_contacts_admin_all`) |

### 4.6 `customers`

| Cột | Kiểu | Ràng buộc |
|---|---|---|
| `id` | text PK | `cus_…` |
| `full_name` | text | không rỗng |
| `phone` | text | nguyên văn người nhập |
| `phone_normalized` | text | **UNIQUE**; trigger tự tính bằng `normalize_phone` (`+84…` = `0…`) |
| `email`, `notes` | text | |
| `membership_tier` | text | mặc định `standard` |
| `status`, `is_deleted`, `extra`, … | | |

### 4.7 `user_profiles` — tài khoản & vai trò

| Cột | Kiểu | Ràng buộc |
|---|---|---|
| `user_id` | uuid PK, FK → `auth.users` ON DELETE CASCADE | |
| `role` | text | `admin` \| `staff` \| `customer` (mặc định `customer`) |
| `full_name`, `phone`, `email` | text | |
| `staff_id` | text UNIQUE, FK → `staff.id` | CHECK `(role = 'staff') = (staff_id is not null)` |
| `customer_id` | text UNIQUE, FK → `customers.id` | |
| Index | `role`, `lower(email)`, UNIQUE `normalize_phone(phone)` khi `phone <> ''` | mỗi SĐT một tài khoản |

Tự tạo bởi trigger `on_auth_user_created` (`handle_new_user`); đồng bộ email bởi `on_auth_user_email_changed`.

### 4.8 `appointments` — lịch hẹn

| Cột | Kiểu | Ràng buộc / ý nghĩa |
|---|---|---|
| `id` | text PK | `apt_…` |
| `booking_code` | text UNIQUE | `BB` + 6 ký tự (bỏ `0 1 I L O`), ví dụ `BB7K3QX2` |
| `customer_id` | text FK → `customers.id` | |
| `customer_name`, `phone`, `email` | text | ảnh chụp tại thời điểm đặt |
| `service_ids` | text[] | |
| `services_snapshot` | jsonb | ảnh chụp tên/giá/thời lượng dịch vụ lúc đặt |
| `staff_id` | text FK → `staff.id` | |
| `appointment_date` | date | |
| `start_time`, `end_time` | text | CHECK `HH:mm` |
| `total_duration`, `total_price` | int | `> 0`, `>= 0` (`total_price` là giá **sau giảm**) |
| `subtotal`, `discount_amount`, `voucher_code`, `customer_voucher_id` | int, int, text, text FK | thông tin voucher (migration 7) |
| `status` | text | `pending`→`confirmed`→`checked_in`→`completed`, và `cancelled` |
| `payment_status` | text | `unpaid`, `partially_paid`, `paid`, `refunded` |
| `deposit_amount`, `paid_amount` | int | `>= 0` |
| `payment_expires_at` | timestamptz | hạn giữ chỗ chờ cọc |
| `refund_status` | text | `none`, `required`, `refunded` |
| `notes`, `cancellation_reason` | text | |
| `idempotency_key` | text UNIQUE | chống tạo trùng khi gửi lại |
| `slot_start`, `slot_end` | timestamp | trigger tính: `[start, end + buffer)` |
| `is_deleted`, `extra`, `created_at`, `updated_at` | | |

**Ràng buộc đặc biệt — chống trùng lịch ở tầng DB:**

```sql
alter table public.appointments add constraint appointments_no_overlap
  exclude using gist (
    staff_id with =,
    tsrange(slot_start, slot_end, '[)') with &&
  ) where (status in ('pending','confirmed','checked_in') and not is_deleted);
```

Cùng một thợ không thể có hai khoảng chiếm chỗ giao nhau (cần extension `btree_gist`). Lịch `cancelled`/`completed`/đã xóa mềm không chiếm chỗ.

**Index:** `(staff_id, appointment_date)`, `customer_id`, `status`, `payment_expires_at` (một phần).

### 4.9 `payments` & `payment_events`

`payments` — mỗi khoản tiền đã ghi nhận:

| Cột | Kiểu | Ghi chú |
|---|---|---|
| `id` | uuid PK | `gen_random_uuid()` |
| `appointment_id` | text FK → `appointments.id` | |
| `amount` | int | `> 0` |
| `method` | text | `sepay_transfer` \| `cash` \| `manual` |
| `sepay_tx_id` | bigint UNIQUE | mã giao dịch SePay |
| `note`, `created_by`, `paid_at`, `created_at` | | |

`payment_events` — nhật ký webhook thô:

| Cột | Kiểu | Ghi chú |
|---|---|---|
| `id` | bigserial PK | |
| `sepay_id` | bigint **UNIQUE** | chống xử lý trùng khi SePay retry (`ON CONFLICT DO NOTHING`) |
| `transfer_type`, `amount`, `content` | | |
| `payload` | jsonb | toàn bộ gói tin gốc |
| `matched_appointment_id`, `result`, `note` | | `result`: `applied`, `underpaid`, `overpaid`, `late_payment`, `unmatched`, `duplicate`, `ignored`, `wrong_account`, `invalid` |

### 4.10 `vouchers` & `customer_vouchers`

`vouchers`:

| Cột | Kiểu | Ràng buộc |
|---|---|---|
| `id` | text PK | |
| `code` | text UNIQUE | CHECK `^[A-Z0-9_-]{3,20}$`; trigger tự `upper(trim())` |
| `name`, `description` | text | |
| `discount_type` | text | `percent` \| `fixed` |
| `discount_value` | int | `> 0`; `percent` thì `<= 100` |
| `max_discount` | int null | chỉ dùng cho `percent` |
| `min_order` | int | `>= 0` |
| `valid_from`, `valid_to` | date null | `valid_from <= valid_to` |
| `usage_limit`, `used_count` | int | |
| `auto_grant` | boolean | tự tặng khách mới (voucher chào mừng) |
| `status` | text | `active`/`inactive` |

`customer_vouchers` (ví khách): `id` PK, `voucher_id` FK (`ON DELETE RESTRICT`), `customer_id` FK (`ON DELETE CASCADE`), `status` (`available`/`used`), `granted_at`, `used_at`, `appointment_id`; **UNIQUE `(voucher_id, customer_id)`** (mỗi khách một phiếu mỗi chiến dịch).

### 4.11 Mạng xã hội thu nhỏ

| Bảng | Cột chính | Ràng buộc |
|---|---|---|
| `staff_posts` | `id` (`pst_…`), `staff_id` FK (CASCADE), `image_path` (1–300), `caption` (≤ 300), `is_deleted`, `created_at` | index `(staff_id, created_at desc)` phần chưa xóa |
| `staff_follows` | `user_id` FK `auth.users`, `staff_id` FK | PK `(user_id, staff_id)` |
| `post_likes` | `post_id` FK, `user_id` FK, `created_at` | PK `(post_id, user_id)` |
| `post_comments` | `id` (`cmt_…`), `post_id`, `user_id`, `author_name` (1–100), `body` (1–500), `is_deleted`, `deleted_by`, `created_at` | index theo bài và theo người dùng |
| `comment_reports` | `comment_id` FK, `reporter_id` FK, `reason` (≤ 200), `created_at` | PK `(comment_id, reporter_id)` — mỗi người báo cáo một lần |

> `post_likes`, `post_comments`, `comment_reports` thuộc migration `20261105000001` (chưa commit tại thời điểm viết tài liệu).

### 4.12 `notifications`

| Cột | Kiểu | Ràng buộc |
|---|---|---|
| `id` | bigserial PK | |
| `user_id` | uuid FK → `auth.users` (CASCADE) | người nhận |
| `kind` | text | 1–40 ký tự (`booking_created`, `booking_confirmed`, `booking_cancelled`, `payment_received`, `refund_required`…) |
| `title` | text | 1–120 |
| `body`, `link` | text | ≤ 300, ≤ 200 |
| `data` | jsonb | ví dụ `{appointmentId, bookingCode}` |
| `read_at`, `created_at` | timestamptz | `read_at is null` = chưa đọc |

Index: `(user_id, id desc)`, `(user_id)` phần chưa đọc.

### 4.13 Bảng chống lạm dụng & legacy

| Bảng | Cột | Ghi chú |
|---|---|---|
| `booking_attempts` | `id`, `ip`, `at` | Ghi mỗi lần đặt thành công theo IP; `create_booking` giới hạn ≤ 20 lần / 10 phút / IP; tự dọn bản ghi > 1 ngày (ngẫu nhiên 2%) |
| `lookup_attempts` | `id`, `ip`, `phone_norm`, `ok`, `at` | Legacy: hàm tra cứu bằng mã + SĐT đã bị xóa ở migration 6, bảng còn lại |
| `admin_users` | `user_id`, `role`, `created_at` | Legacy: dữ liệu đã chuyển sang `user_profiles.role = 'admin'` (migration 6) |

### 4.14 Storage — bucket `media`

| Quy tắc | Nội dung |
|---|---|
| Đọc | Công khai (`anon`, `authenticated`) |
| Ghi | Admin: mọi file. Thợ: chỉ trong `staff/<staff_id>/…` |
| Đường dẫn | `services/…`, `staff/<id>/avatar…`, `staff/<id>/posts/…` |
| Ảnh | Client nén WebP, cạnh dài tối đa 800px, chất lượng 0.82, nguồn tối đa 10 MB |

---

## 5. Hàm, trigger và job

### 5.1 Hàm tiện ích & phân quyền

| Hàm | Vai trò |
|---|---|
| `time_to_min(text)` | `HH:mm` → số phút |
| `normalize_phone(text)` | Chuẩn hóa SĐT |
| `set_updated_at()`, `customers_before_write()`, `vouchers_before_write()` | Trigger dấu thời gian / chuẩn hóa |
| `my_role()`, `is_admin()`, `is_staff()`, `my_staff_id()`, `my_customer_id()` | Đọc vai trò từ `user_profiles` mỗi truy vấn (không nằm trong token) |
| `_gen_booking_code()`, `_client_ip()` | Sinh mã; đọc IP từ header `x-forwarded-for` |
| `appointment_to_json()` | Đóng gói lịch hẹn thành JSON camelCase |

### 5.2 Trigger

| Trigger | Bảng | Việc làm |
|---|---|---|
| `appointments_bw` | `appointments` (before insert/update) | Tính `slot_start/slot_end` (+buffer); **chặn chuyển trạng thái sai** (`INVALID_TRANSITION`) |
| `customers_bw` | `customers` | Tính `phone_normalized` |
| `appointments_release_voucher` | `appointments` (after update status) | Hủy lịch chưa nhận tiền ⇒ trả phiếu |
| `appointments_notify`, `payment_events_notify`, `customer_vouchers_notify`, `staff_posts_notify`, `staff_follows_notify`, `post_likes_notify`, `post_comments_notify`, `comment_reports_notify` | nhiều bảng | Sinh thông báo |
| `on_auth_user_created`, `on_auth_user_email_changed` | `auth.users` | Tạo/đồng bộ `user_profiles` |
| `*_updated_at` | categories, services, staff, salon_settings, user_profiles | Cập nhật `updated_at` |

### 5.3 Job

`pg_cron` (migration `20261113000002_cron_jobs.sql`, **cần bật extension `pg_cron`**) hẹn hai job mỗi phút: `expire-unpaid-bookings` (`select public.expire_unpaid_bookings()`, hủy lịch chờ cọc quá hạn và nhả slot) và `emit-due-reminders` (`select public.emit_due_reminders()`, tạo nhắc lịch). Bỏ qua vẫn an toàn vì client và các hàm đặt/tra cứu cũng tự gọi hai hàm này, nhưng khi đó chỉ chạy lúc có người dùng app.

### 5.4 RPC công khai ra ngoài

Xem danh sách đầy đủ, tham số, quyền và mã lỗi tại [API_DOCUMENT.md](API_DOCUMENT.md).

---

## 6. Phân quyền dữ liệu (RLS & GRANT)

Nguyên tắc: **mặc định thu hồi hết** (`revoke all … from anon, authenticated`) rồi cấp đúng phần cần.

| Bảng | `anon` | Khách (`customer`) | Thợ (`staff`) | `admin` |
|---|---|---|---|---|
| `salon_settings`, `categories`, `services` | Đọc (chưa xóa) | Đọc | Đọc | CRUD |
| `staff` | Đọc **cột công khai** | Đọc | Đọc | CRUD |
| `staff_contacts` | — | — | — | CRUD |
| `customers` | — | Chỉ hồ sơ của mình (`customers_self_read`) | Khách của các lịch được giao (`customers_staff_read`) | CRUD |
| `appointments` | — (chỉ qua `get_busy_slots` ẩn danh) | Lịch của mình (`appointments_customer_read`) | Lịch được giao (`appointments_staff_read`) | CRUD |
| `payments`, `payment_events` | — | — | — | CRUD |
| `user_profiles` | — | Hồ sơ của mình (`user_profiles_self_read`) | Như khách | Đọc tất cả (`user_profiles_admin_read`) |
| `vouchers`, `customer_vouchers` | — | Không đọc bảng; chỉ gọi `get_my_vouchers()` | — | CRUD |
| `staff_posts` | Đọc bài hiển thị của thợ đang hoạt động | Như `anon` | Thêm đọc bài của mình | CRUD |
| `staff_follows` | — | Danh sách của mình (`staff_follows_own_read`) | — | — |
| `notifications` | — | Chỉ dòng của mình (`notifications_own_read`) | Như khách | Như khách |
| `post_likes`, `post_comments`, `comment_reports` | — | Chỉ qua RPC | Chỉ qua RPC | Chỉ qua RPC |
| `booking_attempts`, `lookup_attempts` | — | — | — | — (chỉ hàm `SECURITY DEFINER`) |

Ghi dữ liệu nghiệp vụ (đặt lịch, thanh toán, hủy, check-in, đăng bài, theo dõi…) đều đi qua **RPC `SECURITY DEFINER`** chứ không ghi trực tiếp vào bảng.

---

## 7. Thứ tự migration

| # | File | Nội dung |
|---|---|---|
| 1 | `20261027000001_schema.sql` | Extension, hàm tiện ích, bảng lõi, ràng buộc `EXCLUDE`, trigger |
| 2 | `20261027000002_functions.sql` | `create_booking`, thanh toán, hủy, chống spam |
| 3 | `20261027000003_rls.sql` | Bật RLS, policy, GRANT |
| 4 | `20261027000004_seed.sql` | Dữ liệu mẫu |
| 5 | `20261027000005_cron.sql` | Lịch `pg_cron` dọn hết hạn (chưa từng áp lên bản thật; thay bằng #23) |
| 6 | `20261029000001_accounts_roles.sql` | `user_profiles`, vai trò, `staff_contacts`, `get_my_booking`, `cancel_my_booking`, `admin_set_role` |
| 7 | `20261030000001_vouchers.sql` | Voucher, ví, áp giảm giá |
| 8 | `20261031000001_staff_self_setup.sql` | Thợ tự thiết lập hồ sơ |
| 9 | `20261101000001_media_and_bio.sql` | Ảnh đại diện, giới thiệu, bucket `media` |
| 10 | `20261102000001_expire_underpaid.sql` | Hết hạn cả lịch thiếu cọc |
| 11 | `20261103000001_social_profiles.sql` | Bài đăng, theo dõi |
| 12 | `20261104000001_notifications.sql` | Thông báo |
| 13 | `20261105000001_post_interactions.sql` | Tim, bình luận, báo cáo |
| 14 | `20261106000001_user_keys.sql` | Khóa người dùng cho chat mã hóa đầu cuối |
| 15 | `20261107000001_chat.sql` | Cuộc trò chuyện và tin nhắn (bản mã) |
| 16 | `20261108000001_user_keys_reset.sql` | Tạo khóa chat mới khi mật khẩu bị đặt lại |
| 17 | `20261109000001_chat_open_to_customers.sql` | Khách nhắn được mọi thợ có tài khoản |
| 18 | `20261110000001_comment_replies.sql` | Trả lời bình luận một cấp |
| 19 | `20261111000001_service_ratings.sql` | Đánh giá sao theo dịch vụ (nửa sao) |
| 20 | `20261112000001_booking_rules.sql` | Đặt trước tối thiểu `min_lead_minutes`, đệm 0 |
| 21 | `20261112000002_payment_options.sql` | Cọc mặc định 50%, giữ chỗ 5 phút, khách chọn cọc hoặc trả đủ |
| 22 | `20261113000001_appointment_reminders.sql` | Nhắc lịch: `emit_due_reminders`, `reminder_log` |
| 23 | `20261113000002_cron_jobs.sql` | `pg_cron`: hủy lịch quá hạn và tạo nhắc, mỗi phút |
| 24 | `20261116000001_staff_chat_ready.sql` | `staff_chat_ready()`: thợ nào nhận được tin nhắn |
| 25 | `20261116000002_claim_voucher.sql` | `claim_voucher(mã)`, bảng `voucher_claim_failures` (chống dò mã) |
| 26 | `20261116000003_support_inbox.sql` | `support_threads`, `support_messages`, `admin_messages` và các RPC hộp thư/thư admin; thu hồi `cancel_my_booking`/`cancel_booking` của khách; trigger gắn `refund_status = required` khi lịch đã nhận tiền bị hủy |
| 27 | `20261116000004_customer_posts.sql` | Bài đăng của khách: thêm cột `author_user_id`, `author_name`, `appointment_id`, `service_id`, `service_name`, `half_stars` vào `staff_posts`; RPC đăng/xóa/liệt kê; quyền ghi ảnh `customers/<user_id>/…`; che cột nội bộ khỏi `anon`/`authenticated` |
| 28 | `20261116000005_revenue_report.sql` | `revenue_report(từ, đến, nhóm)`: báo cáo doanh thu cho admin theo ngày thu tiền (bảng tạm, hàm volatile) |

Migration chỉ đi **tiến** (forward-only — không sửa file cũ), viết dạng idempotent (chạy lại không lỗi). Trạng thái áp dụng lên Supabase thật: kiểm bằng `list_migrations` trước khi triển khai.
