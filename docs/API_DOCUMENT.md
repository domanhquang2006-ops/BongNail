# API Document — Thiết kế API

> Dự án **không có server Node/Express riêng**. Backend là **Supabase** (BaaS — Backend as a Service: backend dựng sẵn), nên "API" gồm 4 loại:
>
> | Loại | Giao thức | Dùng cho |
> |---|---|---|
> | **RPC** (Remote Procedure Call — gọi hàm SQL từ xa) | `POST /rest/v1/rpc/<tên_hàm>` | Mọi nghiệp vụ có luật (đặt lịch, hủy, thanh toán, đăng bài…) |
> | **REST bảng** (PostgREST) | `GET/POST/PATCH/DELETE /rest/v1/<bảng>` | Đọc danh mục, CRUD của admin (bị RLS giới hạn) |
> | **Edge Function** | `POST /functions/v1/sepay-webhook` | Nhận webhook từ SePay |
> | **Auth / Storage** | `/auth/v1/*`, `/storage/v1/*` | Đăng ký/đăng nhập; upload ảnh |
>
> Frontend gọi qua `@supabase/supabase-js` (`src/lib/supabase.js`, `src/repositories/remote.repository.js` → object `remoteApi`). Chi tiết bảng/hàm: [Database.md](Database.md).

## 1. Thông tin chung

| Mục | Giá trị |
|---|---|
| Base URL | `https://<project-ref>.supabase.co` (local: `http://127.0.0.1:54321`) |
| Định dạng | JSON, UTF-8 |
| Header bắt buộc | `apikey: <anon key>` · `Content-Type: application/json` |
| Header đăng nhập | `Authorization: Bearer <access_token>` (JWT của người dùng; thiếu thì là `anon`) |
| Múi giờ nghiệp vụ | `Asia/Ho_Chi_Minh`; ngày `YYYY-MM-DD`, giờ `HH:mm` |
| Tiền tệ | số nguyên VND |
| Biến môi trường FE | `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `VITE_DATA_MODE` |

### Vai trò gọi API

| Ký hiệu | Ý nghĩa |
|---|---|
| 🌐 `anon` | Chưa đăng nhập |
| 👤 `customer` | Đã đăng nhập, vai trò khách |
| 🧑‍🔧 `staff` | Thợ (cổng `/staff/`) |
| 🛡️ `admin` | Quản trị |
| ⚙️ `service_role` | Chỉ Edge Function (khóa bí mật phía server) |

> Vai trò được đọc từ bảng `user_profiles` **mỗi lần gọi** (không nằm trong JWT) nên đổi vai trò có hiệu lực ngay.

## 2. Xác thực (Auth)

| Chức năng | Gọi bằng SDK | Ghi chú |
|---|---|---|
| Đăng ký khách | `supabase.auth.signUp({email, password, options})` | `signUpCustomer` trong `src/lib/auth.js`; mật khẩu ≥ 8 ký tự; trigger tạo `user_profiles` (`customer`) |
| Đăng nhập | `supabase.auth.signInWithPassword({email, password})` | Sau đó `homePathForRole(role)` điều hướng |
| Đăng xuất | `supabase.auth.signOut()` | Admin đăng xuất ⇒ xóa cache nhạy cảm |
| Đổi mật khẩu / email | `updateUser(...)` | `changePassword`, `changeEmail` |
| Lấy hồ sơ vai trò | `select user_id,role,staff_id,customer_id … from user_profiles` | RLS: chỉ hồ sơ của mình |

## 3. Quy ước lỗi

**Lỗi nghiệp vụ** do hàm SQL ném ra, PostgREST trả:

```json
{
  "code": "P0001",
  "message": "Khung giờ này vừa có khách đặt trước. Vui lòng chọn giờ khác.",
  "details": "SLOT_TAKEN",
  "hint": null
}
```

Client lấy `message` (tiếng Việt, hiển thị thẳng) và `details` (mã máy đọc). Lớp `RemoteError` (`remote.repository.js`) còn gắn cờ `isNetwork` để UI giữ bản nháp và cho gửi lại khi rớt mạng.

| `code` | Ý nghĩa | HTTP thường gặp |
|---|---|---|
| `P0001` | Lỗi nghiệp vụ (xem bảng mã `details`) | 400 |
| `42501` | Không đủ quyền / vi phạm RLS | 401/403 |
| `23505` | Trùng khóa duy nhất | 409 |
| `23503` | Còn bản ghi tham chiếu | 409 |
| `23P01` | Vi phạm ràng buộc chống trùng giờ | — |
| `23514`, `22P02` | Dữ liệu sai ràng buộc/kiểu | 400 |
| `PGRST116` | Không có dòng khớp hoặc không có quyền sửa | 406 |

### Bảng mã `details` (nghiệp vụ)

| Nhóm | Mã |
|---|---|
| Đăng nhập/quyền | `AUTH_REQUIRED`, `FORBIDDEN`, `FORBIDDEN_STATUS`, `SELF_CHANGE`, `INVALID_ROLE`, `STAFF_NOT_FOUND`, `STAFF_TAKEN`, `CUSTOMER_NOT_FOUND` |
| Dữ liệu đầu vào | `INVALID_NAME`, `INVALID_PHONE`, `PHONE_IN_USE`, `INVALID_EMAIL`, `INVALID_NOTES`, `INVALID_DATE`, `INVALID_TIME`, `INVALID_SERVICES`, `INVALID_AMOUNT`, `INVALID_METHOD`, `INVALID_COMMENT`, `INVALID_CAPTION`, `INVALID_BIO`, `INVALID_AVATAR`, `INVALID_IMAGE` |
| Đặt lịch | `DATE_TOO_FAR`, `PAST_TIME`, `TOO_SOON`, `SERVICE_UNAVAILABLE`, `SERVICE_NOT_FOUND`, `OUTSIDE_SALON_HOURS`, `NO_STAFF`, `STAFF_UNAVAILABLE`, `SLOT_TAKEN`, `RANGE_TOO_LARGE` |
| Chống lạm dụng | `TOO_MANY_HOLDS`, `RATE_LIMITED`, `DUPLICATE`, `TOO_MANY_POSTS` |
| Hủy / trạng thái | `NOT_FOUND`, `REASON_REQUIRED`, `NOT_CANCELLABLE`, `TOO_LATE`, `INVALID_TRANSITION` |
| Voucher | `VOUCHER_NOT_FOUND`, `VOUCHER_UNUSABLE`, `VOUCHER_INACTIVE`, `VOUCHER_NOT_STARTED`, `VOUCHER_EXPIRED`, `VOUCHER_EXHAUSTED`, `VOUCHER_MIN_ORDER` |
| Tương tác | `OWN_COMMENT` |

---

## 4. RPC — Khách & công khai

Gọi: `POST /rest/v1/rpc/<tên>` với body là object tham số. SDK: `supabase.rpc("<tên>", {...})`.

### 4.1 `get_busy_slots` 🌐👤🧑‍🔧🛡️
Khung giờ đã bị chiếm, **ẩn danh** (không tên/SĐT) cho trang đặt lịch.

| Tham số | Kiểu | Mô tả |
|---|---|---|
| `p_from`, `p_to` | date | Khoảng ngày; tối đa 120 ngày (`RANGE_TOO_LARGE`) |

Trả về: mảng `[{ staff_id, appointment_date, start_time, end_time }]` — chỉ lịch `pending/confirmed/checked_in` còn hiệu lực (bỏ lịch chờ cọc đã quá hạn).

### 4.2 `create_booking` 👤🛡️ *(thợ bị chặn `FORBIDDEN`)*
Đặt lịch. Server **tính lại giá/thời lượng**, kiểm tra thợ/ca/ngày nghỉ, áp voucher, chống trùng bằng ràng buộc DB.

| Tham số `p` (jsonb) | Kiểu | Bắt buộc | Mô tả |
|---|---|---|---|
| `serviceIds` | string[] | ✔ | 1–10 mã dịch vụ |
| `staffId` | string | | Mã thợ hoặc `"any"` (mặc định) |
| `date` | `YYYY-MM-DD` | ✔ | Trong `booking_horizon_days` |
| `startTime` | `HH:mm` | ✔ | Đúng lưới slot, trong giờ mở cửa |
| `customerName` | string | ✔* | 2–100 ký tự (*khách thiếu thì lấy từ hồ sơ) |
| `phone` | string | ✔* | `0xxxxxxxxx` hoặc `+84…` |
| `email` | string | | |
| `notes` | string | | ≤ 500 ký tự |
| `idempotencyKey` | string | khuyến nghị | Cùng khóa ⇒ trả lại lịch cũ |
| `voucherCode` | string | | Mã voucher có trong ví khách; server kiểm tra và tính lại mức giảm (`booking.service.js`) |
| `skipDeposit` | boolean | | Chỉ admin; khách bị bỏ qua tham số này |

Trả về: JSON lịch hẹn (xem [mục 8](#8-mô-hình-lịch-hẹn-trả-về)). Lỗi: `AUTH_REQUIRED`, `FORBIDDEN`, `INVALID_*`, `DATE_TOO_FAR`, `PAST_TIME`, `TOO_SOON`, `SERVICE_UNAVAILABLE`, `OUTSIDE_SALON_HOURS`, `TOO_MANY_HOLDS`, `RATE_LIMITED`, `NO_STAFF`, `STAFF_UNAVAILABLE`, `SLOT_TAKEN`, `VOUCHER_*`.

Ví dụ:

```bash
curl -X POST "$URL/rest/v1/rpc/create_booking" \
  -H "apikey: $ANON" -H "Authorization: Bearer $JWT" -H "Content-Type: application/json" \
  -d '{"p":{"serviceIds":["svc_1"],"staffId":"any","date":"2026-11-20","startTime":"10:00",
         "customerName":"Nguyen Van A","phone":"0901234567","idempotencyKey":"k-123"}}'
```

### 4.3 `get_my_booking` 👤🧑‍🔧🛡️
| Tham số | Mô tả |
|---|---|
| `p_code` | Mã booking (không phân biệt hoa thường) |

Trả về lịch hẹn nếu là **của mình** (khách) / được giao (thợ) / bất kỳ (admin); ngược lại `null`. Dùng để poll xác nhận cọc (4 giây/lần).

### 4.4 `cancel_my_booking` ⛔ *(đã thu hồi quyền execute từ `20261116000003_support_inbox.sql`)*

Khách **không còn tự hủy hoặc dời lịch**: gọi hàm này (và `cancel_booking` cũ của khách vãng lai) sẽ bị từ chối ở server. Khách gửi yêu cầu cho admin qua [`support_send`](#412-hộp-thư-hỗ-trợ-support_) (nút "Liên hệ admin"); admin hủy ở trang Lịch hẹn. Lịch đã nhận tiền bị admin hủy ⇒ trigger đặt `refund_status = required` (hoàn tiền thủ công, salon quyết định). Thân hàm giữ nguyên trong DB để tham khảo.

### 4.5 `get_my_vouchers` 👤
Không tham số. Trả mảng ví voucher: `{ id, code, name, description, discountType, discountValue, maxDiscount, minOrder, validFrom, validTo, state, grantedAt, usedAt }`; `state` do server tính (ví dụ `usable`, đã dùng, hết hạn).

### 4.6 `update_my_profile` 👤🧑‍🔧🛡️
| Tham số | Mô tả |
|---|---|
| `p_full_name`, `p_phone` | Đổi hồ sơ cá nhân. Lỗi `INVALID_NAME`, `INVALID_PHONE`, `PHONE_IN_USE` |

### 4.7 Theo dõi & tương tác bài đăng

| RPC | Quyền | Tham số | Trả về / ghi chú |
|---|---|---|---|
| `staff_public_stats` | 🌐👤 | `p_staff_ids text[]` | `[{staff_id, post_count, follower_count}]` (thợ active) |
| `follow_staff` | 👤 | `p_staff_id` | Theo dõi thợ |
| `unfollow_staff` | 👤 | `p_staff_id` | Bỏ theo dõi |
| `post_stats` | 🌐👤 | `p_post_ids text[]` (≤ 60) | `[{postId, likeCount, commentCount, likedByMe}]` |
| `list_post_comments` | 🌐👤 | `p_post_id`, `p_before timestamptz?`, `p_limit int=20` (≤ 50) | `{comments:[…], hasMore}` — mỗi bình luận có `isMine`, `canDelete` do server quyết định |
| `toggle_post_like` | 👤 | `p_post_id` | `{liked, likeCount}` |
| `add_post_comment` | 👤 | `p_post_id`, `p_body` (1–500) | Giới hạn: ≥ 10 giây giữa hai bình luận, ≤ 30/giờ (`RATE_LIMITED`), trùng nội dung trong 1 phút (`DUPLICATE`) |
| `delete_post_comment` | 👤🧑‍🔧🛡️ | `p_comment_id` | Tác giả, thợ chủ bài, hoặc admin; sai quyền `42501` |
| `report_comment` | 👤 | `p_comment_id`, `p_reason ≤ 200` | Không báo cáo bình luận của chính mình (`OWN_COMMENT`); mỗi người báo cáo một lần |

> Nhóm `post_stats`…`report_comment` thuộc migration `20261105000001` (chưa commit).

### 4.8 `mark_notifications_read` 👤🧑‍🔧🛡️
| Tham số | Mô tả |
|---|---|
| `p_ids bigint[]?` | Danh sách id; `null` = tất cả. Trả về số dòng đã đánh dấu |

### 4.9 `expire_unpaid_bookings` 🌐👤 (và `service_role`)
Không tham số. Hủy lịch `pending|unpaid` quá `payment_expires_at`. Trả về số lịch đã hủy. App gọi mỗi 60 giây; cron gọi mỗi phút.

---

### 4.12 Hộp thư hỗ trợ (`support_*`) 👤🧑‍🔧

Khách hoặc thợ liên hệ admin; nội dung là văn bản thường (không mã hóa đầu cuối) để admin xử lý. Admin dùng nhóm hàm ở mục 6.

| RPC | Tham số | Mô tả |
|---|---|---|
| `support_send` | `p_thread_id?`, `p_subject?`, `p_body`, `p_appointment_code?` | Không có `p_thread_id` ⇒ mở cuộc mới (cần tiêu đề; mã lịch phải là của chính mình). Có ⇒ nối vào cuộc của mình, mở lại nếu đã đóng. Báo admin qua chuông. Trả `{threadId}`. Lỗi `INVALID_BODY` (1–2000 ký tự), `INVALID_SUBJECT`, `NOT_FOUND`, `RATE_LIMITED` (10 tin/10 phút), `FORBIDDEN` (admin) |
| `support_my_threads` | — | Tối đa 20 cuộc gần nhất, mỗi cuộc 50 tin gần nhất theo thứ tự thời gian |
| `support_mark_read` | `p_thread_id?` | Đánh dấu đã đọc (null = tất cả cuộc của mình) |

### 4.13 `claim_voucher` 👤

| Tham số | Mô tả |
|---|---|
| `p_code` | Mã voucher khách nhập (không phân biệt hoa thường) |

Voucher đang hoạt động, còn hạn và còn lượt ⇒ phiếu vào ví khách (mỗi voucher một phiếu). Trả `{ok: true, code, name, alreadyHad}`. Mã sai/hết hạn/hết lượt/tạm ngưng đều trả CÙNG `{ok: false, error: "VOUCHER_INVALID", message}` (không ném lỗi để còn ghi nhận lần sai) nhằm không lộ mã nào tồn tại. Nhập sai quá 8 lần trong 10 phút ⇒ lỗi `RATE_LIMITED`. Chỉ vai trò khách (`FORBIDDEN` với vai trò khác). Mọi voucher đang hoạt động đều nhận được bằng mã, kể cả voucher admin định tặng riêng.

### 4.14 Bài đăng của khách 👤

Bài của khách dùng chung bảng `staff_posts` (hiện trên hồ sơ của thợ đã làm dịch vụ đó; tim, bình luận, Khám phá hoạt động như bài của thợ). Cột `author_name` khác rỗng ⇒ bài của khách.

| RPC | Tham số | Mô tả |
|---|---|---|
| `my_postable_services` | — | Dịch vụ đăng được: lịch `completed` của mình, dịch vụ chưa có bài còn hiển thị, kèm số sao hiện có |
| `customer_create_post` | `p_appointment_id`, `p_service_id`, `p_image_path`, `p_caption`, `p_half_stars` | Bắt buộc ảnh (`customers/<user_id>/posts/…`) và sao 1–10 (nửa sao). Ghi cả đánh giá sao (qua `rate_service`). Mỗi (lịch, dịch vụ) một bài. Lỗi `INVALID_RATING`, `INVALID_IMAGE`, `INVALID_CAPTION`, `NOT_FOUND`, `NOT_COMPLETED`, `SERVICE_NOT_IN_APPOINTMENT`, `NO_STAFF`, `ALREADY_POSTED`, `TOO_MANY_POSTS` (30 bài), `FORBIDDEN` |
| `my_customer_posts` | — | Bài của tôi |
| `customer_delete_post` | `p_id` | Xóa mềm bài của mình (mở lại quyền đăng cho dịch vụ đó). Lỗi `NOT_FOUND` |

Công khai chỉ có tên gọi (từ cuối của họ tên), tên dịch vụ, số sao; `author_user_id` và `appointment_id` bị che bằng quyền cột.

### 4.10 `staff_chat_ready` 🌐👤🧑‍🔧🛡️

Không tham số. Trả mảng mã thợ đang hoạt động có tài khoản thợ (nhắn tin được). Trang công khai dùng để làm mờ nút "Nhắn tin" của thợ chưa nhận được; chỉ trả mã thợ, không lộ tài khoản.

### 4.11 `emit_due_reminders` 👤🧑‍🔧🛡️ (và `service_role`, `pg_cron`)

Không tham số. Tạo nhắc lịch đến hạn: còn tối đa 60 phút (khách và thợ, `reminder_1h`) và từ 07:00 giờ salon (khách theo từng lịch, thợ và admin một bản tóm tắt mỗi ngày, `booking_today`). Idempotent (bảng `reminder_log`), tự chặn gọi dồn (20 giây). Trả số nhắc vừa tạo. `anon` không gọi được.

## 5. RPC — Nhân viên (`staff`)

| RPC | Tham số | Mô tả & ràng buộc |
|---|---|---|
| `staff_set_appointment_status` | `p_appointment_id`, `p_status` | Chỉ `checked_in` hoặc `completed`; chỉ lịch có `staff_id` của mình. Lỗi `FORBIDDEN_STATUS`, `NOT_FOUND`, `INVALID_TRANSITION` |
| `staff_update_my_profile` | `p_full_name`, `p_service_ids text[]` | Tên hiển thị + dịch vụ nhận làm (chỉ dịch vụ `active`). **Không** đụng giá, giờ làm, ngày nghỉ, trạng thái |
| `staff_update_my_media` | `p_avatar_url`, `p_bio` | Ảnh đại diện (đường dẫn trong thư mục của mình) + giới thiệu ≤ 300. Lỗi `INVALID_AVATAR`, `INVALID_BIO` |
| `staff_create_post` | `p_image_path`, `p_caption` | Tối đa 60 bài. Lỗi `INVALID_IMAGE`, `INVALID_CAPTION`, `TOO_MANY_POSTS` |
| `staff_delete_post` | `p_id` | Xóa mềm bài của mình. Lỗi `NOT_FOUND`, `42501` |

## 6. RPC — Quản trị (`admin`)

| RPC | Tham số | Mô tả |
|---|---|---|
| `admin_mark_paid` | `p_appointment_id`, `p_amount int`, `p_method` (`cash`\|`manual`, mặc định `cash`), `p_note` | Ghi nhận thanh toán tại quầy; trả `{result, paidAmount, status, paymentStatus, …}`. Lỗi `INVALID_AMOUNT`, `INVALID_METHOD`, `42501` |
| `admin_set_role` | `p_email`, `p_role` (`admin`\|`staff`\|`customer`), `p_staff_id?` | Đổi vai trò. `staff` không kèm `p_staff_id` ⇒ tự tạo hồ sơ thợ ẩn (`inactive`). Trả `{userId, email, role, staffId, staffCreated}`. Lỗi `NOT_FOUND`, `SELF_CHANGE`, `STAFF_NOT_FOUND`, `STAFF_TAKEN`, `INVALID_ROLE` |
| `admin_grant_voucher` | `p_voucher_id`, `p_customer_id` | Tặng voucher cho một khách. Lỗi `VOUCHER_NOT_FOUND`, `CUSTOMER_NOT_FOUND` |
| `admin_grant_voucher_all` | `p_voucher_id` | Tặng cho mọi khách |
| `support_admin_threads` | `p_status?` (`open`\|`closed`) | Danh sách cuộc trao đổi (tối đa 200) kèm người gửi và tin cuối |
| `support_admin_thread` | `p_thread_id` | Mở một cuộc (tối đa 200 tin) và đánh dấu admin đã đọc |
| `support_admin_reply` | `p_thread_id`, `p_body` | Trả lời; người dùng nhận thông báo (link `/booking.html?open=support`) |
| `support_admin_set_status` | `p_thread_id`, `p_status` | Đóng hoặc mở lại |
| `admin_send_message` | `p_audience` (`all`\|`customer`\|`staff`\|`email`), `p_email?`, `p_title` ≤ 120, `p_body` ≤ 300 | Gửi thư (thông báo trong chuông) tới tất cả tài khoản, mọi khách, mọi thợ hoặc một email; trả số người nhận; ghi nhật ký. Lỗi `INVALID_AUDIENCE`, `INVALID_EMAIL`, `INVALID_TITLE`, `INVALID_BODY`, `NOT_FOUND` |
| `admin_sent_messages` | — | Nhật ký 50 thư gần nhất |
| `revenue_report` | `p_from date?`, `p_to date?`, `p_group` (`day`\|`month`\|`year`, mặc định `day`) | Báo cáo doanh thu (ngày theo giờ salon; `null` = không giới hạn đầu/cuối). Trả `{summary, rows, byStaff, byService, details, truncated}`. **Thực thu** = tiền nhận theo NGÀY THU trong `payments` (SePay, tiền mặt, ghi tay) của lịch không thuộc diện hoàn tiền; **Cần hoàn** = tiền của lịch `refund_status = required`; **Giá trị hoàn thành** theo ngày hẹn; **Còn phải thu** = phần chưa thu của lịch chưa hủy. `details` tối đa 5000 khoản mới nhất (`truncated`). Lỗi `INVALID_GROUP`, `INVALID_RANGE`, `42501` (không phải admin) |

## 7. Edge Function — Webhook SePay

`POST /functions/v1/sepay-webhook` (triển khai với `--no-verify-jwt` vì SePay không gửi JWT Supabase; hàm **tự xác thực** bằng API Key hoặc HMAC-SHA256).

| Mục | Giá trị |
|---|---|
| Header (API Key) | `Authorization: Apikey <SEPAY_WEBHOOK_KEY>`; so sánh hằng thời gian (`safeEqual`) |
| Header (HMAC-SHA256) | `X-SePay-Signature: sha256=<hex>` và `X-SePay-Timestamp: <giây Unix>`; chuỗi được ký là `<timestamp>.<thân thô>`, khóa `SEPAY_WEBHOOK_SECRET`; timestamp lệch quá 300 giây bị từ chối |
| Secret cần đặt | `SEPAY_WEBHOOK_KEY` (API Key) hoặc `SEPAY_WEBHOOK_SECRET` (HMAC), chọn một; `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` do Supabase cấp |
| Body (các trường hệ thống dùng) | `id` (bigint, khóa chống trùng), `transferType` (`in`/`out`), `transferAmount`, `content`, `code`, `description`, `accountNumber` |
| Xử lý | Gọi `rpc("process_sepay_payment", { p: payload })` bằng `service_role` |

| Tình huống | HTTP | Body |
|---|---|---|
| Không phải POST | 405 | `{success:false, message:"Method not allowed"}` |
| Thiếu secret trên server | 500 | `Server not configured` |
| Sai/thiếu API key | 401 | `Unauthorized` |
| JSON hỏng | 400 | `Invalid JSON` |
| RPC lỗi | 500 | `Processing error` — SePay sẽ **retry** (an toàn vì idempotent) |
| Thành công (kể cả `duplicate`, `unmatched`, `ignored`) | 200 | `{ "success": true, "result": "<applied|underpaid|overpaid|late_payment|duplicate|unmatched|ignored|wrong_account|invalid>" }` |

Hợp đồng với SePay: trả 200/201 + `{"success": true}` trong 30 giây, nếu không SePay gửi lại.

## 8. Mô hình lịch hẹn trả về

Các RPC lịch hẹn trả JSON camelCase từ `appointment_to_json`:

```json
{
  "id": "apt_ab12cd34ef56",
  "bookingCode": "BB7K3QX2",
  "customerId": "cus_…", "customerName": "Nguyen Van A", "phone": "0901234567", "email": "",
  "serviceIds": ["svc_1"], "servicesSnapshot": [{"id":"svc_1","name":"…","price":300000,"duration":60}],
  "staffId": "stf_…", "staffName": "…",
  "appointmentDate": "2026-11-20", "startTime": "10:00", "endTime": "11:00",
  "totalDuration": 60, "totalPrice": 300000,
  "subtotal": 300000, "discountAmount": 0, "voucherCode": null,
  "status": "pending", "paymentStatus": "unpaid",
  "depositAmount": 90000, "paidAmount": 0, "paymentExpiresAt": "2026-11-05T07:15:00Z",
  "refundStatus": "none", "notes": "", "cancellationReason": null,
  "isDeleted": false, "createdAt": "…", "updatedAt": "…"
}
```

*(Giá trị minh họa; tên trường lấy từ `appointment_to_json` và mapper `remote.repository.js`.)*

## 9. REST bảng (PostgREST)

`GET /rest/v1/<bảng>?select=…&<cột>=eq.<giá trị>&order=…&limit=…` — quyền do **RLS** quyết định (xem ma trận ở [Database.md §6](Database.md#6-phân-quyền-dữ-liệu-rls--grant)).

| Bảng | Đọc | Ghi | Dùng ở |
|---|---|---|---|
| `salon_settings` (`id=eq.salon_default`) | 🌐 | 🛡️ `PATCH` | `fetchSettings`, `updateSettingsRemote` |
| `categories`, `services` | 🌐 | 🛡️ | Catalog, trang admin |
| `staff` | 🌐 (cột công khai) | 🛡️ | Đội ngũ, đặt lịch |
| `staff_contacts` | 🛡️ | 🛡️ | SĐT thợ |
| `customers` | 👤 hồ sơ mình · 🧑‍🔧 khách của lịch được giao · 🛡️ tất cả | 🛡️ | Admin khách hàng |
| `appointments` | 👤 lịch mình · 🧑‍🔧 lịch được giao · 🛡️ tất cả | 🛡️ | `fetchMyAppointments`, `fetchAssignedAppointments`, admin |
| `payments`, `payment_events` | 🛡️ | 🛡️ | Đối soát |
| `user_profiles` | 👤 hồ sơ mình · 🛡️ tất cả | — (đổi qua RPC) | `fetchAccounts`, `fetchStaffAccounts` |
| `vouchers`, `customer_vouchers` | 🛡️ | 🛡️ | Trang Voucher |
| `staff_posts` | 🌐 bài hiển thị | — (qua RPC) | `fetchStaffPosts`, `fetchRecentPosts` |
| `staff_follows` | 👤 của mình | — (qua RPC) | `fetchMyFollows` |
| `notifications` | 👤 của mình | — (qua RPC `mark_notifications_read`) | `fetchNotifications`, `fetchUnreadCount` |

Ví dụ lấy lịch của mình, mới nhất trước:

```
GET /rest/v1/appointments?select=*&customer_id=eq.cus_xxx&is_deleted=eq.false
    &order=appointment_date.desc&order=start_time.desc&limit=100
```

Phân trang: `fetchAllRows` dùng `range` 1000 dòng/lần.

> Các trường `bookingCode`, `paymentStatus`, `depositAmount`, `paidAmount`, `paymentExpiresAt`, `refundStatus`, `subtotal`, `discountAmount`, `voucherCode` là **chỉ-đọc ở client** (`clientReadOnly`): client không bao giờ gửi, chỉ server ghi.

## 10. Storage — bucket `media`

| Thao tác | Endpoint (qua SDK `supabase.storage.from("media")`) | Quyền |
|---|---|---|
| Xem ảnh | `GET /storage/v1/object/public/media/<path>` | 🌐 |
| Upload | `upload(path, blob)` | 🛡️ mọi đường dẫn · 🧑‍🔧 chỉ `staff/<staff_id>/…` · 👤 chỉ `customers/<user_id>/…` |

Đường dẫn do `media.service.js` sinh: `servicePath`, `staffAvatarPath`, `staffPostPath`, `customerPostPath`. Ảnh nén WebP trước khi upload (cạnh dài ≤ 800px).

## 11. Ánh xạ nhanh: hàm frontend ↔ API

| `remoteApi` (frontend) | RPC |
|---|---|
| `createBooking` | `create_booking` |
| `getMyBooking` (và `cancelMyBooking`, đã thu hồi quyền) | `get_my_booking` (`cancel_my_booking`) |
| `getMyVouchers`, `adminGrantVoucher(All)` | `get_my_vouchers`, `admin_grant_voucher(_all)` |
| `adminSetRole` | `admin_set_role` |
| `staffSetAppointmentStatus` | `staff_set_appointment_status` |
| `staffUpdateMyProfile`, `staffUpdateMyMedia` | `staff_update_my_profile`, `staff_update_my_media` |
| `staffCreatePost`, `staffDeletePost` | `staff_create_post`, `staff_delete_post` |
| `followStaff`, `unfollowStaff` | `follow_staff`, `unfollow_staff` |
| `postStats`, `togglePostLike`, `listPostComments`, `addPostComment`, `deletePostComment`, `reportComment` | cùng tên dạng snake_case |
| `markNotificationsRead` | `mark_notifications_read` |
| `adminMarkPaid` | `admin_mark_paid` |
| `expireUnpaid` | `expire_unpaid_bookings` |
| `fetchBusySlots` | `get_busy_slots` |
| `fetchStaffStats` | `staff_public_stats` |

## 12. Giới hạn tốc độ & chống lạm dụng

| Chức năng | Giới hạn | Nơi thực thi |
|---|---|---|
| Đặt lịch | ≤ 3 lịch chờ cọc / SĐT; ≤ 20 lần đặt / IP / 10 phút | `create_booking` |
| Bình luận | ≥ 10 giây giữa hai bình luận; ≤ 30 / giờ; chặn trùng nội dung 1 phút | `add_post_comment` |
| Bài đăng | ≤ 60 bài / thợ | `staff_create_post` |
| Khoảng ngày busy slots | ≤ 120 ngày | `get_busy_slots` |
| Phân trang bình luận | ≤ 50 / lần | `list_post_comments` |
