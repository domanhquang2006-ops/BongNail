/**
 * BONG BEAUTY SALON — CENTRAL STORE COORDINATOR
 * Phạm vi: Toàn cục
 * Mục đích: Phối hợp trạng thái chung và cung cấp quyền truy cập tới các repository.
 */

import { storageRepo, STORAGE_KEYS } from "../repositories/storage.repository.js";
import { categoryRepo } from "../repositories/category.repository.js";
import { serviceRepo } from "../repositories/service.repository.js";
import { staffRepo } from "../repositories/staff.repository.js";
import { customerRepo } from "../repositories/customer.repository.js";
import { appointmentRepo } from "../repositories/appointment.repository.js";
import { updateSettingsRemote, toRemoteError } from "../repositories/remote.repository.js";
import { draftService } from "../services/draft.service.js";
import { isRemote } from "./config.js";
import { emitEvent, SALON_EVENTS } from "./events.js";

/** Cấu hình mặc định (khớp giá trị mặc định trong bảng salon_settings) */
export const DEFAULT_SETTINGS = {
  name: "BongBeauty Spa & Salon",
  hotline: "0988 123 456",
  address: "",
  openTime: "09:00",
  closeTime: "20:00",
  slotInterval: 30,
  bufferTime: 10,
  minLeadMinutes: 60,
  depositPercent: 30,
  holdMinutes: 15,
  cancelCutoffHours: 2,
  bookingHorizonDays: 60,
  bankName: "",
  bankAccount: "",
  bankAccountName: ""
};

class SalonStore {
  constructor() {
    this.categories = categoryRepo;
    this.services = serviceRepo;
    this.staff = staffRepo;
    this.customers = customerRepo;
    this.appointments = appointmentRepo;
    this.storage = storageRepo;
    /** Lỗi của lần updateSettings gần nhất (RemoteError) hoặc null */
    this.lastError = null;
  }

  /**
   * Lấy cấu hình thiết lập của salon (luôn gộp với mặc định để thiếu trường vẫn an toàn)
   */
  getSettings() {
    const saved = this.storage.getItem(STORAGE_KEYS.SETTINGS, null);
    return { ...DEFAULT_SETTINGS, ...(saved && typeof saved === "object" ? saved : {}) };
  }

  /**
   * Cập nhật cấu hình thiết lập salon và phát tín hiệu đồng bộ hệ thống
   * @param {object} partialSettings Cấu hình thay đổi
   * @returns {Promise<object|null>} Cấu hình sau khi cập nhật, hoặc null nếu thất bại (xem this.lastError)
   */
  async updateSettings(partialSettings) {
    this.lastError = null;

    if (isRemote()) {
      try {
        const saved = await updateSettingsRemote(partialSettings);
        const updated = { ...this.getSettings(), ...saved };
        this.storage.setItem(STORAGE_KEYS.SETTINGS, updated);
        return updated;
      } catch (err) {
        this.lastError = toRemoteError(err);
        return null;
      }
    }

    const updated = { ...this.getSettings(), ...partialSettings };
    this.storage.setItem(STORAGE_KEYS.SETTINGS, updated);
    return updated;
  }

  /**
   * Lưu bản nháp đặt lịch (không chứa thông tin nhạy cảm) — xem draft.service.js
   * @param {object} draft
   */
  saveBookingDraft(draft) {
    return draftService.save(draft);
  }

  /**
   * Đọc bản nháp đặt lịch gần nhất còn hạn
   */
  getBookingDraft() {
    return draftService.load();
  }

  /**
   * Xóa bản nháp đặt lịch sau khi đã đặt thành công
   */
  clearBookingDraft() {
    draftService.clear();
  }

  /**
   * Đặt lại toàn bộ dữ liệu mẫu — CHỈ chế độ local. Chế độ Supabase bị chặn để không xóa dữ liệu thật.
   * @param {object} seedData
   */
  resetDemoData(seedData) {
    if (isRemote()) {
      console.warn("[store] resetDemoData bị chặn ở chế độ Supabase.");
      return false;
    }
    const success = this.storage.resetToDemo(seedData);
    if (success) {
      emitEvent(SALON_EVENTS.STORAGE_UPDATED, { key: "ALL", reset: true });
    }
    return success;
  }
}

export const store = new SalonStore();
