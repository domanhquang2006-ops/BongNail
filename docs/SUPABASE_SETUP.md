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

## 2. Chạy 7 file SQL (theo đúng thứ tự)

Vào **SQL Editor → New query**. Mở lần lượt từng file trong thư mục `supabase/migrations/`, dán toàn bộ nội dung, bấm **Run**:

| Thứ tự | File | Việc làm |
|---|---|---|
| 1 | `20261027000001_schema.sql` | Tạo bảng, ràng buộc, **chống trùng lịch (EXCLUDE)**, trigger |
| 2 | `20261027000002_functions.sql` | Hàm nghiệp vụ: đặt lịch, xử lý webhook SePay, ghi nhận tiền mặt |
| 3 | `20261027000003_rls.sql` | Phân quyền (RLS): khách chỉ đọc catalog, admin toàn quyền |
| 4 | `20261027000004_seed.sql` | Nạp danh mục/dịch vụ/thợ mẫu (không có khách/lịch giả) |
| 5 | `20261029000001_accounts_roles.sql` | **Tài khoản & vai trò** (admin / staff / customer): `user_profiles`, **đặt lịch bắt buộc đăng nhập**, Lịch của tôi (`get_my_booking`, `cancel_my_booking`), SĐT nhân viên sang `staff_contacts` |
| 6 | `20261030000001_vouchers.sql` | **Voucher**: bảng `vouchers` + ví `customer_vouchers`, áp voucher khi đặt lịch (cọc tính trên giá đã giảm), trả phiếu khi hủy, tặng voucher, voucher chào mừng mẫu `WELCOME10` (đang **tạm ngưng**) |
| 7 | `20261031000001_staff_self_setup.sql` | **Thợ tự thiết lập hồ sơ**: cấp vai trò Nhân viên không cần chọn hồ sơ thợ (hệ thống tự tạo hồ sơ **ẩn**), thợ tự đặt tên + chọn dịch vụ mình làm (`staff_update_my_profile`) |
| 8 trở đi | `20261101000001_…` đến `20261116000004_customer_posts.sql` | Các file còn lại trong `supabase/migrations/`: chạy tiếp **lần lượt theo thứ tự tên file** (ảnh và hồ sơ thợ, thông báo, chat, đánh giá, quy tắc đặt lịch, cọc, nhắc lịch, `pg_cron`, hộp thư hỗ trợ, bài đăng của khách…). Danh sách đầy đủ ở `docs/Database.md` (bảng migration) |

Mỗi file phải báo **Success**. Chạy lại chính file đó không gây lỗi (idempotent).

> **Chỉ chạy tiến (forward-only).** Không chạy lại file 2 *sau* file 5, và không chạy lại file 5 *sau* file 6 hoặc file 7: các file cũ định nghĩa lại `create_booking`, `appointment_to_json`, `_link_customer_account`, `admin_set_role` theo bản cũ và sẽ ghi đè hành vi mới (mất voucher, mất việc tự tạo hồ sơ thợ). Muốn chạy lại thì chạy lần lượt cả chuỗi 2 → 5 → 6 → 7. Với project đã chạy file 1–4 từ trước, chỉ cần chạy thêm **file 5, rồi file 6, rồi file 7** — admin đang có trong `admin_users` được tự chuyển thành vai trò `admin`, SĐT nhân viên được chuyển sang `staff_contacts` và cột `staff.phone` bị bỏ.

**Kiểm tra nhanh:** Table Editor phải thấy các bảng `salon_settings, categories, services, staff, staff_contacts, customers, appointments, payments, payment_events, user_profiles` (và `admin_users`, `lookup_attempts` còn lại nhưng không còn dùng).

### Bật dọn giữ chỗ tự động (khuyến nghị)

1. Dashboard → **Database → Extensions** → bật **pg_cron**.
2. SQL Editor → chạy `20261113000002_cron_jobs.sql` (hẹn hai job mỗi phút: hủy lịch chờ cọc quá hạn và tạo nhắc lịch; thay file `20261027000005_cron.sql` cũ).

Bỏ qua bước này vẫn an toàn (hệ thống tự dọn khi có người đặt/tra cứu), nhưng bảng admin sẽ "sạch" hơn khi có cron.

---

## 3. Auth: bật đăng ký cho khách + cấp quyền admin

Có 3 vai trò, lưu ở `public.user_profiles.role`: **admin** (quản lý toàn bộ), **staff** (thợ, chỉ thấy/xử lý lịch được giao), **customer** (khách, đặt lịch & xem lịch của mình).

1. **Authentication → Sign In / Providers** (tên mục có thể hơi khác tùy phiên bản giao diện) → **BẬT "Allow new users to sign up"** để khách tự tạo tài khoản.
   An toàn vì mọi tài khoản mới **luôn là `customer`**: vai trò do trigger trong DB gán, client không có quyền sửa (`user_profiles` chỉ cấp quyền đọc).
2. **Email**: giai đoạn đầu để **tắt "Confirm email"** (khách đăng ký xong dùng được ngay). SMTP mặc định của Supabase bị giới hạn vài thư mỗi giờ nên **không dùng được cho khách thật**; khi muốn bật xác nhận email, hãy cấu hình SMTP riêng (Project Settings → Authentication → SMTP) rồi mới bật. Hệ thống đã xử lý cả hai trường hợp (SĐT khai lúc đăng ký được lưu ở lần đăng nhập đầu sau khi xác nhận).
3. **Tài khoản admin**:
   - Project đã có admin trong `admin_users` từ trước: file 5 tự chuyển thành vai trò `admin`, không cần làm gì thêm.
   - Project mới: **Authentication → Users → Add user → Create new user** (email + mật khẩu mạnh, tick **Auto Confirm User**), rồi SQL Editor chạy (thay email của bạn):

```sql
update public.user_profiles set role = 'admin' where email = 'email-admin-cua-ban@example.com';
```

Muốn thêm admin khác: lặp lại bước 3.

**Đổi vai trò từng tài khoản — không cần SQL:** vào Admin → **🔑 Tài khoản**: thấy mọi tài khoản (email, họ tên, SĐT, vai trò), bấm **Đổi vai trò** để đặt Khách hàng / Nhân viên (mặc định hệ thống **tự tạo hồ sơ thợ mới**, đang ẩn với khách; hoặc gắn vào một hồ sơ thợ chưa có tài khoản) / Quản trị viên. Không tự đổi vai trò của chính mình; mỗi hồ sơ thợ chỉ gắn một tài khoản. (Chỉ tài khoản admin **đầu tiên** cần SQL ở bước 3.)

**Đăng nhập tự chuyển đúng giao diện:** đăng nhập xong, admin được đưa tới `/admin`, thợ tới `/staff/`, khách ở lại trang đặt lịch — dù đăng nhập từ trang nào (đặt lịch, `/staff/` hay `/admin`).

**Thợ mới — luồng khuyến nghị (thợ tự thiết lập):**
1. Thợ tự đăng ký tài khoản ở trang đặt lịch (Đăng nhập → Tạo tài khoản) bằng email của mình.
2. Admin vào **🔑 Tài khoản → Đổi vai trò → Nhân viên**, giữ mặc định "➕ Tạo hồ sơ thợ mới" → Lưu. Hệ thống tự tạo hồ sơ thợ **trống và ẩn với khách** (khách chưa đặt được thợ này).
3. Thợ đăng nhập **`/staff/` → tab Hồ sơ**: đặt tên hiển thị và tick các dịch vụ mình làm (giá và danh mục chỉ để xem, thợ không sửa được) → **Lưu hồ sơ**.
4. Admin vào **Nhân viên**, xem dịch vụ thợ đã chọn, đặt **giờ làm / ngày nghỉ**, rồi **bật hoạt động** → từ lúc đó khách chọn được thợ này.
5. Thu hồi: **Tài khoản → Đổi vai trò → Khách hàng**. Hồ sơ thợ vẫn còn (không ai đăng nhập vào được nữa); nếu không muốn khách đặt thợ này nữa, hãy **Tạm ngưng** hồ sơ ở trang Nhân viên.

**Tài khoản nhân viên (thợ) — cách khác, gắn vào hồ sơ thợ có sẵn (ngay trong hồ sơ thợ):**
1. Thợ tự đăng ký tài khoản ở trang đặt lịch (Đăng nhập → Tạo tài khoản) bằng email của mình.
2. Admin vào **Nhân viên → ✏️ Sửa** hồ sơ thợ đó → mục **🔑 Tài khoản đăng nhập cổng nhân viên** → nhập email của thợ → **Cấp quyền nhân viên**. Có hiệu lực ngay (không cần bấm Lưu); bảng nhân viên hiện nhãn 🔑 email.
3. Thợ đăng nhập tại **`/staff/`** (trang đặt lịch cũng có nút "🧰 Cổng nhân viên" trong hộp Tài khoản): xem lịch **được giao cho mình** (Hôm nay / Sắp tới / Lịch sử), bấm **Khách đã đến** rồi **Hoàn thành** (mỗi nút bấm 2 lần để xác nhận, tránh bấm nhầm). Thợ **không** xác nhận/hủy/đổi giờ/thu tiền — các việc đó vẫn do admin.
4. Thu hồi: cùng chỗ đó → **Thu hồi quyền** (tài khoản trở lại là khách). Muốn xóa hồ sơ thợ đang có tài khoản thì phải thu hồi trước.

Mỗi hồ sơ thợ gắn được với **một** tài khoản; một tài khoản chỉ là một thợ. Tài khoản nhân viên không đặt lịch được (dùng tài khoản khách riêng nếu cần).

### Voucher (Admin → 🎟️ Voucher)
1. **Tạo voucher**: mã (chữ HOA/số), tên, giảm theo % (có thể đặt mức giảm tối đa) hoặc số tiền, đơn tối thiểu, ngày bắt đầu/hết hạn, tổng lượt dùng, bật/tắt.
2. **Tặng vào ví khách**: nút 🎁 **Tặng** → một khách (theo SĐT) hoặc **tất cả khách**. Mỗi khách một phiếu/voucher, dùng một lần; tặng lại không nhân đôi.
3. **Voucher chào mừng**: bật "Tự tặng khi đăng ký" — khách mới nhận ngay khi tài khoản có hồ sơ khách hàng lần đầu (khách cũ cần bấm Tặng → tất cả). Có sẵn mẫu `WELCOME10` (giảm 10%, tối đa 50.000 đ, đơn từ 200.000 đ) đang **tạm ngưng**: sửa nội dung rồi bấm ▶ Bật khi muốn dùng.
4. **Khách dùng**: trang đặt lịch có ô "🎟 Voucher ưu đãi" (chỉ khi đã đăng nhập), tối đa 1 voucher/lịch; giá hiển thị đã giảm. **Tiền cọc tính trên giá sau giảm.** Mục Tài khoản → "🎟 Voucher của tôi" xem cả phiếu đã dùng/hết hạn.
5. **Hủy lịch chưa nhận tiền** (khách hủy, admin hủy, hết hạn giữ chỗ) → phiếu trả lại ví. **Đã nhận cọc rồi hủy** → phiếu **không** trả (tiền cần hoàn thủ công).
6. Voucher đã tặng không xóa được (dùng **Tắt**). Sửa voucher chỉ ảnh hưởng các lần dùng sau; lịch đã đặt giữ nguyên số tiền đã giảm. Admin đặt lịch tại quầy **không** áp voucher.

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
- **Chọn MỘT kiểu chứng thực** (hàm hỗ trợ cả hai, xem `supabase/functions/sepay-webhook/auth.ts`):
  - **API Key:** secret `SEPAY_WEBHOOK_KEY` như trên; SePay gửi `Authorization: Apikey <khóa>`.
  - **HMAC-SHA256** (SePay khuyến nghị: bảo đảm cả người gửi lẫn nội dung không bị sửa): `npx supabase secrets set SEPAY_WEBHOOK_SECRET=<Secret Key của webhook>`; SePay gửi `X-SePay-Signature: sha256=<hex>` và `X-SePay-Timestamp`; chữ ký là HMAC-SHA256 của `<timestamp>.<thân thô>`, timestamp lệch quá 5 phút bị từ chối.
  - Đổi mã hàm xong phải triển khai lại: `npx supabase functions deploy sepay-webhook --no-verify-jwt`.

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
   - **Kiểu chứng thực:** API Key → nhập đúng chuỗi `SEPAY_WEBHOOK_KEY`; hoặc **HMAC-SHA256** → đặt secret `SEPAY_WEBHOOK_SECRET` bằng đúng Secret Key của webhook (xem bước 5).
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
| Cọc (%) | Mặc định 50. Đặt 0 để tắt thanh toán online |
| Giữ chỗ (phút) | Mặc định 5. Quá hạn chưa thấy tiền → tự hủy, nhả slot |
| Hủy trước (giờ) | Mặc định 2. *Không còn tác dụng với khách:* khách không tự hủy nữa (liên hệ admin); giá trị này giữ lại trong cấu hình cũ |

> Chưa nhập ngân hàng + số tài khoản ⇒ hệ thống **tự tắt cọc online** (khách đặt bình thường, trả tại quầy; Admin thấy khung nhắc vàng ở trang Lịch hẹn). Khi đã bật, khách tự chọn **Cọc theo %** hoặc **Thanh toán toàn bộ** (không chọn sẵn) trước khi xác nhận đặt lịch.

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

- [ ] `/booking.html` hiển thị dịch vụ/thợ khi **chưa đăng nhập**; `/admin` bắt đăng nhập; tài khoản **khách** đăng nhập `/admin` bị từ chối.
- [ ] Chưa đăng nhập, chọn dịch vụ + giờ rồi bấm "Xác nhận" → hiện hộp thoại Đăng nhập/Tạo tài khoản, lựa chọn còn nguyên (tải lại trang vẫn còn).
- [ ] Tạo tài khoản khách mới → form đặt lịch được điền sẵn họ tên/SĐT/email → đặt lịch thử → thấy QR + đếm ngược 15:00.
- [ ] **Lịch của tôi** hiện lịch vừa đặt; hủy được (có lý do); tài khoản khách khác **không** thấy lịch này.
- [ ] Đăng nhập bằng tài khoản admin ở trang đặt lịch → tự sang `/admin`; tài khoản thợ → tự sang `/staff/`.
- [ ] Admin → Tài khoản: đổi vai trò một tài khoản thử, rồi đổi lại.
- [ ] Admin → Voucher: tạo voucher thử, tặng cho tài khoản thử; khách đặt lịch với voucher → giá và **tiền cọc trong QR** là số sau giảm; hủy lịch chưa trả tiền → phiếu về ví.
- [ ] Cấp quyền nhân viên cho một thợ (mục 3) → thợ đăng nhập `/staff/` thấy đúng lịch của mình, "Khách đã đến" → "Hoàn thành" cập nhật trạng thái bên Admin; thợ khác không thấy lịch này.
- [ ] Thợ mới: admin đổi vai trò Nhân viên (tự tạo hồ sơ ẩn) → thợ vào `/staff/` tab **Hồ sơ**, chọn dịch vụ, Lưu → khách **chưa** đặt được thợ này → admin đặt giờ làm và bật hoạt động → khách đặt được đúng thợ đó.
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

- RLS bật trên mọi bảng. Người chưa đăng nhập (anon) chỉ đọc catalog và khung giờ bận ẩn danh; **không** đặt/xem/hủy được lịch.
- Khách đã đăng nhập chỉ đọc được **lịch và hồ sơ khách của chính mình**; không đọc `payments`, `payment_events`, `staff_contacts`.
- Vai trò (`admin`/`staff`/`customer`) do DB quản lý; tài khoản đăng ký mới luôn là `customer`, không ai tự nâng quyền được.
- SĐT nhân viên nằm ở bảng riêng `staff_contacts` (chỉ admin đọc/ghi), không còn trong bảng `staff` mà khách đọc được.
- Thợ chỉ **ghi** được tên hiển thị và dịch vụ mình làm (RPC `staff_update_my_profile`, chỉ chọn dịch vụ đang có trong danh mục); không sửa được giá, danh mục, giờ làm, ngày nghỉ hay trạng thái hoạt động.
- Giá/thời lượng do **server tính lại** từ bảng dịch vụ, client không thể sửa giá hay bỏ cọc (`skipDeposit` chỉ có tác dụng với admin).
- Xem/hủy lịch theo **tài khoản** (khớp `customer_id` của người đăng nhập), không còn tra cứu bằng mã + SĐT nên không còn dò mã.
- Chống spam chiếm khung giờ: mỗi SĐT tối đa **3 lịch đang chờ cọc**, mỗi IP tối đa **20 lần đặt / 10 phút**.
- Tiền/mã/trạng thái thanh toán chỉ **server** ghi (webhook hoặc `admin_mark_paid`); client không gửi các trường này.
- Webhook xác thực API key bằng so sánh thời gian hằng số; chống trùng theo `id` giao dịch.
- Cache nhạy cảm (khách, lịch hẹn) bị xóa khỏi trình duyệt khi admin đăng xuất.

---

## 12. Kiểm thử tích hợp (dành cho lập trình viên)

Ngoài `pnpm test` (158 test chạy không cần backend), có bộ test tích hợp chạy với backend thật:

```bash
IT_URL=<URL API> IT_KEY=<access token tài khoản KHÁCH> IT_ANON_KEY=<anon key> IT_SERVICE_KEY=<service_role JWT> \
  pnpm exec vitest run --config vitest.integration.config.js tests/integration/customer.it.js

IT_URL=<URL API> IT_KEY=<access token tài khoản ADMIN> IT_SERVICE_KEY=<service_role JWT> \
  pnpm exec vitest run --config vitest.integration.config.js tests/integration/admin.it.js

IT_URL=<URL API> IT_KEY=<access token tài khoản sẽ làm thợ> IT_ADMIN_KEY=<access token ADMIN> \
IT_ADMIN_EMAIL=<email admin> IT_STAFF_EMAIL=<email tài khoản thợ> IT_STAFF2_EMAIL=<email một tài khoản khách khác> \
IT_SERVICE_KEY=<service_role JWT> \
  pnpm exec vitest run --config vitest.integration.config.js tests/integration/staff.it.js

IT_URL=<URL API> IT_KEY=<access token tài khoản KHÁCH> IT_ADMIN_KEY=<access token ADMIN> \
IT_ANON_KEY=<anon key> IT_SERVICE_KEY=<service_role JWT> \
  pnpm exec vitest run --config vitest.integration.config.js tests/integration/voucher.it.js
```

Kịch bản SQL kiểm tra quyền và nghiệp vụ hồ sơ thợ (37 ca; chạy trong một transaction rồi `ROLLBACK`; cần `psql` 13 trở lên và tài khoản kết nối có quyền superuser; **chỉ dùng DB thử nghiệm**):

```bash
psql "$DATABASE_URL" -f tests/sql/staff_self_setup.test.sql \
  -v admin_email=<email admin> -v grant_email=<email khách A> \
  -v link_email=<email khách B> -v plain_email=<email khách C, đã có SĐT dạng 0xxxxxxxxx>
```

Mong đợi 37 dòng `PASS` và không có `FAIL` (xem phần hướng dẫn ở đầu file).

- Dùng **project Supabase riêng cho test** hoặc `npx supabase start` (Docker). **Không chạy trên project đang có khách thật**: test tạo/xóa dữ liệu.
- Trước khi chạy: đã chạy 7 file SQL, và đã nhập `bank_account` ở cấu hình salon (để bật cọc).
- `IT_KEY` là `access_token` của session đăng nhập thật (tài khoản khách: vai trò `customer`; tài khoản admin: vai trò `admin` trong `user_profiles`). Tạo bằng cách đăng nhập rồi lấy `access_token`, hoặc gọi `POST <URL>/auth/v1/token?grant_type=password`.
- Chạy `admin.it.js` trước `customer.it.js` và `staff.it.js`: các bài kiểm tra "không xem/đổi được lịch của người khác" cần có sẵn lịch của người khác trong DB thử nghiệm. `staff.it.js` tự thu hồi quyền thợ ở cuối và chạy lại được nhiều lần (khối Pha 3b của nó tự tạo rồi tự xóa hồ sơ thợ thử). Test đặt lịch vào các khung giờ cố định nên muốn chạy lại cần dọn lịch cũ (hoặc dùng DB mới).
