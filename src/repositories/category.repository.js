/**
 * BONG BEAUTY SALON — CATEGORY REPOSITORY
 * Phạm vi: Tầng Truy xuất Dữ liệu Danh mục (Category Repository)
 * Mục đích: Quản lý danh mục dịch vụ động cho tiệm salon, hỗ trợ sắp xếp thứ tự (order),
 *           kiểm tra toàn vẹn tham chiếu (chặn xóa/tắt khi còn dịch vụ) và chuẩn bị salon_id đa tiệm.
 */

import { BaseRepository } from "./base.repository.js";
import { storageRepo, STORAGE_KEYS } from "./storage.repository.js";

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
      if (srv.categoryId !== categoryId) return false;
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
   * Chuyển đổi trạng thái kích hoạt danh mục (active <-> inactive)
   * Chặn tắt danh mục nếu vẫn còn dịch vụ đang hoạt động trực thuộc
   * @param {string} id 
   * @returns {{ success: boolean, category?: object, reason?: string, servicesCount?: number }}
   */
  async toggleStatus(id) {
    const cat = this.getById(id);
    if (!cat) return { success: false, reason: "not_found" };

    // Nếu đang active và muốn chuyển sang inactive -> Chặn nếu còn dịch vụ hoạt động
    if (cat.status === "active") {
      const activeServicesCount = this.getServicesCount(id, true);
      if (activeServicesCount > 0) {
        return {
          success: false,
          reason: "has_services",
          servicesCount: activeServicesCount,
          category: cat
        };
      }
    }

    const nextStatus = cat.status === "active" ? "inactive" : "active";
    const updated = await this.update(id, { status: nextStatus });
    return { success: !!updated, category: updated };
  }

  /**
   * Xóa danh mục có kiểm soát toàn vẹn dữ liệu:
   * Chặn xóa hoàn toàn nếu còn dịch vụ trực thuộc danh mục này!
   * Bắt buộc chủ tiệm phải điều chuyển các dịch vụ sang danh mục khác trước.
   * @param {string} id 
   * @returns {{ success: boolean, reason?: string, servicesCount?: number }}
   */
  async deleteCategory(id) {
    const servicesCount = this.getServicesCount(id, false);
    if (servicesCount > 0) {
      return {
        success: false,
        reason: "has_services",
        servicesCount
      };
    }

    const success = await this.delete(id);
    return {
      success,
      reason: null,
      servicesCount: 0
    };
  }
}

export const categoryRepo = new CategoryRepository();
