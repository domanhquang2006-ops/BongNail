/**
 * Khóa nút xác nhận đặt lịch (services/booking-gate.js): thứ tự các bước còn thiếu và điều kiện sẵn sàng.
 */
import { describe, it, expect } from "vitest";
import { getNextBookingStep, GATE_STEPS } from "../src/services/booking-gate.js";

const ready = {
  hasServices: true,
  hasDateTime: true,
  seenStaff: true,
  seenCustomer: true,
  needsProfile: true,
  hasProfile: true,
  needsPaymentChoice: true,
  paymentChosen: true
};

describe("getNextBookingStep", () => {
  it("đã đủ mọi thứ thì sẵn sàng xác nhận (null)", () => {
    expect(getNextBookingStep(ready)).toBeNull();
  });

  it("đi đúng thứ tự: dịch vụ, ngày giờ, nhân viên, thông tin, thanh toán", () => {
    const none = { hasServices: false, hasDateTime: false, seenStaff: false, seenCustomer: false, needsProfile: true, hasProfile: false, needsPaymentChoice: true, paymentChosen: false };
    expect(getNextBookingStep(none)).toBe("services");
    expect(getNextBookingStep({ ...none, hasServices: true })).toBe("datetime");
    expect(getNextBookingStep({ ...none, hasServices: true, hasDateTime: true })).toBe("staff");
    expect(getNextBookingStep({ ...none, hasServices: true, hasDateTime: true, seenStaff: true })).toBe("customer");
    expect(getNextBookingStep({ ...ready, paymentChosen: false })).toBe("payment");
  });

  it("chọn dịch vụ và giờ xong mà chưa nhìn thấy phần nhân viên thì vẫn khóa ở bước nhân viên (lỗi gốc: trước đây nút bật ngay)", () => {
    expect(getNextBookingStep({ ...ready, seenStaff: false, seenCustomer: false, paymentChosen: false })).toBe("staff");
  });

  it("đã thấy nhân viên nhưng chưa thấy phần thông tin: khóa ở bước thông tin dù họ tên/SĐT đã được điền sẵn", () => {
    expect(getNextBookingStep({ ...ready, seenCustomer: false })).toBe("customer");
  });

  it("đã thấy phần thông tin nhưng họ tên hoặc SĐT thiếu: khóa ở bước thông tin", () => {
    expect(getNextBookingStep({ ...ready, hasProfile: false })).toBe("customer");
  });

  it("khách chưa đăng nhập (không cần kiểm họ tên/SĐT lúc này) vẫn phải thấy phần thông tin nhưng không bị chặn vì ô trống", () => {
    expect(getNextBookingStep({ ...ready, needsProfile: false, hasProfile: false })).toBeNull();
    expect(getNextBookingStep({ ...ready, needsProfile: false, hasProfile: false, seenCustomer: false })).toBe("customer");
  });

  it("phải tự chọn cọc hoặc trả đủ khi salon bật thanh toán online; không bật thì bỏ qua bước này", () => {
    expect(getNextBookingStep({ ...ready, paymentChosen: false })).toBe("payment");
    expect(getNextBookingStep({ ...ready, needsPaymentChoice: false, paymentChosen: false })).toBeNull();
  });

  it("mỗi bước có nhãn nút, dòng trạng thái, mục tiêu cuộn và lời nhắc", () => {
    for (const key of ["services", "datetime", "staff", "customer", "payment"]) {
      const step = GATE_STEPS[key];
      expect(step.label).toBeTruthy();
      expect(step.status).toBeTruthy();
      expect(step.target).toBeTruthy();
      expect(step.hint).toBeTruthy();
    }
    expect(GATE_STEPS.staff.label).toBe("Chọn nhân viên");
    expect(GATE_STEPS.customer.label).toBe("Nhập thông tin");
  });
});
