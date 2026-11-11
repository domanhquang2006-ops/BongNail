/**
 * BONG BEAUTY LANDING — CẤU HÌNH LIÊN KẾT ĐẶT LỊCH (BOOKING CONFIG)
 * Hỗ trợ liên kết URL tuyệt đối cho production qua biến môi trường VITE_BOOKING_APP_URL
 * Kiểm soát an toàn: không tự ý giả định chung domain trên môi trường production.
 */

const envBookingUrl = import.meta.env.VITE_BOOKING_APP_URL;
const envAdminUrl = import.meta.env.VITE_ADMIN_APP_URL;

const isDev = import.meta.env.DEV || (typeof window !== "undefined" && (window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1"));

export const bookingConfig = {
  isConfigured: true,
  bookingUrl: envBookingUrl || (isDev ? "http://localhost:5000/booking.html" : "/booking"),
  adminUrl: envAdminUrl || (isDev ? "http://localhost:5000/admin" : "/admin"),
  warningMessage: ""
};
