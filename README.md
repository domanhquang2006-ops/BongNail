# BongBeauty — Hệ thống đặt lịch & quản trị Salon / Spa

> Website đặt lịch và quản lý cho Salon & Spa (dự án thương mại cá nhân).
> Công nghệ: Vanilla JavaScript ES6+ (Native ES Modules), HTML5, CSS3 (design tokens), Vite. Backend: Supabase (PostgreSQL + Auth + RLS + Edge Functions). Thanh toán: đặt cọc QR VietQR, xác nhận tự động qua webhook SePay.
> Cam kết: không dùng framework giao diện (không React, Vue, Tailwind, Bootstrap JS, jQuery). Thư viện duy nhất ngoài Vite: `@supabase/supabase-js`. Trang Landing giới thiệu nằm ở project riêng; repo này gồm app Đặt lịch, Cổng nhân viên và Quản trị.

## Bộ tài liệu

| Tài liệu | Nội dung |
|---|---|
| [docs/README.md](docs/README.md) | Giới thiệu dự án, bài toán, vai trò, tình trạng hiện tại |
| [docs/workflow.md](docs/workflow.md) | Luồng nghiệp vụ theo từng chức năng (có sơ đồ) |
| [docs/Database.md](docs/Database.md) | Thiết kế cơ sở dữ liệu: ERD, bảng, trigger, RLS, migration |
| [docs/API_DOCUMENT.md](docs/API_DOCUMENT.md) | Thiết kế API: RPC, REST, Edge Function, Storage, mã lỗi |
| [docs/software_architechure_design.md](docs/software_architechure_design.md) | Kiến trúc phần mềm và các quyết định thiết kế |
| [docs/LOCAL_DEV.md](docs/LOCAL_DEV.md) · [docs/SUPABASE_SETUP.md](docs/SUPABASE_SETUP.md) | Chạy backend local · thiết lập Supabase thật |
| [docs/TEST_CASES.md](docs/TEST_CASES.md) · [docs/ES6_USAGE.md](docs/ES6_USAGE.md) · [docs/REQUIREMENTS_CHECKLIST.md](docs/REQUIREMENTS_CHECKLIST.md) | Ca kiểm thử, tra cứu ES6+, checklist yêu cầu |

---

## 1. Tổng quan hệ thống

BongBeauty giải quyết bài toán: *khách đặt lịch online, salon quản lý lịch, thợ làm đúng lịch được giao, tiền cọc được xác nhận tự động.* Hệ thống có ba vai trò dùng chung một nguồn dữ liệu:

| Vai trò | Vào ở đâu | Làm được gì |
|---|---|---|
| **Khách** (`customer`) | `/booking.html`, `/team`, `/me` | Xem dịch vụ, thợ, giờ trống (không cần tài khoản); **hoàn tất đặt lịch bắt buộc đăng nhập**; xem/hủy lịch của mình; ví voucher; theo dõi thợ; thích/bình luận bài đăng |
| **Nhân viên** (`staff`) | `/staff/` | Xem lịch được giao, bấm "Khách đã đến" → "Hoàn thành"; sửa hồ sơ công khai, ảnh đại diện, đăng bài |
| **Quản trị** (`admin`) | `/admin/` | Lịch hẹn, thu tiền mặt, danh mục, dịch vụ, nhân viên, khách hàng, voucher, phân vai trò, cấu hình salon |

Đăng nhập xong mỗi vai trò được đưa tới đúng giao diện. Admin cấp/thu hồi vai trò thợ ở trang **Tài khoản**.

## 2. Cài đặt & khởi chạy

**Yêu cầu:** Node.js ≥ 18 (khuyên dùng 20+), `pnpm`.

```bash
pnpm install        # cài gói phụ thuộc
pnpm run dev        # chạy dev server tại http://localhost:5000
pnpm run build      # biên dịch cho production
pnpm test           # test đơn vị (không cần backend)
```

### Hai chế độ dữ liệu

| | Demo / dev | Chạy thật |
|---|---|---|
| Khi nào | Không có `.env.local` (hoặc `VITE_DATA_MODE=local`) | Có `VITE_SUPABASE_URL` + `VITE_SUPABASE_ANON_KEY` |
| Nguồn dữ liệu | LocalStorage trong trình duyệt | Supabase (PostgreSQL) |
| Đăng nhập, vai trò | Không | Có (Supabase Auth + RLS) |
| Thanh toán SePay | Không | Có (cần cấu hình tài khoản ngân hàng) |
| Vai trò của LocalStorage | Lưu toàn bộ dữ liệu | **Cache** + **bản nháp đặt lịch** 24 giờ + ngôn ngữ/theme |

- Chạy backend thật bằng Supabase local (Docker): xem [docs/LOCAL_DEV.md](docs/LOCAL_DEV.md).
- Thiết lập Supabase thật (migration, Edge Function, SePay): xem [docs/SUPABASE_SETUP.md](docs/SUPABASE_SETUP.md).
- Kiểm thử tích hợp với backend thật: `pnpm test:it`.

### Đường dẫn các phân hệ (dev)

| Trang | Địa chỉ |
|---|---|
| Đặt lịch | `http://localhost:5000/booking.html` |
| Đội ngũ thợ | `http://localhost:5000/team` |
| Trang của tôi | `http://localhost:5000/me` |
| Cổng nhân viên (chỉ chế độ Supabase) | `http://localhost:5000/staff/` |
| Quản trị | `http://localhost:5000/admin/index.html` — các trang con: `appointments`, `categories`, `services`, `staff`, `customers`, `vouchers`, `accounts` |

## 3. Tính năng nghiệp vụ cốt lõi

| # | Tính năng | Tóm tắt |
|---|---|---|
| A | **Availability Engine** (động cơ tính giờ trống) | Chống trùng: `newStart < existingEnd + buffer ∧ newEnd > existingStart`; xét giờ salon, ca/giờ nghỉ/ngày nghỉ của thợ, dịch vụ thợ nhận; kiểm tra lại lúc gửi. DB chốt chặn bằng `EXCLUDE USING gist` |
| B | **Đặt lịch & chống trùng gửi** | 4 bước; server tính lại giá/thời lượng; `idempotencyKey` để gửi lại khi rớt mạng không tạo lịch hai lần |
| C | **Đặt cọc SePay** | QR VietQR đúng số cọc, nội dung = mã booking; webhook → `process_sepay_payment` (idempotent) → lịch tự `confirmed`; quá hạn giữ chỗ tự hủy và nhả giờ; tiền về muộn/thiếu/dư được gắn nhãn cho admin |
| D | **Voucher** | Admin tạo và tặng, hoặc khách tự nhập mã vào ví; khách dùng tối đa 1 voucher/lịch; cọc tính trên giá đã giảm; hủy lịch chưa nhận cọc thì trả phiếu |
| E | **Khách xem lịch và liên hệ admin** | Khách không tự hủy/dời lịch; bấm "Liên hệ admin" gửi yêu cầu vào hộp thư của admin, admin trả lời và hủy lịch ở trang Lịch hẹn (hoàn cọc do salon quyết định, xử lý tay) |
| E2 | **Hộp thư admin** | Admin xem/trả lời yêu cầu của khách; gửi thư (thông báo chuông) tới tất cả tài khoản, mọi khách, mọi thợ hoặc một email |
| E4 | **Dashboard doanh thu** | Admin chọn khoảng (hôm nay, tuần, tháng, năm, toàn thời gian hoặc từ ngày–đến ngày) và nhóm theo ngày/tháng/năm; hai cách xem: *Tổng quan* (biểu đồ + bảng) và *Kế toán* (bảng theo kỳ, thợ, dịch vụ, từng khoản thu); xuất Excel (.xlsx, 4 sheet) đúng khoảng đang xem. Doanh thu tính theo ngày thu tiền (`revenue_report`) |
| E3 | **Bài đăng của khách** | Khách đăng bài kèm ảnh và số sao về dịch vụ trong lịch đã hoàn thành, mỗi dịch vụ một bài; hiện trên hồ sơ thợ |
| F | **Admin tạo lịch trực tiếp** | Cho khách vãng lai/hotline, không bắt cọc; cùng đường `createBooking` nên giữ nguyên mọi quy tắc toàn vẹn |
| G | **Cấu hình salon** | Tên, hotline, giờ mở/đóng, `slot_interval`, `buffer_time`, `% cọc`, thời gian giữ chỗ, cửa sổ hủy, tài khoản ngân hàng |
| H | **Hồ sơ thợ & mạng xã hội thu nhỏ** | Ảnh đại diện, giới thiệu, bài đăng ảnh, theo dõi thợ; tim/bình luận/báo cáo *(đang phát triển, chưa commit)* |
| I | **Thông báo trong app** | Chuông thông báo cho khách, thợ, admin (lịch mới, xác nhận, hủy, nhận tiền…) |
| J | **Chịu mất mạng** | Mọi lựa chọn tự lưu LocalStorage (hết hạn 24 giờ); rớt mạng giữ nguyên dữ liệu, bấm lại là gửi lại |
| K | **Đồng bộ** | Chế độ thật: poll 10–45 giây + khi tab hiện lại/có mạng; chế độ demo: đồng bộ đa tab qua sự kiện `storage` |

Luồng chi tiết từng chức năng: [docs/workflow.md](docs/workflow.md).

## 4. Cấu trúc thư mục

```
BongBeauty/
├── booking.html, team.html, me.html, index.html   # Trang khách
├── staff/index.html                               # Cổng nhân viên
├── admin/*.html                                   # Điểm vào trang quản trị (SPA)
├── src/
│   ├── pages/         # Controller trang khách (booking, team, me, account UI)
│   ├── admin/         # Router + shell + các page quản trị
│   ├── staff/         # Cổng nhân viên
│   ├── services/      # Tầng nghiệp vụ (booking, availability, pricing, payment, voucher...)
│   ├── repositories/  # Truy cập dữ liệu: cache LocalStorage + remote.repository.js (Supabase)
│   ├── core/          # config, store, events, sync
│   ├── lib/           # Supabase client, auth
│   └── components/, styles/, locales/ (VI/EN), utils/, data/ (seed demo)
├── supabase/
│   ├── migrations/    # 13 file SQL (schema → ... → post_interactions)
│   └── functions/sepay-webhook/   # Edge Function nhận webhook SePay
├── scripts/           # Chạy backend local, seed, test tích hợp
├── tests/             # Test đơn vị + tests/integration (cần backend) + tests/sql
├── docs/              # Tài liệu
├── vercel.json        # Rewrite /admin/*, /staff và header bảo mật cho hosting tĩnh
├── env.example        # Mẫu biến môi trường (sao chép thành .env.local)
└── package.json, vite.config.js
```

## 5. Bảo toàn dữ liệu & an toàn hệ thống

- **Chế độ demo:** dữ liệu LocalStorage nằm dưới các khóa có phiên bản (`salon_*_v1`); nút "Đặt lại dữ liệu mẫu" có xác nhận.
- **Chế độ chạy thật:** nút đặt lại dữ liệu mẫu bị gỡ khỏi giao diện và bị chặn ở tầng store; cache nhạy cảm (khách, lịch hẹn) bị xóa khi admin đăng xuất.
- **Server là lớp chặn cuối:** RLS cho mọi bảng, ghi qua RPC `SECURITY DEFINER`, giá do server tính, chống trùng lịch bằng ràng buộc DB, webhook xác thực API Key hoặc HMAC-SHA256. Chi tiết: [docs/Database.md](docs/Database.md), [docs/API_DOCUMENT.md](docs/API_DOCUMENT.md).
- Không commit `.env*`; chỉ `env.example` là mẫu.

## 6. Tình trạng

| Hạng mục | Trạng thái |
|---|---|
| Đặt lịch, SePay, voucher, vai trò, cổng thợ, hồ sơ thợ, thông báo | Đã làm, có test |
| Cọc 50% hoặc trả đủ (giữ chỗ 5 phút), đặt trước tối thiểu 60 phút, nhắc lịch (hôm nay, còn 1 giờ), cảnh báo thợ kín lịch, khóa nút xác nhận tới khi khách đi đủ các bước, `pg_cron` | Đã làm, có test |
| Tim/bình luận/báo cáo bài đăng, đánh giá sao theo dịch vụ, chat mã hóa đầu cuối | Đã làm, có test |
| Deploy frontend (Cloudflare Pages, nhánh `staging`), Edge Function SePay, thông tin ngân hàng thật | Đã làm; đã thử 1 giao dịch SePay thật (15/11/2026) |
| Cấu hình Supabase Site URL | Chưa xác minh |
| Đánh giá (review) thợ sau lịch hoàn thành | Chưa làm (dự kiến Pha 6) |
