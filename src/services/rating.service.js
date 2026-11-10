/**
 * BONG BEAUTY SALON — RATING SERVICE (đánh giá sao theo dịch vụ)
 * Phạm vi: Tầng Dịch vụ, chỉ chế độ Supabase (chế độ demo trả dữ liệu rỗng).
 * Quy tắc: điểm tính THEO DỊCH VỤ = tổng số sao chia số lượt đánh giá; thang 0,5 đến 5 sao, bước nửa sao (lưu số nguyên half_stars 1..10).
 * Ai cũng xem được điểm; chỉ khách có lịch hẹn ĐÃ HOÀN THÀNH của chính mình mới đánh giá được dịch vụ trong lịch đó (máy chủ kiểm tra).
 */

import { isRemote } from "../core/config.js";
import { getLocale } from "../locales/i18n.js";
import { remoteApi, toRemoteError } from "../repositories/remote.repository.js";

export const MIN_HALF_STARS = 1;
export const MAX_HALF_STARS = 10;

function failure(err) {
  const error = toRemoteError(err);
  return {
    success: false,
    message: error.isNetwork ? "Mất kết nối mạng. Vui lòng thử lại." : error.message,
    code: error.detail,
    authRequired: error.detail === "AUTH_REQUIRED",
    locked: error.detail === "LOCKED",
    isNetwork: error.isNetwork
  };
}

/** half_stars hợp lệ (số nguyên 1..10)? */
export function isValidHalfStars(value) {
  return Number.isInteger(value) && value >= MIN_HALF_STARS && value <= MAX_HALF_STARS;
}

/** Điểm trung bình dạng chữ theo ngôn ngữ: 4,7 (vi) hoặc 4.7 (en); 5 sao tròn vẫn hiện 5,0 */
export function formatAverage(average, locale = getLocale()) {
  return new Intl.NumberFormat(locale === "en" ? "en-US" : "vi-VN", { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(Number(average) || 0);
}

/** Số sao (0,5..5) từ half_stars, dùng cho nhãn đọc màn hình */
export function starsOf(halfStars) {
  return halfStars / 2;
}

export const ratingService = {
  /** Điểm trung bình công khai: { [serviceId]: { count, average } }. Chỉ gồm dịch vụ đã có đánh giá. */
  async loadStats(serviceIds) {
    if (!isRemote() || !serviceIds?.length) return { success: true, stats: {} };
    try {
      const rows = await remoteApi.serviceRatingStats(serviceIds);
      const stats = {};
      (rows || []).forEach((r) => {
        stats[r.serviceId] = { count: r.count, average: r.average };
      });
      return { success: true, stats };
    } catch (err) {
      return failure(err);
    }
  },

  /** Đánh giá của chính mình theo lịch hẹn: { [appointmentId]: { [serviceId]: { halfStars, locked } } } */
  async loadMine(appointmentIds) {
    if (!isRemote() || !appointmentIds?.length) return { success: true, ratings: {} };
    try {
      const rows = await remoteApi.myServiceRatings(appointmentIds);
      const ratings = {};
      (rows || []).forEach((r) => {
        (ratings[r.appointmentId] ||= {})[r.serviceId] = { halfStars: r.halfStars, locked: Boolean(r.locked) };
      });
      return { success: true, ratings };
    } catch (err) {
      return failure(err);
    }
  },

  /** Gửi hoặc sửa đánh giá một dịch vụ của một lịch đã hoàn thành */
  async rate(appointmentId, serviceId, halfStars) {
    if (!isValidHalfStars(halfStars)) return { success: false, message: "Điểm đánh giá từ 0,5 đến 5 sao.", code: "INVALID_RATING" };
    try {
      const res = await remoteApi.rateService(appointmentId, serviceId, halfStars);
      return { success: true, halfStars: res.halfStars, count: res.count, average: res.average };
    } catch (err) {
      return failure(err);
    }
  }
};
