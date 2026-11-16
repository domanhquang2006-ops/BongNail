/**
 * BONG BEAUTY SALON — ADMIN SPA ENTRY POINT (VANILLA JS ES6)
 * Phạm vi: Toàn bộ khu vực Quản trị Admin
 * Mục đích:
 *   - Khởi tạo hệ thống đa ngôn ngữ i18n.
 *   - Mount Persistent App Shell (Header, Sidebar, Layout) đúng MỘT LẦN duy nhất.
 *   - Cấu hình Router và kết nối Router Outlet với các Page Modules.
 */

import { initI18n } from "../locales/i18n.js";
import { isRemote } from "../core/config.js";
import { ensureCacheMode, startSync } from "../core/sync.service.js";
import { storageRepo } from "../repositories/storage.repository.js";
import { requireAdminSession } from "./auth/login.view.js";
import seedData from "../data/seed.json";
import { AdminLayout } from "./shell/admin-layout.js";
import { AdminRouter } from "./router/router.js";
import { dashboardPageModule } from "./pages/dashboard.page.js";
import { categoriesPageModule } from "./pages/categories.page.js";
import { servicesPageModule } from "./pages/services.page.js";
import { staffPageModule } from "./pages/staff.page.js";
import { customersPageModule } from "./pages/customers.page.js";
import { appointmentsPageModule } from "./pages/appointments.page.js";
import { accountsPageModule } from "./pages/accounts.page.js";
import { vouchersPageModule } from "./pages/vouchers.page.js";
import { supportPageModule } from "./pages/support.page.js";

async function bootstrapAdminSPA() {
  // 1. Khởi tạo i18n từ LocalStorage / mặc định 'vi'
  initI18n();

  // 2. Tìm phần tử gốc của ứng dụng Admin
  const rootEl = document.getElementById("admin-app");
  if (!rootEl) {
    console.error("[Admin SPA] Không tìm thấy phần tử #admin-app trong DOM!");
    return;
  }

  // 2b. Nguồn dữ liệu
  //     - Supabase: bắt buộc đăng nhập quản trị, rồi đồng bộ dữ liệu thật trước khi vẽ giao diện.
  //     - Local: nạp dữ liệu mẫu nếu trình duyệt chưa có (trước đây chỉ trang đặt lịch mới nạp).
  ensureCacheMode(isRemote() ? "supabase" : "local");
  if (isRemote()) {
    const authorized = await requireAdminSession(rootEl);
    if (!authorized) return;
    rootEl.innerHTML = "";
    await startSync({ role: "admin" });
  } else {
    storageRepo.initSeedData(seedData, false);
  }

  // 3. Mount App Shell một lần duy nhất (Persistent DOM Shell)
  const layout = new AdminLayout();
  layout.mount(rootEl);

  // 4. Khởi tạo Router
  const router = new AdminRouter({
    outletElement: layout.getOutlet(),
    onRouteChanged: (currentPath) => {
      layout.updateRoute(currentPath);
      // Cập nhật tiêu đề trên Header theo route hiện tại
      if (currentPath === "/admin" || currentPath === "/admin/" || currentPath === "/admin/index") {
        layout.setTitle("Bảng Điều khiển Salon", "dashboard.title");
      } else if (currentPath.includes("appointments")) {
        layout.setTitle("Quản lý Lịch hẹn", "nav.appointments");
      } else if (currentPath.includes("categories")) {
        layout.setTitle("Quản lý Danh mục", "nav.categories");
      } else if (currentPath.includes("services")) {
        layout.setTitle("Quản lý Dịch vụ", "nav.services");
      } else if (currentPath.includes("staff")) {
        layout.setTitle("Quản lý Nhân viên", "nav.staff");
      } else if (currentPath.includes("customers")) {
        layout.setTitle("Quản lý Khách hàng", "nav.customers");
      } else if (currentPath.includes("vouchers")) {
        layout.setTitle("Voucher & Ưu đãi", "nav.vouchers");
      } else if (currentPath.includes("accounts")) {
        layout.setTitle("Tài khoản & Vai trò", "nav.accounts");
      } else if (currentPath.includes("support")) {
        layout.setTitle("Hộp thư hỗ trợ", "nav.support");
      }
    }
  });

  // 5. Đăng ký các Route Admin
  router.register(["/admin", "/admin/", "/admin/index", "/admin/index.html", "/admin/dashboard"], dashboardPageModule);
  router.register(["/admin/appointments", "/admin/appointments.html"], appointmentsPageModule);
  router.register(["/admin/categories", "/admin/categories.html"], categoriesPageModule);
  router.register(["/admin/services", "/admin/services.html"], servicesPageModule);
  router.register(["/admin/staff", "/admin/staff.html"], staffPageModule);
  router.register(["/admin/customers", "/admin/customers.html"], customersPageModule);
  router.register(["/admin/vouchers", "/admin/vouchers.html"], vouchersPageModule);
  router.register(["/admin/accounts", "/admin/accounts.html"], accountsPageModule);
  router.register(["/admin/support"], supportPageModule);

  // 6. Kích hoạt Router điều hướng lần đầu theo URL hiện tại
  router.init();

  // Lưu trữ instance router toàn cục để kiểm thử hoặc truy cập nếu cần
  window.__adminRouter = router;
  window.__adminLayout = layout;
}

// Khởi chạy khi DOM đã sẵn sàng
if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", bootstrapAdminSPA);
} else {
  bootstrapAdminSPA();
}
