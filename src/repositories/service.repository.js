/**
 * BONG BEAUTY SALON — SERVICE REPOSITORY
 */

import { BaseRepository } from "./base.repository.js";
import { storageRepo, STORAGE_KEYS } from "./storage.repository.js";
import { getServiceCategoryIds } from "../utils/service-categories.js";

class ServiceRepository extends BaseRepository {
  constructor() {
    super(STORAGE_KEYS.SERVICES);
  }

  /**
   * Lấy danh sách dịch vụ đang hoạt động (dành cho Customer Booking)
   */
  getActive() {
    return this.find((srv) => srv.status === "active" && !srv.isDeleted);
  }

  /**
   * Danh mục của dịch vụ là các nhãn (tag): được phép rỗng, được phép nhiều.
   * Mỗi id phải tồn tại và chưa bị xóa mềm; danh mục đang tạm ngưng vẫn hợp lệ
   * (dịch vụ được giữ lại khi danh mục bị tắt).
   * @param {string[]} categoryIds
   * @returns {{ isValid: boolean, valid: boolean, message?: string }}
   */
  validateCategories(categoryIds) {
    if (!Array.isArray(categoryIds) || categoryIds.some((id) => typeof id !== "string" || !id)) {
      return { isValid: false, valid: false, message: "Danh sách danh mục không hợp lệ." };
    }
    const rawCategories = storageRepo.getItem(STORAGE_KEYS.CATEGORIES, []);
    const known = new Set(
      (Array.isArray(rawCategories) ? rawCategories : []).filter((c) => c && !c.isDeleted).map((c) => c.id)
    );
    if (categoryIds.some((id) => !known.has(id))) {
      return { isValid: false, valid: false, message: "Có danh mục không tồn tại hoặc đã bị xóa." };
    }
    return { isValid: true, valid: true };
  }

  /**
   * Lấy thông tin danh mục của dịch vụ
   * @param {string} categoryId 
   * @returns {object|null}
   */
  getCategory(categoryId) {
    if (!categoryId) return null;
    const rawCategories = storageRepo.getItem(STORAGE_KEYS.CATEGORIES, []);
    if (!Array.isArray(rawCategories)) return null;
    return rawCategories.find((c) => c.id === categoryId || c.slug === categoryId) || null;
  }

  /**
   * Lọc danh sách dịch vụ theo danh mục (hỗ trợ categoryId hoặc legacy slug)
   * @param {string} categoryIdOrSlug 
   * @param {boolean} onlyActive Chỉ lấy các dịch vụ đang hoạt động
   */
  getByCategory(categoryIdOrSlug, onlyActive = false) {
    let list = this.getAll(false);
    if (onlyActive) list = list.filter((srv) => srv.status === "active" && !srv.isDeleted);
    if (!categoryIdOrSlug || categoryIdOrSlug === "all") return list;
    return list.filter(
      (srv) => getServiceCategoryIds(srv).includes(categoryIdOrSlug) || srv.category === categoryIdOrSlug
    );
  }

  /**
   * Tìm dịch vụ theo từ khóa tên hoặc mô tả
   * @param {string} keyword 
   * @param {boolean} onlyActive
   */
  searchByName(keyword, onlyActive = false) {
    let list = onlyActive ? this.getActive() : this.getAll(false);
    if (!keyword) return list;
    const normalized = keyword.toLowerCase().trim();
    return list.filter((srv) => srv.name.toLowerCase().includes(normalized));
  }

  /**
   * Kiểm tra xem dịch vụ có đang được tham chiếu trong bất kỳ lịch hẹn nào không
   * @param {string} serviceId 
   * @returns {boolean}
   */
  isReferenced(serviceId) {
    const rawAppointments = storageRepo.getItem(STORAGE_KEYS.APPOINTMENTS, []);
    if (!Array.isArray(rawAppointments)) return false;
    return rawAppointments.some((apt) => Array.isArray(apt.serviceIds) && apt.serviceIds.includes(serviceId));
  }

  /**
   * Ghi đè phương thức tạo mới dịch vụ: nếu có categoryIds thì mỗi danh mục phải tồn tại và chưa bị xóa.
   * categoryIds được phép rỗng hoặc bỏ trống (dịch vụ chưa phân loại).
   * @param {object} serviceData
   * @returns {object|null}
   */
  async create(serviceData) {
    if (!serviceData || typeof serviceData !== "object") return null;

    if (serviceData.categoryIds !== undefined) {
      const validation = this.validateCategories(serviceData.categoryIds);
      if (!validation.isValid) {
        console.warn(`[ServiceRepository] Từ chối tạo dịch vụ do danh mục không hợp lệ: ${validation.message}`);
        return null;
      }
    }

    return super.create(serviceData);
  }

  /**
   * Ghi đè phương thức cập nhật dịch vụ: nếu cập nhật categoryIds thì mỗi danh mục phải tồn tại và chưa bị xóa.
   * Trạng thái dịch vụ độc lập với danh mục (bật lại dịch vụ không bị chặn bởi danh mục đang tắt).
   * @param {string} id
   * @param {object} updates
   * @returns {object|null}
   */
  async update(id, updates) {
    if (!updates || typeof updates !== "object") return null;

    const currentSrv = this.getById(id);
    if (!currentSrv) return null;

    if (updates.categoryIds !== undefined) {
      const validation = this.validateCategories(updates.categoryIds);
      if (!validation.isValid) {
        console.warn(`[ServiceRepository] Từ chối cập nhật do danh mục không hợp lệ: ${validation.message}`);
        return null;
      }
    }

    return super.update(id, updates);
  }

  /**
   * Đổi trạng thái kích hoạt/ngưng hoạt động (active <-> inactive)
   * Trạng thái của dịch vụ độc lập với danh mục.
   * @param {string} id
   */
  async toggleStatus(id) {
    const srv = this.getById(id);
    if (!srv) return null;
    return this.update(id, { status: srv.status === "active" ? "inactive" : "active" });
  }

  /**
   * Xử lý xóa dịch vụ an toàn:
   * Nếu đã có lịch hẹn liên kết -> Xóa mềm (đặt isDeleted: true và status: "inactive")
   * Nếu chưa từng có lịch hẹn -> Xóa cứng khỏi kho lưu trữ
   * @param {string} id 
   */
  async deleteService(id) {
    const referenced = this.isReferenced(id);
    if (referenced) {
      const updated = await this.update(id, { isDeleted: true, status: "inactive" });
      return { success: !!updated, softDeleted: true, referenced: true };
    }
    const success = await this.delete(id);
    return { success, softDeleted: false, referenced: false };
  }
}

export const serviceRepo = new ServiceRepository();

