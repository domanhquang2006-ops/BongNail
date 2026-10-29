/**
 * BONG BEAUTY SALON — ACCOUNTS ADMIN SERVICE (Admin: xem tài khoản, đổi vai trò từng tài khoản)
 * Phạm vi: Tầng Dịch vụ, chỉ chế độ Supabase.
 * Luồng nghiệp vụ: mọi người tự đăng ký (mặc định "customer"); admin vào trang Tài khoản để nâng lên
 * "staff" (gắn một hồ sơ thợ) hoặc "admin", hoặc hạ về "customer". Quyền thật do server kiểm tra (RPC admin_set_role).
 */

import { isRemote } from "../core/config.js";
import { remoteApi, fetchAccounts, toRemoteError } from "../repositories/remote.repository.js";

export const ROLE_LABELS = { admin: "Quản trị viên", staff: "Nhân viên", customer: "Khách hàng" };
const VALID_ROLES = Object.keys(ROLE_LABELS);

function failure(err) {
  const error = toRemoteError(err);
  return { success: false, message: error.message, code: error.detail, isNetwork: error.isNetwork };
}

export const accountsAdminService = {
  isSupported: () => isRemote(),

  /** @returns {Promise<{ success: boolean, accounts?: object[], message?: string }>} */
  async list() {
    if (!isRemote()) return { success: true, accounts: [] };
    try {
      return { success: true, accounts: await fetchAccounts() };
    } catch (err) {
      return failure(err);
    }
  },

  /**
   * Đổi vai trò. role "staff": có staffId thì gắn vào hồ sơ thợ đó; không có thì server TỰ TẠO hồ sơ thợ ẩn
   * (staffCreated = true) để thợ tự thiết lập. Các vai trò khác bỏ qua staffId.
   * Server chặn: tự đổi vai trò của chính mình, hồ sơ thợ đã gắn tài khoản khác, email chưa đăng ký.
   */
  async setRole(email, role, staffId = null) {
    const cleanEmail = String(email || "").trim().toLowerCase();
    if (!cleanEmail) return { success: false, message: "Thiếu email tài khoản." };
    if (!VALID_ROLES.includes(role)) return { success: false, message: "Vai trò không hợp lệ." };
    try {
      const data = await remoteApi.adminSetRole(cleanEmail, role, role === "staff" ? staffId : null);
      return { success: true, staffCreated: Boolean(data?.staffCreated) };
    } catch (err) {
      return failure(err);
    }
  }
};
