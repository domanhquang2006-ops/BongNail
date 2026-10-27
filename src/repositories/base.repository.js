/**
 * BONG BEAUTY SALON — BASE REPOSITORY CONTRACT
 * Phạm vi: Tầng Kho Dữ Liệu (Data Layer)
 * Mục đích: Giao diện CRUD chuẩn cho mọi thực thể.
 *   - ĐỌC (getAll/getById/find): luôn ĐỒNG BỘ, đọc từ LocalStorage (ở chế độ Supabase đây là cache do
 *     sync.service.js làm mới) => toàn bộ code hiển thị/tính toán hiện có giữ nguyên.
 *   - GHI (create/update/delete/softDelete): luôn BẤT ĐỒNG BỘ (async). Chế độ local ghi LocalStorage;
 *     chế độ Supabase ghi lên server trước, thành công mới cập nhật cache.
 *   - Khi ghi thất bại: trả null/false và đặt this.lastError (RemoteError) để giao diện hiển thị thông điệp.
 */

import { storageRepo } from "./storage.repository.js";
import { isRemote } from "../core/config.js";
import { insertRecord, updateRecord, deleteRecord, toRemoteError } from "./remote.repository.js";

export class BaseRepository {
  /**
   * @param {string} storageKey Khóa LocalStorage (cache) của thực thể
   */
  constructor(storageKey) {
    if (!storageKey) {
      throw new Error("[BaseRepository] Bắt buộc phải có storageKey khi khởi tạo Repository.");
    }
    this.storageKey = storageKey;
    /** Lỗi của thao tác ghi gần nhất (RemoteError) hoặc null nếu thành công */
    this.lastError = null;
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

  /** Thêm/thay một bản ghi vào cache (sau khi server đã xác nhận) */
  _cacheUpsert(record, atFront = false) {
    const list = this.getAll(true).slice();
    const index = list.findIndex((item) => item.id === record.id);
    if (index === -1) {
      if (atFront) list.unshift(record);
      else list.push(record);
    } else {
      list[index] = record;
    }
    storageRepo.setItem(this.storageKey, list);
  }

  _cacheRemove(id) {
    storageRepo.setItem(this.storageKey, this.getAll(true).filter((item) => item.id !== id));
  }

  _fail(error) {
    this.lastError = toRemoteError(error);
    console.error(`[${this.constructor.name}]`, this.lastError.message, error);
    return this.lastError;
  }

  /**
   * Thêm mới một bản ghi
   * @param {object} entity
   * @returns {Promise<object|null>} Bản ghi đã lưu kèm timestamps, hoặc null nếu thất bại
   */
  async create(entity) {
    this.lastError = null;
    const now = new Date().toISOString();
    const newRecord = {
      ...entity,
      isDeleted: false,
      createdAt: entity.createdAt || now,
      updatedAt: now
    };

    if (isRemote()) {
      try {
        const saved = await insertRecord(this.storageKey, newRecord);
        this._cacheUpsert(saved, true);
        return saved;
      } catch (err) {
        this._fail(err);
        return null;
      }
    }

    const list = this.getAll(true);
    list.unshift(newRecord);
    storageRepo.setItem(this.storageKey, list);
    return newRecord;
  }

  /**
   * Cập nhật một bản ghi theo ID
   * @param {string} id
   * @param {object} updates Các trường cần cập nhật
   * @returns {Promise<object|null>} Bản ghi sau khi cập nhật hoặc null nếu không tìm thấy/thất bại
   */
  async update(id, updates) {
    this.lastError = null;
    const current = this.getById(id);
    if (!current) return null;

    if (isRemote()) {
      try {
        const saved = await updateRecord(this.storageKey, id, updates, current);
        if (!saved) return null;
        this._cacheUpsert(saved);
        return saved;
      } catch (err) {
        this._fail(err);
        return null;
      }
    }

    const list = this.getAll(true);
    const index = list.findIndex((item) => item.id === id);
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
   * Xóa cứng một bản ghi khỏi kho lưu trữ
   * @param {string} id
   * @returns {Promise<boolean>}
   */
  async delete(id) {
    this.lastError = null;
    const list = this.getAll(true);
    if (!list.some((item) => item.id === id)) return false;

    if (isRemote()) {
      try {
        await deleteRecord(this.storageKey, id);
        this._cacheRemove(id);
        return true;
      } catch (err) {
        this._fail(err);
        return false;
      }
    }

    storageRepo.setItem(this.storageKey, list.filter((item) => item.id !== id));
    return true;
  }

  /**
   * Xóa mềm bản ghi (Soft delete: đánh dấu isDeleted = true)
   * @param {string} id
   * @returns {Promise<boolean>}
   */
  async softDelete(id) {
    const updated = await this.update(id, { isDeleted: true });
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
