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

/** Bảng ký tự mã booking: bỏ 0 1 I L O cho dễ đọc. PHẢI khớp _gen_booking_code() trong SQL. */
export const BOOKING_CODE_ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";
export const BOOKING_CODE_PATTERN = /^BB[2-9A-HJKMNP-Z]{6}$/;

/**
 * Sinh mã Booking Code (dùng cho chế độ local; chế độ Supabase do server sinh).
 * Định dạng: "BB" + 6 ký tự, ví dụ BB7K3QX2 — KHÔNG có dấu '-' để an toàn khi ngân hàng
 * cắt ký tự đặc biệt trong nội dung chuyển khoản; đủ dài để khó đoán.
 * @returns {string}
 */
export function generateBookingCode() {
  const bytes = new Uint8Array(6);
  if (typeof crypto !== "undefined" && crypto.getRandomValues) {
    crypto.getRandomValues(bytes);
  } else {
    bytes.forEach((_, i) => { bytes[i] = Math.floor(Math.random() * 256); });
  }
  let code = "BB";
  for (const b of bytes) {
    code += BOOKING_CODE_ALPHABET[b % BOOKING_CODE_ALPHABET.length];
  }
  return code;
}

/**
 * Chuẩn hóa số điện thoại VN về dạng 10 số bắt đầu bằng 0 (bỏ khoảng trắng/dấu, đổi +84/84 -> 0).
 * PHẢI khớp normalize_phone() trong SQL để so khớp khách hàng nhất quán.
 * @param {string} phone
 * @returns {string}
 */
export function normalizePhone(phone) {
  const digits = String(phone ?? "").replace(/\D/g, "");
  if (/^84\d{9}$/.test(digits)) return `0${digits.slice(2)}`;
  return digits;
}

/** Sinh khóa chống gửi trùng (idempotency key). */
export function generateIdempotencyKey() {
  if (typeof crypto !== "undefined" && crypto.randomUUID) return crypto.randomUUID();
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

/**
 * URL có cùng nguồn (origin) với trang hiện tại không (đường dẫn tương đối, "/" cũng tính là cùng nguồn).
 * Dùng để ẩn nút "Về trang chủ" khi chưa cấu hình landing riêng (trỏ về chính app này là vô nghĩa).
 * @param {string} url
 * @param {string} [origin]
 * @returns {boolean}
 */
export function isSameSiteUrl(url, origin = window.location.origin) {
  try {
    return new URL(url, origin).origin === origin;
  } catch (err) {
    return true;
  }
}

/** Múi giờ cố định của salon (khớp SQL: 'Asia/Ho_Chi_Minh') */
export const SALON_TIMEZONE = "Asia/Ho_Chi_Minh";

/**
 * Thời điểm hiện tại theo giờ salon: { date: "YYYY-MM-DD", minutes: số phút từ 00:00 }.
 * Không phụ thuộc múi giờ của trình duyệt (khách ở nước ngoài vẫn thấy đúng "hôm nay" của salon).
 * @param {Date} [now]
 */
export function getSalonNow(now = new Date()) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: SALON_TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23"
  }).formatToParts(now);
  const pick = (type) => parts.find((p) => p.type === type)?.value ?? "00";
  return {
    date: `${pick("year")}-${pick("month")}-${pick("day")}`,
    minutes: Number(pick("hour")) * 60 + Number(pick("minute"))
  };
}

/**
 * Thứ trong tuần (0 = Chủ nhật ... 6 = Thứ bảy) của chuỗi ngày "YYYY-MM-DD",
 * tính độc lập múi giờ (new Date("YYYY-MM-DD") bị lệch ngày ở múi giờ âm).
 * @param {string} dateStr
 * @returns {number}
 */
export function dayOfWeekOf(dateStr) {
  const [y, m, d] = String(dateStr || "").split("-").map(Number);
  return new Date(Date.UTC(y, (m || 1) - 1, d || 1)).getUTCDay();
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

/**
 * Quản lý Trợ năng cho Modal (Accessibility: Focus Trap, Focus Restoration, Scroll Lock)
 * @param {HTMLElement} modalEl - Thẻ modal-overlay
 * @param {Function} onClose - Callback khi đóng modal (bấm Escape hoặc click backdrop)
 * @returns {{ open: (triggerEl?: HTMLElement) => void, close: () => void }}
 */
export function createModalA11y(modalEl, onClose) {
  let triggerElement = null;

  const getFocusableElements = () => {
    if (!modalEl) return [];
    return Array.from(
      modalEl.querySelectorAll(
        'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
      )
    ).filter((el) => el.offsetWidth > 0 || el.offsetHeight > 0 || el === document.activeElement);
  };

  const handleKeyDown = (e) => {
    if (!modalEl || modalEl.classList.contains("d-none")) return;

    if (e.key === "Escape") {
      e.preventDefault();
      if (typeof onClose === "function") onClose();
      return;
    }

    if (e.key === "Tab") {
      const focusable = getFocusableElements();
      if (focusable.length === 0) {
        e.preventDefault();
        return;
      }
      const first = focusable[0];
      const last = focusable[focusable.length - 1];

      if (e.shiftKey) {
        if (document.activeElement === first || !modalEl.contains(document.activeElement)) {
          e.preventDefault();
          last.focus();
        }
      } else {
        if (document.activeElement === last || !modalEl.contains(document.activeElement)) {
          e.preventDefault();
          first.focus();
        }
      }
    }
  };

  return {
    open(opener) {
      triggerElement = opener || document.activeElement;
      document.body.style.overflow = "hidden";
      window.addEventListener("keydown", handleKeyDown);
      setTimeout(() => {
        const focusable = getFocusableElements();
        if (focusable.length > 0) {
          focusable[0].focus();
        }
      }, 50);
    },
    close() {
      const isDrawerOpen = !!document.querySelector(".admin-sidebar.is-drawer-open");
      const hasOtherModals = Array.from(document.querySelectorAll(".modal-overlay:not(.d-none):not([hidden])"))
        .filter((el) => el !== modalEl).length > 0;
      if (!isDrawerOpen && !hasOtherModals) {
        document.body.style.overflow = "";
      }
      window.removeEventListener("keydown", handleKeyDown);
      if (triggerElement && typeof triggerElement.focus === "function") {
        triggerElement.focus();
      }
      triggerElement = null;
    }
  };
}

/**
 * Chống chạy chồng: bọc các phương thức async của một class để khi đang chờ server (ghi dữ liệu)
 * thì lần bấm tiếp theo bị bỏ qua — tránh tạo bản ghi trùng do bấm đúp.
 * @param {object} proto Prototype của class (ví dụ MyPage.prototype)
 * @param {string[]} names Tên các phương thức cần bọc
 */
export function guardAsyncMethods(proto, names) {
  names.forEach((name) => {
    const original = proto[name];
    let busy = false;
    proto[name] = async function guarded(...args) {
      if (busy) return undefined;
      busy = true;
      try {
        return await original.apply(this, args);
      } finally {
        busy = false;
      }
    };
  });
}

/**
 * Khởi tạo thanh bên quản trị (Cầu nối tương thích ngược)
 */
export function initAdminSidebar(containerId = "admin-sidebar") {
  import("../components/sidebar.js").then(({ renderAdminSidebar }) => {
    renderAdminSidebar(containerId);
  });
}

