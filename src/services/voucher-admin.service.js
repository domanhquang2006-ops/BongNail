/**
 * BONG BEAUTY SALON — VOUCHER ADMIN SERVICE
 * Phạm vi: Tầng Dịch vụ cho trang Admin → Voucher, chỉ chế độ Supabase.
 * Quyền thật do server (RLS chỉ cho admin ghi bảng voucher; RPC tặng phiếu kiểm tra is_admin()).
 * Lớp này kiểm tra đầu vào để báo lỗi sớm, bằng tiếng Việt, đúng trường.
 */

import { isRemote } from "../core/config.js";
import {
  remoteApi,
  fetchVouchers,
  insertVoucher,
  updateVoucher,
  deleteVoucher,
  toRemoteError
} from "../repositories/remote.repository.js";

const CODE_PATTERN = /^[A-Z0-9_-]{3,20}$/;

function failure(err) {
  const error = toRemoteError(err);
  const message =
    error.code === "23505" ? "Mã voucher này đã tồn tại. Hãy chọn mã khác."
    : error.code === "23503" ? "Voucher đã được tặng cho khách nên không xóa được. Hãy tắt voucher thay vì xóa."
    : error.message;
  return { success: false, message, isNetwork: error.isNetwork };
}

const toInt = (value) => (value === "" || value === null || value === undefined ? null : Number(value));

/** Chuẩn hóa dữ liệu form và kiểm tra. @returns {{ ok: true, value: object } | { ok: false, errors: Record<string,string> }} */
export function normalizeVoucherForm(form) {
  const errors = {};
  const code = String(form.code || "").trim().toUpperCase();
  const type = form.discountType === "fixed" ? "fixed" : "percent";
  const value = toInt(form.discountValue);
  const max = type === "percent" ? toInt(form.maxDiscount) : null;
  const min = toInt(form.minOrder) ?? 0;
  const limit = toInt(form.usageLimit);
  const from = form.validFrom || null;
  const to = form.validTo || null;

  if (!CODE_PATTERN.test(code)) errors.code = "Mã gồm 3–20 ký tự chữ HOA, số, gạch ngang hoặc gạch dưới.";
  if (!String(form.name || "").trim()) errors.name = "Vui lòng nhập tên voucher.";
  if (!Number.isInteger(value) || value <= 0) errors.discountValue = "Mức giảm phải là số nguyên dương.";
  else if (type === "percent" && value > 100) errors.discountValue = "Giảm theo % tối đa 100.";
  if (max !== null && (!Number.isInteger(max) || max <= 0)) errors.maxDiscount = "Mức giảm tối đa phải là số nguyên dương.";
  if (!Number.isInteger(min) || min < 0) errors.minOrder = "Đơn tối thiểu không được âm.";
  if (limit !== null && (!Number.isInteger(limit) || limit <= 0)) errors.usageLimit = "Tổng lượt dùng phải là số nguyên dương.";
  if (from && to && from > to) errors.validTo = "Ngày hết hạn phải sau ngày bắt đầu.";

  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return {
    ok: true,
    value: {
      code,
      name: String(form.name).trim(),
      description: String(form.description || "").trim(),
      discountType: type,
      discountValue: value,
      maxDiscount: max,
      minOrder: min,
      validFrom: from,
      validTo: to,
      usageLimit: limit,
      autoGrant: Boolean(form.autoGrant),
      status: form.status === "inactive" ? "inactive" : "active"
    }
  };
}

export const voucherAdminService = {
  isSupported: () => isRemote(),

  async list() {
    if (!isRemote()) return { success: true, vouchers: [] };
    try {
      return { success: true, vouchers: await fetchVouchers() };
    } catch (err) {
      return { ...failure(err), vouchers: [] };
    }
  },

  /** Tạo mới (không có id) hoặc cập nhật (có id) */
  async save(form, id = null) {
    const parsed = normalizeVoucherForm(form);
    if (!parsed.ok) return { success: false, errors: parsed.errors, message: Object.values(parsed.errors)[0] };
    try {
      const voucher = id
        ? await updateVoucher(id, parsed.value)
        : await insertVoucher({ ...parsed.value, id: `vch_${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36)}` });
      return { success: true, voucher };
    } catch (err) {
      return failure(err);
    }
  },

  async setStatus(id, status) {
    try {
      return { success: true, voucher: await updateVoucher(id, { status }) };
    } catch (err) {
      return failure(err);
    }
  },

  async remove(id) {
    try {
      await deleteVoucher(id);
      return { success: true };
    } catch (err) {
      return failure(err);
    }
  },

  /** Tặng cho mọi khách hàng đang hoạt động; trả số phiếu MỚI được tặng (khách đã có phiếu thì bỏ qua) */
  async grantAll(voucherId) {
    try {
      return { success: true, granted: Number(await remoteApi.adminGrantVoucherAll(voucherId)) || 0 };
    } catch (err) {
      return failure(err);
    }
  },

  /** Tặng cho một khách hàng; granted = 0 nghĩa là khách đã có phiếu này */
  async grantTo(voucherId, customerId) {
    if (!customerId) return { success: false, message: "Vui lòng chọn khách hàng." };
    try {
      return { success: true, granted: Number(await remoteApi.adminGrantVoucher(voucherId, customerId)) || 0 };
    } catch (err) {
      return failure(err);
    }
  }
};
