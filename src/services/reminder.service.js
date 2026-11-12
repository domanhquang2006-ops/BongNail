/**
 * BONG BEAUTY SALON — REMINDER SERVICE (trạng thái "hôm nay / sắp đến / đến giờ" của một lịch hẹn)
 * Phạm vi: Tầng Dịch vụ, hàm thuần (không gọi mạng) để Admin gắn dấu hiệu lên dòng lịch.
 * Giờ tính theo múi giờ của salon (getSalonNow), không theo múi giờ của trình duyệt.
 */

import { getSalonNow } from "../utils/helpers.js";

/** Số phút trước giờ hẹn thì coi là "sắp đến" */
export const SOON_MINUTES = 60;

/** Trạng thái lịch còn cần chú ý (chưa đón khách, chưa hủy) */
const WATCHED = new Set(["pending", "confirmed"]);

function toMinutes(time) {
  const match = /^(\d{1,2}):(\d{2})/.exec(String(time || ""));
  return match ? Number(match[1]) * 60 + Number(match[2]) : null;
}

/**
 * @param {{ appointmentDate: string, startTime: string, status: string }} apt
 * @param {Date} [now]
 * @returns {{ kind: "today"|"soon"|"due", minutes: number } | null}
 *   today: hôm nay, còn xa; soon: còn tối đa 60 phút; due: đã đến/quá giờ hẹn mà chưa đón khách (minutes = số phút đã quá)
 *   null: không phải hôm nay hoặc lịch không còn cần chú ý (hủy, khách đã đến, hoàn thành)
 */
export function appointmentTiming(apt, now = new Date()) {
  if (!apt || !WATCHED.has(apt.status)) return null;
  const salonNow = getSalonNow(now);
  if (apt.appointmentDate !== salonNow.date) return null;
  const start = toMinutes(apt.startTime);
  if (start === null) return null;
  const diff = start - salonNow.minutes;
  if (diff <= 0) return { kind: "due", minutes: Math.abs(diff) };
  if (diff <= SOON_MINUTES) return { kind: "soon", minutes: diff };
  return { kind: "today", minutes: diff };
}

/** Đếm các lịch hôm nay theo trạng thái thời gian để hiện dòng tóm tắt */
export function summarizeTimings(appointments, now = new Date()) {
  const out = { today: 0, soon: 0, due: 0 };
  (appointments || []).forEach((apt) => {
    const timing = appointmentTiming(apt, now);
    if (timing) out[timing.kind] += 1;
  });
  return out;
}
