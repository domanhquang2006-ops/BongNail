/**
 * BONG BEAUTY SALON — PAYMENT SERVICE (SePay VietQR)
 * Phạm vi: Tầng Dịch vụ — phần giao diện/khách. Xác nhận tiền về do webhook SePay + SQL xử lý (server).
 * Mục đích:
 *   - Quyết định lịch hẹn có cần thanh toán online không, dựng ảnh QR VietQR của SePay.
 *   - Mô tả trạng thái thanh toán để hiển thị; theo dõi (polling) cho tới khi tiền về / hết hạn.
 * Nội dung chuyển khoản = mã booking (ví dụ BB7K3QX2) để webhook khớp được lịch hẹn.
 */

import { bookingService } from "./booking.service.js";

export const SEPAY_QR_ENDPOINT = "https://qr.sepay.vn/img";

/** Salon đã cấu hình đủ để nhận thanh toán online chưa */
export function isPaymentEnabled(settings = {}) {
  return (
    Number(settings.depositPercent) > 0 &&
    Boolean(String(settings.bankAccount || "").trim()) &&
    Boolean(String(settings.bankName || "").trim())
  );
}

/**
 * Lời nhắc cho Admin khi thanh toán cọc online chưa bật (khách vẫn đặt được nhưng KHÔNG bị yêu cầu cọc).
 * @param {object} settings
 * @returns {string} chuỗi rỗng khi đã bật đủ
 */
export function paymentSetupWarning(settings = {}) {
  if (isPaymentEnabled(settings)) return "";
  const missing = [];
  if (!String(settings.bankName || "").trim()) missing.push("tên ngân hàng");
  if (!String(settings.bankAccount || "").trim()) missing.push("số tài khoản");
  if (!(Number(settings.depositPercent) > 0)) missing.push("tỷ lệ cọc lớn hơn 0");
  return `Chưa bật thanh toán cọc online: thiếu ${missing.join(", ")} (Cấu hình Salon). Khách đang đặt lịch không bị yêu cầu cọc.`;
}

/**
 * Số tiền cọc theo phần trăm: làm tròn LÊN 1.000 ₫ và không vượt tổng (cùng công thức với create_booking ở server,
 * để giá hiển thị khớp giá server tính).
 * @param {number} total
 * @param {number} percent
 */
export function computeDepositAmount(total, percent) {
  const t = Math.max(0, Math.round(Number(total) || 0));
  return Math.min(t, Math.ceil((t * (Number(percent) || 0)) / 100 / 1000) * 1000);
}

/**
 * Dựng URL ảnh QR VietQR (SePay): acc, bank, amount, des
 * @param {{ bankName: string, bankAccount: string, amount: number, content: string }} params
 * @returns {string}
 */
export function buildQrUrl({ bankName, bankAccount, amount, content }) {
  const params = new URLSearchParams({
    acc: String(bankAccount || "").trim(),
    bank: String(bankName || "").trim(),
    amount: String(Math.max(0, Math.round(Number(amount) || 0))),
    des: String(content || "").trim()
  });
  return `${SEPAY_QR_ENDPOINT}?${params.toString()}`;
}

/**
 * Trạng thái thanh toán của một lịch hẹn để giao diện hiển thị.
 * state: none (không cần thanh toán online) | awaiting | underpaid | deposit_paid | paid | expired | cancelled
 * @param {object} apt
 * @param {number} [now]
 */
export function describePayment(apt, now = Date.now()) {
  const deposit = Number(apt?.depositAmount) || 0;
  const paid = Number(apt?.paidAmount) || 0;
  const total = Number(apt?.totalPrice) || 0;
  const result = { state: "none", deposit, paid, total, remaining: Math.max(0, deposit - paid), msLeft: 0 };

  if (!apt || deposit <= 0) return result;

  if (apt.paymentStatus === "paid") return { ...result, state: "paid", remaining: 0 };
  if (apt.paymentStatus === "partially_paid") return { ...result, state: "deposit_paid", remaining: 0 };

  if (apt.status === "cancelled") return { ...result, state: paid > 0 ? "cancelled" : "expired" };

  if (paid > 0) return { ...result, state: "underpaid" };

  const expiresAt = apt.paymentExpiresAt ? new Date(apt.paymentExpiresAt).getTime() : 0;
  const msLeft = Math.max(0, expiresAt - now);
  return { ...result, state: msLeft > 0 ? "awaiting" : "expired", msLeft };
}

/** mm:ss từ số mili giây */
export function formatCountdown(ms) {
  const totalSeconds = Math.max(0, Math.floor(ms / 1000));
  const minutes = String(Math.floor(totalSeconds / 60)).padStart(2, "0");
  const seconds = String(totalSeconds % 60).padStart(2, "0");
  return `${minutes}:${seconds}`;
}

/**
 * Theo dõi lịch hẹn cho tới khi thanh toán xong/hết hạn (hoặc gọi stop()).
 * Lỗi mạng tạm thời không dừng vòng lặp: tự thử lại ở nhịp sau.
 * @param {{ code: string, phone?: string, onUpdate: (apt: object) => void, intervalMs?: number }} options
 *   phone chỉ cần ở chế độ local; chế độ Supabase server nhận diện chủ lịch theo tài khoản đang đăng nhập
 * @returns {() => void} hàm dừng theo dõi
 */
export function watchPayment({ code, phone, onUpdate, intervalMs = 4000 }) {
  let stopped = false;
  let timer = null;

  const tick = async () => {
    if (stopped) return;
    const res = await bookingService.lookupBooking(code, phone);
    if (stopped) return;
    if (res.success && res.appointment) {
      onUpdate(res.appointment);
      const { state } = describePayment(res.appointment);
      if (state === "paid" || state === "deposit_paid" || state === "expired" || state === "cancelled") {
        return; // trạng thái cuối: dừng polling
      }
    }
    timer = setTimeout(tick, intervalMs);
  };

  timer = setTimeout(tick, intervalMs);
  return () => {
    stopped = true;
    if (timer) clearTimeout(timer);
  };
}
