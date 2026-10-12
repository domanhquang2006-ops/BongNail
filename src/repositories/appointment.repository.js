/**
 * BONG BEAUTY SALON — APPOINTMENT REPOSITORY
 */

import { BaseRepository } from "./base.repository.js";
import { STORAGE_KEYS } from "./storage.repository.js";

export const VALID_STATUS_TRANSITIONS = {
  pending: ["confirmed", "cancelled"],
  confirmed: ["checked_in", "cancelled"],
  checked_in: ["completed", "cancelled"],
  completed: [],
  cancelled: []
};

class AppointmentRepository extends BaseRepository {
  constructor() {
    super(STORAGE_KEYS.APPOINTMENTS);
  }

  /**
   * Kiểm tra tính hợp lệ của việc chuyển đổi trạng thái nghiệp vụ
   * @param {string} currentStatus 
   * @param {string} nextStatus 
   * @returns {boolean}
   */
  canTransition(currentStatus, nextStatus) {
    const allowed = VALID_STATUS_TRANSITIONS[currentStatus] || [];
    return allowed.includes(nextStatus);
  }

  /**
   * Lấy danh sách các trạng thái tiếp theo được phép chuyển đổi từ trạng thái hiện tại
   * @param {string} currentStatus 
   * @returns {Array<string>}
   */
  getNextValidStatuses(currentStatus) {
    return VALID_STATUS_TRANSITIONS[currentStatus] || [];
  }

  /**
   * Chuyển trạng thái lịch hẹn có kiểm soát quy trình nghiệp vụ (Strict Workflow Control)
   * Ngăn chặn nhảy cóc hoặc đảo ngược trạng thái sai quy trình salon
   * @param {string} id 
   * @param {string} nextStatus 
   * @param {string} [reason] Lý do (nếu hủy lịch)
   * @returns {{ success: boolean, appointment?: object, message?: string }}
   */
  transitionStatus(id, nextStatus, reason = "") {
    const apt = this.getById(id);
    if (!apt) {
      return { success: false, message: "Không tìm thấy lịch hẹn." };
    }

    if (!this.canTransition(apt.status, nextStatus)) {
      return {
        success: false,
        message: `Không thể chuyển đổi trạng thái từ "${apt.status}" sang "${nextStatus}". Vi phạm quy trình phục vụ salon.`
      };
    }

    const updates = { status: nextStatus };
    if (nextStatus === "cancelled" && reason) {
      updates.cancellationReason = reason.trim();
    }

    const updated = this.update(id, updates);
    return { success: true, appointment: updated };
  }

  /**
   * Lấy danh sách lịch hẹn của một kỹ thuật viên trong một ngày cụ thể
   * Chiếm khung giờ: Toàn bộ lịch pending, confirmed, checked_in đều chiếm khung giờ.
   * Chỉ lịch đã hủy (cancelled) hoặc đã xóa mềm (isDeleted) mới giải phóng slot.
   * @param {string} staffId 
   * @param {string} date (Định dạng YYYY-MM-DD)
   */
  getByStaffAndDate(staffId, date) {
    return this.find((apt) => {
      return apt.staffId === staffId && apt.appointmentDate === date && apt.status !== "cancelled" && !apt.isDeleted;
    });
  }

  /**
   * Cập nhật trạng thái thanh toán độc lập (Decoupled Payment Status)
   * @param {string} id 
   * @param {string} newPaymentStatus (unpaid, partially_paid, paid, refunded)
   */
  updatePaymentStatus(id, newPaymentStatus) {
    const valid = ["unpaid", "partially_paid", "paid", "refunded"];
    if (!valid.includes(newPaymentStatus)) {
      return { success: false, message: `Trạng thái thanh toán "${newPaymentStatus}" không hợp lệ.` };
    }
    const updated = this.update(id, { paymentStatus: newPaymentStatus });
    return { success: !!updated, appointment: updated };
  }

  /**
   * Tìm lịch hẹn theo mã Booking Code hiển thị cho khách
   * @param {string} code 
   */
  getByBookingCode(code) {
    if (!code) return null;
    const cleanCode = code.toUpperCase().trim();
    return this.find((apt) => apt.bookingCode.toUpperCase() === cleanCode)[0] || null;
  }

  /**
   * Cập nhật trạng thái lịch hẹn
   * @param {string} id 
   * @param {string} newStatus 
   */
  updateStatus(id, newStatus) {
    return this.transitionStatus(id, newStatus);
  }
}

export const appointmentRepo = new AppointmentRepository();
