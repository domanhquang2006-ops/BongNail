/**
 * BONG BEAUTY SALON — FORMATTERS UTILITIES
 * Phạm vi: Toàn cục
 * Mục đích: Định dạng tiền tệ VND, ngày tháng và thời lượng bằng Web Intl APIs chuẩn.
 */

import { getLocale } from "../locales/i18n.js";

/**
 * Định dạng số tiền sang chuẩn tiền tệ VND (ví dụ: 250.000 ₫)
 * @param {number} amount Số tiền VND nguyên dương
 * @returns {string}
 */
export function formatCurrency(amount) {
  if (typeof amount !== "number" || isNaN(amount)) {
    amount = 0;
  }
  return new Intl.NumberFormat("vi-VN", {
    style: "currency",
    currency: "VND",
    maximumFractionDigits: 0
  }).format(amount);
}

/**
 * Định dạng chuỗi ngày YYYY-MM-DD sang định dạng ngày đọc được theo ngôn ngữ hiện tại
 * @param {string} dateStr Chuỗi ngày YYYY-MM-DD hoặc ISO
 * @returns {string}
 */
export function formatDate(dateStr) {
  if (!dateStr) return "";
  const dateObj = new Date(dateStr);
  if (isNaN(dateObj.getTime())) return dateStr;

  const currentLang = getLocale();
  const locale = currentLang === "vi" ? "vi-VN" : "en-US";

  return new Intl.DateTimeFormat(locale, {
    weekday: "short",
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).format(dateObj);
}

/**
 * Định dạng thời lượng tính bằng phút sang chuỗi hiển thị
 * @param {number} minutes Số phút
 * @returns {string} ví dụ: "60 phút" hoặc "60 mins"
 */
export function formatDuration(minutes) {
  if (typeof minutes !== "number" || isNaN(minutes)) {
    minutes = 0;
  }
  const currentLang = getLocale();
  return currentLang === "vi" ? `${minutes} phút` : `${minutes} mins`;
}
