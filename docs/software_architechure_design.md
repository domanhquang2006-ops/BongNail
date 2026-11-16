# Software Architecture Design — Thiết kế kiến trúc phần mềm

> Kiến trúc (architecture — cách tổ chức các thành phần và quan hệ giữa chúng) của BongBeauty.
> Tài liệu liên quan: [README.md](README.md) · [workflow.md](workflow.md) · [Database.md](Database.md) · [API_DOCUMENT.md](API_DOCUMENT.md)

## 1. Mục tiêu & ràng buộc thiết kế

| Mục tiêu | Giải pháp kiến trúc |
|---|---|
| Không dùng framework giao diện | Vanilla JS ES6+, Native ES Modules, Vite chỉ để dev/build |
| Một mã nguồn chạy được cả demo lẫn thật | **Repository pattern** + hai chế độ dữ liệu (`local` / `supabase`) |
| Không bao giờ đặt trùng giờ | Chống trùng ở **tầng DB** (`EXCLUDE USING gist`), UI chỉ là lớp phụ |
| Không tin client | Server tính lại giá/thời lượng, kiểm tra quyền; ghi qua RPC `SECURITY DEFINER` |
| UI mượt, chịu mất mạng | Đọc đồng bộ từ cache LocalStorage, ghi bất đồng bộ, bản nháp 24 giờ, `idempotencyKey` |
| Thanh toán tự động, an toàn | Webhook SePay → Edge Function → hàm SQL idempotent |
| Phân quyền rõ ràng | 3 vai trò + RLS; vai trò đọc từ DB mỗi truy vấn |

## 2. Kiến trúc tổng thể (C4 — mức Context & Container)

```mermaid
flowchart TB
    Customer(["Khách"])
    Staff(["Thợ"])
    Admin(["Admin"])
    Bank(["Ngân hàng / SePay"])

    subgraph Browser["Trình duyệt - Static Frontend (Vite build)"]
      P1["Trang khách<br/>booking, team, me"]
      P2["Cổng nhân viên<br/>/staff/"]
      P3["Admin SPA<br/>/admin/*"]
      Cache[("LocalStorage<br/>cache + bản nháp")]
    end

    subgraph Supabase["Supabase"]
      Auth["Auth (GoTrue)"]
      Rest["PostgREST<br/>REST + RPC"]
      DB[("PostgreSQL<br/>RLS, EXCLUDE, trigger, pg_cron")]
      Store["Storage - bucket media"]
      Edge["Edge Function<br/>sepay-webhook (Deno)"]
    end

    Customer --> P1
    Staff --> P2
    Admin --> P3
    P1 & P2 & P3 <--> Cache
    P1 & P2 & P3 -->|"JWT + anon key"| Auth
    P1 & P2 & P3 -->|"supabase-js"| Rest --> DB
    P1 & P2 & P3 -->|"upload / xem ảnh"| Store
    Bank -->|"webhook Apikey"| Edge -->|"service_role"| DB
```

| Container | Công nghệ | Trách nhiệm |
|---|---|---|
| Frontend tĩnh | HTML + CSS + JS (Vite), host Vercel/Cloudflare Pages | Giao diện 3 vai trò |
| Supabase Auth | GoTrue | Đăng ký/đăng nhập, JWT |
| PostgREST | Tự sinh từ schema | REST bảng + RPC |
| PostgreSQL | Postgres + `btree_gist`, `pgcrypto`, `pg_cron` | Dữ liệu, luật nghiệp vụ, phân quyền |
| Storage | Supabase Storage | Ảnh dịch vụ, thợ, bài đăng |
| Edge Function | Deno/TypeScript | Cổng nhận webhook SePay |

## 3. Kiến trúc frontend phân tầng

```mermaid
flowchart TD
    subgraph L1["1. Presentation - Giao diện"]
      PG["pages/*.js: booking, team, me, account.ui"]
      AD["admin/pages/*.js + router + shell"]
      ST["staff/portal.js"]
      CP["components: modal, toast, sidebar, notification-bell, media-picker, app-header"]
    end
    subgraph L2["2. Service - Nghiệp vụ"]
      S1["booking, availability, pricing, validation"]
      S2["payment, voucher, voucher-admin"]
      S3["account, accounts-admin, staff-account, staff-portal, staff-profile"]
      S4["social, interaction, notification, media, draft, statistics"]
    end
    subgraph L3["3. Core + Repository - Dữ liệu"]
      CO["core: config, store, events, sync.service"]
      RP["repositories: base + entity + remote.repository"]
      LB["lib: supabase client, auth"]
    end
    subgraph L4["4. Nguồn dữ liệu"]
      LS[("LocalStorage")]
      SB[("Supabase")]
    end
    L1 --> L2 --> L3
    RP --> LS
    RP --> SB
    LB --> SB
    CO --> RP
```

### 3.1 Trách nhiệm từng tầng

| Tầng | Thư mục | Được làm | Không được làm |
|---|---|---|---|
| Presentation | `src/pages`, `src/admin`, `src/staff`, `src/components`, `src/styles` | Render DOM, bắt sự kiện, gọi service | Chứa luật nghiệp vụ, gọi thẳng Supabase |
| Service | `src/services` | Luật nghiệp vụ, tính toán, kiểm tra, gom nhiều repository | Thao tác DOM |
| Core/Repository | `src/core`, `src/repositories`, `src/lib` | Đọc/ghi dữ liệu, cache, đồng bộ, ánh xạ DB↔JS | Biết về giao diện |
| Data source | LocalStorage / Supabase | Lưu trữ | — |

### 3.2 Hợp đồng đọc/ghi của `BaseRepository`

| | Đọc (`getAll`, `getById`, `find`) | Ghi (`create`, `update`, `delete`, `softDelete`) |
|---|---|---|
| Kiểu | **Đồng bộ** từ cache LocalStorage | **Bất đồng bộ** |
| Chế độ `local` | Đọc LocalStorage | Ghi LocalStorage |
| Chế độ `supabase` | Đọc cache; `sync.service` làm mới nền | Ghi server trước → thành công mới cập nhật cache; lỗi trả `null` + `lastError` (`isNetwork`) |

Lý do: code hiển thị cũ không phải `await`, UI hiện ngay (stale-while-revalidate — hiện dữ liệu cũ trước, tải mới sau).

### 3.3 Cấu trúc thư mục `src/`

```
src/
├── main.js                  # Điểm vào trang khách
├── core/        config.js (chọn chế độ), store.js (điều phối), events.js (event bus), sync.service.js
├── lib/         supabase.js (client), auth.js (đăng nhập, vai trò, hồ sơ)
├── repositories/ base.repository.js, {appointment,service,staff,customer,category}.repository.js,
│                storage.repository.js (LocalStorage), remote.repository.js (Supabase + RPC)
├── services/    (nghiệp vụ - 18 file)
├── pages/       booking.page.js, team.page.js, me.page.js, account.ui.js, voucher-wallet.ui.js
├── admin/       main.js, router/, shell/, pages/, auth/
├── staff/       main.js, portal.js
├── components/  modal, toast, sidebar, app-header, notification-bell, media-picker
├── locales/     i18n.js, vi.js, en.js
├── styles/      global (tokens, reset, base, shell), components, pages
├── utils/       formatters, helpers, scroll-lock
└── data/        seed.json (dữ liệu demo)
```

## 4. Các thành phần kiến trúc quan trọng

### 4.1 Chọn chế độ dữ liệu — `core/config.js`

`DATA_MODE = "local"` nếu `VITE_DATA_MODE=local` **hoặc** thiếu `VITE_SUPABASE_URL`/`VITE_SUPABASE_ANON_KEY`; ngược lại `"supabase"`. Mọi repository/service gọi `isRemote()` để rẽ nhánh.

### 4.2 Đồng bộ — `core/sync.service.js`

| Thành phần | Mô tả |
|---|---|
| Poll | Khách 20 giây, admin 10 giây; thêm khi tab hiện lại / có mạng lại |
| Hết hạn | Gọi `expire_unpaid_bookings` mỗi 60 giây |
| Ghi cache | Chỉ ghi khi dữ liệu **thực sự đổi** (`writeIfChanged`) ⇒ không render thừa |
| Chế độ cache | `ensureCacheMode` xóa cache nghiệp vụ khi đổi local ↔ supabase |
| Dọn nhạy cảm | `clearSensitiveCache` khi admin đăng xuất |
| Phạm vi tải | Vai trò `public`: catalog + busy slots ẩn danh; `admin`: đầy đủ theo RLS |

### 4.3 Event bus — `core/events.js`
`emitEvent` / `onEvent` bọc `CustomEvent` trên `window` (ví dụ `salonStorageUpdated`) để các module cập nhật UI không phụ thuộc trực tiếp nhau. Chế độ local còn dùng sự kiện `storage` của trình duyệt để đồng bộ nhiều tab (`storage.repository.js` bắt sự kiện rồi phát lại `salonStorageUpdated`):

```mermaid
sequenceDiagram
    autonumber
    actor Admin as Quản trị (Tab 1)
    participant S1 as LocalStorage (Tab 1)
    participant Bus as Sự kiện window 'storage'
    participant UI2 as BookingPageController (Tab 2)
    actor Customer as Khách (Tab 2)
    Admin->>S1: Duyệt/đổi giờ/hủy lịch, ghi salon_appointments_v1
    S1-->>Bus: Trình duyệt phát 'storage' sang các tab khác
    Bus-->>UI2: storage.repository phát salonStorageUpdated
    UI2->>UI2: revalidateSelectedSlot() + refreshTimeSlots()
    UI2-->>Customer: Bảng giờ trống tự cập nhật, không cần tải lại trang
```

### 4.4 Admin SPA — `admin/router/router.js`
`AdminRouter` dùng History API (`pushState`, `popstate`). Mỗi trang là module có vòng đời **`mount` / `unmount`**. App shell (header, sidebar, layout) **không bị hủy** khi chuyển trang.

| Route | Module |
|---|---|
| `/admin`, `/admin/dashboard` | `dashboard.page.js` |
| `/admin/appointments` | `appointments.page.js` |
| `/admin/categories` | `categories.page.js` |
| `/admin/services` | `services.page.js` |
| `/admin/staff` | `staff.page.js` |
| `/admin/customers` | `customers.page.js` |
| `/admin/vouchers` | `vouchers.page.js` |
| `/admin/accounts` | `accounts.page.js` |

Hosting tĩnh cần rewrite `/admin/*` → `/admin/index.html` (`vercel.json`, plugin Vite khi dev).

### 4.5 Availability Engine — `services/availability.service.js`
Công thức chồng lấn (overlap):

`Overlap ⇔ newStart < existingEnd + buffer  ∧  newEnd > existingStart`

Trong đó `newEnd = newStart + totalDuration`, `existingEnd = start + duration + buffer`, tất cả tính bằng số phút từ 00:00.

Các điều kiện biên (boundary checks — kiểm tra giới hạn):

1. **Giờ salon:** `newStart ≥ open_time` và `newEnd ≤ close_time`, đúng lưới `slot_interval`.
2. **Ca làm của thợ:** nằm trong `working_hours` và không chạm `break_time`.
3. **Ngày nghỉ:** thứ trong tuần (0 = Chủ nhật … 6 = Thứ bảy) không thuộc `days_off`.
4. **Lịch chiếm chỗ:** `pending`, `confirmed`, `checked_in`; chỉ `cancelled`, `completed` hoặc xóa mềm mới nhả giờ.
5. **Chuyên môn:** thợ có đủ mọi mã dịch vụ khách chọn (`assignedServiceIds`), thợ phải `active`.

**Cùng quy tắc với SQL** nên UI không hiện slot mà server sẽ từ chối.

### 4.6 Thanh toán — `services/payment.service.js`
Sinh URL QR (`https://qr.sepay.vn/img`) đúng số cọc, nội dung = mã booking; `describePayment`, `formatCountdown`, `watchPayment` (poll `get_my_booking` mỗi 4 giây).

### 4.7 Thông báo — `services/notification.service.js`
Poll 45 giây, hiển thị ở `components/notification-bell.js`; `safeLink` chỉ cho phép liên kết nội bộ an toàn.

### 4.8 i18n & theme
`locales/i18n.js` (VI/EN), theme sáng/tối qua design tokens (`styles/global/tokens.css`); lựa chọn lưu LocalStorage (`salon_app_language_v1`, `salon_app_theme_v1`).

### 4.9 Chế độ dữ liệu & vai trò của LocalStorage

**Khóa LocalStorage ở chế độ chạy thật** (LocalStorage chỉ là cache, không phải nguồn sự thật):

| Khóa | Mục đích |
|---|---|
| `salon_*_v1` (categories, services, staff, settings…) | **Cache** catalog: hiện ngay khi vào trang, xem được khi rớt mạng, được `sync.service.js` làm mới |
| `salon_busy_slots_v1` | Khung giờ bận **ẩn danh** (không có thông tin cá nhân) để khách thấy slot trống |
| `salon_customers_v1`, `salon_appointments_v1` | Chỉ trên máy admin; **bị xóa khi đăng xuất** |
| `salon_booking_draft_v2` | **Bản nháp đặt lịch** (TTL 24 giờ) + khóa chống gửi trùng |
| `salon_app_language_v1`, `salon_app_theme_v1` | Tùy chọn giao diện |
| `salon_cache_mode_v1` | Dấu chế độ; đổi chế độ thì cache nghiệp vụ cũ bị xóa (không hiện nhầm dữ liệu demo) |

**Luồng đặt lịch ở chế độ demo (`local`)** — toàn bộ chạy trong trình duyệt:

```mermaid
sequenceDiagram
    autonumber
    actor C as Khách
    participant UI as BookingPageController
    participant Av as AvailabilityEngine
    participant Pr as PricingService
    participant Bk as BookingService
    participant Repo as AppointmentRepository
    participant LS as LocalStorage
    C->>UI: Chọn dịch vụ
    UI->>Pr: calculateTotals(serviceIds)
    Pr-->>UI: totalDuration, totalPrice
    C->>UI: Chọn thợ (hoặc any) và ngày
    UI->>Av: generateSlots({date, totalDuration, staffId, serviceIds})
    Av-->>UI: Danh sách giờ trống
    C->>UI: Chọn giờ, nhập tên, SĐT, bấm xác nhận
    UI->>Bk: createBooking(bookingData)
    Bk->>Av: revalidateSlot(...) (kiểm tra lại xung đột)
    Bk->>Bk: generateBookingCode() (BB + 6 ký tự)
    Bk->>Repo: create(appointment)
    Repo->>LS: Ghi salon_appointments_v1
    LS-->>UI: Phát salonStorageUpdated
    UI-->>C: Modal thành công kèm mã booking
```

**Chính sách tra cứu & hủy lịch ở chế độ demo** (không có tài khoản):

- **Khớp chính xác 2 yếu tố:** phải nhập đúng đồng thời `bookingCode` (viết hoa, cắt khoảng trắng) và số điện thoại (chuẩn hóa 10 chữ số). Không tìm mờ (`contains`), không ký tự đại diện (`wildcard`) để khỏi lộ thông tin khách.
- **Tự hủy an toàn:** chỉ lịch `pending` hoặc `confirmed`, chưa qua giờ hẹn, còn đủ `cancelCutoffHours` (mặc định 2 giờ); hủy qua `store.appointments.transitionStatus(id, 'cancelled', reason)` để nhả slot.
- Ở chế độ chạy thật, nghiệp vụ này chuyển lên server: `cancel_my_booking` chỉ hủy được lịch của chính tài khoản đang đăng nhập (xem [API_DOCUMENT.md §4.4](API_DOCUMENT.md)).

## 5. Kiến trúc backend (Supabase)

```mermaid
flowchart LR
    subgraph API["Lớp API"]
      T["PostgREST - bảng"]
      R["PostgREST - RPC"]
      E["Edge Function"]
    end
    subgraph Logic["Lớp luật nghiệp vụ trong DB"]
      F["Hàm SECURITY DEFINER<br/>create_booking, cancel_my_booking, _apply_payment..."]
      TR["Trigger<br/>trạng thái, slot, voucher, thông báo"]
      CK["CHECK / UNIQUE / EXCLUDE"]
    end
    subgraph Sec["Lớp bảo mật"]
      RLS["RLS policy"]
      GR["GRANT / REVOKE"]
    end
    subgraph Data["Dữ liệu"]
      TB[("Bảng")]
      ST[("Storage")]
    end
    T --> RLS --> TB
    R --> F --> TB
    E --> F
    F --> TR --> TB
    CK --- TB
    GR --- R
```

**Nguyên tắc 3 lớp phòng thủ (defense in depth — phòng thủ nhiều lớp):**

| Lớp | Ví dụ | Chặn được gì |
|---|---|---|
| 1. UI | Khóa nút, kiểm form | Thao tác nhầm (chỉ là tiện lợi, **không phải bảo mật**) |
| 2. RPC/RLS | `my_staff_id()`, `is_admin()`, kiểm đầu vào | Truy cập sai quyền, dữ liệu sai |
| 3. Ràng buộc DB | `EXCLUDE`, `UNIQUE`, `CHECK`, trigger trạng thái | Race condition, trùng lịch, chuyển trạng thái sai kể cả khi client lỗi thời |

## 6. Các quyết định thiết kế chính (ADR — Architecture Decision Record)

| # | Vấn đề | Quyết định | Lý do | Đánh đổi |
|---|---|---|---|---|
| 1 | Hai người đặt cùng slot | `EXCLUDE USING gist` trên `(staff_id, tsrange)` | DB là nguồn sự thật duy nhất, miễn nhiễm race condition | Cần extension `btree_gist` |
| 2 | Khoảng đệm dọn dẹp | Lịch chiếm `[start, end + buffer)` do trigger tính | Mọi đường ghi đều áp dụng | `buffer_time` đổi chỉ ảnh hưởng lịch ghi sau đó |
| 3 | Giá bị sửa ở client | Server tính lại từ `services` | Không tin client | Cần round-trip để biết giá chính thức |
| 4 | Rớt mạng khi gửi | `idempotencyKey` UNIQUE | Gửi lại không tạo lịch hai lần | Client phải sinh & giữ khóa |
| 5 | Webhook bị gửi lặp | `payment_events.sepay_id` UNIQUE + `ON CONFLICT DO NOTHING` | Idempotent | — |
| 6 | Tiền về sau khi lịch đã hủy | Không hồi sinh lịch, `refund_status='required'` | Slot có thể đã có người khác đặt | Admin xử lý hoàn tiền tay |
| 7 | Múi giờ | Lưu giờ địa phương salon (`date` + `HH:mm`) | Tránh lệch múi giờ | Chỉ hỗ trợ một múi giờ |
| 8 | Vai trò | Đọc từ `user_profiles` mỗi truy vấn, không nhét vào JWT | Thu hồi quyền có hiệu lực ngay | Thêm một lần tra cứu |
| 9 | SĐT thợ | Bảng riêng `staff_contacts` chỉ admin đọc | Khách là `authenticated` ⇒ không được thấy SĐT thợ | Thêm join ở trang admin |
| 10 | Voucher | Áp trong **cùng transaction** với tạo lịch | Voucher sai ⇒ rollback cả lịch | Hàm `create_booking` bọc `_create_booking_core` |
| 11 | Cache LocalStorage | Đọc đồng bộ từ cache, ghi server trước | Không sửa code hiển thị cũ, UI nhanh | Có độ trễ nhỏ; cần `sync.service` |
| 12 | Không dùng framework | Vanilla JS + ES Modules | Cam kết kỹ thuật của dự án | Tự quản lý render/vòng đời |
| 13 | Dọn hết hạn | `pg_cron` + hàm tự dọn khi gọi | Không phụ thuộc cron để đúng | Cron chỉ giúp dữ liệu admin "sạch" theo thời gian thực |
| 14 | Mã booking | `BB` + 6 ký tự, bỏ `0 1 I L O`, không `-` | Dễ đọc, ngân hàng không cắt ký tự lạ | — |
| 15 | Khách trùng do gõ SĐT khác định dạng | Cột `phone_normalized` UNIQUE (`+84…` = `0…`) | Một người chỉ có một hồ sơ khách | Phải chuẩn hóa ở cả SQL (`normalize_phone`) và JS (`normalizePhone`) |

## 7. Bảo mật

| Chủ đề | Biện pháp |
|---|---|
| Khóa | Frontend chỉ có **anon key**; `service_role` chỉ nằm trong Edge Function |
| Phân quyền dữ liệu | RLS bật cho mọi bảng; `revoke all` mặc định rồi cấp đúng phần cần |
| Hàm | `SECURITY DEFINER` + `set search_path`; hàm nội bộ `_…` bị `revoke` khỏi `anon/authenticated` |
| Webhook | API key so sánh hằng thời gian; secret đặt qua `supabase secrets` |
| Chống dò/spam | Giới hạn theo SĐT, IP, người dùng (xem [API_DOCUMENT.md §12](API_DOCUMENT.md#12-giới-hạn-tốc-độ--chống-lạm-dụng)) |
| Dữ liệu cá nhân | Khách chỉ thấy slot bận ẩn danh; SĐT thợ riêng tư; cache nhạy cảm xóa khi admin đăng xuất |
| Header HTTP | `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`; `/admin`, `/staff` thêm `X-Frame-Options: DENY`, `Cache-Control: no-store` |
| XSS/liên kết | `notification.service.safeLink` chỉ nhận đường dẫn nội bộ |
| Bí mật | `.env*` không đưa vào git; `env.example` là mẫu |

## 8. Triển khai (deployment)

```mermaid
flowchart LR
    Dev["Máy dev<br/>pnpm dev + Supabase local (Docker)"] -->|"git push"| Repo["GitHub"]
    Repo -->|"build: vite build"| Host["Hosting tĩnh<br/>Vercel / Cloudflare Pages"]
    Repo -->|"supabase db push / MCP"| Cloud["Supabase Cloud<br/>migrations 1..N"]
    Repo -->|"functions deploy --no-verify-jwt"| Fn["Edge Function sepay-webhook"]
    Bank["SePay"] --> Fn
```

| Việc | Cách làm |
|---|---|
| Frontend | `pnpm run build` → thư mục `dist` → hosting tĩnh; cần rewrite `/admin/*`, `/staff` |
| DB | Áp migration theo thứ tự tên file ([Database.md §7](Database.md#7-thứ-tự-migration)) |
| Webhook | `supabase functions deploy sepay-webhook --no-verify-jwt` + `supabase secrets set SEPAY_WEBHOOK_KEY=…` |
| Auth | Đặt **Site URL** và redirect URL trong Supabase Auth cho domain thật |
| Cron | Bật extension `pg_cron` rồi áp migration 5 |
| Ghi chú tiến độ | Frontend (Cloudflare Pages, nhánh staging), hàm SePay và thông tin ngân hàng thật **đã làm** (đã thử 1 giao dịch thật 15/11/2026); Supabase Site URL chưa xác minh (xem README §6) |

## 9. Môi trường phát triển & kiểm thử

| Mục | Cách làm |
|---|---|
| Chạy nhanh (demo) | `pnpm install && pnpm dev` (cổng 5000), không cần backend |
| Backend local | `pnpm db:start` (Supabase CLI), `pnpm db:reset`, `pnpm db:seed`, `pnpm dev:local` — chi tiết [LOCAL_DEV.md](LOCAL_DEV.md) |
| Test đơn vị | `pnpm test` (Vitest + jsdom, 26 file `*.test.js` trong `tests/`) |
| Test tích hợp | `pnpm test:it` (`tests/integration/*.it.js`: admin, customer, staff, voucher, social, notifications, interactions) |
| Test SQL | `tests/sql/staff_self_setup.test.sql` (37 ca; 10 phiên đặt đồng thời cùng slot ⇒ đúng 1 thành công) |

| Lớp kiểm thử | Phạm vi |
|---|---|
| Đơn vị | Chuẩn hóa SĐT, mã booking, QR/đếm ngược, bản nháp, mapper, availability, voucher, tài khoản, cổng thợ, thông báo, bài đăng |
| Tích hợp | RPC, RLS, chống trùng, webhook, CRUD admin, voucher, social, thông báo trên backend thật |
| SQL | Ràng buộc và nghiệp vụ trực tiếp trên PostgreSQL |

## 10. Thuộc tính chất lượng (quality attributes)

| Thuộc tính | Cách đạt được | Bằng chứng |
|---|---|---|
| Tính đúng đắn (correctness) | Ràng buộc DB + trigger trạng thái | `appointments_no_overlap`, `appointments_bw` |
| Bảo mật (security) | RLS + RPC + revoke mặc định | `20261027000003_rls.sql` |
| Tin cậy (reliability) | Idempotent webhook & đặt lịch; cron dọn hạn | `process_sepay_payment`, `expire_unpaid_bookings` |
| Hiệu năng (performance) | Đọc cache đồng bộ; chỉ ghi cache khi đổi; index theo `(staff_id, date)` | `sync.service.js`, schema |
| Khả dụng offline | Cache + bản nháp 24 giờ | `draft.service.js` |
| Bảo trì (maintainability) | Phân tầng, mỗi page là module `mount/unmount`, migration forward-only | `src/`, `supabase/migrations` |
| Mở rộng (extensibility) | Thêm thực thể = thêm repository + mapper trong `ENTITIES` | `remote.repository.js` |

## 11. Hạn chế đã biết & hướng phát triển

| Hạn chế | Hướng xử lý |
|---|---|
| Đồng bộ bằng polling (10–45 giây), chưa realtime | Dùng Supabase Realtime cho lịch và thông báo |
| Một salon, một múi giờ | Thêm `salon_id` thực sự và múi giờ theo salon (hiện có cột `salon_id` ở một số bảng) |
| Chưa có đánh giá (review) thợ sau lịch hoàn thành | Pha 6. Phần hồ sơ thợ (tên hiển thị, dịch vụ, ảnh đại diện, giới thiệu, bài đăng, theo dõi) **đã làm**; còn lại: bảng `reviews` (`appointment_id` UNIQUE, mỗi lịch một đánh giá), RLS chỉ cho khách có lịch `completed` với thợ đó, thợ phản hồi, admin ẩn nội dung vi phạm, tổng hợp điểm, giao diện ở `/staff/` và trang đặt lịch |
| Tim/bình luận chưa commit | Hoàn thiện test, commit, áp migration `20261105000001` lên Supabase thật |
| Nút khóa theo ngày của thợ chỉ ở UI | Nếu cần, thêm ràng buộc ngày vào `staff_set_appointment_status` |
| Thu hồi quyền thợ không tự ẩn hồ sơ | Quyết định có tự `inactive` khi thu hồi hay không (đang chờ chốt) |
