/**
 * BONG BEAUTY SALON — BASE REPOSITORY CONTRACT
 * Phạm vi: Tầng Kho Dữ Liệu (Data Layer)
 * Mục đích: Định nghĩa giao diện CRUD trừu tượng chuẩn.
 * Trong Academic Demo Mode, nó đọc/ghi qua LocalStorage.
 * Khi nâng cấp Production Mode, chỉ cần thay đổi lớp này bằng Fetch API mà không ảnh hưởng UI.
 */

import { storageRepo } from "./storage.repository.js";

export class BaseRepository {
  /**
   * @param {string} storageKey Khóa LocalStorage của thực thể
   */
  constructor(storageKey) {
    if (!storageKey) {
      throw new Error("[BaseRepository] Bắt buộc phải có storageKey khi khởi tạo Repository.");
    }
    this.storageKey = storageKey;
  }

  /**
   * Lấy toàn bộ danh sách bản ghi
   * @param {boolean} includeDeleted Có bao gồm bản ghi đã xóa mềm không (mặc định false)
   * @returns {Array}
   */
  getAll(includeDeleted = false) {
    const list = storageRepo.getItem(this.storageKey, []);
    if (!Array.isArray(list)) return [];
    if (includeDeleted) return list;
    return list.filter((item) => !item.isDeleted);
  }

  /**
   * Tìm bản ghi theo ID duy nhất
   * @param {string} id 
   * @returns {object|null}
   */
  getById(id) {
    const list = this.getAll(true);
    return list.find((item) => item.id === id) || null;
  }

  /**
   * Thêm mới một bản ghi
   * @param {object} entity 
   * @returns {object} Bản ghi đã lưu kèm timestamps
   */
  create(entity) {
    const list = this.getAll(true);
    const now = new Date().toISOString();
    const newRecord = {
      ...entity,
      isDeleted: false,
      createdAt: entity.createdAt || now,
      updatedAt: now
    };
    list.unshift(newRecord);
    storageRepo.setItem(this.storageKey, list);
    return newRecord;
  }

  /**
   * Cập nhật một bản ghi theo ID
   * @param {string} id 
   * @param {object} updates Các trường cần cập nhật
   * @returns {object|null} Bản ghi sau khi cập nhật hoặc null nếu không tìm thấy
   */
  update(id, updates) {
    const list = this.getAll(true);
    const index = list.findIndex((item) => item.id === id);
    if (index === -1) return null;

    const updatedRecord = {
      ...list[index],
      ...updates,
      updatedAt: new Date().toISOString()
    };

    list[index] = updatedRecord;
    storageRepo.setItem(this.storageKey, list);
    return updatedRecord;
  }

  /**
   * Xóa cứng một bản ghi khỏi kho lưu trữ (CRUD Delete cho bản demo)
   * @param {string} id 
   * @returns {boolean}
   */
  delete(id) {
    const list = this.getAll(true);
    const filtered = list.filter((item) => item.id !== id);
    if (filtered.length === list.length) return false;
    storageRepo.setItem(this.storageKey, filtered);
    return true;
  }

  /**
   * Xóa mềm bản ghi (Soft delete: đánh dấu isDeleted = true)
   * @param {string} id 
   * @returns {boolean}
   */
  softDelete(id) {
    const updated = this.update(id, { isDeleted: true });
    return !!updated;
  }

  /**
   * Tìm kiếm các bản ghi thỏa mãn hàm điều kiện
   * @param {Function} predicate Hàm kiểm tra
   * @returns {Array}
   */
  find(predicate) {
    return this.getAll(false).filter(predicate);
  }
}
