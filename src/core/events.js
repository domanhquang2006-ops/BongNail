/**
 * BONG BEAUTY SALON — CENTRAL EVENT DISPATCHER
 * Phạm vi: Toàn cục
 * Mục đích: Quản lý các Custom Events điều phối trạng thái giữa các component mà không cần thư viện bên ngoài.
 */

export const SALON_EVENTS = {
  LANGUAGE_CHANGED: "languageChanged",
  STORAGE_UPDATED: "salonStorageUpdated",
  APPOINTMENT_CREATED: "appointmentCreated",
  APPOINTMENT_UPDATED: "appointmentUpdated",
  TOAST_SHOW: "showToast",
  // Kết quả đồng bộ với Supabase: detail = { ok, isNetwork, message, at }
  SYNC_STATUS: "salonSyncStatus"
};

/**
 * Phát một sự kiện tùy chỉnh kèm payload
 * @param {string} eventName Tên sự kiện
 * @param {*} detail Dữ liệu đính kèm
 */
export function emitEvent(eventName, detail = {}) {
  window.dispatchEvent(new CustomEvent(eventName, { detail }));
}

/**
 * Đăng ký lắng nghe sự kiện tùy chỉnh
 * @param {string} eventName Tên sự kiện
 * @param {Function} handler Hàm xử lý
 */
export function onEvent(eventName, handler) {
  window.addEventListener(eventName, (e) => handler(e.detail));
}
