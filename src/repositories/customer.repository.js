/**
 * BONG BEAUTY SALON — CUSTOMER REPOSITORY
 * Phạm vi: Tầng Truy xuất Dữ liệu Khách hàng (Customer Repository)
 * Mục đích: Quản lý hồ sơ khách hàng, tra cứu SĐT duy nhất, liên kết lịch sử đặt hẹn,
 *           tính toán chỉ số tài chính (phân biệt giá trị hoàn thành và thực thu) và xóa mềm bảo toàn lịch sử.
 */

import { BaseRepository } from "./base.repository.js";
import { storageRepo, STORAGE_KEYS } from "./storage.repository.js";

class CustomerRepository extends BaseRepository {
  constructor() {
    super(STORAGE_KEYS.CUSTOMERS);
  }

  /**
   * Tìm khách hàng theo số điện thoại
   * @param {string} phone 
   * @param {boolean} [includeDeleted=false] Có bao gồm hồ sơ đã xóa mềm không
   * @returns {object|null}
   */
  getByPhone(phone, includeDeleted = false) {
    if (!phone) return null;
    const cleanPhone = phone.trim();
    return (
      this.find((cus) => {
        if (cus.phone !== cleanPhone) return false;
        return includeDeleted ? true : !cus.isDeleted;
      })[0] || null
    );
  }

  /**
   * Kiểm tra xem số điện thoại đã tồn tại cho một khách hàng khác hay chưa
   * Ngăn chặn trùng lặp số điện thoại khi thêm mới hoặc chỉnh sửa hồ sơ
   * @param {string} phone 
   * @param {string} [excludeCustomerId=null] ID của khách hàng đang sửa (bỏ qua khi kiểm tra chính mình)
   * @returns {boolean}
   */
  isPhoneTaken(phone, excludeCustomerId = null) {
    if (!phone) return false;
    const cleanPhone = phone.trim();
    return this.find((cus) => {
      if (cus.isDeleted) return false;
      if (excludeCustomerId && cus.id === excludeCustomerId) return false;
      return cus.phone === cleanPhone;
    }).length > 0;
  }

  /**
   * Kiểm tra khách hàng có đang được liên kết trong bất kỳ lịch hẹn nào không
   * @param {string} customerId 
   * @returns {boolean}
   */
  isReferenced(customerId) {
    const rawAppointments = storageRepo.getItem(STORAGE_KEYS.APPOINTMENTS, []);
    if (!Array.isArray(rawAppointments)) return false;
    return rawAppointments.some((apt) => apt.customerId === customerId);
  }

  /**
   * Lấy toàn bộ danh sách lịch hẹn của một khách hàng, sắp xếp theo ngày giờ mới nhất
   * @param {string} customerId 
   * @returns {Array<object>}
   */
  getCustomerAppointments(customerId) {
    const rawAppointments = storageRepo.getItem(STORAGE_KEYS.APPOINTMENTS, []);
    if (!Array.isArray(rawAppointments)) return [];
    return rawAppointments
      .filter((apt) => apt.customerId === customerId && !apt.isDeleted)
      .sort((a, b) => {
        const dateA = new Date(`${a.appointmentDate}T${a.startTime || "00:00"}`);
        const dateB = new Date(`${b.appointmentDate}T${b.startTime || "00:00"}`);
        return dateB - dateA;
      });
  }

  /**
   * Tính toán các chỉ số thống kê của khách hàng:
   * Phân biệt rõ ràng:
   * - completedServicesValue: Tổng giá trị các dịch vụ đã hoàn thành phục vụ (status === 'completed')
   * - actualPaidAmount: Tổng số tiền khách đã thanh toán thực tế (paymentStatus === 'paid')
   * - totalBookings: Tổng số lượt đặt lịch trong hệ thống
   * - completedBookings: Số lượt hoàn thành
   * - cancelledBookings: Số lượt đã hủy
   * - lastVisitDate: Ngày lịch hẹn gần nhất
   * @param {string} customerId 
   * @returns {object}
   */
  calculateCustomerStats(customerId) {
    const appointments = this.getCustomerAppointments(customerId);

    let completedServicesValue = 0;
    let actualPaidAmount = 0;
    let completedBookings = 0;
    let cancelledBookings = 0;

    appointments.forEach((apt) => {
      const price = Number(apt.totalPrice) || 0;

      if (apt.status === "completed") {
        completedBookings += 1;
        completedServicesValue += price;
      } else if (apt.status === "cancelled") {
        cancelledBookings += 1;
      }

      if (apt.paymentStatus === "paid") {
        actualPaidAmount += price;
      }
    });

    const lastVisit = appointments.length > 0 ? appointments[0].appointmentDate : null;

    return {
      totalBookings: appointments.length,
      completedBookings,
      cancelledBookings,
      completedServicesValue,
      actualPaidAmount,
      lastVisitDate: lastVisit
    };
  }

  /**
   * Xóa khách hàng có bảo toàn lịch sử giao dịch:
   * - Nếu khách đã từng có lịch hẹn trong quá khứ -> Xóa mềm (isDeleted: true, status: 'inactive')
   * - Nếu khách chưa từng phát sinh bất kỳ lịch hẹn nào -> Cho phép xóa cứng
   * @param {string} id 
   * @returns {{ success: boolean, softDeleted: boolean, referenced: boolean }}
   */
  deleteCustomer(id) {
    const referenced = this.isReferenced(id);
    if (referenced) {
      this.update(id, { isDeleted: true, status: "inactive" });
      return { success: true, softDeleted: true, referenced: true };
    }

    const success = this.delete(id);
    return { success, softDeleted: false, referenced: false };
  }

  /**
   * Tái kích hoạt khách hàng bị xóa mềm
   * @param {string} id 
   * @param {object} updates 
   */
  reactivate(id, updates = {}) {
    return this.update(id, {
      ...updates,
      isDeleted: false,
      status: "active"
    });
  }
}

export const customerRepo = new CustomerRepository();
