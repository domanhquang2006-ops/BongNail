/**
 * BONG BEAUTY SALON — STAFF PORTAL SERVICE (cổng nhân viên)
 * Phạm vi: Tầng Dịch vụ, chỉ chế độ Supabase.
 * Luồng nghiệp vụ: thợ chỉ xem lịch ĐƯỢC GIAO cho mình và chỉ được chuyển
 *   confirmed -> checked_in ("Khách đã đến") và checked_in -> completed ("Hoàn thành").
 * Các việc khác (xác nhận lịch, hủy, đổi giờ, thu tiền) vẫn do admin. Quyền thật do server kiểm tra
 * (RLS appointments_staff_read + RPC staff_set_appointment_status); lớp này chỉ quyết định nút nào hiện.
 */

import { fetchAssignedAppointments, remoteApi, toRemoteError } from "../repositories/remote.repository.js";
import { getSalonNow } from "../utils/helpers.js";

/** Số ngày lịch sử vẫn tải về để thợ xem lại */
export const HISTORY_DAYS = 14;

const NEXT_ACTION = {
  confirmed: { next: "checked_in", label: "Khách đã đến" },
  checked_in: { next: "completed", label: "Hoàn thành" }
};

/** Cộng n ngày vào chuỗi YYYY-MM-DD (không lệch múi giờ) */
export function addDays(dateStr, days) {
  const [y, m, d] = dateStr.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

/**
 * Hành động tiếp theo mà thợ được làm với một lịch hẹn, hoặc null nếu không có.
 * "Khách đã đến" chỉ mở từ ngày hẹn (chặn bấm nhầm lịch của ngày mai).
 * @returns {{ next: string, label: string, disabled: boolean, hint: string } | null}
 */
export function nextActionFor(apt, today = getSalonNow().date) {
  const action = NEXT_ACTION[apt?.status];
  if (!action) return null;
  if (apt.status === "confirmed" && apt.appointmentDate > today) {
    return { ...action, disabled: true, hint: "Chỉ đón khách từ ngày hẹn." };
  }
  return { ...action, disabled: false, hint: "" };
}

const TERMINAL_STATUSES = new Set(["completed", "cancelled", "no_show"]);

/**
 * Chia lịch thành 3 nhóm theo ngày salon:
 *  - today: mọi lịch của hôm nay (kể cả đã hủy/đã xong để thợ biết khách nào không đến nữa)
 *  - upcoming: lịch sau hôm nay còn hiệu lực (pending/confirmed/checked_in)
 *  - history: lịch đã qua + lịch sau hôm nay đã kết thúc (hủy/hoàn thành/không đến), mới nhất trước
 * Mỗi nhóm "today"/"upcoming" theo thứ tự thời gian tăng dần.
 */
export function groupAppointments(list, today = getSalonNow().date) {
  const byTime = (a, b) => `${a.appointmentDate} ${a.startTime}`.localeCompare(`${b.appointmentDate} ${b.startTime}`);
  const sorted = [...list].sort(byTime);
  const isTerminal = (a) => TERMINAL_STATUSES.has(a.status);
  return {
    today: sorted.filter((a) => a.appointmentDate === today),
    upcoming: sorted.filter((a) => a.appointmentDate > today && !isTerminal(a)),
    history: sorted.filter((a) => a.appointmentDate < today || (a.appointmentDate > today && isTerminal(a))).reverse()
  };
}

export const staffPortalService = {
  /** Lịch được giao cho thợ `staffId` (từ HISTORY_DAYS ngày trước) */
  async loadAssignments(staffId) {
    try {
      const from = addDays(getSalonNow().date, -HISTORY_DAYS);
      return { success: true, appointments: await fetchAssignedAppointments(staffId, from) };
    } catch (err) {
      const error = toRemoteError(err);
      return { success: false, appointments: [], message: error.message, isNetwork: error.isNetwork };
    }
  },

  /** Chuyển trạng thái lịch được giao (server kiểm tra quyền và quy trình trạng thái) */
  async setStatus(appointmentId, status) {
    try {
      const appointment = await remoteApi.staffSetAppointmentStatus(appointmentId, status);
      return { success: true, appointment };
    } catch (err) {
      const error = toRemoteError(err);
      return { success: false, message: error.message, code: error.detail, isNetwork: error.isNetwork };
    }
  }
};
