/**
 * BONG BEAUTY SALON — STAFF REPOSITORY
 */

import { BaseRepository } from "./base.repository.js";
import { storageRepo, STORAGE_KEYS } from "./storage.repository.js";
import { getSalonNow, dayOfWeekOf } from "../utils/helpers.js";

class StaffRepository extends BaseRepository {
  constructor() {
    super(STORAGE_KEYS.STAFF);
  }

  /**
   * Lấy danh sách kỹ thuật viên đang hoạt động
   */
  getActive() {
    return this.find((staff) => staff.status === "active" && !staff.isDeleted);
  }

  /**
   * Lấy danh sách kỹ thuật viên có khả năng thực hiện một danh sách dịch vụ
   * @param {Array<string>} serviceIds Danh sách mã dịch vụ
   */
  getStaffForServices(serviceIds) {
    if (!serviceIds || serviceIds.length === 0) return this.getActive();
    return this.find((staff) => {
      if (staff.status !== "active" || staff.isDeleted) return false;
      // Kỹ thuật viên phải có khả năng làm tất cả các dịch vụ được chọn
      return serviceIds.every((srvId) => Array.isArray(staff.assignedServiceIds) && staff.assignedServiceIds.includes(srvId));
    });
  }

  /**
   * Kiểm tra ngày trong tuần có phải ngày nghỉ của nhân viên không
   * @param {string} staffId 
   * @param {number} dayOfWeek (0 = Chủ nhật, 1 = Thứ hai...)
   */
  isDayOff(staffId, dayOfWeek) {
    const staff = this.getById(staffId);
    if (!staff || !Array.isArray(staff.daysOff)) return false;
    return staff.daysOff.includes(dayOfWeek);
  }

  /**
   * Kiểm tra chuyên viên có đang được tham chiếu trong bất kỳ lịch hẹn nào không
   * @param {string} staffId 
   * @returns {boolean}
   */
  isReferenced(staffId) {
    const rawAppointments = storageRepo.getItem(STORAGE_KEYS.APPOINTMENTS, []);
    if (!Array.isArray(rawAppointments)) return false;
    return rawAppointments.some((apt) => apt.staffId === staffId);
  }

  /**
   * Lấy danh sách các lịch hẹn tương lai chưa kết thúc của chuyên viên
   * @param {string} staffId 
   * @returns {Array<object>}
   */
  getUpcomingAppointments(staffId) {
    const rawAppointments = storageRepo.getItem(STORAGE_KEYS.APPOINTMENTS, []);
    if (!Array.isArray(rawAppointments)) return [];
    const today = getSalonNow().date; // giờ salon, không phải ngày UTC
    return rawAppointments.filter((apt) => {
      return (
        apt.staffId === staffId &&
        apt.appointmentDate >= today &&
        apt.status !== "cancelled" &&
        apt.status !== "completed" &&
        !apt.isDeleted
      );
    });
  }

  /**
   * Kiểm tra xung đột giữa lịch hẹn tương lai với ca làm việc / ngày nghỉ / giờ nghỉ mới
   * @param {string} staffId 
   * @param {object} newSchedule
   * @param {Array<number>} [newSchedule.daysOff]
   * @param {{ start: string, end: string }} [newSchedule.workingHours]
   * @param {{ start: string, end: string }} [newSchedule.breakTime]
   * @returns {{ hasConflict: boolean, conflicts: Array<object> }}
   */
  checkScheduleConflict(staffId, newSchedule = {}) {
    const upcoming = this.getUpcomingAppointments(staffId);
    if (upcoming.length === 0) return { hasConflict: false, conflicts: [] };

    const timeToMins = (str) => {
      if (!str) return 0;
      const [h, m] = str.split(":").map(Number);
      return h * 60 + (m || 0);
    };

    const isOverlap = (s1, e1, s2, e2) => s1 < e2 && e1 > s2;

    const conflicts = [];

    upcoming.forEach((apt) => {
      const dayOfWeek = dayOfWeekOf(apt.appointmentDate);

      // 1. Kiểm tra nếu lịch hẹn rơi vào ngày nghỉ mới
      if (Array.isArray(newSchedule.daysOff) && newSchedule.daysOff.includes(dayOfWeek)) {
        conflicts.push({
          appointment: apt,
          reason: `Rơi vào ngày nghỉ mới của thợ (Thứ ${dayOfWeek === 0 ? "Chủ nhật" : dayOfWeek + 1})`
        });
        return;
      }

      const aptStart = timeToMins(apt.startTime);
      const aptEnd = timeToMins(apt.endTime);

      // 2. Kiểm tra nếu lịch hẹn nằm ngoài ca làm việc mới
      if (newSchedule.workingHours?.start && newSchedule.workingHours?.end) {
        const shiftStart = timeToMins(newSchedule.workingHours.start);
        const shiftEnd = timeToMins(newSchedule.workingHours.end);
        if (aptStart < shiftStart || aptEnd > shiftEnd) {
          conflicts.push({
            appointment: apt,
            reason: `Nằm ngoài ca làm việc mới (${newSchedule.workingHours.start} - ${newSchedule.workingHours.end})`
          });
          return;
        }
      }

      // 3. Kiểm tra nếu lịch hẹn trùng giờ nghỉ giữa ca mới
      if (newSchedule.breakTime?.start && newSchedule.breakTime?.end) {
        const breakStart = timeToMins(newSchedule.breakTime.start);
        const breakEnd = timeToMins(newSchedule.breakTime.end);
        if (isOverlap(aptStart, aptEnd, breakStart, breakEnd)) {
          conflicts.push({
            appointment: apt,
            reason: `Trùng giờ nghỉ giữa ca mới (${newSchedule.breakTime.start} - ${newSchedule.breakTime.end})`
          });
          return;
        }
      }

      // 4. Kiểm tra nếu lịch hẹn chứa dịch vụ bị gỡ khỏi chuyên môn của thợ
      if (Array.isArray(newSchedule.assignedServiceIds) && Array.isArray(apt.serviceIds)) {
        const missingServiceIds = apt.serviceIds.filter(
          (sId) => !newSchedule.assignedServiceIds.includes(sId)
        );
        if (missingServiceIds.length > 0) {
          const rawServices = storageRepo.getItem(STORAGE_KEYS.SERVICES, []);
          const missingNames = missingServiceIds
            .map((sId) => {
              const s = rawServices.find((srv) => srv.id === sId);
              return s ? s.name : sId;
            })
            .join(", ");
          conflicts.push({
            appointment: apt,
            reason: `Chứa dịch vụ (${missingNames}) không còn thuộc chuyên môn được phân công của thợ`
          });
        }
      }
    });

    return {
      hasConflict: conflicts.length > 0,
      conflicts
    };
  }

  /**
   * Đổi trạng thái kích hoạt của chuyên viên (active <-> inactive)
   * Chặn ở tầng Repository nếu chuyên viên đang có lịch hẹn tương lai chưa phục vụ
   * @param {string} id 
   * @returns {{ success: boolean, staff?: object, reason?: string, upcomingCount?: number }}
   */
  async toggleStatus(id) {
    const staff = this.getById(id);
    if (!staff) return { success: false, reason: "not_found" };

    // Nếu đang active và muốn chuyển sang inactive -> Chặn nếu còn lịch tương lai
    if (staff.status === "active") {
      const upcoming = this.getUpcomingAppointments(id);
      if (upcoming.length > 0) {
        return {
          success: false,
          reason: "has_upcoming",
          upcomingCount: upcoming.length,
          staff
        };
      }
    }

    const nextStatus = staff.status === "active" ? "inactive" : "active";
    const updated = await this.update(id, { status: nextStatus });
    return { success: !!updated, staff: updated };
  }

  /**
   * Xóa chuyên viên có bảo toàn dữ liệu (Data Integrity):
   * Chặn hoàn toàn nếu còn lịch hẹn tương lai chưa xử lý.
   * Nếu đã có lịch hẹn liên kết trong quá khứ -> Xóa mềm (isDeleted: true, status: 'inactive')
   * Nếu chưa từng có lịch hẹn -> Xóa cứng
   * @param {string} id 
   * @returns {{ success: boolean, softDeleted?: boolean, referenced?: boolean, reason?: string, upcomingCount?: number }}
   */
  async deleteStaff(id) {
    const upcoming = this.getUpcomingAppointments(id);
    if (upcoming.length > 0) {
      return {
        success: false,
        reason: "has_upcoming",
        upcomingCount: upcoming.length
      };
    }

    const referenced = this.isReferenced(id);
    if (referenced) {
      const updated = await this.update(id, { isDeleted: true, status: "inactive" });
      return {
        success: !!updated,
        softDeleted: true,
        referenced: true,
        hasUpcoming: false,
        upcomingCount: 0
      };
    }

    const success = await this.delete(id);
    return {
      success,
      softDeleted: false,
      referenced: false,
      hasUpcoming: false,
      upcomingCount: 0
    };
  }
}

export const staffRepo = new StaffRepository();
