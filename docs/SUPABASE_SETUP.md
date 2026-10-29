# HƯỚNG DẪN THIẾT LẬP SUPABASE + SEPAY (TỪNG BƯỚC)

> Mục tiêu: đưa BongBeauty từ chế độ demo (LocalStorage) sang chạy thật — dữ liệu trên Supabase (PostgreSQL),
> khách đặt cọc bằng QR VietQR, SePay báo tiền về → hệ thống tự xác nhận lịch hẹn.
> Toàn bộ mã nguồn, SQL và Edge Function đã sẵn trong repo. Việc của bạn là **tạo tài khoản, chạy SQL, điền khóa, trỏ webhook**.

**Thời gian ước tính:** 30–45 phút (chưa tính thời gian SePay duyệt tài khoản/liên kết ngân hàng).

---

## 0. Chuẩn bị

| Cần có | Ghi chú |
|---|---|
| Tài khoản Supabase | https://supabase.com — gói Free đủ để chạy thử/đồ án |
| Tài khoản SePay + 1 tài khoản ngân hàng đã liên kết | https://my.sepay.vn — nhận biến động số dư để gọi webhook |
| Tài khoản hosting tĩnh | Vercel, Netlify hoặc Cloudflare Pages (đều có sẵn cấu hình rewrite trong repo) |
| Node.js ≥ 18 và `pnpm` | Đã dùng sẵn cho dự án |

**Quy tắc an toàn:** `service_role key` và `SEPAY_WEBHOOK_KEY` là bí mật. Không dán vào code, chat, commit hay file `.env` của frontend.

---

## 1. Tạo project Supabase

1. Supabase Dashboard → **New project**.
2. Đặt tên (ví dụ `bongbeauty`), chọn **Region: Southeast Asia (Singapore)** để nhanh nhất cho khách Việt Nam.
3. Đặt **Database password** mạnh và lưu vào trình quản lý mật khẩu. Chờ 1–2 phút để project khởi tạo.

---

## 2. Chạy 4 file SQL (theo đúng thứ tự)

Vào **SQL Editor → New query**. Mở lần lượt từng file trong thư mục `supabase/migrations/`, dán toàn bộ nội dung, bấm **Run**:

| Thứ tự | File | Việc làm |
|---|---|---|
| 1 | `20261027000001_schema.sql` | Tạo bảng, ràng buộc, **chống trùng lịch (EXCLUDE)**, trigger |
| 2 | `20261027000002_functions.sql` | Hàm nghiệp vụ: đặt lịch, tra cứu, hủy, xử lý webhook SePay, ghi nhận tiền mặt |
| 3 | `20261027000003_rls.sql` | Phân quyền (RLS): khách chỉ đọc catalog, admin toàn quyền |
| 4 | `20261027000004_seed.sql` | Nạp danh mục/dịch vụ/thợ mẫu (không có khách/lịch giả) |

Mỗi file phải báo **Success**. Chạy lại không gây lỗi (idempotent).

**Kiểm tra nhanh:** Table Editor phải thấy các bảng `salon_settings, categories, services, staff, customers, appointments, payments, payment_events, admin_users, lookup_attempts`.

### Bật dọn giữ chỗ tự động (khuyến nghị)

1. Dashboard → **Database → Extensions** → bật **pg_cron**.
2. SQL Editor → chạy `20261027000005_cron.sql`.

Bỏ qua bước này vẫn an toàn (hệ thống tự dọn khi có người đặt/tra cứu), nhưng bảng admin sẽ "sạch" hơn khi có cron.

---

## 3. Auth: khóa đăng ký công khai + tạo tài khoản admin

1. **Authentication → Sign In / Providers** (tên mục có thể hơi khác tùy phiên bản giao diện) → **tắt "Allow new users to sign up"**.
   Đây là bước **bắt buộc**: không tắt thì ai cũng tự tạo được tài khoản đăng nhập (dù chưa phải admin).
2. **Authentication → Users → Add user → Create new user**: nhập email + mật khẩu mạnh, tick **Auto Confirm User**.
3. Cấp quyền admin cho tài khoản đó — SQL Editor chạy (thay email của bạn):

```sql
insert into public.admin_users (user_id)
select id from auth.users where email = 'email-admin-cua-ban@example.com';
```

Muốn thêm admin khác: lặp lại bước 2–3.

**Đổi mật khẩu / email admin:** sau khi đăng nhập `/admin`, bấm nút **👤 Tài khoản** ở thanh trên.
- *Đổi mật khẩu*: có hiệu lực ngay, không cần email.
- *Đổi email*: Supabase gửi thư xác nhận (mặc định cần bấm liên kết ở cả email cũ và email mới); email chỉ đổi sau khi xác nhận. Quyền admin gắn theo `user_id` nên **không mất khi đổi email**. Liên kết trong thư quay về **Site URL** của Supabase, nên hãy đặt Site URL thành domain thật (Authentication → URL Configuration) sau khi deploy.
- Quên hẳn mật khẩu: chủ project đặt lại trong SQL Editor: `update auth.users set encrypted_password = crypt('mật-khẩu-mới', gen_salt('bf')) where email = '...';`

---

## 4. Lấy khóa và tạo file `.env.local` cho frontend

1. **Project Settings → API** (hoặc **API Keys**): sao chép **Project URL** và khóa **anon / publishable**.
2. Trong thư mục dự án, sao chép `env.example` thành `.env.local`:

```
VITE_SUPABASE_URL=https://<ref>.supabase.co
VITE_SUPABASE_ANON_KEY=<anon key>
VITE_DATA_MODE=
```

> Chỉ dùng **anon** key. Tuyệt đối **không** dùng `service_role`. File `.env.local` đã nằm trong `.gitignore`.

3. Chạy thử: `pnpm dev` → mở `/booking.html`, thấy dịch vụ tải từ Supabase; mở `/admin` → hiện màn đăng nhập.

---

## 5. Triển khai Edge Function nhận webhook SePay

Chạy trong thư mục dự án (không cần cài global, dùng `npx`):

```bash
npx supabase login
npx supabase link --project-ref <ref>
```

`<ref>` là chuỗi trong URL project (`https://<ref>.supabase.co`).

Tạo chuỗi bí mật cho webhook rồi đặt secret:

```bash
node -e "console.log(require('crypto').randomBytes(24).toString('hex'))"
npx supabase secrets set SEPAY_WEBHOOK_KEY=<chuỗi vừa sinh>
npx supabase functions deploy sepay-webhook --no-verify-jwt
```

- `--no-verify-jwt` là bắt buộc: SePay không gửi JWT của Supabase. Hàm tự xác thực bằng API key ở trên.
- URL webhook của bạn: `https://<ref>.supabase.co/functions/v1/sepay-webhook`

**Kiểm tra bằng curl (phải ra 401 khi sai khóa, 200 khi đúng):**

```bash
curl -i -X POST https://<ref>.supabase.co/functions/v1/sepay-webhook \
  -H "Content-Type: application/json" -H "Authorization: Apikey SAI" -d "{}"
```

---

## 6. Cấu hình SePay

Trong my.sepay.vn (tên mục có thể khác đôi chút):

1. Liên kết tài khoản ngân hàng nhận tiền cọc.
2. **Tích hợp Webhooks → Thêm webhook**:
   - **URL:** URL ở bước 5.
   - **Kiểu chứng thực:** API Key → nhập đúng chuỗi `SEPAY_WEBHOOK_KEY`.
   - **Sự kiện:** chỉ khi **có tiền vào** (hệ thống cũng tự bỏ qua tiền ra).
   - (Tùy chọn) giới hạn theo đúng tài khoản ngân hàng nhận cọc.
3. Bấm **Gửi thử** → kiểm tra trong Supabase SQL Editor:

```sql
select id, sepay_id, result, content, received_at from public.payment_events order by id desc limit 10;
```

Có dòng mới (thường `result = 'unmatched'` vì nội dung thử không chứa mã booking) là **webhook thông**.

SePay yêu cầu phản hồi HTTP 200/201 kèm `{"success": true}` trong 30 giây, nếu không sẽ gọi lại tối đa 7 lần. Hàm của bạn đã đáp ứng và xử lý **idempotent** theo `id` giao dịch nên gọi lại không bị cộng tiền hai lần.

---

## 7. Nhập tài khoản nhận tiền trong Admin

Đăng nhập `/admin` → nút **⚙️ Cấu hình Salon**, kéo xuống:

| Trường | Ý nghĩa |
|---|---|
| Ngân hàng | Tên **đúng** theo danh sách ngân hàng SePay hỗ trợ khi tạo QR (ví dụ `MBBank`, `Vietcombank`, `ACB`). Xem [tài liệu tạo QR của SePay](https://developer.sepay.vn/en/tien-ich-khac/tao-qr-code) |
| Số tài khoản | Chỉ chữ số (6–20 ký tự), đúng tài khoản đã liên kết SePay |
| Tên chủ tài khoản | Hiển thị cho khách đối chiếu |
| Cọc (%) | Mặc định 30. Đặt 0 để tắt thanh toán online |
| Giữ chỗ (phút) | Mặc định 15. Quá hạn chưa thấy tiền → tự hủy, nhả slot |
| Hủy trước (giờ) | Mặc định 2. Khách chỉ tự hủy được trước giờ hẹn ít nhất ngần này giờ |

> Chưa nhập ngân hàng + số tài khoản ⇒ hệ thống **tự tắt cọc online** (khách đặt bình thường, trả tại quầy).

**Sau khi lưu, hãy tự đặt thử một lịch**: phải thấy mã QR, đúng số tiền cọc, đúng nội dung chuyển khoản.

---

## 8. Triển khai frontend

Bất kỳ hosting tĩnh nào đều được. Cài đặt chung:

| Mục | Giá trị |
|---|---|
| Build command | `pnpm build` |
| Output directory | `dist` |
| Biến môi trường | `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` (chỉ anon key) |

Repo đã kèm quy tắc rewrite để `/admin/appointments`, `/admin/staff`… không bị 404 khi tải lại trang:
- **Vercel:** `vercel.json`
- **Netlify / Cloudflare Pages:** `public/_redirects`

Sau khi có domain, vào Supabase → **Authentication → URL Configuration** điền Site URL (không bắt buộc cho đăng nhập email + mật khẩu, nhưng nên có).

---

## 9. Nghiệm thu trước khi mở cho khách (go-live checklist)

- [ ] `/booking.html` hiển thị dịch vụ/thợ; `/admin` bắt đăng nhập; tài khoản không thuộc `admin_users` bị từ chối.
- [ ] Đặt lịch thử → thấy QR + đếm ngược 15:00.
- [ ] Chuyển khoản **thật một số tiền nhỏ** (ví dụ cọc của một dịch vụ rẻ nhất) đúng nội dung → trong vài giây màn hình khách chuyển "Đã nhận tiền cọc", lịch sang **Đã xác nhận**.
- [ ] Admin thấy lịch với nhãn thanh toán đúng; thử "Ghi nhận thanh toán" tại quầy.
- [ ] Đặt lịch thử rồi **không** chuyển khoản → sau hạn giữ chỗ lịch tự hủy, slot được nhả.
- [ ] Hai trình duyệt đặt cùng một khung giờ → chỉ một người thành công.
- [ ] Tắt mạng giữa lúc đặt → thấy banner mất mạng, bấm lại khi có mạng → không tạo lịch trùng.
- [ ] Mở trên **điện thoại thật** (iOS/Android): đặt lịch, quét QR bằng app ngân hàng.
- [ ] `select * from payment_events order by id desc` không có dòng `invalid`/`wrong_account` bất thường.

---

## 10. Vận hành hằng ngày

Xem tình hình thanh toán/webhook:

```sql
select result, count(*) from public.payment_events group by result order by 2 desc;
```

| `result` | Ý nghĩa | Việc cần làm |
|---|---|---|
| `applied` | Khớp lịch, đủ cọc → đã tự xác nhận | Không |
| `overpaid` | Chuyển dư | Liên hệ khách hoàn phần dư (thủ công) |
| `underpaid` | Chuyển thiếu cọc | Lịch vẫn chờ; nhắn khách chuyển nốt hoặc thu tại quầy rồi bấm "Ghi nhận thanh toán" |
| `late_payment` | Tiền về **sau khi lịch đã bị hủy/hết hạn** | Lịch gắn nhãn **"⚠ Cần hoàn tiền"** — hoàn tiền thủ công rồi cập nhật `refund_status = 'refunded'` |
| `unmatched` | Không tìm thấy mã booking trong nội dung | Đối chiếu thủ công theo số tiền/giờ giao dịch |
| `wrong_account` | Tiền vào tài khoản khác tài khoản cấu hình | Kiểm tra cấu hình webhook SePay |
| `duplicate` | SePay gọi lại cùng giao dịch | Bình thường |

> **Hoàn tiền không tự động.** SePay chỉ báo biến động số dư; việc hoàn tiền do chủ salon chuyển khoản thủ công.

**Sao lưu:** gói Free của Supabase không có point-in-time recovery. Định kỳ chạy `pg_dump` (Dashboard → Project Settings → Database → Connection string) hoặc dùng tính năng backup của gói trả phí.

---

## 11. Bảo mật — tóm tắt những gì đã làm sẵn

- RLS bật trên mọi bảng. Khách (anon) **không đọc được** `appointments`, `customers`, `payments`, `payment_events`.
- SĐT nhân viên bị ẩn khỏi khách (cấp quyền theo cột).
- Giá/thời lượng do **server tính lại** từ bảng dịch vụ, client không thể sửa giá.
- Tra cứu/hủy khớp **chính xác mã + SĐT**, giới hạn số lần thử sai (chống dò mã).
- Chống spam chiếm khung giờ: mỗi SĐT tối đa **3 lịch đang chờ cọc**, mỗi IP tối đa **20 lần đặt / 10 phút**.
- Tiền/mã/trạng thái thanh toán chỉ **server** ghi (webhook hoặc `admin_mark_paid`); client không gửi các trường này.
- Webhook xác thực API key bằng so sánh thời gian hằng số; chống trùng theo `id` giao dịch.
- Cache nhạy cảm (khách, lịch hẹn) bị xóa khỏi trình duyệt khi admin đăng xuất.

---

## 12. Kiểm thử tích hợp (dành cho lập trình viên)

Ngoài `pnpm test` (45 test chạy không cần backend), có bộ test tích hợp chạy với backend thật:

```bash
IT_URL=<URL API> IT_KEY=<anon JWT> IT_SERVICE_KEY=<service_role JWT> \
  pnpm exec vitest run --config vitest.integration.config.js tests/integration/public.it.js

IT_URL=<URL API> IT_KEY=<JWT của tài khoản admin> IT_SERVICE_KEY=<service_role JWT> \
  pnpm exec vitest run --config vitest.integration.config.js tests/integration/admin.it.js
```

- Dùng **project Supabase riêng cho test** hoặc `npx supabase start` (Docker). **Không chạy trên project đang có khách thật**: test tạo/xóa dữ liệu.
- Trước khi chạy: đã chạy 4 file SQL, và đã nhập `bank_account` ở cấu hình salon (để bật cọc).
- JWT admin: đăng nhập bằng tài khoản admin rồi lấy `access_token` của session.
