/**
 * BONG BEAUTY SALON — FORM & DATA VALIDATION SERVICE
 * Phạm vi: Nghiệp vụ kiểm tra tính hợp lệ dữ liệu (Business Validation)
 * Mục đích: Kiểm tra thông tin khách hàng, quy tắc ngày giờ đặt lịch và trả về thông báo lỗi chi tiết.
 */

import { t } from "../locales/i18n.js";

class ValidationService {
  /**
   * Kiểm tra số điện thoại Việt Nam chuẩn (10 chữ số, bắt đầu bằng số 0)
   * @param {string} phone 
   * @returns {boolean}
   */
  isValidVietnamesePhone(phone) {
    if (!phone || typeof phone !== "string") return false;
    const cleanPhone = phone.replace(/[\s.-]/g, "");
    const regex = /^0\d{9}$/;
    return regex.test(cleanPhone);
  }

  /**
   * Kiểm tra định dạng email
   * @param {string} email 
   * @returns {boolean}
   */
  isValidEmail(email) {
    if (!email) return true; // Email là trường tùy chọn
    const regex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    return regex.test(email.trim());
  }

  /**
   * Kiểm tra ngày không được nhỏ hơn ngày hôm nay
   * @param {string} dateStr (YYYY-MM-DD)
   * @returns {boolean}
   */
  isNotPastDate(dateStr) {
    if (!dateStr) return false;
    const selectedDate = new Date(dateStr);
    selectedDate.setHours(0, 0, 0, 0);

    const today = new Date();
    today.setHours(0, 0, 0, 0);

    return selectedDate.getTime() >= today.getTime();
  }

  /**
   * Kiểm tra toàn bộ form đặt lịch
   * @param {object} formData
   * @returns {{ isValid: boolean, errors: object }}
   */
  validateBookingForm(formData) {
    const errors = {};

    // 1. Kiểm tra danh sách dịch vụ
    if (!Array.isArray(formData.serviceIds) || formData.serviceIds.length === 0) {
      errors.services = t("validation.selectAtLeastOneService");
    }

    // 2. Kiểm tra ngày đặt
    if (!formData.date) {
      errors.date = t("validation.required");
    } else if (!this.isNotPastDate(formData.date)) {
      errors.date = t("validation.pastDate");
    }

    // 3. Kiểm tra khung giờ
    if (!formData.startTime) {
      errors.time = t("validation.selectSlot");
    }

    // 4. Kiểm tra họ và tên khách hàng
    if (!formData.customerName || formData.customerName.trim().length < 2) {
      errors.customerName = t("validation.required");
    }

    // 5. Kiểm tra số điện thoại
    if (!formData.phone) {
      errors.phone = t("validation.required");
    } else if (!this.isValidVietnamesePhone(formData.phone)) {
      errors.phone = t("validation.invalidPhone");
    }

    // 6. Kiểm tra email nếu có nhập
    if (formData.email && !this.isValidEmail(formData.email)) {
      errors.email = t("validation.invalidEmail");
    }

    return {
      isValid: Object.keys(errors).length === 0,
      errors
    };
  }
}

export const validationService = new ValidationService();
