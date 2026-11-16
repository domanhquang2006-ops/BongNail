/**
 * BONG BEAUTY SALON — VOUCHER SERVICE (phía khách)
 * Phạm vi: Tầng Dịch vụ, chỉ chế độ Supabase (demo không có tài khoản nên không có ví voucher).
 * Mục đích: đọc ví voucher của khách (RPC get_my_vouchers) và TÍNH TRƯỚC mức giảm để hiển thị khi chọn dịch vụ.
 * Công thức giảm giá ở đây PHẢN ÁNH đúng hàm SQL `_voucher_discount`; số tiền thật luôn do server tính lại khi đặt lịch.
 */

import { isRemote } from "../core/config.js";
import { remoteApi, toRemoteError } from "../repositories/remote.repository.js";
import { formatCurrency, formatDate } from "../utils/formatters.js";

export const VOUCHER_STATE_LABELS = {
  usable: "Dùng được",
  used: "Đã dùng",
  expired: "Hết hạn",
  not_started: "Chưa đến ngày dùng",
  inactive: "Tạm ngưng",
  exhausted: "Hết lượt",
  min_order: "Chưa đủ đơn tối thiểu"
};

/**
 * Số tiền giảm của một voucher cho đơn `subtotal` (đồng nguyên, làm tròn xuống, không vượt giá trị đơn).
 * @param {{ discountType: "percent"|"fixed", discountValue: number, maxDiscount?: number|null }} voucher
 * @param {number} subtotal
 */
export function computeDiscount(voucher, subtotal) {
  const base = Math.max(0, Math.floor(Number(subtotal) || 0));
  const value = Number(voucher?.discountValue) || 0;
  let discount;
  if (voucher?.discountType === "percent") {
    discount = Math.floor((base * value) / 100);
    if (voucher.maxDiscount != null) discount = Math.min(discount, Number(voucher.maxDiscount));
  } else {
    discount = value;
  }
  return Math.max(0, Math.min(base, discount));
}

/** Trạng thái của phiếu với đơn hiện tại: giữ trạng thái server (hết hạn, đã dùng...) và thêm kiểm tra đơn tối thiểu */
export function stateForOrder(voucher, subtotal) {
  if (voucher.state && voucher.state !== "usable") return voucher.state;
  return Number(subtotal) < Number(voucher.minOrder || 0) ? "min_order" : "usable";
}

/** Mô tả ngắn: "Giảm 10% (tối đa 50.000 ₫) · đơn từ 200.000 ₫ · HSD 30/11/2026" */
export function describeVoucher(voucher) {
  const parts = [];
  if (voucher.discountType === "percent") {
    parts.push(`Giảm ${voucher.discountValue}%${voucher.maxDiscount != null ? ` (tối đa ${formatCurrency(voucher.maxDiscount)})` : ""}`);
  } else {
    parts.push(`Giảm ${formatCurrency(voucher.discountValue)}`);
  }
  if (Number(voucher.minOrder) > 0) parts.push(`đơn từ ${formatCurrency(voucher.minOrder)}`);
  if (voucher.validTo) parts.push(`HSD ${formatDate(voucher.validTo)}`);
  return parts.join(" · ");
}

export const voucherService = {
  isSupported: () => isRemote(),

  /** Ví voucher của khách đang đăng nhập (dùng được trước, rồi theo hạn gần nhất) */
  async loadWallet() {
    if (!isRemote()) return { success: true, vouchers: [] };
    try {
      const vouchers = await remoteApi.getMyVouchers();
      return { success: true, vouchers: Array.isArray(vouchers) ? vouchers : [] };
    } catch (err) {
      const error = toRemoteError(err);
      return { success: false, vouchers: [], message: error.message, isNetwork: error.isNetwork, code: error.detail };
    }
  },

  /** Nhập mã để đưa voucher vào ví. Mã sai/hết hạn đều trả cùng một thông báo (server không để lộ mã nào tồn tại) */
  async claim(rawCode) {
    const code = String(rawCode || "").trim().toUpperCase();
    if (!/^[A-Z0-9_-]{3,20}$/.test(code)) {
      return { success: false, message: "Mã voucher gồm 3 đến 20 ký tự chữ, số, gạch ngang hoặc gạch dưới.", code: "VOUCHER_INVALID" };
    }
    try {
      const res = await remoteApi.claimVoucher(code);
      // Mã sai trả { ok: false } (server không ném lỗi để còn ghi nhận số lần dò mã)
      if (res && res.ok === false) return { success: false, message: res.message || "Mã voucher không hợp lệ hoặc đã hết hạn.", code: res.error || "VOUCHER_INVALID" };
      return { success: true, code: res?.code || code, name: res?.name || "", alreadyHad: Boolean(res?.alreadyHad) };
    } catch (err) {
      const error = toRemoteError(err);
      return { success: false, message: error.message, isNetwork: error.isNetwork, code: error.detail };
    }
  }
};
