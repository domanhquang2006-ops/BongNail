/**
 * BONG BEAUTY SALON — BOOKING DRAFT SERVICE (bản nháp đặt lịch)
 * Phạm vi: Tầng Dịch vụ
 * Mục đích: Lưu tạm thao tác đặt lịch đang dở vào LocalStorage để KHÔNG bắt khách làm lại từ đầu khi
 *           rớt mạng, tải lại trang hoặc lỡ đóng tab. Bản nháp tự hết hạn sau 24 giờ.
 * Lưu ý:
 *   - Dùng localStorage trực tiếp (không qua storageRepo) để không phát sự kiện "salonStorageUpdated"
 *     làm trang render lại mỗi lần gõ phím.
 *   - Chỉ lưu thông tin đặt lịch khách tự nhập; không lưu dữ liệu thanh toán hay thông tin nhạy cảm khác.
 *   - idempotencyKey (khóa chống gửi trùng) được giữ cùng bản nháp: gửi lại sau rớt mạng sẽ không tạo lịch trùng.
 */

import { STORAGE_KEYS } from "../repositories/storage.repository.js";

export const DRAFT_TTL_MS = 24 * 60 * 60 * 1000;

const FIELDS = [
  "serviceIds", "staffId", "date", "startTime", "customerName", "phone", "email", "notes", "idempotencyKey"
];

/** Bản nháp có "đáng lưu" không (khách đã làm gì đó) */
function hasMeaningfulContent(draft) {
  return (
    (Array.isArray(draft.serviceIds) && draft.serviceIds.length > 0) ||
    Boolean(draft.startTime) ||
    Boolean(String(draft.customerName || "").trim()) ||
    Boolean(String(draft.phone || "").trim()) ||
    Boolean(String(draft.email || "").trim()) ||
    Boolean(String(draft.notes || "").trim())
  );
}

export const draftService = {
  /**
   * Lưu bản nháp. Trả true nếu đã ghi, false nếu không có gì đáng lưu hoặc không ghi được.
   * @param {object} draft
   * @param {number} [now]
   */
  save(draft, now = Date.now()) {
    try {
      if (!draft || !hasMeaningfulContent(draft)) {
        localStorage.removeItem(STORAGE_KEYS.BOOKING_DRAFT);
        return false;
      }
      const clean = {};
      FIELDS.forEach((field) => {
        if (draft[field] !== undefined && draft[field] !== null) clean[field] = draft[field];
      });
      clean.savedAt = now;
      localStorage.setItem(STORAGE_KEYS.BOOKING_DRAFT, JSON.stringify(clean));
      return true;
    } catch (err) {
      console.warn("[draftService] Không thể lưu bản nháp:", err);
      return false;
    }
  },

  /**
   * Đọc bản nháp còn hạn; bản hỏng hoặc hết hạn bị xóa và trả null.
   * @param {number} [now]
   * @returns {object|null}
   */
  load(now = Date.now()) {
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.BOOKING_DRAFT);
      if (!raw) return null;
      const draft = JSON.parse(raw);
      if (!draft || typeof draft !== "object" || !Number.isFinite(draft.savedAt) || now - draft.savedAt > DRAFT_TTL_MS) {
        localStorage.removeItem(STORAGE_KEYS.BOOKING_DRAFT);
        return null;
      }
      if (!Array.isArray(draft.serviceIds)) draft.serviceIds = [];
      return draft;
    } catch (err) {
      try { localStorage.removeItem(STORAGE_KEYS.BOOKING_DRAFT); } catch (e) { /* bỏ qua */ }
      return null;
    }
  },

  clear() {
    try {
      localStorage.removeItem(STORAGE_KEYS.BOOKING_DRAFT);
    } catch (err) {
      console.warn("[draftService] Không thể xóa bản nháp:", err);
    }
  }
};
