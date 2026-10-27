# BẢNG TRA CỨU TÍNH NĂNG JAVASCRIPT ES6+ TRONG BONG BEAUTY
## Mapping of Modern JavaScript Features Across Codebase

> **Cam kết đồ án:** 100% mã nguồn sử dụng chuẩn JavaScript ES6+ (ECMAScript 2015+), không sử dụng từ khóa cũ `var`, không dùng các thư viện bên ngoài.

---

| Tính năng ES6+ | Mục đích kỹ thuật | Đoạn code minh chứng trong dự án | File nguồn |
| :--- | :--- | :--- | :--- |
| **Class & Inheritance** | Định nghĩa thực thể OOP, kế thừa kho lưu trữ dùng chung | `class AppointmentRepository extends BaseRepository { ... }` | `src/repositories/appointment.repository.js` |
| **Native ES Modules** | Đóng gói và tái sử dụng module sạch sẽ qua `import`/`export` | `import { store } from "../core/store.js"; export { bookingService };` | `src/services/booking.service.js` |
| **Arrow Functions** | Xử lý hàm ngắn gọn, liên kết ngữ cảnh `this` tự nhiên | `const available = slots.filter((s) => s.available);` | `src/services/availability.service.js` |
| **Template Literals** | Nội suy chuỗi, render HTML an toàn nhiều dòng | <code>\`<div class="badge badge-${apt.status}">${apt.status}</div>\`</code> | `src/admin/pages/appointments.page.js` |
| **Destructuring (Object & Array)** | Trích xuất nhanh thuộc tính từ đối tượng và mảng | `const { totalDuration, totalPrice } = pricingService.calculateTotals(serviceIds);` | `src/pages/booking.page.js` |
| **Spread / Rest Operator (`...`)** | Sao chép mảng/đối tượng bất biến (Immutable clone) | `const updated = { ...current, ...partialSettings };` | `src/core/store.js` |
| **Default Parameters** | Thiết lập giá trị mặc định cho tham số hàm | `generateSlots({ date, totalDuration, staffId = "any", serviceIds = [] })` | `src/services/availability.service.js` |
| **Set & Map Collections** | Quản lý tập hợp ID dịch vụ độc bản và tra cứu $O(1)$ | `this.state.selectedServiceIds = new Set(); this.state.staffMap = new Map();` | `src/pages/booking.page.js`, `src/admin/pages/appointments.page.js` |
| **Array Advanced Methods** | Lọc, biến đổi, kiểm tra điều kiện nghiệp vụ đa chiều | `serviceIds.every(id => staff.assignedServiceIds.includes(id));` | `src/services/booking.service.js` |
| **Optional Chaining (`?.`)** | Truy cập an toàn thuộc tính lồng nhau tránh lỗi null | `this.dom.modalQuickCancel?.classList.add("d-none");` | `src/admin/pages/appointments.page.js` |
| **Nullish Coalescing (`??`)** | Gán giá trị fallback khi biến là null hoặc undefined | `const buffer = Number(settings.bufferTime ?? 10);` | `src/services/availability.service.js` |
| **Async / Await & Promises** | Xử lý chuỗi nạp dữ liệu bất đồng bộ và seed data | `async mount(outletElement, context) { ... }` | `src/admin/pages/dashboard.page.js` |
| **AbortController & Signals** | Quản lý hủy sự kiện triệt để khi unmount trang SPA | `const signal = this.abortController.signal; element.addEventListener('click', fn, { signal });` | `src/admin/pages/appointments.page.js` |
| **Intl.NumberFormat & DateTime** | Định dạng tiền tệ VNĐ và ngày tháng chuẩn hóa | `new Intl.NumberFormat("vi-VN", { style: "currency", currency: "VND" }).format(amount);` | `src/utils/formatters.js` |
| **CustomEvent Dispatching** | Truyền tín hiệu hướng sự kiện (Event-driven Bus) | `window.dispatchEvent(new CustomEvent("salonStorageUpdated", { detail }));` | `src/core/events.js` |
