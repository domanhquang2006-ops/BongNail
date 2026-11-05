# Chạy BongBeauty với Supabase local (một lệnh)

Bộ Supabase thật chạy trong Docker bằng Supabase CLI: Postgres, Auth, REST, **Storage**, **Realtime** và cổng Kong. Dùng để dev và test **không đụng Supabase thật**.

## Yêu cầu
- Docker Desktop đang chạy (cấp tối thiểu khoảng 2 GB RAM cho Docker; bộ này dùng khoảng 0,7 GB).
- `pnpm install` (cài kèm Supabase CLI, tải một lần khoảng 66 MB).

## Lệnh thường dùng
| Lệnh | Việc |
|---|---|
| `pnpm db:start` | Dựng bộ Supabase local và áp toàn bộ `supabase/migrations/*`. Lần đầu có thể lâu vì Docker tải image |
| `pnpm db:seed` | Tạo 3 tài khoản thử và cấu hình ngân hàng thử (chạy lại không lỗi) |
| `pnpm dev:local` | Chạy app tại `http://localhost:5110` trỏ vào DB local (biến môi trường ghi đè `.env`, không đụng DB thật) |
| `pnpm test:it` | Chạy test tích hợp trên DB local. Chỉ một số bộ: `pnpm test:it notifications interactions` |
| `pnpm db:reset` | Xóa sạch DB local, áp lại migration, seed lại tài khoản thử |
| `pnpm db:stop` | Tắt bộ Supabase local (dữ liệu vẫn giữ trong volume Docker) |
| `pnpm db:start:full` | Như `db:start` nhưng thêm Studio (xem bảng tại `http://127.0.0.1:55323`), tốn thêm khoảng 0,3 GB |

Lần đầu: `pnpm db:start`, rồi `pnpm db:seed`, rồi `pnpm dev:local`.

## Cổng
Tránh bộ Supabase mặc định (54321–54324) để chạy được song song dự án khác.

| Dịch vụ | Cổng |
|---|---|
| API (Kong: `/rest/v1`, `/auth/v1`, `/storage/v1`) | 55321 |
| Postgres | 55322 |
| Studio (chỉ khi `db:start:full`) | 55323 |
| App (vite) | 5110 |

## Tài khoản thử (chỉ có trên DB local)
Mật khẩu chung: `Local-Dev-1234` (giá trị thử cục bộ, định nghĩa trong `scripts/local-env.mjs`, không dùng cho Supabase thật).

| Vai trò | Email | Vào |
|---|---|---|
| Admin | `admin@bongbeauty.local` | `/admin/` |
| Nhân viên (gắn thợ `stf_001`) | `staff@bongbeauty.local` | `/staff/` |
| Khách | `customer@bongbeauty.local` | `/booking.html`, `/me` |

`pnpm test:it` dùng bộ tài khoản riêng `it-*@bongbeauty.local` và **tạm gỡ** hồ sơ thợ của `staff@` rồi gắn lại khi xong.

## Thử thông báo cần 3 vai cùng lúc
Một trình duyệt chỉ giữ một phiên đăng nhập. Dùng cửa sổ thường (khách), cửa sổ ẩn danh (admin) và một trình duyệt khác (nhân viên).

## Lưu ý
- Trang đặt lịch giới hạn 20 lần đặt mỗi 10 phút theo IP (qua cổng Kong mọi request cùng một IP). `pnpm test:it` tự xóa bộ đếm này trong lúc chạy; khi thử tay mà gặp "thao tác quá nhanh" thì chờ vài phút.
- Storage local có bucket `media` cùng quyền thư mục thợ như bản thật, nên thử được tải ảnh đại diện và ảnh bài đăng ngay trên local.
- Migration cron (`pg_cron`) cũng chạy trên local: job `expire-unpaid-bookings` mỗi phút.
- Cổng 55xxx bị chiếm hoặc `db:start` lỗi: `pnpm db:stop` rồi chạy lại; xem container bằng `docker ps`.
