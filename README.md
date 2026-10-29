# BONG BEAUTY — SALON BOOKING & ADMIN MANAGEMENT SYSTEM

> **Đồ Án Tốt Nghiệp Chuyên Ngành Web Frontend / JavaScript Nâng Cao**  
> **Công nghệ:** Pure Vanilla JavaScript ES6+, HTML5 Semantic, CSS3 Custom Properties (Design Tokens), Native ES Modules, Vite Dev/Build System.  
> **Dữ liệu:** Supabase (PostgreSQL + RLS + Edge Functions) cho bản chạy thật; LocalStorage cho chế độ demo/dev và làm cache + bản nháp đặt lịch.  
> **Thanh toán:** đặt cọc QR VietQR, xác nhận tự động qua webhook SePay.  
> **Tiêu chí cam kết:** không dùng framework giao diện (không React, Vue, Tailwind, Bootstrap JS, jQuery). Thư viện duy nhất ngoài Vite: `@supabase/supabase-js` . Trang Landing giới thiệu nằm ở project riêng, repo này chỉ gồm app Đặt lịch và Quản trị.

---

## 1. TỔNG QUAN HỆ THỐNG (SYSTEM OVERVIEW)

BongBeauty là hệ thống đặt lịch và quản trị toàn diện cho Salon & Spa cao cấp, gồm 2 phân hệ dùng chung một nguồn dữ liệu (Supabase ở chế độ chạy thật, LocalStorage ở chế độ demo):

1. **Khách hàng Đặt lịch (Customer Booking Portal — `/booking.html`):**
   - Đặt lịch làm đẹp 4 bước chuẩn Luxury Editorial (Chọn dịch vụ, Chọn chuyên viên, Chọn ngày & giờ trống, Nhập thông tin).
   - Động cơ tính toán khung giờ khả dụng thời gian thực (`Availability Engine`) chống trùng lặp (`Anti-overlap Algorithm`).
   - Xem dịch vụ, chuyên viên, giờ trống không cần tài khoản. **Hoàn tất đặt lịch bắt buộc đăng nhập** (chế độ Supabase): khách đăng ký/đăng nhập bằng email + mật khẩu, form đặt lịch được điền sẵn từ hồ sơ, mục **Lịch của tôi** xem và hủy lịch của chính mình. Chế độ demo (LocalStorage) không có tài khoản và vẫn tra cứu bằng Mã đặt lịch (`bookingCode`) + Số điện thoại (`customerPhone`).
   - Ba vai trò: **admin** (quản lý toàn bộ), **staff** (thợ), **customer** (khách). Admin cấp/thu hồi tài khoản thợ trong hộp "Sửa nhân viên"; thợ đăng nhập **Cổng nhân viên** (`/staff/`) để xem lịch được giao cho mình và bấm "Khách đã đến" → "Hoàn thành".
   - **Voucher:** admin tạo mã ưu đãi (giảm % hoặc số tiền, hạn, đơn tối thiểu, tổng lượt) và tặng vào ví khách; khách chọn tối đa 1 voucher khi đặt lịch, giá và **tiền cọc tính trên giá đã giảm**; voucher chào mừng tự vào ví khách mới. Admin đổi vai trò từng tài khoản ở trang **Tài khoản**. Đăng nhập xong mỗi vai trò được đưa tới đúng giao diện.
   - Khách hàng tự hủy lịch hẹn hợp lệ (`pending` hoặc `confirmed`), tự động giải phóng khung giờ tức thì cho khách khác.

2. **Quản trị Salon (Admin Management SPA — `/admin/index.html`):**
   - Single Page Application (SPA) với Native Client-side Router (`AdminRouter`) quản lý History API (`pushState`, `popstate`).
   - App Shell bền vững (`Persistent Shell`: Header, Sidebar, Layout) không bị hủy khi chuyển trang.
   - Quản lý Lịch hẹn (`Appointments`): Tạo lịch trực tiếp cho khách vãng lai / gọi hotline, đổi ngày/giờ/thợ (`Reschedule`), chuyển đổi trạng thái nghiêm ngặt (`Strict Workflow`).
   - Quản lý Danh mục (`Categories`), Dịch vụ (`Services`), Nhân viên & Phân quyền ca trực (`Staff`), Khách hàng & Lịch sử (`Customers`).
   - Cấu hình Vận hành Salon (`Salon Settings`): Giờ mở/đóng cửa, khoảng cách slot, thời gian đệm (`bufferTime`).
   - Đồng bộ đa tab thời gian thực (`Cross-tab Storage Synchronization`) qua sự kiện Native `storage`.

---

## 2. HƯỚNG DẪN CÀI ĐẶT & KHỞI CHẠY (SETUP & RUN)

### Yêu cầu môi trường
- **Node.js:** v18.0.0 trở lên (khuyên dùng Node 20+ hoặc 22+).
- **Trình quản lý gói:** `pnpm` (hoặc `npm` / `yarn`).

### Các bước khởi chạy
```bash
# 1. Di chuyển vào thư mục dự án
cd "d:\DEV\JavaScript\JSproject\BongBeauty"

# 2. Cài đặt các gói phụ thuộc (chỉ phục vụ Vite dev server và build)
pnpm install

# 3. Chạy môi trường phát triển (Development Server)
pnpm run dev
# Mặc định lắng nghe tại: http://localhost:5000/

# 4. Biên dịch kiểm tra mã nguồn cho Production
pnpm run build
```

### Chế độ dữ liệu: Demo (LocalStorage) hay Chạy thật (Supabase)

| | Demo / dev | Chạy thật |
|---|---|---|
| Khi nào | Không có `.env.local` (hoặc `VITE_DATA_MODE=local`) | Có `VITE_SUPABASE_URL` + `VITE_SUPABASE_ANON_KEY` |
| Nguồn dữ liệu | LocalStorage trong trình duyệt | Supabase (PostgreSQL) |
| Đăng nhập admin | Không | Bắt buộc (Supabase Auth + RLS) |
| Thanh toán SePay | Không | Có (cần cấu hình tài khoản ngân hàng) |
| LocalStorage dùng để | Lưu toàn bộ dữ liệu | **Cache** (hiện ngay, xem được khi rớt mạng) + **bản nháp đặt lịch** 24 giờ + ngôn ngữ/theme |

Thiết lập chế độ chạy thật: xem **[docs/SUPABASE_SETUP.md](docs/SUPABASE_SETUP.md)**.

### Kiểm thử

```bash
pnpm test                                   # 45 test đơn vị (không cần backend)
# Kiểm thử tích hợp với backend thật: xem docs/SUPABASE_SETUP.md, mục 12
```

### Đường dẫn truy cập các phân hệ
- **Cổng Khách hàng Đặt lịch:** [http://localhost:5000/booking.html](http://localhost:5000/booking.html)
- **Cổng Nhân viên (thợ, chỉ chế độ Supabase):** `http://localhost:5000/staff/`
- **Cổng Quản trị Salon (Admin SPA):** [http://localhost:5000/admin/index.html](http://localhost:5000/admin/index.html)
  - Quản lý Lịch hẹn: `http://localhost:5000/admin/appointments`
  - Quản lý Dịch vụ: `http://localhost:5000/admin/services`
  - Quản lý Kỹ thuật viên: `http://localhost:5000/admin/staff`
  - Quản lý Khách hàng: `http://localhost:5000/admin/customers`
  - Quản lý Danh mục: `http://localhost:5000/admin/categories`

---

## 3. CÁC TÍNH NĂNG NGHIỆP VỤ CỐT LÕI (CORE FEATURES)

### A. Động cơ Tính Khả Dụng & Chống Trùng Lịch (Availability Engine)
- Thuật toán kiểm tra xung đột thời gian:
  $$\text{Overlap} \iff \text{newStart} < \text{existingEnd} \land \text{newEnd} > \text{existingStart}$$
- Tự động cộng thời gian đệm (`bufferTime`, mặc định 10 phút) giữa các ca phục vụ để kỹ thuật viên dọn dẹp vệ sinh.
- Kiểm tra toàn diện: Ca làm việc (`workShift`: Sáng `09:00 - 15:00`, Chiều `14:00 - 20:00`, Cả ngày `09:00 - 20:00`), ngày nghỉ tuần (`daysOff`), giờ đóng cửa salon, kỹ thuật viên inactive.
- Tái xác thực (`Revalidation`) tại thời điểm submit để ngăn chặn tình trạng chọn xong slot nhưng bị người khác đặt trước.

### B. Admin Tạo Lịch Hẹn Trực Tiếp (Admin Direct Appointment Creation)
- Cho phép lễ tân/quản trị viên tạo lịch trực tiếp cho khách vãng lai tại quầy hoặc gọi điện hotline.
- Hỗ trợ chọn khách hàng sẵn có từ danh bạ hoặc nhập khách hàng mới.
- Tự động lọc danh sách kỹ thuật viên đủ chuyên môn cho toàn bộ dịch vụ đã chọn.
- Sinh danh sách khung giờ trống tự động từ `availabilityEngine`.
- Gọi thống nhất qua `bookingService.createBooking()`, bảo đảm dữ liệu và quy tắc toàn vẹn không bị phá vỡ.

### C. Cấu Hình Thông Số Vận Hành Salon (Salon Settings Management)
- Cho phép thay đổi tên salon, hotline, giờ mở/đóng cửa, khoảng cách slot (`15/30/45/60 phút`), thời gian đệm (`0/5/10/15/20 phút`).
- Kiểm tra tính hợp lệ: Giờ đóng cửa phải sau giờ mở cửa trong cùng ngày.
- Lưu trữ vào `LocalStorage` qua `store.updateSettings()` và phát tán sự kiện `salonStorageUpdated` tức thì tới mọi tab đang mở.

### D. Khách Hàng Xem & Tự Hủy Lịch Hẹn (My Bookings & Self-Cancellation)
- Chế độ Supabase: **Lịch của tôi** liệt kê lịch của chính tài khoản đang đăng nhập; server (RLS + `get_my_booking`/`cancel_my_booking`) không bao giờ trả hay cho hủy lịch của người khác, kể cả khi biết mã đặt lịch.
- Chế độ demo (local): tra cứu an toàn bằng cách yêu cầu khớp chính xác đồng thời cả **Mã đặt lịch** (`bookingCode`, ví dụ: `BB7K3QX2`) và **Số điện thoại** (`customerPhone`).
- Chỉ cho phép tự hủy các lịch ở trạng thái hợp lệ (`pending` hoặc `confirmed`) và **trước giờ hẹn tối thiểu N giờ** (mặc định 2 giờ, chỉnh trong Cấu hình Salon).
- Hộp thoại xác nhận hủy yêu cầu nhập lý do rõ ràng. Khi hủy thành công, khung giờ lập tức được giải phóng trên hệ thống cho khách hàng khác.

### E. Đặt Cọc & Xác Nhận Thanh Toán Tự Động (SePay)
- Sau khi đặt lịch, khách thấy mã QR VietQR (đúng số tiền cọc, nội dung = mã booking) và đồng hồ giữ chỗ.
- SePay báo tiền về → Edge Function `sepay-webhook` → hàm SQL `process_sepay_payment` (idempotent theo mã giao dịch) → lịch tự chuyển **Đã xác nhận**; màn hình khách cập nhật trong vài giây.
- Quá hạn giữ chỗ chưa có tiền: lịch tự hủy và nhả khung giờ. Tiền về muộn/dư/thiếu được gắn nhãn cho admin xử lý (xem docs/SUPABASE_SETUP.md, mục 10).

### F. Chịu Mất Mạng & Bản Nháp Đặt Lịch
- Mọi lựa chọn của khách (dịch vụ, thợ, ngày, giờ, thông tin) tự lưu vào LocalStorage; tải lại trang/đóng tab vẫn khôi phục (hết hạn sau 24 giờ).
- Rớt mạng khi bấm đặt lịch: giữ nguyên dữ liệu, hiện banner; bấm lại là gửi lại với **cùng khóa chống gửi trùng** nên không tạo lịch thứ hai.

### G. Đồng Bộ Đa Tab (Cross-tab Synchronization)
- Lắng nghe sự kiện chuẩn `window.addEventListener('storage', ...)`.
- Khi Quản trị viên duyệt lịch, đổi giờ hoặc hủy lịch ở Tab A, Tab B (khách đang đặt lịch) tự động cập nhật lại danh sách khung giờ trống mà không cần tải lại trang (`Zero Page Reload`).

---

## 4. CẤU TRÚC THƯ MỤC DỰ ÁN (PROJECT STRUCTURE)

```
BongBeauty/
├── staff/index.html               # Điểm vào Cổng Nhân viên (mã nguồn ở src/staff)
├── admin/                         # Điểm vào HTML các trang Admin
│   ├── index.html                 # Dashboard SPA Shell
│   ├── appointments.html          # Route Lịch hẹn
│   ├── categories.html            # Route Danh mục
│   ├── customers.html             # Route Khách hàng
│   ├── services.html              # Route Dịch vụ
│   └── staff.html                 # Route Kỹ thuật viên
├── booking.html                   # Giao diện Đặt lịch Khách hàng
├── index.html                     # Trang chuyển hướng mặc định
├── docs/                          # Tài liệu kỹ thuật đồ án
│   ├── ARCHITECTURE.md            # Tài liệu kiến trúc phân tầng & luồng dữ liệu
│   ├── ES6_USAGE.md               # Bảng tra cứu các tính năng ES6+ sử dụng trong code
│   └── REQUIREMENTS_CHECKLIST.md  # Barem chấm điểm 9 nhóm A-I (100 điểm)
├── src/
│   ├── admin/                     # Mã nguồn phía Quản trị
│   │   ├── pages/                 # Các Page Module chuẩn vòng đời (mount / unmount)
│   │   ├── router/                # Native SPA Router (History API)
│   │   ├── shell/                 # Persistent App Shell (Header, Sidebar, Layout)
│   │   └── main.js                # Điểm khởi chạy Admin SPA
│   ├── components/                # UI Components thuần (Modal, Toast, Sidebar)
│   ├── core/                      # Trạng thái toàn cục (Store Coordinator, Event Bus)
│   ├── data/                      # Dữ liệu mẫu ban đầu (seed.json)
│   ├── locales/                   # Hệ thống Đa ngôn ngữ (i18n VI / EN)
│   ├── pages/                     # Page Controller cho giao diện Khách hàng
│   ├── repositories/              # Tầng Repository (đọc cache đồng bộ, ghi async) + remote.repository.js (Supabase)
│   ├── lib/                       # Supabase client, Auth
│   ├── services/                  # Tầng Nghiệp vụ (Pricing, Availability, Validation, Booking)
│   ├── styles/                    # Hệ thống CSS Design System (Tokens, Reset, Base, Components)
│   └── utils/                     # Tiện ích định dạng tiền tệ, ngày tháng, scroll-lock, a11y
├── supabase/
│   ├── migrations/                # 7 file SQL: schema, hàm nghiệp vụ, RLS, seed, cron, tài khoản & vai trò, voucher
│   └── functions/sepay-webhook/   # Edge Function nhận webhook SePay
├── tests/                         # Test đơn vị + tests/integration (cần backend)
├── vercel.json, public/_redirects # Rewrite /admin/* cho hosting tĩnh
├── env.example                    # Mẫu biến môi trường (sao chép thành .env.local)
├── package.json
└── vite.config.js
```

---

## 5. CAM KẾT BẢO TỒN DỮ LIỆU & AN TOÀN HỆ THỐNG
- Chế độ demo: dữ liệu trong `LocalStorage` được cô lập dưới các khóa có phiên bản (`salon_*_v1`); nút **"Đặt lại dữ liệu mẫu"** có xác nhận để khôi phục trạng thái sạch.
- Chế độ chạy thật: nút đặt lại dữ liệu mẫu bị **gỡ khỏi giao diện và bị chặn ở tầng store** để không thể xóa dữ liệu thật. Cache nhạy cảm (khách, lịch hẹn) bị xóa khỏi trình duyệt khi admin đăng xuất.
- Bảo mật phía server (RLS, giá do server tính, chống trùng lịch bằng ràng buộc DB, webhook xác thực API key): xem docs/SUPABASE_SETUP.md, mục 11.
