/**
 * BONG BEAUTY SALON — PRICING & DURATION SERVICE
 * Phạm vi: Nghiệp vụ tính toán (Business Service)
 * Mục đích: Tính toán tổng chi phí và tổng thời lượng cho các dịch vụ được chọn.
 * Áp dụng: ES6 Array Methods (reduce, map, filter), Immutability.
 */

import { serviceRepo } from "../repositories/service.repository.js";

class PricingService {
  /**
   * Tính toán tổng thời lượng và tổng giá tiền từ danh sách serviceIds
   * @param {Array<string>} serviceIds Danh sách các ID dịch vụ được chọn
   * @returns {{ totalDuration: number, totalPrice: number, services: Array<object> }}
   */
  calculateTotals(serviceIds = []) {
    if (!Array.isArray(serviceIds) || serviceIds.length === 0) {
      return {
        totalDuration: 0,
        totalPrice: 0,
        services: []
      };
    }

    // Lấy thông tin các dịch vụ hợp lệ từ kho lưu trữ
    const selectedServices = serviceIds
      .map((id) => serviceRepo.getById(id))
      .filter((srv) => srv !== null && srv.status === "active");

    // Dùng reduce tính tổng thời lượng (phút) và tổng chi phí (VND)
    const totals = selectedServices.reduce(
      (acc, srv) => {
        acc.totalDuration += Number(srv.duration) || 0;
        acc.totalPrice += Number(srv.price) || 0;
        return acc;
      },
      { totalDuration: 0, totalPrice: 0 }
    );

    return {
      totalDuration: totals.totalDuration,
      totalPrice: totals.totalPrice,
      services: selectedServices
    };
  }
}

export const pricingService = new PricingService();
