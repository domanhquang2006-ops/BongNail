/**
 * BONG BEAUTY SALON — SERVICE REPOSITORY
 */

import { BaseRepository } from "./base.repository.js";
import { storageRepo, STORAGE_KEYS } from "./storage.repository.js";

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
   * Xác thực tính toàn vẹn tham chiếu danh mục (Referential Integrity):
   * Danh mục phải tồn tại, đang hoạt động (active) và chưa bị xóa mềm (isDeleted: false)
   * @param {string} categoryId 
   * @returns {{ isValid: boolean, message?: string, category?: object }}
   */
  validateCategory(categoryId) {
    if (!categoryId) {
      return { isValid: false, valid: false, message: "Danh mục dịch vụ bắt buộc." };
    }
    const rawCategories = storageRepo.getItem(STORAGE_KEYS.CATEGORIES, []);
    if (!Array.isArray(rawCategories)) {
      return { isValid: false, valid: false, message: "Không tìm thấy kho dữ liệu danh mục." };
    }
    const cat = rawCategories.find((c) => (c.id === categoryId || c.slug === categoryId) && !c.isDeleted);
    if (!cat) {
      return { isValid: false, valid: false, message: "Danh mục được chọn không tồn tại hoặc đã bị xóa." };
    }
    if (cat.status !== "active") {
      return { isValid: false, valid: false, message: "Danh mục này hiện đang tạm ngưng hoạt động." };
    }
    return { isValid: true, valid: true, category: cat };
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
    if (onlyActive) {
      const rawCategories = storageRepo.getItem(STORAGE_KEYS.CATEGORIES, []);
      const activeCatMap = new Map();
      if (Array.isArray(rawCategories)) {
        rawCategories.forEach((c) => {
          if (c.status === "active" && !c.isDeleted) {
            activeCatMap.set(c.id, true);
            if (c.slug) activeCatMap.set(c.slug, true);
          }
        });
      }
      list = list.filter((srv) => {
        if (srv.status !== "active" || srv.isDeleted) return false;
        const catKey = srv.categoryId || srv.category;
        if (catKey && activeCatMap.size > 0 && !activeCatMap.has(catKey)) return false;
        return true;
      });
    }
    if (!categoryIdOrSlug || categoryIdOrSlug === "all") return list;
    return list.filter(
      (srv) => srv.categoryId === categoryIdOrSlug || srv.category === categoryIdOrSlug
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
   * Ghi đè phương thức tạo mới dịch vụ để kiểm tra toàn vẹn tham chiếu danh mục ở tầng Repository:
   * 1. Bắt buộc phải có categoryId (không chấp nhận tạo mới bằng slug).
   * 2. Danh mục phải tồn tại, đang hoạt động (active) và chưa bị xóa mềm (isDeleted: false).
   * @param {object} serviceData 
   * @returns {object|null}
   */
  async create(serviceData) {
    if (!serviceData || typeof serviceData !== "object") return null;

    // Yêu cầu 3 & 5: Bắt buộc có categoryId hợp lệ dạng chuỗi bắt đầu bằng "cat_"
    const categoryId = serviceData.categoryId;
    if (!categoryId || typeof categoryId !== "string" || !categoryId.startsWith("cat_")) {
      console.warn("[ServiceRepository] Từ chối tạo dịch vụ: Bắt buộc phải có categoryId hợp lệ (không chấp nhận slug hoặc giá trị rỗng).");
      return null;
    }

    const validation = this.validateCategory(categoryId);
    if (!validation.isValid) {
      console.warn(`[ServiceRepository] Từ chối tạo dịch vụ do danh mục không hợp lệ: ${validation.message}`);
      return null;
    }

    return super.create(serviceData);
  }

  /**
   * Ghi đè phương thức cập nhật dịch vụ:
   * 1. Nếu cập nhật categoryId, phải kiểm tra danh mục đích hợp lệ, active và !isDeleted.
   * 2. Nếu kích hoạt lại dịch vụ (status chuyển sang active), phải kiểm tra danh mục hiện tại vẫn còn hợp lệ.
   * @param {string} id 
   * @param {object} updates 
   * @returns {object|null}
   */
  async update(id, updates) {
    if (!updates || typeof updates !== "object") return null;

    const currentSrv = this.getById(id);
    if (!currentSrv) return null;

    // 1. Nếu thay đổi categoryId
    if (updates.categoryId !== undefined) {
      if (!updates.categoryId || typeof updates.categoryId !== "string" || !updates.categoryId.startsWith("cat_")) {
        console.warn("[ServiceRepository] Từ chối cập nhật: categoryId mới không hợp lệ.");
        return null;
      }
      const validation = this.validateCategory(updates.categoryId);
      if (!validation.isValid) {
        console.warn(`[ServiceRepository] Từ chối cập nhật do danh mục đích không hợp lệ: ${validation.message}`);
        return null;
      }
    }

    // 2. Nếu kích hoạt lại dịch vụ (status === "active")
    if (updates.status === "active") {
      const targetCatId = updates.categoryId || currentSrv.categoryId;
      const validation = this.validateCategory(targetCatId);
      if (!validation.isValid) {
        console.warn(`[ServiceRepository] Từ chối kích hoạt dịch vụ vì danh mục cha không còn hoạt động: ${validation.message}`);
        return null;
      }
    }

    return super.update(id, updates);
  }

  /**
   * Đổi trạng thái kích hoạt/ngưng hoạt động (active <-> inactive)
   * Chặn kích hoạt lại nếu danh mục cha đang ngưng hoạt động hoặc bị xóa
   * @param {string} id 
   */
  async toggleStatus(id) {
    const srv = this.getById(id);
    if (!srv) return null;
    const nextStatus = srv.status === "active" ? "inactive" : "active";
    if (nextStatus === "active") {
      const validation = this.validateCategory(srv.categoryId);
      if (!validation.isValid) {
        console.warn(`[ServiceRepository] Không thể kích hoạt dịch vụ khi danh mục cha đang tạm ngưng hoặc bị xóa: ${validation.message}`);
        return null;
      }
    }
    return this.update(id, { status: nextStatus });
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

