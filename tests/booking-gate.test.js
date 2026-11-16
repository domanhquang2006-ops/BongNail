/**
 * Khóa nút xác nhận đặt lịch (services/booking-gate.js): thứ tự các bước còn thiếu và điều kiện sẵn sàng.
 * Bước nhân viên và thông tin chỉ xong khi khách TỰ làm (chọn thẻ, tích xác nhận), không phải khi cuộn qua.
 */
import { describe, it, expect } from "vitest";
import { getNextBookingStep, GATE_STEPS } from "../src/services/booking-gate.js";

const ready = {
  hasServices: true,
  hasDateTime: true,
  staffChosen: true,
  infoConfirmed: true,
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
    const none = { hasServices: false, hasDateTime: false, staffChosen: false, infoConfirmed: false, needsProfile: true, hasProfile: false, needsPaymentChoice: true, paymentChosen: false };
    expect(getNextBookingStep(none)).toBe("services");
    expect(getNextBookingStep({ ...none, hasServices: true })).toBe("datetime");
    expect(getNextBookingStep({ ...none, hasServices: true, hasDateTime: true })).toBe("staff");
    expect(getNextBookingStep({ ...none, hasServices: true, hasDateTime: true, staffChosen: true })).toBe("customer");
    expect(getNextBookingStep({ ...ready, paymentChosen: false })).toBe("payment");
  });

  it("chưa tự chọn nhân viên thì vẫn khóa ở bước nhân viên, dù phần thông tin đã sẵn sàng", () => {
    expect(getNextBookingStep({ ...ready, staffChosen: false })).toBe("staff");
  });

  it("họ tên/SĐT đã điền sẵn nhưng khách chưa tích xác nhận: khóa ở bước thông tin", () => {
    expect(getNextBookingStep({ ...ready, infoConfirmed: false })).toBe("customer");
  });

  it("đã tích xác nhận nhưng họ tên hoặc SĐT thiếu: khóa ở bước thông tin", () => {
    expect(getNextBookingStep({ ...ready, hasProfile: false })).toBe("customer");
  });

  it("khách chưa đăng nhập (chưa kiểm họ tên/SĐT) vẫn phải tích xác nhận", () => {
    expect(getNextBookingStep({ ...ready, needsProfile: false, hasProfile: false })).toBeNull();
    expect(getNextBookingStep({ ...ready, needsProfile: false, hasProfile: false, infoConfirmed: false })).toBe("customer");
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
