/**
 * BONG BEAUTY SALON — STAFF PROFILE SERVICE (thợ tự thiết lập hồ sơ)
 * Phạm vi: Tầng Dịch vụ, chỉ chế độ Supabase.
 * Luồng nghiệp vụ: thợ đặt tên hiển thị và tick các dịch vụ MÌNH làm trong danh mục có sẵn. Thợ không sửa được giá,
 * danh mục, giờ làm, ngày nghỉ hay trạng thái hoạt động (admin giữ các quyền đó). Quyền thật do server kiểm tra
 * (RPC staff_update_my_profile); lớp này chỉ gom nhóm, kiểm tra đầu vào và dịch lỗi.
 */

import { fetchStaffSelfSetup, remoteApi, toRemoteError } from "../repositories/remote.repository.js";
import { validateImageFile, compressToWebp, staffAvatarPath, uploadMedia } from "./media.service.js";
import { getServiceCategoryIds } from "../utils/service-categories.js";

export const NAME_MIN = 2;
export const NAME_MAX = 100;

const OTHER_GROUP_ID = "__other";

function failure(err) {
  const error = toRemoteError(err);
  return { success: false, message: error.message, code: error.detail, isNetwork: error.isNetwork };
}

/**
 * Gom dịch vụ theo danh mục (danh mục theo thứ tự, dịch vụ theo tên). Dịch vụ không còn danh mục vào nhóm "Khác";
 * nhóm không có dịch vụ bị bỏ.
 * @returns {Array<{ id: string, name: string, services: object[] }>}
 */
export function groupServicesByCategory(services = [], categories = []) {
  const byName = (a, b) => String(a.name).localeCompare(String(b.name), "vi");
  const groups = [...categories]
    .sort((a, b) => (a.order ?? 0) - (b.order ?? 0) || byName(a, b))
    .map((category) => ({ id: category.id, name: category.name, services: [] }));
  const other = { id: OTHER_GROUP_ID, name: "Khác", services: [] };

  // Dịch vụ nhiều danh mục vào nhóm của danh mục đứng đầu theo thứ tự danh mục; không khớp nhóm nào -> "Khác"
  [...services].sort(byName).forEach((service) => {
    const ids = getServiceCategoryIds(service);
    (groups.find((group) => ids.includes(group.id)) || other).services.push(service);
  });
  if (other.services.length > 0) groups.push(other);
  return groups.filter((group) => group.services.length > 0);
}

/** Thông báo lỗi đầu vào, hoặc "" nếu hợp lệ */
export function validateProfile({ fullName, serviceIds }) {
  const name = String(fullName || "").trim();
  if (name.length < NAME_MIN || name.length > NAME_MAX) return `Tên hiển thị cần từ ${NAME_MIN} đến ${NAME_MAX} ký tự.`;
  if (!Array.isArray(serviceIds)) return "Danh sách dịch vụ không hợp lệ.";
  return "";
}

export const staffProfileService = {
  /** @returns {Promise<{ success: boolean, staff?: object, groups?: object[], message?: string, isNetwork?: boolean }>} */
  async load(staffId) {
    if (!staffId) return { success: false, message: "Tài khoản chưa gắn hồ sơ thợ." };
    try {
      const data = await fetchStaffSelfSetup(staffId);
      if (!data.staff) return { success: false, message: "Không tìm thấy hồ sơ thợ của bạn." };
      return { success: true, staff: data.staff, groups: groupServicesByCategory(data.services, data.categories) };
    } catch (err) {
      return failure(err);
    }
  },

  /** Nén ảnh đại diện rồi tải lên thư mục của thợ. Trả về đường dẫn để lưu bằng saveMedia. */
  async uploadAvatar(staffId, file) {
    const message = validateImageFile(file);
    if (message) return { success: false, message };
    try {
      const path = staffAvatarPath(staffId);
      const blob = await compressToWebp(file);
      const res = await uploadMedia(path, blob);
      return res.success ? { success: true, path } : res;
    } catch (err) {
      return { success: false, message: "Không xử lý được ảnh này. Thử ảnh khác." };
    }
  },

  /** Lưu ảnh đại diện (đường dẫn, hoặc null để bỏ) và giới thiệu. Server kiểm tra thư mục và độ dài. */
  async saveMedia(avatarPath, bio) {
    const text = String(bio || "").trim();
    if (text.length > 300) return { success: false, message: "Giới thiệu tối đa 300 ký tự." };
    try {
      await remoteApi.staffUpdateMyMedia(avatarPath || null, text);
      return { success: true };
    } catch (err) {
      return failure(err);
    }
  },

  /** Lưu tên hiển thị + danh sách dịch vụ. Server từ chối dịch vụ không còn trong danh mục. */
  async save(fullName, serviceIds) {
    const message = validateProfile({ fullName, serviceIds });
    if (message) return { success: false, message };
    try {
      const profile = await remoteApi.staffUpdateMyProfile(String(fullName).trim(), serviceIds);
      return { success: true, profile };
    } catch (err) {
      return failure(err);
    }
  }
};
