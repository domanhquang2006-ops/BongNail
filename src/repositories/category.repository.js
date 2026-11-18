/**
 * BONG BEAUTY SALON — CATEGORY REPOSITORY
 * Phạm vi: Tầng Truy xuất Dữ liệu Danh mục (Category Repository)
 * Mục đích: Quản lý danh mục dịch vụ động cho tiệm salon, hỗ trợ sắp xếp thứ tự (order),
 *           tắt/bật lại/xóa danh mục kèm các dịch vụ được chọn (applyAction) và chuẩn bị salon_id đa tiệm.
 */

import { BaseRepository } from "./base.repository.js";
import { storageRepo, STORAGE_KEYS } from "./storage.repository.js";
import { getServiceCategoryIds } from "../utils/service-categories.js";
import { isRemote } from "../core/config.js";
import { remoteApi } from "./remote.repository.js";

class CategoryRepository extends BaseRepository {
  constructor() {
    super(STORAGE_KEYS.CATEGORIES);
  }

  /**
   * Lấy danh sách danh mục đang hoạt động của tiệm (sắp xếp theo thứ tự hiển thị order)
   * @param {string} [salonId="salon_default"]
   * @returns {Array<object>}
   */
  getActive(salonId = "salon_default") {
    return this.find((cat) => {
      const matchSalon = !cat.salonId || cat.salonId === salonId;
      return matchSalon && cat.status === "active" && !cat.isDeleted;
    }).sort((a, b) => (Number(a.order) || 0) - (Number(b.order) || 0));
  }

  /**
   * Lấy toàn bộ danh mục của salon (kể cả ngưng hoạt động), sắp xếp theo order
   * @param {boolean} [includeDeleted=false]
   * @param {string} [salonId="salon_default"]
   * @returns {Array<object>}
   */
  getAllSorted(includeDeleted = false, salonId = "salon_default") {
    return this.find((cat) => {
      const matchSalon = !cat.salonId || cat.salonId === salonId;
      if (!matchSalon) return false;
      return includeDeleted ? true : !cat.isDeleted;
    }).sort((a, b) => (Number(a.order) || 0) - (Number(b.order) || 0));
  }

  /**
   * Tìm danh mục theo mã slug
   * @param {string} slug 
   * @param {string} [salonId="salon_default"]
   */
  getBySlug(slug, salonId = "salon_default") {
    if (!slug) return null;
    const cleanSlug = slug.trim().toLowerCase();
    return (
      this.find((cat) => {
        const matchSalon = !cat.salonId || cat.salonId === salonId;
        return matchSalon && cat.slug === cleanSlug && !cat.isDeleted;
      })[0] || null
    );
  }

  /**
   * Kiểm tra mã slug đã được sử dụng trong salon hay chưa
   * @param {string} slug 
   * @param {string} [excludeId=null]
   * @param {string} [salonId="salon_default"]
   * @returns {boolean}
   */
  isSlugTaken(slug, excludeId = null, salonId = "salon_default") {
    if (!slug) return false;
    const cleanSlug = slug.trim().toLowerCase();
    return this.find((cat) => {
      const matchSalon = !cat.salonId || cat.salonId === salonId;
      if (!matchSalon || cat.isDeleted) return false;
      if (excludeId && cat.id === excludeId) return false;
      return cat.slug === cleanSlug;
    }).length > 0;
  }

  /**
   * Lấy số lượng dịch vụ trực thuộc danh mục
   * @param {string} categoryId 
   * @param {boolean} [activeOnly=false]
   * @returns {number}
   */
  getServicesCount(categoryId, activeOnly = false) {
    const rawServices = storageRepo.getItem(STORAGE_KEYS.SERVICES, []);
    if (!Array.isArray(rawServices)) return 0;
    return rawServices.filter((srv) => {
      if (srv.isDeleted) return false;
      if (!getServiceCategoryIds(srv).includes(categoryId)) return false;
      return activeOnly ? srv.status === "active" : true;
    }).length;
  }

  /**
   * Kiểm tra danh mục có đang được tham chiếu bởi bất kỳ dịch vụ nào không
   * @param {string} categoryId 
   * @returns {boolean}
   */
  isReferenced(categoryId) {
    return this.getServicesCount(categoryId, false) > 0;
  }

  /**
   * Tắt / bật lại / xóa MỘT danh mục kèm các dịch vụ được chọn:
   *  - "disable": danh mục -> inactive; dịch vụ được chọn -> inactive; dịch vụ không chọn giữ nguyên (vẫn giữ tag).
   *  - "enable" : danh mục -> active;   dịch vụ được chọn (đang tắt) -> active.
   *  - "delete" : dịch vụ được chọn bị xóa (đã có lịch hẹn: xóa mềm, chưa có: xóa cứng); dịch vụ không chọn được giữ lại
   *               và gỡ tag danh mục này; danh mục bị xóa mềm.
   * Chế độ Supabase: một lần gọi hàm server (trong một giao dịch). Chế độ demo: cùng quy tắc, một lượt trên localStorage.
   * @param {string} id
   * @param {"disable"|"enable"|"delete"} action
   * @param {string[]} [serviceIds] Dịch vụ được chọn (id lạ hoặc không thuộc danh mục bị bỏ qua)
   * @returns {Promise<{ success: boolean, reason?: string, changed?: number, deletedSoft?: number, deletedHard?: number, kept?: number }>}
   */
  async applyAction(id, action, serviceIds = []) {
    this.lastError = null;
    const cat = this.getById(id);
    if (!cat) return { success: false, reason: "not_found" };
    if (!["disable", "enable", "delete"].includes(action)) return { success: false, reason: "invalid_action" };
    const ids = [...new Set(Array.isArray(serviceIds) ? serviceIds : [])];

    if (isRemote()) {
      try {
        return { success: true, ...(await remoteApi.adminCategoryAction(id, action, ids)) };
      } catch (err) {
        this._fail(err);
        return { success: false, reason: "error" };
      }
    }

    const services = storageRepo.getItem(STORAGE_KEYS.SERVICES, []) || [];
    const appointments = storageRepo.getItem(STORAGE_KEYS.APPOINTMENTS, []) || [];
    const picked = new Set(
      ids.filter((sid) => services.some((s) => s && s.id === sid && !s.isDeleted && getServiceCategoryIds(s).includes(id)))
    );
    const isReferenced = (sid) => appointments.some((a) => Array.isArray(a.serviceIds) && a.serviceIds.includes(sid));
    const out = { action, categoryId: id, changed: 0, deletedSoft: 0, deletedHard: 0, kept: 0 };

    let next = [];
    if (action === "delete") {
      services.forEach((s) => {
        if (s && picked.has(s.id)) {
          if (isReferenced(s.id)) {
            out.deletedSoft++;
            next.push({ ...s, isDeleted: true, status: "inactive" });
          } else {
            out.deletedHard++;
          }
        } else if (s && !s.isDeleted && getServiceCategoryIds(s).includes(id)) {
          out.kept++;
          next.push({
            ...s,
            categoryIds: getServiceCategoryIds(s).filter((c) => c !== id),
            category: s.category === cat.slug ? "" : s.category
          });
        } else {
          next.push(s);
        }
      });
    } else {
      const target = action === "disable" ? "inactive" : "active";
      next = services.map((s) => {
        if (s && picked.has(s.id) && s.status !== target) {
          out.changed++;
          return { ...s, status: target };
        }
        return s;
      });
    }
    storageRepo.setItem(STORAGE_KEYS.SERVICES, next);

    const updated = await this.update(
      id,
      action === "delete" ? { isDeleted: true, status: "inactive" } : { status: action === "disable" ? "inactive" : "active" }
    );
    return updated ? { success: true, ...out } : { success: false, reason: "error" };
  }
}

export const categoryRepo = new CategoryRepository();
