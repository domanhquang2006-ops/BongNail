/**
 * BONG BEAUTY SALON — STAFF ACCOUNT SERVICE (Admin: cấp / thu hồi tài khoản đăng nhập cho thợ)
 * Phạm vi: Tầng Dịch vụ, chỉ chế độ Supabase (chế độ demo không có tài khoản).
 * Luồng nghiệp vụ: thợ tự đăng ký tài khoản (vai trò mặc định "customer") -> admin nhập email đó vào hồ sơ thợ
 * -> RPC admin_set_role đổi vai trò thành "staff" và gắn với hồ sơ thợ. Thu hồi = trả về "customer".
 * Mọi kiểm tra quyền thật nằm ở server (admin_set_role); lớp này chỉ kiểm tra đầu vào và dịch lỗi.
 */

import { isRemote } from "../core/config.js";
import { remoteApi, fetchStaffAccounts, toRemoteError } from "../repositories/remote.repository.js";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function failure(err) {
  const error = toRemoteError(err);
  return { success: false, message: error.message, code: error.detail, isNetwork: error.isNetwork };
}

export const staffAccountService = {
  /** Chỉ có ở chế độ Supabase */
  isSupported: () => isRemote(),

  /** @returns {Promise<{ success: boolean, accounts?: Array<{userId:string,email:string,fullName:string,staffId:string}>, message?: string }>} */
  async list() {
    if (!isRemote()) return { success: true, accounts: [] };
    try {
      return { success: true, accounts: await fetchStaffAccounts() };
    } catch (err) {
      return failure(err);
    }
  },

  /** Cấp quyền nhân viên cho tài khoản `email` và gắn với hồ sơ thợ `staffId` */
  async grant(email, staffId) {
    const cleanEmail = String(email || "").trim().toLowerCase();
    if (!EMAIL_PATTERN.test(cleanEmail)) return { success: false, message: "Email không hợp lệ." };
    if (!staffId) return { success: false, message: "Vui lòng lưu hồ sơ thợ trước khi cấp tài khoản." };
    try {
      await remoteApi.adminSetRole(cleanEmail, "staff", staffId);
      return { success: true };
    } catch (err) {
      return failure(err);
    }
  },

  /** Thu hồi quyền nhân viên: tài khoản trở lại vai trò khách hàng, không còn vào được cổng nhân viên */
  async revoke(email) {
    const cleanEmail = String(email || "").trim().toLowerCase();
    if (!EMAIL_PATTERN.test(cleanEmail)) return { success: false, message: "Email không hợp lệ." };
    try {
      await remoteApi.adminSetRole(cleanEmail, "customer", null);
      return { success: true };
    } catch (err) {
      return failure(err);
    }
  }
};
