/**
 * BONG BEAUTY SALON — BOOKING ORCHESTRATION SERVICE
 * Phạm vi: Tầng Dịch vụ Nghiệp vụ (Business Orchestration)
 * Mục đích: Phối hợp kiểm tra hợp lệ, tính toán giá/thời lượng, kiểm tra lại slot,
 *           quản lý khách hàng và tạo lịch hẹn chính thức.
 */

import { store } from "../core/store.js";
import { validationService } from "./validation.service.js";
import { pricingService } from "./pricing.service.js";
import { availabilityEngine } from "./availability.service.js";
import { generateId, generateBookingCode } from "../utils/helpers.js";
import { emitEvent, SALON_EVENTS } from "../core/events.js";

class BookingService {
  /**
   * Tạo lịch hẹn mới từ form khách hàng
   * @param {object} bookingData
   * @param {Array<string>} bookingData.serviceIds Danh sách ID dịch vụ
   * @param {string} bookingData.date Ngày hẹn (YYYY-MM-DD)
   * @param {string} bookingData.startTime Giờ bắt đầu (HH:mm)
   * @param {string} [bookingData.staffId] ID thợ (hoặc 'any')
   * @param {string} bookingData.customerName Họ tên khách
   * @param {string} bookingData.phone Số điện thoại
   * @param {string} [bookingData.email] Email
   * @param {string} [bookingData.notes] Ghi chú
   * @returns {{ success: boolean, appointment?: object, errors?: object, message?: string }}
   */
  createBooking(bookingData) {
    // 1. Kiểm tra tính hợp lệ dữ liệu cơ bản
    const validation = validationService.validateBookingForm(bookingData);
    if (!validation.isValid) {
      return {
        success: false,
        errors: validation.errors,
        message: "Vui lòng hoàn thiện đúng các thông tin yêu cầu."
      };
    }

    // 2. Tính toán tổng chi phí và thời lượng từ kho dịch vụ
    const { totalDuration, totalPrice, services } = pricingService.calculateTotals(bookingData.serviceIds);
    if (services.length === 0 || totalDuration <= 0) {
      return {
        success: false,
        message: "Không tìm thấy thông tin dịch vụ hợp lệ."
      };
    }

    // 3. Kiểm tra lại tính khả dụng của slot (Revalidation) ngay trước khi tạo
    const reval = availabilityEngine.revalidateSlot({
      date: bookingData.date,
      startTime: bookingData.startTime,
      totalDuration,
      staffId: bookingData.staffId || "any",
      serviceIds: bookingData.serviceIds
    });

    if (!reval.isValid) {
      return {
        success: false,
        message: reval.message
      };
    }

    const finalStaffId = reval.assignedStaffId || bookingData.staffId;

    // Xác minh chuyên môn và tính khả dụng của chuyên viên tại bước tạo lịch hẹn
    if (finalStaffId && finalStaffId !== "any") {
      const assignedStaff = store.staff.getById(finalStaffId);
      if (!assignedStaff || assignedStaff.status !== "active" || assignedStaff.isDeleted) {
        return {
          success: false,
          message: "Chuyên viên phục vụ hiện không còn hoạt động. Vui lòng chọn kỹ thuật viên khác."
        };
      }
      const hasSkills = bookingData.serviceIds.every(
        (srvId) =>
          Array.isArray(assignedStaff.assignedServiceIds) &&
          assignedStaff.assignedServiceIds.includes(srvId)
      );
      if (!hasSkills) {
        return {
          success: false,
          message: `Chuyên viên "${assignedStaff.fullName || assignedStaff.name}" không đủ chuyên môn đảm nhận các dịch vụ đã chọn.`
        };
      }
    }

    // 4. Tính giờ kết thúc (HH:mm)
    const startMins = availabilityEngine.timeToMinutes(bookingData.startTime);
    const endMins = startMins + totalDuration;
    const endTime = availabilityEngine.minutesToTime(endMins);

    // 5. Quản lý khách hàng (tìm khách theo SĐT, tự động tái kích hoạt nếu từng bị xóa mềm)
    let customer = store.customers.getByPhone(bookingData.phone, true);
    if (customer) {
      if (customer.isDeleted) {
        store.customers.update(customer.id, {
          isDeleted: false,
          status: "active",
          fullName: bookingData.customerName.trim(),
          email: bookingData.email ? bookingData.email.trim() : customer.email || ""
        });
        customer = store.customers.getById(customer.id);
      }
    } else {
      customer = store.customers.create({
        id: generateId("cus"),
        fullName: bookingData.customerName.trim(),
        phone: bookingData.phone.trim(),
        email: bookingData.email ? bookingData.email.trim() : "",
        membershipTier: "standard",
        status: "active",
        isDeleted: false,
        notes: bookingData.notes ? bookingData.notes.trim() : ""
      });
    }

    // 6. Tạo mã Booking Code duy nhất
    const bookingCode = generateBookingCode();

    // 7. Tạo bản ghi lịch hẹn (Appointment)
    const newAppointment = store.appointments.create({
      id: generateId("apt"),
      bookingCode,
      customerId: customer.id,
      customerName: customer.fullName,
      phone: customer.phone,
      email: customer.email || "",
      serviceIds: bookingData.serviceIds,
      servicesSnapshot: services.map((s) => ({
        id: s.id,
        categoryId: s.categoryId || "",
        name: s.name,
        price: s.price,
        duration: s.duration,
        category: s.category
      })),
      staffId: finalStaffId,
      appointmentDate: bookingData.date,
      startTime: bookingData.startTime,
      endTime,
      totalDuration,
      totalPrice,
      status: "pending", // Khách đặt mới ở trạng thái chờ duyệt (Pending) theo quy trình salon
      paymentStatus: "unpaid", // Trạng thái thanh toán độc lập: unpaid | partially_paid | paid | refunded
      notes: bookingData.notes ? bookingData.notes.trim() : "",
      isDeleted: false
    });

    // 8. Xóa bản nháp đặt lịch sau khi đã đặt thành công
    store.clearBookingDraft();

    // 9. Phát sự kiện hệ thống
    emitEvent(SALON_EVENTS.APPOINTMENT_CREATED, { appointment: newAppointment });

    return {
      success: true,
      appointment: newAppointment,
      bookingCode
    };
  }
}

export const bookingService = new BookingService();
