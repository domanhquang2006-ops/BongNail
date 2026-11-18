/**
 * BONG BEAUTY SALON — BOOKING ORCHESTRATION SERVICE
 * Phạm vi: Tầng Dịch vụ Nghiệp vụ (Business Orchestration)
 * Mục đích: Phối hợp kiểm tra hợp lệ, tính toán giá/thời lượng, kiểm tra lại slot,
 *           quản lý khách hàng và tạo lịch hẹn chính thức.
 *
 * Hai chế độ chạy (xem core/config.js):
 *   - Supabase: server là nguồn sự thật. Đặt/xem/hủy lịch đi qua RPC (create_booking, get_my_booking,
 *     cancel_my_booking) và BẮT BUỘC đăng nhập; server xác định chủ lịch theo tài khoản, tự tính lại giá,
 *     kiểm tra ca/ngày nghỉ và chống trùng lịch bằng EXCLUDE constraint.
 *   - Local: logic chạy hoàn toàn trên LocalStorage (demo/dev).
 * Mọi hàm đều async. Lỗi rớt mạng trả về isNetwork = true để giao diện giữ bản nháp và cho phép thử lại.
 */

import { store } from "../core/store.js";
import { isRemote } from "../core/config.js";
import { validationService } from "./validation.service.js";
import { pricingService } from "./pricing.service.js";
import { availabilityEngine } from "./availability.service.js";
import { generateId, generateBookingCode, normalizePhone, getSalonNow } from "../utils/helpers.js";
import { emitEvent, SALON_EVENTS } from "../core/events.js";
import { remoteApi, fetchMyAppointments, toRemoteError } from "../repositories/remote.repository.js";
import { syncNow } from "../core/sync.service.js";
import { getAccount } from "./account.service.js";
import { getServiceCategoryIds } from "../utils/service-categories.js";

class BookingService {
  /**
   * Tạo lịch hẹn mới từ form khách hàng (hoặc từ admin)
   * @param {object} bookingData
   * @param {Array<string>} bookingData.serviceIds Danh sách ID dịch vụ
   * @param {string} bookingData.date Ngày hẹn (YYYY-MM-DD)
   * @param {string} bookingData.startTime Giờ bắt đầu (HH:mm)
   * @param {string} [bookingData.staffId] ID thợ (hoặc 'any')
   * @param {string} bookingData.customerName Họ tên khách
   * @param {string} bookingData.phone Số điện thoại
   * @param {string} [bookingData.email] Email
   * @param {string} [bookingData.notes] Ghi chú
   * @param {string} [bookingData.idempotencyKey] Khóa chống gửi trùng (gửi lại khi rớt mạng không tạo lịch thứ hai)
   * @param {{ asAdmin?: boolean }} [options] asAdmin: đặt tại quầy/điện thoại, không bắt cọc giữ chỗ
   * @returns {Promise<{ success: boolean, appointment?: object, bookingCode?: string, errors?: object, message?: string, isNetwork?: boolean }>}
   */
  async createBooking(bookingData, options = {}) {
    // 1. Kiểm tra tính hợp lệ dữ liệu cơ bản (phản hồi nhanh; server kiểm tra lại)
    const validation = validationService.validateBookingForm(bookingData);
    if (!validation.isValid) {
      return {
        success: false,
        errors: validation.errors,
        message: "Vui lòng hoàn thiện đúng các thông tin yêu cầu."
      };
    }

    return isRemote() ? this._createBookingRemote(bookingData, options) : this._createBookingLocal(bookingData);
  }

  async _createBookingRemote(bookingData, options) {
    try {
      const appointment = await remoteApi.createBooking({
        serviceIds: bookingData.serviceIds,
        staffId: bookingData.staffId || "any",
        date: bookingData.date,
        startTime: bookingData.startTime,
        customerName: bookingData.customerName,
        phone: bookingData.phone,
        email: bookingData.email || "",
        notes: bookingData.notes || "",
        idempotencyKey: bookingData.idempotencyKey || null,
        ...(bookingData.voucherCode ? { voucherCode: bookingData.voucherCode } : {}), // server tự tính lại mức giảm
        paymentOption: bookingData.paymentOption === "full" ? "full" : "deposit", // trả đủ ngay hay chỉ cọc theo %
        skipDeposit: options.asAdmin === true
      });

      store.clearBookingDraft();
      await syncNow(); // làm mới khung giờ bận / danh sách lịch ngay
      emitEvent(SALON_EVENTS.APPOINTMENT_CREATED, { appointment });
      return { success: true, appointment, bookingCode: appointment.bookingCode };
    } catch (err) {
      const error = toRemoteError(err);
      if (error.isNetwork) {
        return { success: false, isNetwork: true, message: error.message };
      }
      syncNow(); // có thể slot vừa bị người khác đặt: tải lại để giao diện khóa slot đó
      return { success: false, message: error.message, code: error.detail };
    }
  }

  async _createBookingLocal(bookingData) {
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

    // 5. Quản lý khách hàng (tìm khách theo SĐT đã chuẩn hóa, tự tái kích hoạt nếu từng bị xóa mềm)
    let customer = store.customers.getByPhone(bookingData.phone, true);
    if (customer) {
      if (customer.isDeleted) {
        await store.customers.update(customer.id, {
          isDeleted: false,
          status: "active",
          fullName: bookingData.customerName.trim(),
          email: bookingData.email ? bookingData.email.trim() : customer.email || ""
        });
        customer = store.customers.getById(customer.id);
      }
    } else {
      customer = await store.customers.create({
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

    // 6. Tạo mã Booking Code duy nhất không trùng lặp
    let bookingCode = generateBookingCode();
    let codeAttempts = 0;
    while (store.appointments.getByBookingCode(bookingCode) && codeAttempts < 15) {
      bookingCode = generateBookingCode();
      codeAttempts++;
    }

    // 7. Tạo bản ghi lịch hẹn (Appointment)
    const newAppointment = await store.appointments.create({
      id: generateId("apt"),
      bookingCode,
      customerId: customer.id,
      customerName: customer.fullName,
      phone: customer.phone,
      email: customer.email || "",
      serviceIds: bookingData.serviceIds,
      servicesSnapshot: services.map((s) => ({
        id: s.id,
        categoryIds: getServiceCategoryIds(s),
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
      depositAmount: 0,
      paidAmount: 0,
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

  /**
   * Lịch hẹn của tài khoản khách đang đăng nhập (chế độ Supabase). Chế độ local không có tài khoản => rỗng.
   * @returns {Promise<{ success: boolean, appointments: object[], message?: string, isNetwork?: boolean, code?: string }>}
   */
  async listMyBookings() {
    if (!isRemote()) return { success: true, appointments: [] };
    try {
      return { success: true, appointments: await fetchMyAppointments(getAccount()?.customerId) };
    } catch (err) {
      const error = toRemoteError(err);
      return { success: false, appointments: [], message: error.message, isNetwork: error.isNetwork, code: error.detail };
    }
  }

  /**
   * Xem một lịch hẹn theo mã.
   *   - Supabase: server chỉ trả lịch THUỘC tài khoản đang đăng nhập (admin xem được tất cả; nhân viên xem lịch được giao). Không cần SĐT.
   *   - Local (demo): bắt buộc khớp chính xác cả mã đặt lịch và số điện thoại (không tìm mờ).
   * @param {string} code
   * @param {string} [phone] chỉ dùng ở chế độ local
   * @returns {Promise<{ success: boolean, appointment?: object|null, message?: string, isNetwork?: boolean, code?: string }>}
   */
  async lookupBooking(code, phone) {
    const cleanCode = (code || "").trim().toUpperCase();
    if (!cleanCode) {
      return { success: false, message: "Vui lòng nhập Mã đặt lịch." };
    }

    if (isRemote()) {
      try {
        const appointment = await remoteApi.getMyBooking(cleanCode);
        return { success: true, appointment: appointment || null };
      } catch (err) {
        const error = toRemoteError(err);
        return { success: false, message: error.message, isNetwork: error.isNetwork, code: error.detail };
      }
    }

    const cleanPhone = normalizePhone(phone);
    if (!cleanPhone) {
      return { success: false, message: "Vui lòng nhập đầy đủ cả Mã đặt lịch và Số điện thoại." };
    }

    const matched = store.appointments.getAll(false).find((apt) => {
      return (apt.bookingCode || "").toUpperCase().trim() === cleanCode && normalizePhone(apt.phone || apt.customerPhone) === cleanPhone;
    });
    return { success: true, appointment: matched || null };
  }

  /**
   * Khách hàng tự hủy lịch hẹn (Customer Self-Cancellation)
   * Phân tách thẩm quyền độc lập với Admin.
   * Ràng buộc nghiệp vụ:
   * 1. Chỉ pending hoặc confirmed được phép tự hủy trực tuyến.
   * 2. Chỉ được hủy trước giờ hẹn tối thiểu `cancelCutoffHours` giờ (mặc định 2 giờ, cấu hình ở salon_settings).
   * 3. Chặn tuyệt đối: checked_in, in_progress, completed, cancelled, no_show.
   * 4. Xác minh quyền hủy: Supabase => server chỉ cho hủy lịch của CHÍNH tài khoản đang đăng nhập;
   *    local => khớp số điện thoại người đặt (Exact Phone Match).
   * 5. Yêu cầu bắt buộc lý do hủy.
   * @param {object} params
   * @param {string} [params.appointmentId] (chế độ local)
   * @param {string} [params.bookingCode] (chế độ Supabase)
   * @param {string} [params.phone] (chỉ chế độ local)
   * @param {string} params.reason
   * @returns {Promise<{ success: boolean, message?: string, appointment?: object, isNetwork?: boolean }>}
   */
  async customerCancelAppointment({ appointmentId, bookingCode, phone, reason }) {
    const cleanReason = (reason || "").trim();
    if (!cleanReason) {
      return { success: false, message: "Vui lòng nhập lý do hủy lịch hẹn." };
    }

    if (isRemote()) {
      try {
        const appointment = await remoteApi.cancelMyBooking(bookingCode, cleanReason);
        await syncNow(); // nhả slot ngay trên giao diện
        emitEvent(SALON_EVENTS.APPOINTMENT_UPDATED, { appointment });
        return {
          success: true,
          message: "Lịch hẹn đã được hủy thành công! Khung giờ đã được giải phóng.",
          appointment
        };
      } catch (err) {
        const error = toRemoteError(err);
        return { success: false, message: error.message, isNetwork: error.isNetwork, code: error.detail };
      }
    }

    if (!appointmentId) {
      return { success: false, message: "Mã định danh lịch hẹn không hợp lệ." };
    }

    // Kiểm tra tươi từ kho lưu trữ (Fresh lookup from repository)
    const apt = store.appointments.getById(appointmentId);
    if (!apt || apt.isDeleted) {
      return { success: false, message: "Lịch hẹn không tồn tại hoặc đã bị xóa." };
    }

    // Xác minh số điện thoại người đặt (Exact match check)
    if (phone) {
      const aptPhone = normalizePhone(apt.phone || apt.customerPhone);
      if (aptPhone && normalizePhone(phone) !== aptPhone) {
        return { success: false, message: "Số điện thoại không khớp với thông tin lịch hẹn này." };
      }
    }

    if (apt.status !== "pending" && apt.status !== "confirmed") {
      return {
        success: false,
        message: `Lịch hẹn ở trạng thái "${apt.status}" không được phép tự hủy trực tuyến.`
      };
    }

    // Ràng buộc thời gian: phải hủy trước giờ hẹn tối thiểu cancelCutoffHours giờ
    const cutoffHours = Number(store.getSettings().cancelCutoffHours);
    const cutoffMinutes = (Number.isFinite(cutoffHours) ? cutoffHours : 2) * 60;
    if (this.minutesUntilStart(apt) < cutoffMinutes) {
      return {
        success: false,
        message: `Chỉ được tự hủy trước giờ hẹn tối thiểu ${cutoffMinutes / 60} giờ. Vui lòng liên hệ hotline.`
      };
    }

    const result = await store.appointments.transitionStatus(
      apt.id,
      "cancelled",
      `[Khách tự hủy]: ${cleanReason}`
    );

    if (!result.success) {
      return {
        success: false,
        message: result.message || "Không thể hủy lịch hẹn."
      };
    }

    emitEvent(SALON_EVENTS.APPOINTMENT_UPDATED, { appointment: result.appointment });

    return {
      success: true,
      message: "Lịch hẹn đã được hủy thành công! Khung giờ đã được giải phóng.",
      appointment: result.appointment
    };
  }

  /**
   * Hủy lịch từ phía Quản trị Salon (Admin Cancellation)
   * Thẩm quyền salon: Cho phép hủy từ pending, confirmed, hoặc checked_in
   * @param {string} appointmentId
   * @param {string} reason
   * @returns {Promise<{ success: boolean, message?: string, appointment?: object }>}
   */
  async adminCancelAppointment(appointmentId, reason) {
    if (!appointmentId) {
      return { success: false, message: "Mã định danh lịch hẹn không hợp lệ." };
    }
    const apt = store.appointments.getById(appointmentId);
    if (!apt || apt.isDeleted) {
      return { success: false, message: "Không tìm thấy lịch hẹn." };
    }

    const cleanReason = (reason || "").trim() || "Admin hủy lịch theo yêu cầu vận hành salon";
    const result = await store.appointments.transitionStatus(apt.id, "cancelled", cleanReason);
    if (result.success) {
      emitEvent(SALON_EVENTS.APPOINTMENT_UPDATED, { appointment: result.appointment });
    }
    return result;
  }

  /**
   * Số phút còn lại đến giờ bắt đầu lịch hẹn, tính theo giờ salon (âm nếu đã qua)
   * @param {object} apt
   * @returns {number}
   */
  minutesUntilStart(apt) {
    if (!apt.appointmentDate) return Infinity;
    const now = getSalonNow();
    const dayMs = (dateStr) => {
      const [y, m, d] = dateStr.split("-").map(Number);
      return Date.UTC(y, m - 1, d);
    };
    const [h, min] = (apt.startTime || "00:00").split(":").map(Number);
    const dayDiffMinutes = (dayMs(apt.appointmentDate) - dayMs(now.date)) / 60000;
    return dayDiffMinutes + (h * 60 + (min || 0)) - now.minutes;
  }

  /**
   * Kiểm tra xem lịch hẹn đã đến hoặc qua giờ bắt đầu chưa (theo giờ salon)
   * @param {object} apt
   * @returns {boolean}
   */
  _isAppointmentInPast(apt) {
    return this.minutesUntilStart(apt) <= 0;
  }
}

export const bookingService = new BookingService();
