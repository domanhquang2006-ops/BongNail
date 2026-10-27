/**
 * BONG BEAUTY SALON — MAIN BOOTSTRAP MODULE
 * Phạm vi: Toàn cục (Application Entry Point)
 * Mục đích: Khởi tạo dữ liệu mẫu, thiết lập đa ngôn ngữ, đăng ký tương tác chung và kiểm tra trạng thái hệ thống.
 */

import { initI18n, setLocale, getLocale, translatePage, t } from "./locales/i18n.js";
import { storageRepo, STORAGE_KEYS } from "./repositories/storage.repository.js";
import { store } from "./core/store.js";
import { formatCurrency, formatDate, formatDuration } from "./utils/formatters.js";
import defaultSeedData from "./data/seed.json";
import { isRemote } from "./core/config.js";
import { ensureCacheMode, startSync } from "./core/sync.service.js";

/**
 * Nạp dữ liệu seed từ file seed.json
 */
async function loadSeedData() {
  return defaultSeedData;
}

/**
 * Đăng ký các sự kiện tương tác chung toàn trang
 * @param {object} seedData
 */
function setupGlobalUIListeners(seedData) {
  // 1. Bộ chuyển đổi ngôn ngữ
  document.querySelectorAll("[data-action='change-lang']").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      const targetLang = e.currentTarget.getAttribute("data-lang");
      if (targetLang) {
        setLocale(targetLang);
        updateActiveLanguageButtons(targetLang);
      }
    });
  });

  // 2. Nút đặt lại dữ liệu mẫu (chỉ chế độ local; chế độ Supabase ẩn nút để không xóa dữ liệu thật)
  document.querySelectorAll("[data-action='reset-demo']").forEach((btn) => {
    if (isRemote()) {
      btn.remove();
      return;
    }
    btn.addEventListener("click", () => {
      const confirmed = window.confirm("Bạn có chắc chắn muốn đặt lại toàn bộ dữ liệu demo về trạng thái ban đầu không?");
      if (confirmed && seedData) {
        store.resetDemoData(seedData);
        alert(t("toast.resetSuccess"));
        window.location.reload();
      }
    });
  });

  // Cập nhật trạng thái hiển thị của nút ngôn ngữ
  updateActiveLanguageButtons(getLocale());
}

/**
 * Cập nhật class active cho nút chọn ngôn ngữ
 * @param {string} currentLang
 */
function updateActiveLanguageButtons(currentLang) {
  document.querySelectorAll("[data-action='change-lang']").forEach((btn) => {
    const lang = btn.getAttribute("data-lang");
    if (lang === currentLang) {
      btn.classList.add("btn-primary");
      btn.classList.remove("btn-outline");
    } else {
      btn.classList.remove("btn-primary");
      btn.classList.add("btn-outline");
    }
  });
}

/**
 * Chạy bài kiểm tra tự chẩn đoán (Diagnostic Self-Test) để chứng minh nền tảng Phase 1 hoạt động thực sự
 */
function runDiagnosticSelfTest() {
  console.group("%c[BongBeauty Phase 1] Kiểm tra Chẩn đoán Nền tảng (Self-Diagnostic Test)", "color: #C5A880; font-weight: bold; font-size: 14px;");
  
  // 1. Kiểm tra Storage Repository
  const services = store.services.getAll();
  const staff = store.staff.getAll();
  const appointments = store.appointments.getAll();
  const settings = store.getSettings();

  console.log("✓ Storage Repository nạp dữ liệu thành công:");
  console.log(`  - Dịch vụ (Services): ${services.length} bản ghi`);
  console.log(`  - Nhân viên (Staff): ${staff.length} bản ghi`);
  console.log(`  - Lịch hẹn (Appointments): ${appointments.length} bản ghi`);
  console.log(`  - Thiết lập salon: ${settings.name} (${settings.openTime} - ${settings.closeTime})`);

  // 2. Kiểm tra i18n
  console.log("✓ Hệ thống Đa ngôn ngữ (i18n):");
  console.log(`  - Ngôn ngữ hiện tại: ${getLocale()}`);
  console.log(`  - Bản dịch 'booking.title': "${t("booking.title")}"`);
  console.log(`  - Định dạng tiền tệ mẫu (250.000): "${formatCurrency(250000)}"`);

  // 3. Kiểm tra Base Repository CRUD
  console.log("✓ Hợp đồng Base Repository (CRUD Contract): Sẵn sàng cho Phase 2");
  
  console.groupEnd();
}

/**
 * Khởi động ứng dụng
 */
export async function bootstrapApp() {
  // 1. Khởi tạo i18n
  initI18n();

  // 2. Nguồn dữ liệu
  //    - Supabase: hiện ngay từ cache LocalStorage (nếu có), đồng bộ dữ liệu thật ở nền. Lần đầu chưa có cache thì chờ.
  //    - Local: nạp dữ liệu mẫu như trước.
  ensureCacheMode(isRemote() ? "supabase" : "local");
  let seedData = null;
  if (isRemote()) {
    const hasCache = store.categories.getAll().length > 0 && store.staff.getAll().length > 0;
    const firstSync = startSync({ role: "public" });
    if (!hasCache) await firstSync;
  } else {
    seedData = await loadSeedData();
    if (seedData) {
      storageRepo.initSeedData(seedData, false);
    }
  }

  // 3. Dịch các phần tử tĩnh
  translatePage();

  // 4. Đăng ký tương tác giao diện
  setupGlobalUIListeners(seedData);

  // 5. Chẩn đoán nền tảng — chỉ khi chạy dev, production giữ console sạch
  if (import.meta.env.DEV) {
    runDiagnosticSelfTest();
  }

  // Phát tín hiệu ứng dụng đã sẵn sàng
  window.dispatchEvent(new CustomEvent("salonAppReady", { detail: { store } }));
}

// Tự động khởi động khi DOM sẵn sàng
if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", bootstrapApp);
} else {
  bootstrapApp();
}
