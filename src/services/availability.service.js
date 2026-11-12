/**
 * BONG BEAUTY SALON — BOOKING AVAILABILITY ENGINE
 * Phạm vi: Tầng Dịch vụ Thuật toán (Core Business Logic)
 * Mục đích: Sinh khung giờ và kiểm tra lịch trống dựa trên giờ mở cửa, ca làm việc, ngày nghỉ thợ,
 *           buffer time và chống xung đột thời gian (Anti-overlap Algorithm).
 */

import { store } from "../core/store.js";
import { getSalonNow, dayOfWeekOf } from "../utils/helpers.js";

/** Thợ đã có từ ngần này lịch NỐI LIỀN quanh khung giờ thì coi là "đang kín lịch liên tiếp" (khách này sẽ là lịch kế tiếp) */
export const BUSY_CHAIN_MIN = 3;
/** Hai lịch cách nhau không quá ngần này phút (tính từ lúc kết thúc lịch trước đến lúc bắt đầu lịch sau) thì coi là nối liền */
export const BUSY_GAP_MINUTES = 15;

export class AvailabilityEngine {
  /**
   * Chuyển đổi chuỗi giờ "HH:mm" thành số phút tính từ 00:00 (ví dụ: "09:30" -> 570)
   * @param {string} timeStr 
   * @returns {number}
   */
  timeToMinutes(timeStr) {
    if (!timeStr || typeof timeStr !== "string") return 0;
    const [hours, minutes] = timeStr.split(":").map(Number);
    return hours * 60 + (minutes || 0);
  }

  /**
   * Chuyển đổi số phút tính từ 00:00 thành chuỗi giờ "HH:mm" (ví dụ: 570 -> "09:30")
   * @param {number} totalMinutes 
   * @returns {string}
   */
  minutesToTime(totalMinutes) {
    const hours = Math.floor(totalMinutes / 60);
    const minutes = totalMinutes % 60;
    return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}`;
  }

  /**
   * Kiểm tra hai khoảng thời gian có xung đột nhau hay không:
   * newStart < existingEnd && newEnd > existingStart
   * @param {number} newStart 
   * @param {number} newEnd 
   * @param {number} existingStart 
   * @param {number} existingEnd 
   * @returns {boolean}
   */
  isOverlapping(newStart, newEnd, existingStart, existingEnd) {
    return newStart < existingEnd && newEnd > existingStart;
  }

  /**
   * Đếm số lịch đã có của một thợ NỐI LIỀN ngay trước và ngay sau khoảng [startMins, endMins):
   * lần lượt đi tới/lui qua các lịch có khoảng hở không quá maxGap phút. Dùng để cảnh báo khách khi thợ đang kín lịch liên tiếp.
   * @param {Array<{ startTime: string, endTime: string }>} appointments Lịch đã có của thợ trong ngày
   * @param {number} startMins
   * @param {number} endMins
   * @param {number} [maxGap]
   * @returns {number}
   */
  countAdjacentChain(appointments, startMins, endMins, maxGap = BUSY_GAP_MINUTES) {
    const list = (appointments || [])
      .map((apt) => ({ s: this.timeToMinutes(apt.startTime), e: this.timeToMinutes(apt.endTime) }))
      .sort((a, b) => a.s - b.s);
    let count = 0;
    let cursor = endMins; // chuỗi phía sau
    for (const apt of list) {
      if (apt.s >= cursor && apt.s - cursor <= maxGap) {
        count += 1;
        cursor = apt.e;
      }
    }
    cursor = startMins; // chuỗi phía trước
    for (const apt of [...list].reverse()) {
      if (apt.e <= cursor && cursor - apt.e <= maxGap) {
        count += 1;
        cursor = apt.s;
      }
    }
    return count;
  }

  /**
   * Sinh danh sách các khung giờ (Time Slots) trong ngày kèm trạng thái khả dụng
   * @param {object} params
   * @param {string} params.date Ngày chọn (YYYY-MM-DD)
   * @param {number} params.totalDuration Tổng thời lượng các dịch vụ (phút)
   * @param {string} [params.staffId] ID thợ chỉ định (hoặc 'any' nếu chọn thợ bất kỳ)
   * @param {Array<string>} [params.serviceIds] Danh sách dịch vụ để lọc thợ phù hợp nếu chọn 'any'
   * @returns {Array<object>} Danh sách slot: [{ time, endTime, available, reason, assignedStaffId }]
   */
  generateSlots({ date, totalDuration, staffId = "any", serviceIds = [] }) {
    if (!date || !totalDuration || totalDuration <= 0) {
      return [];
    }

    const settings = store.getSettings();
    const salonOpenMins = this.timeToMinutes(settings.openTime || "09:00");
    const salonCloseMins = this.timeToMinutes(settings.closeTime || "20:00");
    const interval = Number(settings.slotInterval) || 30;
    // Đệm bằng 0 là giá trị hợp lệ (không được đổi thành 10 bằng toán tử ||)
    const buffer = Number.isFinite(Number(settings.bufferTime)) ? Number(settings.bufferTime) : 10;
    // Thời gian đặt trước tối thiểu (phút): hôm nay không cho đặt giờ gần hơn mốc này
    const minLead = Number.isFinite(Number(settings.minLeadMinutes)) ? Number(settings.minLeadMinutes) : 60;

    const dayOfWeek = dayOfWeekOf(date); // 0 = Chủ nhật, 1 = Thứ hai... (độc lập múi giờ trình duyệt)
    const salonNow = getSalonNow();
    const isToday = date === salonNow.date;

    // Xác định danh sách thợ tham gia kiểm tra
    let candidateStaffList = [];
    if (staffId && staffId !== "any") {
      const specificStaff = store.staff.getById(staffId);
      if (specificStaff && specificStaff.status === "active" && !specificStaff.isDeleted) {
        // Kiểm tra chuyên môn của nhân viên được chọn đối với toàn bộ dịch vụ yêu cầu
        const hasSkills =
          !serviceIds ||
          serviceIds.length === 0 ||
          serviceIds.every(
            (srvId) =>
              Array.isArray(specificStaff.assignedServiceIds) &&
              specificStaff.assignedServiceIds.includes(srvId)
          );

        if (hasSkills) {
          candidateStaffList = [specificStaff];
        }
      }
    } else {
      candidateStaffList = store.staff.getStaffForServices(serviceIds);
    }

    // Nếu không có thợ nào thỏa mãn
    if (candidateStaffList.length === 0) {
      return [];
    }

    // Sinh các mốc giờ bắt đầu từ giờ mở cửa đến giờ đóng cửa
    const slots = [];
    for (let startMins = salonOpenMins; startMins + interval <= salonCloseMins; startMins += interval) {
      const endMins = startMins + totalDuration;
      const timeStr = this.minutesToTime(startMins);
      const endTimeStr = this.minutesToTime(endMins);

      // Nếu lịch kết thúc vượt quá giờ đóng cửa của salon
      if (endMins > salonCloseMins) {
        slots.push({
          time: timeStr,
          endTime: endTimeStr,
          available: false,
          reason: "SALON_CLOSING_SOON"
        });
        continue;
      }

      // Khung giờ đã trôi qua (hôm nay theo giờ salon) thì không cho đặt
      if (isToday && startMins <= salonNow.minutes) {
        slots.push({
          time: timeStr,
          endTime: endTimeStr,
          available: false,
          reason: "PAST_TIME"
        });
        continue;
      }

      // Còn quá sát giờ hẹn (chưa đủ thời gian đặt trước tối thiểu)
      if (isToday && startMins < salonNow.minutes + minLead) {
        slots.push({
          time: timeStr,
          endTime: endTimeStr,
          available: false,
          reason: "TOO_SOON"
        });
        continue;
      }

      // Kiểm tra xem có ít nhất một kỹ thuật viên trống lịch ở khung giờ này không
      let isAvailableForAnyStaff = false;
      let matchedStaffId = null;
      let matchedChain = 0;
      let failReason = null;

      for (const staff of candidateStaffList) {
        // 1. Kiểm tra ngày nghỉ của thợ
        if (Array.isArray(staff.daysOff) && staff.daysOff.includes(dayOfWeek)) {
          failReason = "STAFF_DAY_OFF";
          continue;
        }

        // 2. Kiểm tra ca làm việc của thợ
        const shiftStartMins = this.timeToMinutes(staff.workingHours?.start || "09:00");
        const shiftEndMins = this.timeToMinutes(staff.workingHours?.end || "19:00");

        if (startMins < shiftStartMins || endMins > shiftEndMins) {
          failReason = "OUTSIDE_SHIFT";
          continue;
        }

        // 2.5. Kiểm tra thời gian nghỉ giữa ca của thợ (Break Time)
        if (staff.breakTime && staff.breakTime.start && staff.breakTime.end) {
          const breakStartMins = this.timeToMinutes(staff.breakTime.start);
          const breakEndMins = this.timeToMinutes(staff.breakTime.end);
          if (this.isOverlapping(startMins, endMins, breakStartMins, breakEndMins)) {
            failReason = "STAFF_BREAK";
            continue;
          }
        }

        // 3. Kiểm tra xung đột với các lịch hẹn đã có của thợ trong ngày
        const existingAppointments = store.appointments.getByStaffAndDate(staff.id, date);
        const hasConflict = existingAppointments.some((apt) => {
          const aptStartMins = this.timeToMinutes(apt.startTime);
          // Mỗi lịch chiếm [bắt đầu, kết thúc + buffer): buffer dọn dẹp tính cho CẢ lịch cũ lẫn lịch mới
          // (đúng với ràng buộc EXCLUDE ở DB, nên giao diện không hiện slot mà server sẽ từ chối)
          const aptEndMins = this.timeToMinutes(apt.endTime) + buffer;
          return this.isOverlapping(startMins, endMins + buffer, aptStartMins, aptEndMins);
        });

        if (hasConflict) {
          failReason = "ALREADY_BOOKED";
          continue;
        }

        // Thợ này hoàn toàn trống lịch ở slot này!
        isAvailableForAnyStaff = true;
        matchedStaffId = staff.id;
        matchedChain = this.countAdjacentChain(existingAppointments, startMins, endMins);
        failReason = null;
        break; // Dừng tìm khi đã có ít nhất một thợ nhận được
      }

      slots.push({
        time: timeStr,
        endTime: endTimeStr,
        available: isAvailableForAnyStaff,
        reason: failReason,
        assignedStaffId: matchedStaffId,
        // Số lịch nối liền quanh slot của thợ được gán, và cờ "đang kín lịch liên tiếp" (chỉ để cảnh báo, không chặn đặt)
        busyChain: matchedChain,
        crowded: isAvailableForAnyStaff && matchedChain >= BUSY_CHAIN_MIN
      });
    }

    return slots;
  }

  /**
   * Kiểm tra lại tính hợp lệ của slot ngay trước khi lưu booking (Revalidation)
   * Ngăn chặn tình trạng thay đổi dữ liệu hoặc xung đột giờ
   * @param {object} params
   * @returns {{ isValid: boolean, message: string, assignedStaffId: string|null }}
   */
  revalidateSlot({ date, startTime, totalDuration, staffId = "any", serviceIds = [] }) {
    const slots = this.generateSlots({ date, totalDuration, staffId, serviceIds });
    const targetSlot = slots.find((s) => s.time === startTime);

    if (!targetSlot) {
      return {
        isValid: false,
        message: "Khung giờ yêu cầu không tồn tại trong ca phục vụ.",
        assignedStaffId: null
      };
    }

    if (!targetSlot.available) {
      let msg = "Khung giờ này hiện không còn khả dụng.";
      if (targetSlot.reason === "PAST_TIME") {
        msg = "Khung giờ này đã trôi qua. Vui lòng chọn giờ khác.";
      } else if (targetSlot.reason === "TOO_SOON") {
        msg = "Khung giờ này quá sát giờ hẹn. Vui lòng chọn giờ muộn hơn.";
      } else if (targetSlot.reason === "ALREADY_BOOKED") {
        msg = "Khung giờ này vừa có khách đặt trước. Vui lòng chọn giờ khác.";
      } else if (targetSlot.reason === "STAFF_DAY_OFF") {
        msg = "Chuyên viên được chọn nghỉ làm vào ngày này.";
      } else if (targetSlot.reason === "OUTSIDE_SHIFT") {
        msg = "Thời gian dịch vụ vượt quá ca làm việc của chuyên viên.";
      }
      return {
        isValid: false,
        message: msg,
        assignedStaffId: null
      };
    }

    return {
      isValid: true,
      message: "Khung giờ hợp lệ.",
      assignedStaffId: targetSlot.assignedStaffId
    };
  }
}

export const availabilityEngine = new AvailabilityEngine();
