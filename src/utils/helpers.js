/**
 * BONG BEAUTY SALON — HELPERS UTILITIES
 * Phạm vi: Toàn cục
 */

/**
 * Sinh chuỗi ID ngẫu nhiên có tiền tố
 * @param {string} prefix Tiền tố định danh (srv, stf, cus, apt)
 * @returns {string} ví dụ: "apt_1728723910_a1b2"
 */
export function generateId(prefix = "id") {
  const timestamp = Date.now().toString(36);
  const randomPart = Math.random().toString(36).substring(2, 6);
  return `${prefix}_${timestamp}_${randomPart}`;
}

/**
 * Sinh mã Booking Code thân thiện với khách hàng và nhân viên lễ tân
 * Định dạng: BB-YYMMDD-XXX (ví dụ: BB-261012-789)
 * @returns {string}
 */
export function generateBookingCode() {
  const now = new Date();
  const yy = String(now.getFullYear()).slice(-2);
  const mm = String(now.getMonth() + 1).padStart(2, "0");
  const dd = String(now.getDate()).padStart(2, "0");
  const randomSeq = Math.floor(100 + Math.random() * 900);
  return `BB-${yy}${mm}${dd}-${randomSeq}`;
}

/**
 * Sao chép sâu đối tượng để tránh mutate mảng/đối tượng gốc
 * @param {*} data 
 * @returns {*}
 */
export function deepClone(data) {
  if (data === null || typeof data !== "object") return data;
  return JSON.parse(JSON.stringify(data));
}

/**
 * Làm sạch chuỗi người dùng nhập trước khi đưa vào DOM (XSS Sanitization)
 * @param {string} str 
 * @returns {string}
 */
export function escapeHtml(str) {
  if (str === null || str === undefined) return "";
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

/**
 * Định dạng số tiền sang chuẩn tiền tệ Việt Nam (VNĐ)
 * @param {number} amount 
 * @returns {string} ví dụ: "250.000 đ"
 */
export function formatVND(amount) {
  const num = Number(amount) || 0;
  return new Intl.NumberFormat("vi-VN").format(num) + " đ";
}

