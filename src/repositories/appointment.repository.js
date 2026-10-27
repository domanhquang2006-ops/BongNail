/**
 * BONG BEAUTY SALON — APPOINTMENT REPOSITORY
 */

import { BaseRepository } from "./base.repository.js";
import { storageRepo, STORAGE_KEYS } from "./storage.repository.js";
import { isRemote, getDataRole } from "../core/config.js";
import { remoteApi, toRemoteError } from "./remote.repository.js";
import { syncNow } from "../core/sync.service.js";
import { dayOfWeekOf } from "../utils/helpers.js";

export const VALID_STATUS_TRANSITIONS = {
  pending: ["confirmed", "cancelled"],
  confirmed: ["checked_in", "cancelled"],
  checked_in: ["completed", "cancelled"],
  completed: [],
  cancelled: []
};

/** Thời gian đệm dọn dẹp (phút) lấy từ cấu hình salon; mặc định 10 */
function getBufferMinutes() {
  const settings = storageRepo.getItem(STORAGE_KEYS.SETTINGS, null);
  const value = Number(settings?.bufferTime);
  return Number.isFinite(value) && value >= 0 ? value : 10;
}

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
   * Ngăn chặn nhảy cóc hoặc đảo ngược trạng thái sai quy trình salon.
   * Ở chế độ Supabase, trigger trong DB kiểm tra lại một lần nữa (phòng cache cũ).
   * @param {string} id
   * @param {string} nextStatus
   * @param {string} [reason] Lý do (nếu hủy lịch)
   * @returns {Promise<{ success: boolean, appointment?: object, message?: string }>}
   */
  async transitionStatus(id, nextStatus, reason = "") {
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

    const updated = await this.update(id, updates);
    if (!updated) {
      return { success: false, message: this.lastError?.message || "Không thể cập nhật trạng thái lịch hẹn." };
    }
    return { success: true, appointment: updated };
  }

  /**
   * Lấy danh sách lịch hẹn của một kỹ thuật viên trong một ngày cụ thể
   * Chiếm khung giờ: Toàn bộ lịch pending, confirmed, checked_in đều chiếm khung giờ.
   * Chỉ lịch đã hủy (cancelled) hoặc đã xóa mềm (isDeleted) mới giải phóng slot.
   * Khách (chế độ Supabase) không đọc được bảng lịch hẹn nên dùng danh sách khung giờ bận ẩn danh.
   * @param {string} staffId
   * @param {string} date (Định dạng YYYY-MM-DD)
   */
  getByStaffAndDate(staffId, date) {
    const source =
      isRemote() && getDataRole() === "public"
        ? storageRepo.getItem(STORAGE_KEYS.BUSY_SLOTS, [])
        : this.getAll(false);
    return (Array.isArray(source) ? source : []).filter((apt) => {
      return apt.staffId === staffId && apt.appointmentDate === date && apt.status !== "cancelled" && !apt.isDeleted;
    });
  }

  /**
   * Cập nhật trạng thái thanh toán độc lập (chỉ chế độ local — chế độ Supabase dùng markPaid)
   * @param {string} id
   * @param {string} newPaymentStatus (unpaid, partially_paid, paid, refunded)
   */
  async updatePaymentStatus(id, newPaymentStatus) {
    const valid = ["unpaid", "partially_paid", "paid", "refunded"];
    if (!valid.includes(newPaymentStatus)) {
      return { success: false, message: `Trạng thái thanh toán "${newPaymentStatus}" không hợp lệ.` };
    }
    if (isRemote()) {
      return { success: false, message: "Hãy dùng chức năng ghi nhận thanh toán." };
    }
    const updated = await this.update(id, { paymentStatus: newPaymentStatus });
    return { success: !!updated, appointment: updated };
  }

  /**
   * Admin ghi nhận một khoản thanh toán (tiền mặt/chuyển khoản thủ công).
   * Chế độ Supabase: RPC admin_mark_paid (server tính trạng thái thanh toán, tự xác nhận lịch khi đủ cọc).
   * @param {string} id
   * @param {number} amount Số tiền VND (> 0)
   * @param {"cash"|"manual"} [method]
   * @param {string} [note]
   * @returns {Promise<{ success: boolean, appointment?: object, message?: string }>}
   */
  async markPaid(id, amount, method = "cash", note = "") {
    this.lastError = null;
    const apt = this.getById(id);
    if (!apt) return { success: false, message: "Không tìm thấy lịch hẹn." };
    const value = Math.round(Number(amount));
    if (!Number.isFinite(value) || value <= 0) {
      return { success: false, message: "Số tiền không hợp lệ." };
    }

    if (isRemote()) {
      try {
        await remoteApi.adminMarkPaid(id, value, method, note || null);
        await syncNow();
        return { success: true, appointment: this.getById(id) };
      } catch (err) {
        return { success: false, message: toRemoteError(err).message };
      }
    }

    const paid = (Number(apt.paidAmount) || 0) + value;
    const total = Number(apt.totalPrice) || 0;
    const updated = await this.update(id, {
      paidAmount: paid,
      paymentStatus: paid >= total ? "paid" : "partially_paid"
    });
    return { success: !!updated, appointment: updated, message: updated ? undefined : "Không thể ghi nhận thanh toán." };
  }

  /**
   * Tìm lịch hẹn theo mã Booking Code hiển thị cho khách
   * @param {string} code
   */
  getByBookingCode(code) {
    if (!code) return null;
    const cleanCode = code.toUpperCase().trim();
    return this.find((apt) => (apt.bookingCode || "").toUpperCase() === cleanCode)[0] || null;
  }

  /**
   * Cập nhật trạng thái lịch hẹn
   * @param {string} id
   * @param {string} newStatus
   */
  updateStatus(id, newStatus) {
    return this.transitionStatus(id, newStatus);
  }

  /**
   * Đổi lịch hẹn (Reschedule) có kiểm tra nghiêm ngặt xung đột thời gian (Anti-overlap) và ca làm việc.
   * Quy tắc đệm: mỗi lịch chiếm [bắt đầu, kết thúc + buffer) — giống ràng buộc EXCLUDE trong DB.
   * @param {object} params
   * @param {string} params.appointmentId ID lịch hẹn cần đổi
   * @param {string} [params.newDate] Ngày hẹn mới (YYYY-MM-DD)
   * @param {string} [params.newStartTime] Giờ bắt đầu mới (HH:mm)
   * @param {string} [params.newStaffId] ID kỹ thuật viên mới (nếu muốn đổi thợ)
   * @param {object} [params.staffList] Danh sách nhân viên để kiểm tra chuyên môn & ca làm
   * @returns {Promise<{ success: boolean, appointment?: object, message?: string }>}
   */
  async rescheduleAppointment({ appointmentId, newDate, newStartTime, newStaffId, staffList = [] }) {
    const apt = this.getById(appointmentId);
    if (!apt) {
      return { success: false, message: "Không tìm thấy lịch hẹn cần đổi." };
    }

    if (apt.status === "completed" || apt.status === "cancelled") {
      return {
        success: false,
        message: `Lịch hẹn đã ở trạng thái "${apt.status}", không thể đổi thời gian hoặc nhân viên phục vụ.`
      };
    }

    const targetDate = newDate || apt.appointmentDate;
    const targetStartTime = newStartTime || apt.startTime;
    const targetStaffId = newStaffId || apt.staffId;

    const toMins = (tStr) => {
      if (!tStr) return 0;
      const [h, m] = tStr.split(":").map(Number);
      return h * 60 + (m || 0);
    };

    const toTimeStr = (totalMins) => {
      const h = Math.floor(totalMins / 60);
      const m = totalMins % 60;
      return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
    };

    const totalDur = Number(apt.totalDuration) || 60;
    const startMins = toMins(targetStartTime);
    const endMins = startMins + totalDur;
    const targetEndTime = toTimeStr(endMins);

    // 1. Kiểm tra nhân viên nếu có danh sách staffList
    if (Array.isArray(staffList) && staffList.length > 0) {
      const staff = staffList.find((s) => s.id === targetStaffId);
      if (staff) {
        if (staff.status !== "active" || staff.isDeleted) {
          return { success: false, message: "Chuyên viên được chọn hiện không còn hoạt động." };
        }

        // Kiểm tra ngày nghỉ
        const dayOfWeek = dayOfWeekOf(targetDate);
        if (Array.isArray(staff.daysOff) && staff.daysOff.includes(dayOfWeek)) {
          return { success: false, message: "Chuyên viên nghỉ làm vào ngày đã chọn." };
        }

        // Kiểm tra ca làm việc
        const shiftStart = toMins(staff.workingHours?.start || "09:00");
        const shiftEnd = toMins(staff.workingHours?.end || "19:00");
        if (startMins < shiftStart || endMins > shiftEnd) {
          return { success: false, message: "Thời gian lịch hẹn vượt quá ca làm việc của chuyên viên." };
        }
      }
    }

    // 2. Kiểm tra xung đột lịch (Overlap) với các lịch khác của nhân viên trong ngày (đối xứng, có buffer)
    const buffer = getBufferMinutes();
    const isOverlapping = (s1, e1, s2, e2) => s1 < e2 && e1 > s2;

    const otherApts = this.find((a) => {
      return (
        a.id !== appointmentId &&
        a.staffId === targetStaffId &&
        a.appointmentDate === targetDate &&
        a.status !== "cancelled" &&
        !a.isDeleted
      );
    });

    const hasConflict = otherApts.some((other) => {
      const oStart = toMins(other.startTime);
      const oEnd = toMins(other.endTime) + buffer;
      return isOverlapping(startMins, endMins + buffer, oStart, oEnd);
    });

    if (hasConflict) {
      return {
        success: false,
        message: "Khung giờ mới bị trùng với một lịch hẹn khác của chuyên viên. Vui lòng chọn giờ khác."
      };
    }

    // 3. Cập nhật lịch hẹn an toàn qua cờ nội bộ (DB vẫn chặn trùng bằng EXCLUDE constraint)
    const updated = await this.update(
      appointmentId,
      {
        appointmentDate: targetDate,
        startTime: targetStartTime,
        endTime: targetEndTime,
        staffId: targetStaffId
      },
      true
    );

    if (!updated) {
      return {
        success: false,
        message: this.lastError?.message || "Không thể đổi lịch hẹn. Vui lòng thử lại."
      };
    }

    return {
      success: true,
      appointment: updated,
      message: "Đổi lịch hẹn thành công."
    };
  }

  /**
   * Override update() của BaseRepository để chặn đứng mọi hành vi cập nhật lén thời gian hoặc nhân viên
   * bỏ qua nghiệp vụ kiểm tra xung đột thời gian (Anti-overlap Bypass Prevention)
   * @param {string} id
   * @param {object} updates
   * @param {boolean} [isInternalReschedule=false]
   * @returns {Promise<object|null>}
   */
  async update(id, updates, isInternalReschedule = false) {
    if (!updates || typeof updates !== "object") return null;

    const hasScheduleChanges =
      "appointmentDate" in updates || "startTime" in updates || "staffId" in updates;

    // Nếu không phải cuộc gọi nội bộ từ rescheduleAppointment và có thay đổi thời gian hoặc kỹ thuật viên
    if (hasScheduleChanges && !isInternalReschedule) {
      const current = this.getById(id);
      if (current) {
        const isDateChanged = updates.appointmentDate && updates.appointmentDate !== current.appointmentDate;
        const isTimeChanged = updates.startTime && updates.startTime !== current.startTime;
        const isStaffChanged = updates.staffId && updates.staffId !== current.staffId;

        if (isDateChanged || isTimeChanged || isStaffChanged) {
          // Buộc phải kiểm tra qua rescheduleAppointment
          const res = await this.rescheduleAppointment({
            appointmentId: id,
            newDate: updates.appointmentDate || current.appointmentDate,
            newStartTime: updates.startTime || current.startTime,
            newStaffId: updates.staffId || current.staffId
          });

          if (!res.success) {
            console.error(`[AppointmentRepository.update] Thao tác bị chặn do vi phạm quy tắc đổi lịch: ${res.message}`);
            return null; // Từ chối cập nhật khi vi phạm overlap
          }
          return res.appointment;
        }
      }
    }

    return super.update(id, updates);
  }
}

export const appointmentRepo = new AppointmentRepository();
