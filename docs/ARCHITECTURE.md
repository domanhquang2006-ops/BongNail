# KIẾN TRÚC PHẦN MỀM BONG BEAUTY
## Beauty Salon Booking & Admin Management System

---

## 1. MÔ HÌNH PHÂN TẦNG HỆ THỐNG (LAYERED ARCHITECTURE)

Hệ thống được thiết kế theo mô hình 4 tầng phân lập rõ ràng (Separation of Concerns), áp dụng 100% Native ES Modules:

```mermaid
flowchart TD
    subgraph UI_Layer ["Tầng Giao Diện (Presentation / Page Layer)"]
        A1["Customer Booking Page<br/>(booking.page.js)"]
        A2["Admin SPA Pages<br/>(appointments, services, staff, customers, dashboard)"]
        A3["Persistent App Shell<br/>(AdminHeader, AdminSidebar, AdminLayout)"]
        A4["UI Components & Dialogs<br/>(Toast, Modal, A11y Traps)"]
    end

    subgraph Service_Layer ["Tầng Dịch Vụ Nghiệp Vụ (Service Layer)"]
        B1["Booking Orchestrator<br/>(booking.service.js)"]
        B2["Availability Engine<br/>(availability.service.js)"]
        B3["Pricing & Duration Service<br/>(pricing.service.js)"]
        B4["Form Validation Service<br/>(validation.service.js)"]
        B5["Business Statistics Service<br/>(statistics.service.js)"]
    end

    subgraph Data_Layer ["Tầng Điều Phối & Kho Lưu Trữ (Core & Repository Layer)"]
        C1["Central Store Coordinator<br/>(store.js)"]
        C2["Entity Repositories<br/>(Appointment, Service, Staff, Customer, Category)"]
        C3["Base Repository & Storage Adapter<br/>(base.repository.js, storage.repository.js)"]
    end

    subgraph Persistence_Layer ["Tầng Lưu Trữ Trình Duyệt (Persistence Layer)"]
        D1[("Browser LocalStorage<br/>(salon_*_v1)")]
        D2["Native Storage Event<br/>(Cross-tab Sync Bus)"]
    end

    A1 --> B1
    A1 --> B2
    A1 --> B3
    A2 --> B1
    A2 --> B2
    A2 --> C1
    A3 --> C1
    B1 --> B2
    B1 --> B3
    B1 --> B4
    B1 --> C1
    B2 --> C1
    B5 --> C1
    C1 --> C2
    C2 --> C3
    C3 --> D1
    D1 -.-> D2 -.-> C3
```

---

## 2. LUỒNG DỮ LIỆU ĐẶT LỊCH KHÁCH HÀNG (CUSTOMER BOOKING FLOW)

```mermaid
sequenceDiagram
    autonumber
    actor Customer as Khách Hàng
    participant UI as BookingPageController
    participant Avail as AvailabilityEngine
    participant Pricing as PricingService
    participant BookSvc as BookingService
    participant Repo as AppointmentRepository
    participant Storage as LocalStorage

    Customer->>UI: Chọn danh sách dịch vụ (services)
    UI->>Pricing: calculateTotals(serviceIds)
    Pricing-->>UI: Trả về totalDuration & totalPrice
    Customer->>UI: Chọn kỹ thuật viên (hoặc 'any') & Ngày hẹn
    UI->>Avail: generateSlots({ date, totalDuration, staffId, serviceIds })
    Avail-->>UI: Danh sách khung giờ trống (Available Time Slots)
    Customer->>UI: Chọn khung giờ & điền họ tên, số điện thoại
    Customer->>UI: Bấm "Xác nhận đặt lịch ngay"
    UI->>BookSvc: createBooking(bookingData)
    BookSvc->>Avail: revalidateSlot(...) [Kiểm tra xung đột thời gian thực]
    Avail-->>BookSvc: Hợp lệ (Valid)
    BookSvc->>BookSvc: generateBookingCode() [Mã BB-YYMMDD-XXX độc bản]
    BookSvc->>Repo: create(appointment)
    Repo->>Storage: Ghi bản ghi vào salon_appointments_v1
    Storage-->>UI: Phát tán sự kiện salonStorageUpdated
    UI-->>Customer: Hiển thị Modal Thành Công kèm Mã Booking Code
```

---

## 3. THUẬT TOÁN ĐỘNG CƠ TÍNH KHUNG GIỜ & CHỐNG TRÙNG LỊCH (AVAILABILITY ENGINE)

### A. Kiểm tra xung đột thời gian (Anti-overlap Formula)
Hai khoảng thời gian $[A_{\text{start}}, A_{\text{end}}]$ và $[B_{\text{start}}, B_{\text{end}}]$ có xung đột khi và chỉ khi:
$$\text{Overlap} \iff A_{\text{start}} < B_{\text{end}} \land A_{\text{end}} > B_{\text{start}}$$

Trong đó:
- $A_{\text{start}}$: Thời điểm bắt đầu của lịch hẹn mới (tính bằng số phút từ 00:00).
- $A_{\text{end}} = A_{\text{start}} + \text{totalDuration}$.
- $B_{\text{start}}$: Thời điểm bắt đầu của lịch hẹn đã tồn tại.
- $B_{\text{end}} = B_{\text{startTime}} + B_{\text{totalDuration}} + \text{bufferTime}$.

### B. Các điều kiện biên kiểm tra khả dụng (Boundary Checks)
1. **Giờ hoạt động salon:** $A_{\text{start}} \ge \text{openTime}$ và $A_{\text{end}} \le \text{closeTime}$.
2. **Ca làm việc kỹ thuật viên (`workShift`):**
   - Ca sáng: `09:00 - 15:00`
   - Ca chiều: `14:00 - 20:00`
   - Cả ngày: `09:00 - 20:00`
3. **Ngày nghỉ kỹ thuật viên (`daysOff`):** So sánh `dayOfWeek` (0 = Chủ nhật, 1 = Thứ hai...) với danh sách `daysOff` của chuyên viên.
4. **Trạng thái lịch hẹn chiếm chỗ:** Toàn bộ lịch có trạng thái `pending`, `confirmed`, `checked_in` đều được coi là đang chiếm chỗ. Chỉ lịch `cancelled` hoặc bị xóa mềm mới giải phóng khung giờ.
5. **Chuyên môn phục vụ:** Kỹ thuật viên phải có đủ mã dịch vụ trong mảng `assignedServiceIds` tương ứng với toàn bộ dịch vụ khách yêu cầu.

---

## 4. CƠ CHẾ ĐỒNG BỘ ĐA TAB THỜI GIAN THỰC (CROSS-TAB SYNCHRONIZATION)

```mermaid
sequenceDiagram
    autonumber
    actor Admin as Quản Trị Viên (Tab 1)
    participant AdminUI as AppointmentsPageModule
    participant Storage1 as LocalStorage (Tab 1)
    participant StorageEvent as Window Storage Event Bus
    participant Storage2 as LocalStorage (Tab 2)
    participant CustUI as BookingPageController (Tab 2)
    actor Customer as Khách Hàng (Tab 2)

    Admin->>AdminUI: Chuyển lịch hoặc Duyệt lịch hẹn mới
    AdminUI->>Storage1: Ghi cập nhật lịch vào LocalStorage
    Storage1-->>StorageEvent: Kích hoạt sự kiện window 'storage' giữa các tab
    StorageEvent-->>Storage2: Bắt sự kiện key: 'salon_appointments_v1'
    Storage2-->>CustUI: Kích hoạt salonStorageUpdated
    CustUI->>CustUI: revalidateSelectedSlot() & refreshTimeSlots()
    CustUI-->>Customer: Khung giờ trùng bị khóa tức thì, tự động cập nhật bảng giờ trống
```

---

## 5. BẢO MẬT TRA CỨU & QUY TRÌNH HỦY LỊCH (LOOKUP & CANCELLATION POLICY)

1. **Quy tắc khớp chính xác 2 yếu tố (Two-Factor Exact Matching):**
   - Bắt buộc người dùng cung cấp chính xác đồng thời cả:
     + `bookingCode` (viết hoa, cắt khoảng trắng dư).
     + `customerPhone` (chuẩn hóa 10 chữ số).
   - Tuyệt đối không cho phép tìm kiếm mờ (`contains`), không hỗ trợ ký tự đại diện (`wildcard`), ngăn chặn việc lộ thông tin khách hàng ngoài giao diện công khai.
2. **Quy tắc tự hủy an toàn (Safe Self-Cancellation Policy):**
   - Chỉ cho phép khách hàng tự hủy khi lịch đang ở trạng thái `pending` (Chờ duyệt) hoặc `confirmed` (Đã duyệt).
   - Chặn tuyệt đối việc hủy các lịch đã diễn ra trong quá khứ (`appointmentDate` + `startTime` $\le$ thời gian hiện tại).
   - Chặn việc hủy các lịch đã ở trạng thái kết thúc (`completed`, `cancelled`) hoặc khách đã đến salon (`checked_in`).
   - Gọi trực tiếp `store.appointments.transitionStatus(aptId, 'cancelled', reason)` để kích hoạt quy trình thu hồi slot tự động.
3. **Cửa sổ hủy (cancellation cutoff):** chỉ được tự hủy trước giờ hẹn tối thiểu `cancelCutoffHours` giờ (mặc định 2). Chế độ Supabase kiểm tra lại ở server (`cancel_my_booking`, chỉ hủy được lịch của chính tài khoản đang đăng nhập).

> Các mục 1–5 mô tả chế độ **demo (LocalStorage)**. Chế độ **chạy thật (Supabase)** giữ nguyên nghiệp vụ nhưng thực thi ở server — xem các mục 6–10.

---

## 6. HAI CHẾ ĐỘ DỮ LIỆU & VAI TRÒ MỚI CỦA LOCALSTORAGE

`src/core/config.js` chọn chế độ theo biến môi trường (`VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `VITE_DATA_MODE`).

```mermaid
flowchart LR
    subgraph Browser["Trình duyệt"]
      UI["Page / Service (code hiện có)"]
      Cache[("LocalStorage<br/>cache + bản nháp")]
    end
    subgraph Supabase["Supabase"]
      API["PostgREST + RPC"]
      DB[("PostgreSQL<br/>RLS + EXCLUDE")]
      Edge["Edge Function<br/>sepay-webhook"]
    end
    SePay["SePay"]
    UI -- "đọc ĐỒNG BỘ" --> Cache
    UI -- "ghi ASYNC / RPC" --> API --> DB
    Sync["sync.service.js<br/>(poll 10–20s, focus, online)"] -- "tải dữ liệu mới" --> API
    Sync -- "ghi cache khi dữ liệu đổi" --> Cache
    SePay -- "webhook" --> Edge -- "process_sepay_payment" --> DB
```

**Quy ước tầng dữ liệu (`BaseRepository`):**
- **Đọc** (`getAll`, `getById`, `find`) luôn **đồng bộ**, đọc từ LocalStorage. Nhờ vậy toàn bộ code hiển thị/tính toán cũ không phải sửa.
- **Ghi** (`create`, `update`, `delete`, …) luôn **bất đồng bộ**. Chế độ Supabase ghi server trước, thành công mới cập nhật cache; thất bại trả `null` và đặt `lastError` (thông điệp thân thiện, cờ `isNetwork`).

**LocalStorage ở chế độ chạy thật chỉ dùng cho:**

| Khóa | Mục đích |
|---|---|
| `salon_*_v1` (categories, services, staff, settings…) | **Cache** catalog: hiện ngay khi vào trang, xem được khi rớt mạng, được `sync.service.js` làm mới |
| `salon_busy_slots_v1` | Khung giờ bận **ẩn danh** (không chứa thông tin cá nhân) để khách thấy slot trống |
| `salon_customers_v1`, `salon_appointments_v1` | Chỉ trên máy admin; **bị xóa khi đăng xuất** |
| `salon_booking_draft_v2` | **Bản nháp đặt lịch** (TTL 24 giờ) + khóa chống gửi trùng |
| `salon_app_language_v1`, `salon_app_theme_v1` | Tùy chọn giao diện |
| `salon_cache_mode_v1` | Dấu chế độ; đổi chế độ thì cache nghiệp vụ cũ bị xóa (không hiện nhầm dữ liệu demo) |

---

## 7. LUỒNG ĐẶT LỊCH & THANH TOÁN (CHẠY THẬT)

```mermaid
sequenceDiagram
    autonumber
    actor C as Khách
    participant UI as booking.page.js
    participant RPC as create_booking (SQL)
    participant DB as PostgreSQL
    participant SP as SePay
    participant WH as sepay-webhook
    C->>UI: chọn dịch vụ/thợ/giờ (không cần đăng nhập)
    UI->>UI: tự lưu bản nháp (LocalStorage)
    C->>UI: bấm "Xác nhận đặt lịch"
    UI->>C: chưa đăng nhập → hộp thoại Đăng nhập/Đăng ký, điền sẵn họ tên/SĐT từ hồ sơ
    UI->>RPC: payload + idempotencyKey (kèm JWT của khách)
    RPC->>DB: tính lại giá, kiểm tra ca/ngày nghỉ/giờ nghỉ, INSERT (EXCLUDE chống trùng)
    DB-->>UI: lịch pending + tiền cọc + hạn giữ chỗ
    UI-->>C: QR VietQR (nội dung = mã booking) + đếm ngược
    C->>SP: chuyển khoản
    SP->>WH: POST webhook (Authorization: Apikey ...)
    WH->>DB: process_sepay_payment(payload)  (idempotent theo sepay id)
    DB->>DB: khớp mã, cộng tiền, đủ cọc → status = confirmed
    UI->>RPC: get_my_booking (poll 4 giây)
    RPC-->>UI: confirmed → hiện "Đã nhận tiền cọc"
```

**Quyết định thiết kế chính**

| Vấn đề | Giải pháp | Nơi cài đặt |
|---|---|---|
| Hai người đặt cùng slot | Ràng buộc `EXCLUDE USING gist (staff_id =, tsrange(slot_start, slot_end) &&)` — DB là lớp chống trùng cuối cùng | `20261027000001_schema.sql` |
| Buffer dọn dẹp | Mỗi lịch chiếm `[bắt đầu, kết thúc + buffer)`; engine phía client dùng cùng quy tắc nên không hiện slot mà server sẽ từ chối | `availability.service.js`, trigger `appointments_before_write` |
| Giá bị sửa ở client | Server tính lại giá/thời lượng từ bảng `services` | `create_booking` |
| Rớt mạng khi gửi | `idempotencyKey` (UNIQUE) — gửi lại trả về đúng lịch cũ | `create_booking`, `booking.page.js` |
| Webhook bị gọi lặp | `payment_events.sepay_id` UNIQUE + `INSERT ... ON CONFLICT DO NOTHING` | `process_sepay_payment` |
| Ngân hàng chèn chữ vào nội dung (ví dụ "MBBank BB…") | Quét **từng vị trí** tìm mã (regex không chồng lấn từng bỏ lỡ mã) | `process_sepay_payment` |
| Mã booking | `BB` + 6 ký tự (bỏ 0 1 I L O), không dấu `-` | `_gen_booking_code()`, `generateBookingCode()` |
| Khách trùng do gõ SĐT khác định dạng | Cột `phone_normalized` UNIQUE (`+84…` = `0…`) | `normalize_phone()`, `normalizePhone()` |
| Múi giờ | Giờ hẹn lưu là "giờ địa phương salon" (`date` + `HH:mm`); "bây giờ" tính theo `Asia/Ho_Chi_Minh` | `getSalonNow()`, SQL |
| Tiền về sau khi lịch đã hủy | Không hồi sinh lịch; gắn `refund_status = 'required'` cho admin | `_apply_payment` |

---

## 8. PHÂN QUYỀN (RLS)

| Vai trò | Được làm | Không được |
|---|---|---|
| Chưa đăng nhập (`anon`) | Đọc danh mục/dịch vụ/thợ (không có SĐT nhân viên)/cấu hình; gọi `get_busy_slots` | Đặt/xem/hủy lịch; đọc/ghi `appointments`, `customers`, `payments`, `payment_events`; sửa cấu hình |
| Khách (`authenticated`, vai trò `customer`) | Như trên + `create_booking`, `get_my_booking`, `cancel_my_booking`, `update_my_profile`; đọc **lịch và hồ sơ khách của chính mình** | Đọc dữ liệu người khác, `payments`, `payment_events`, `staff_contacts`; tự đổi vai trò; bỏ cọc |
| Nhân viên (vai trò `staff`) | Đọc lịch được giao + khách của các lịch đó; `staff_set_appointment_status` (`checked_in`/`completed`) — giao diện cổng nhân viên ở Pha 3 | Đặt lịch bằng tài khoản nhân viên; xem lịch của thợ khác |
| Admin (vai trò `admin` trong `user_profiles`) | Toàn quyền CRUD, `admin_mark_paid`, đọc/ghi `staff_contacts`, `admin_set_role` | — |
| Webhook (`service_role`, chỉ Edge Function) | `process_sepay_payment` | — |

---

## 9. CÁC TRẠNG THÁI

**Lịch hẹn:** `pending → confirmed → checked_in → completed`, và `→ cancelled` từ ba trạng thái đầu. Trigger DB chặn chuyển sai kể cả khi cache client lỗi thời.

**Thanh toán:** `unpaid → partially_paid (đủ cọc) → paid (đủ tiền)`; `refunded` do admin đánh dấu. Cột riêng `refund_status` (`none | required | refunded`) theo dõi hoàn tiền.

---

## 10. KIỂM THỬ

| Lớp | Công cụ | Phạm vi |
|---|---|---|
| Đơn vị | `pnpm test` (vitest + jsdom) | Chuẩn hóa SĐT, mã booking, QR/đếm ngược, bản nháp, mapper, availability, đặt/hủy/tra cứu (local), tài khoản khách (đăng ký/hồ sơ/vai trò), giao diện đăng nhập, luồng đặt/xem/hủy ở chế độ Supabase, SĐT nhân viên sang `staff_contacts` |
| Tích hợp | `tests/integration/*.it.js` | RPC, RLS, chống trùng, webhook, CRUD admin trên backend thật |
| SQL | Chạy trực tiếp trên PostgreSQL | Ràng buộc, 10 phiên đặt đồng thời cùng slot → đúng 1 thành công |
