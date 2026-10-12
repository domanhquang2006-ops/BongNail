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
import { emitEvent, SALON_EVENTS } from "./events.js";

class SalonStore {
  constructor() {
    this.categories = categoryRepo;
    this.services = serviceRepo;
    this.staff = staffRepo;
    this.customers = customerRepo;
    this.appointments = appointmentRepo;
    this.storage = storageRepo;
  }

  /**
   * Lấy cấu hình thiết lập của salon
   */
  getSettings() {
    return this.storage.getItem(STORAGE_KEYS.SETTINGS, {
      name: "BongBeauty Spa & Salon",
      hotline: "0988 123 456",
      openTime: "09:00",
      closeTime: "20:00",
      slotInterval: 30,
      bufferTime: 10
    });
  }

  /**
   * Lưu hoặc cập nhật bản nháp đặt lịch (Booking Draft - không chứa thông tin nhạy cảm)
   * @param {object} draft
   */
  saveBookingDraft(draft) {
    this.storage.setItem(STORAGE_KEYS.BOOKING_DRAFT, draft);
  }

  /**
   * Đọc bản nháp đặt lịch gần nhất
   */
  getBookingDraft() {
    return this.storage.getItem(STORAGE_KEYS.BOOKING_DRAFT, null);
  }

  /**
   * Xóa bản nháp đặt lịch sau khi đã đặt thành công
   */
  clearBookingDraft() {
    this.storage.removeItem(STORAGE_KEYS.BOOKING_DRAFT);
  }

  /**
   * Đặt lại toàn bộ dữ liệu mẫu với xác nhận an toàn
   * @param {object} seedData
   */
  resetDemoData(seedData) {
    const success = this.storage.resetToDemo(seedData);
    if (success) {
      emitEvent(SALON_EVENTS.STORAGE_UPDATED, { key: "ALL", reset: true });
    }
    return success;
  }
}

export const store = new SalonStore();
