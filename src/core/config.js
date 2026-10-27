/**
 * BONG BEAUTY SALON — CẤU HÌNH CHẠY (Runtime Config)
 * Phạm vi: Toàn cục
 * Mục đích: Chọn nguồn dữ liệu.
 *   - "supabase": dữ liệu thật trên Supabase (Postgres). LocalStorage chỉ còn là CACHE + bản nháp đặt lịch.
 *   - "local"   : chế độ demo/dev, mọi dữ liệu nằm trong LocalStorage (không cần backend).
 * Biến môi trường (Vite): VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY, VITE_DATA_MODE.
 */

const env = (typeof import.meta !== "undefined" && import.meta.env) || {};

export const SUPABASE_URL = String(env.VITE_SUPABASE_URL || "").trim();
export const SUPABASE_ANON_KEY = String(env.VITE_SUPABASE_ANON_KEY || "").trim();

const requestedMode = String(env.VITE_DATA_MODE || "").trim().toLowerCase();
const hasCredentials = Boolean(SUPABASE_URL && SUPABASE_ANON_KEY);

if (requestedMode === "supabase" && !hasCredentials) {
  console.error(
    "[config] VITE_DATA_MODE=supabase nhưng thiếu VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY. Đang chạy chế độ local."
  );
}

export const DATA_MODE = requestedMode === "local" ? "local" : hasCredentials ? "supabase" : "local";

/** @returns {boolean} true khi dùng Supabase làm nguồn dữ liệu chính */
export const isRemote = () => DATA_MODE === "supabase";

/**
 * Vai trò dữ liệu của trang hiện tại:
 *  - "public": trang khách (chỉ đọc catalog + khung giờ bận ẩn danh)
 *  - "admin" : trang quản trị (đọc/ghi đầy đủ qua RLS, yêu cầu đăng nhập)
 */
let dataRole = "public";
export function setDataRole(role) {
  dataRole = role === "admin" ? "admin" : "public";
}
export function getDataRole() {
  return dataRole;
}
