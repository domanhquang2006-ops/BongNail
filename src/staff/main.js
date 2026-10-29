/**
 * BONG BEAUTY SALON — ENTRY POINT CỔNG NHÂN VIÊN (/staff/)
 * Mục đích: dựng StaffPortal vào #staff-app khi DOM sẵn sàng.
 */

import { StaffPortal } from "./portal.js";

function boot() {
  const root = document.getElementById("staff-app");
  if (!root) {
    console.error("[Staff] Không tìm thấy phần tử #staff-app trong DOM!");
    return;
  }
  new StaffPortal({ root }).start();
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", boot);
} else {
  boot();
}
