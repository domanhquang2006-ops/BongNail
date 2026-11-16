# BongBeauty — Hệ thống đặt lịch & quản trị Salon / Spa

> Tài liệu giới thiệu dự án (project introduction).
> Bộ tài liệu đi kèm: [workflow.md](workflow.md) · [Database.md](Database.md) · [API_DOCUMENT.md](API_DOCUMENT.md) · [software_architechure_design.md](software_architechure_design.md)
> Hướng dẫn cài đặt chi tiết: [README.md gốc](../README.md) · [LOCAL_DEV.md](LOCAL_DEV.md) · [SUPABASE_SETUP.md](SUPABASE_SETUP.md)

---

## 1. Giới thiệu dự án

**BongBeauty** là website cho một Salon & Spa làm đẹp, giải quyết bài toán: *khách đặt lịch online, salon quản lý lịch, thợ làm đúng lịch được giao, tiền cọc được xác nhận tự động*.

| Bài toán thực tế (problem) | Cách hệ thống giải quyết (solution) |
|---|---|
| Khách gọi điện đặt lịch, dễ nhầm/trùng giờ | Khách tự chọn dịch vụ → thợ → ngày → giờ trống; DB chống trùng lịch bằng ràng buộc `EXCLUDE` |
| Khách đặt rồi "bùng" (no-show — vắng mặt không báo) | Đặt cọc QR VietQR, giữ chỗ có hạn; quá hạn chưa cọc thì tự hủy, nhả giờ |
| Lễ tân đối soát tiền thủ công | Webhook SePay tự khớp mã booking, tự chuyển lịch sang "Đã xác nhận" |
| Salon khó quản lý thợ, dịch vụ, khuyến mãi | Trang Admin: lịch hẹn, danh mục, dịch vụ, nhân viên, khách hàng, voucher, tài khoản |
| Thợ không biết hôm nay làm gì | Cổng nhân viên `/staff/`: xem lịch được giao, bấm "Khách đã đến" → "Hoàn thành" |
| Khách khó chọn thợ | Trang Đội ngũ `/team`: hồ sơ thợ, bài đăng ảnh, theo dõi (follow) |

## 2. Đối tượng sử dụng (actors — các vai trò)

| Vai trò | Là ai | Vào ở đâu | Làm được gì (tóm tắt) |
|---|---|---|---|
| **Khách vãng lai** (`anon`) | Chưa đăng nhập | `/booking.html`, `/team` | Xem dịch vụ, thợ, giờ trống; xem hồ sơ thợ. **Không** hoàn tất đặt lịch được |
| **Khách hàng** (`customer`) | Đã đăng ký | `/booking.html`, `/me` | Đặt lịch, xem lịch và liên hệ admin, ví voucher (nhập mã), theo dõi thợ, thích/bình luận, đăng bài kèm đánh giá |
| **Nhân viên** (`staff`) | Thợ | `/staff/` | Xem lịch được giao, check-in/hoàn thành, sửa hồ sơ công khai, đăng bài ảnh |
| **Quản trị** (`admin`) | Chủ/lễ tân | `/admin/` | Toàn quyền: lịch hẹn, thu tiền mặt, danh mục, dịch vụ, nhân viên, khách, voucher, phân vai trò, cấu hình salon |
| **SePay** (hệ thống ngoài) | Cổng báo tiền ngân hàng | Webhook | Báo tiền về → hệ thống tự xác nhận cọc |

## 3. Chức năng chính

1. **Đặt lịch 4 bước:** chọn dịch vụ → chọn chuyên viên (hoặc "bất kỳ") → chọn ngày & giờ trống → nhập thông tin.
2. **Tính giờ trống (Availability Engine):** xét giờ mở cửa, ca/giờ nghỉ/ngày nghỉ của thợ, thời gian đệm (buffer) giữa hai khách.
3. **Đặt cọc & thanh toán tự động:** QR VietQR + đồng hồ giữ chỗ + webhook SePay.
4. **Voucher:** admin tạo và tặng; khách dùng tối đa 1 voucher/lịch; cọc tính trên giá đã giảm.
5. **Hủy lịch:** khách không tự hủy/dời lịch; gửi yêu cầu cho admin qua "Liên hệ admin", admin xử lý (hoàn cọc thủ công).
6. **Quản trị Salon:** SPA (Single Page Application — ứng dụng một trang) gồm Dashboard (báo cáo doanh thu, xuất Excel), Lịch hẹn, Danh mục, Dịch vụ, Nhân viên, Khách hàng, Voucher, Tài khoản.
7. **Cổng nhân viên:** lịch được giao, hồ sơ, ảnh đại diện, bài đăng.
8. **Mạng xã hội thu nhỏ:** theo dõi thợ, thích và bình luận bài đăng, báo cáo bình luận *(tính năng bình luận/tim đang phát triển — migration `20261105000001_post_interactions.sql` chưa commit)*.
9. **Thông báo trong app:** chuông thông báo cho khách, thợ, admin (lịch mới, xác nhận, hủy, nhận tiền…).
10. **Chịu mất mạng:** bản nháp đặt lịch lưu 24 giờ; gửi lại dùng cùng khóa chống trùng (`idempotencyKey`).
11. **Đa ngôn ngữ & giao diện:** Việt/Anh, sáng/tối.

## 4. Công nghệ sử dụng (tech stack)

| Lớp | Công nghệ | Ghi chú |
|---|---|---|
| Giao diện | HTML5, CSS3 (design tokens), **Vanilla JavaScript ES6+** (ES Modules) | Không React/Vue/Tailwind/jQuery |
| Build/dev | **Vite 5** | Dev server cổng 5000 |
| Backend | **Supabase**: PostgreSQL + Auth (GoTrue) + PostgREST + Storage + Edge Functions | Chỉ thư viện `@supabase/supabase-js` |
| Bảo mật dữ liệu | Row Level Security (RLS — bảo mật theo từng dòng) + hàm `SECURITY DEFINER` | Xem [Database.md](Database.md) |
| Thanh toán | VietQR + webhook **SePay** (Edge Function Deno) | Xem [API_DOCUMENT.md](API_DOCUMENT.md) |
| Kiểm thử | **Vitest** + jsdom (đơn vị), test tích hợp với Supabase local, test SQL | `pnpm test`, `pnpm test:it` |
| Triển khai | Hosting tĩnh (Vercel/Cloudflare Pages), Supabase Cloud | `vercel.json` |

## 5. Hai chế độ dữ liệu

| | Demo (`local`) | Chạy thật (`supabase`) |
|---|---|---|
| Điều kiện | Không có `.env.local` hoặc `VITE_DATA_MODE=local` | Có `VITE_SUPABASE_URL` + `VITE_SUPABASE_ANON_KEY` |
| Dữ liệu | LocalStorage trình duyệt | PostgreSQL (Supabase) |
| Đăng nhập, vai trò, thanh toán | Không | Có |
| Vai trò của LocalStorage | Nơi lưu tất cả | Chỉ là cache + bản nháp + tùy chọn giao diện |

## 6. Chạy nhanh

```bash
pnpm install
pnpm run dev          # http://localhost:5000
pnpm test             # test đơn vị
```

Chạy với backend thật (Supabase local bằng Docker): xem [LOCAL_DEV.md](LOCAL_DEV.md).

| Trang | Địa chỉ |
|---|---|
| Đặt lịch | `/booking.html` |
| Đội ngũ thợ | `/team` |
| Trang của tôi (khách) | `/me` |
| Cổng nhân viên | `/staff/` |
| Quản trị | `/admin/` (con: `appointments`, `categories`, `services`, `staff`, `customers`, `vouchers`, `accounts`) |

## 7. Cấu trúc thư mục rút gọn

```
BongBeauty/
├── booking.html, team.html, me.html     # Trang khách
├── staff/index.html                     # Cổng nhân viên
├── admin/*.html                         # Điểm vào trang quản trị (SPA)
├── src/
│   ├── pages/        # Controller trang khách (booking, team, me, account UI)
│   ├── admin/        # Router + shell + các page quản trị
│   ├── staff/        # Cổng nhân viên
│   ├── services/     # Nghiệp vụ (booking, availability, pricing, payment, voucher...)
│   ├── repositories/ # Truy cập dữ liệu (cache LocalStorage + remote Supabase)
│   ├── core/         # config, store, events, sync
│   ├── lib/          # supabase client, auth
│   └── components/, styles/, locales/, utils/
├── supabase/
│   ├── migrations/   # 13 file SQL (schema → ... → post_interactions)
│   └── functions/sepay-webhook/
├── tests/            # đơn vị + integration + sql
└── docs/             # tài liệu
```

## 8. Tình trạng hiện tại & giới hạn đã biết

| Hạng mục | Trạng thái |
|---|---|
| Đặt lịch, thanh toán SePay, voucher, vai trò, cổng thợ, hồ sơ thợ, thông báo | Đã làm, có test |
| Tim/bình luận/báo cáo bài đăng, đánh giá sao theo dịch vụ, chat mã hóa đầu cuối | Đã làm, có test |
| Triển khai frontend lên hosting (Cloudflare Pages, nhánh `staging`) | Đã làm |
| Cấu hình Supabase Site URL | Chưa xác minh |
| Deploy Edge Function SePay + nhập thông tin ngân hàng thật | Đã làm; đã thử 1 giao dịch thật (15/11/2026) |
| Đánh giá (review) thợ sau khi hoàn thành lịch | Chưa làm (dự kiến Pha 6, xem `software_architechure_design.md` mục 11) |
| Landing page giới thiệu | Nằm ở project riêng, repo này chỉ có app Đặt lịch + Quản trị |
