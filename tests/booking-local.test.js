/**
 * Kiểm thử luồng nghiệp vụ đặt lịch ở chế độ local (không cần Supabase):
 * xếp slot, chống trùng, buffer đối xứng, slot đã qua, tự hủy theo cutoff, tra cứu chính xác mã + SĐT.
 * Giả lập "bây giờ" = 12:00 giờ Việt Nam thứ Tư 04/11/2026.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import seed from "../src/data/seed.json";
import { storageRepo } from "../src/repositories/storage.repository.js";
import { store } from "../src/core/store.js";
import { availabilityEngine } from "../src/services/availability.service.js";
import { bookingService } from "../src/services/booking.service.js";
import { statisticsService } from "../src/services/statistics.service.js";

const TODAY = "2026-11-04"; // thứ Tư
const NEXT_WED = "2026-11-11";
const NOW_UTC = "2026-11-04T05:00:00Z"; // 12:00 ICT

function setNow(iso) {
  vi.setSystemTime(new Date(iso));
}

function book(overrides = {}) {
  return bookingService.createBooking({
    serviceIds: ["srv_002"],
    staffId: "stf_003",
    date: NEXT_WED,
    startTime: "10:00",
    customerName: "Khách Test",
    phone: "0911222333",
    email: "",
    notes: "",
    ...overrides
  });
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  setNow(NOW_UTC);
  localStorage.clear();
  storageRepo.initSeedData(seed, true);
});

afterEach(() => {
  vi.useRealTimers();
});

describe("availabilityEngine", () => {
  it("sinh slot theo giờ mở cửa và đánh dấu trống", () => {
    const slots = availabilityEngine.generateSlots({ date: NEXT_WED, totalDuration: 75, staffId: "stf_003", serviceIds: ["srv_002"] });
    expect(slots[0].time).toBe("09:00");
    expect(slots.find((s) => s.time === "10:00").available).toBe(true);
    // 75 phút, thợ làm đến 19:00 => 18:00 + 75' vượt ca
    expect(slots.find((s) => s.time === "18:00").available).toBe(false);
  });

  it("slot đã trôi qua trong hôm nay (giờ salon) không cho đặt", () => {
    const slots = availabilityEngine.generateSlots({ date: TODAY, totalDuration: 60, staffId: "stf_002", serviceIds: ["srv_001"] });
    expect(slots.find((s) => s.time === "11:30")?.available).toBe(false);
    expect(slots.find((s) => s.time === "11:30")?.reason).toBe("PAST_TIME");
    expect(slots.find((s) => s.time === "13:00")?.available).toBe(true);
  });

  it("đặt trước tối thiểu 60 phút: 12:30 (còn 30 phút) bị khóa TOO_SOON, 13:00 mở", () => {
    const slots = availabilityEngine.generateSlots({ date: TODAY, totalDuration: 60, staffId: "stf_002", serviceIds: ["srv_001"] });
    expect(slots.find((s) => s.time === "12:30")?.available).toBe(false);
    expect(slots.find((s) => s.time === "12:30")?.reason).toBe("TOO_SOON");
    expect(slots.find((s) => s.time === "13:00")?.available).toBe(true);
  });

  it("đặt trước tối thiểu bằng 0 thì chỉ còn chặn giờ đã qua (12:30 mở)", () => {
    const base = store.getSettings();
    const spy = vi.spyOn(store, "getSettings").mockReturnValue({ ...base, minLeadMinutes: 0 });
    const slots = availabilityEngine.generateSlots({ date: TODAY, totalDuration: 60, staffId: "stf_002", serviceIds: ["srv_001"] });
    spy.mockRestore();
    expect(slots.find((s) => s.time === "12:30")?.available).toBe(true);
  });

  it("đệm 0 phút: lịch 10:00 đến 11:00 không khóa slot 11:00; đệm 10 phút thì khóa", async () => {
    const first = await book({ serviceIds: ["srv_001"], staffId: "stf_002", startTime: "10:00" });
    expect(first.success).toBe(true);
    expect(first.appointment.endTime).toBe("11:00");
    const params = { date: NEXT_WED, totalDuration: 60, staffId: "stf_002", serviceIds: ["srv_001"] };

    const withBuffer = availabilityEngine.generateSlots(params).find((s) => s.time === "11:00");
    expect(withBuffer.available).toBe(false);

    const base = store.getSettings();
    const spy = vi.spyOn(store, "getSettings").mockReturnValue({ ...base, bufferTime: 0 });
    const noBuffer = availabilityEngine.generateSlots(params).find((s) => s.time === "11:00");
    spy.mockRestore();
    expect(noBuffer.available).toBe(true);
  });

  describe("cảnh báo thợ kín lịch liên tiếp (crowded)", () => {
    const hhmm = (s, e) => ({ startTime: s, endTime: e });
    const params = { date: NEXT_WED, totalDuration: 60, staffId: "stf_002", serviceIds: ["srv_001"] };

    /** Giả lập các lịch đã có của thợ trong ngày và đệm 0 để dễ dựng chuỗi nối liền */
    function slotsWith(appointments) {
      const base = store.getSettings();
      const settingsSpy = vi.spyOn(store, "getSettings").mockReturnValue({ ...base, bufferTime: 0 });
      const aptSpy = vi.spyOn(store.appointments, "getByStaffAndDate").mockReturnValue(appointments);
      try {
        return availabilityEngine.generateSlots(params);
      } finally {
        settingsSpy.mockRestore();
        aptSpy.mockRestore();
      }
    }

    it("countAdjacentChain: nối liền phía trước, phía sau, hai phía; hở quá 15 phút thì ngắt", () => {
      const chain = (apts, s, e) => availabilityEngine.countAdjacentChain(apts, s, e);
      const m = (t) => availabilityEngine.timeToMinutes(t);
      expect(chain([], m("12:00"), m("13:00"))).toBe(0);
      expect(chain([hhmm("11:00", "12:00")], m("12:00"), m("13:00"))).toBe(1);
      expect(chain([hhmm("13:00", "14:00")], m("12:00"), m("13:00"))).toBe(1);
      expect(chain([hhmm("11:00", "12:00"), hhmm("13:00", "14:00")], m("12:00"), m("13:00"))).toBe(2);
      expect(chain([hhmm("11:00", "11:50")], m("12:00"), m("13:00"))).toBe(1); // hở 10 phút vẫn nối liền
      expect(chain([hhmm("11:00", "11:30")], m("12:00"), m("13:00"))).toBe(0); // hở 30 phút thì không
      expect(chain([hhmm("09:00", "10:00"), hhmm("10:30", "11:30"), hhmm("11:30", "12:30")], m("12:30"), m("13:30"))).toBe(2); // đứt ở chỗ hở 30 phút
    });

    it("đã có 3 lịch nối liền thì slot kế tiếp là crowded; mới có 2 lịch thì không", () => {
      const three = [hhmm("13:00", "14:00"), hhmm("14:00", "15:00"), hhmm("15:00", "16:00")];
      const slot = slotsWith(three).find((s) => s.time === "16:00");
      expect(slot.available).toBe(true);
      expect(slot.busyChain).toBe(3);
      expect(slot.crowded).toBe(true);

      const two = slotsWith(three.slice(0, 2)).find((s) => s.time === "15:00");
      expect(two.busyChain).toBe(2);
      expect(two.crowded).toBe(false);
    });

    it("slot nằm giữa hai nhóm lịch: chuỗi trước và sau cộng lại; khoảng hở lớn thì không crowded", () => {
      const around = [hhmm("11:00", "12:00"), hhmm("12:00", "13:00"), hhmm("14:00", "15:00"), hhmm("15:00", "16:00")];
      const mid = slotsWith(around).find((s) => s.time === "13:00");
      expect(mid.busyChain).toBe(4);
      expect(mid.crowded).toBe(true);

      const apart = slotsWith([hhmm("09:00", "10:00"), hhmm("10:30", "11:30"), hhmm("11:30", "12:30")]).find((s) => s.time === "13:00");
      expect(apart.crowded).toBe(false);
    });

    it("slot không khả dụng không có cờ crowded", () => {
      const three = [hhmm("13:00", "14:00"), hhmm("14:00", "15:00"), hhmm("15:00", "16:00")];
      const booked = slotsWith(three).find((s) => s.time === "14:00");
      expect(booked.available).toBe(false);
      expect(booked.crowded).toBeFalsy();
    });
  });

  it("ngày nghỉ của thợ (stf_003 nghỉ Chủ nhật) không có slot trống", () => {
    const slots = availabilityEngine.generateSlots({ date: "2026-11-08", totalDuration: 60, staffId: "stf_003", serviceIds: ["srv_004"] });
    expect(slots.every((s) => !s.available)).toBe(true);
    expect(slots[0].reason).toBe("STAFF_DAY_OFF");
  });
});

describe("bookingService (local)", () => {
  it("đặt lịch thành công, giá tính từ kho dịch vụ, mã đúng định dạng", async () => {
    const res = await book();
    expect(res.success).toBe(true);
    expect(res.appointment.totalPrice).toBe(320000);
    expect(res.appointment.endTime).toBe("11:15");
    expect(res.bookingCode).toMatch(/^BB[2-9A-HJKMNP-Z]{6}$/);
    expect(res.appointment.status).toBe("pending");
  });

  it("chống trùng lịch: cùng thợ cùng giờ bị từ chối", async () => {
    expect((await book()).success).toBe(true);
    const second = await book({ phone: "0944555666" });
    expect(second.success).toBe(false);
    expect(second.message).toMatch(/đặt trước|khả dụng/i);
  });

  it("buffer đối xứng: lịch kết thúc đúng giờ bắt đầu lịch sau vẫn bị chặn (cần dọn dẹp 10 phút)", async () => {
    // stf_001: lịch srv_004 (45') lúc 10:00
    expect((await book({ serviceIds: ["srv_004"], staffId: "stf_001", startTime: "10:00" })).success).toBe(true);
    // srv_001 (60') lúc 09:00 kết thúc 10:00, + buffer 10' chạm lịch 10:00 => bị chặn
    const before = await book({ serviceIds: ["srv_001"], staffId: "stf_001", startTime: "09:00", phone: "0944555666" });
    expect(before.success).toBe(false);
    // srv_004 (45') lúc 09:00 kết thúc 09:45 + 10' = 09:55 < 10:00 => được
    const fit = await book({ serviceIds: ["srv_004"], staffId: "stf_001", startTime: "09:00", phone: "0944555667" });
    expect(fit.success).toBe(true);
  });

  it("SĐT viết khác định dạng vẫn là cùng một khách", async () => {
    await book({ phone: "0911 222 333" });
    await book({ phone: "+84911222333", startTime: "14:00" });
    const matches = store.customers.getAll().filter((c) => c.phone.replace(/\D/g, "").endsWith("911222333"));
    expect(matches).toHaveLength(1);
  });

  it("validate: SĐT sai, ngày quá khứ", async () => {
    expect((await book({ phone: "123" })).errors?.phone).toBeTruthy();
    expect((await book({ date: "2026-11-03" })).errors?.date).toBeTruthy();
  });

  it("tra cứu phải khớp CHÍNH XÁC mã + SĐT", async () => {
    const { bookingCode } = await book();
    expect((await bookingService.lookupBooking(bookingCode, "0911 222 333")).appointment?.bookingCode).toBe(bookingCode);
    expect((await bookingService.lookupBooking(bookingCode.toLowerCase(), "0911222333")).appointment).not.toBeNull();
    expect((await bookingService.lookupBooking(bookingCode, "0999999999")).appointment).toBeNull();
    expect((await bookingService.lookupBooking("BB22222222", "0911222333")).appointment).toBeNull();
    expect((await bookingService.lookupBooking(bookingCode, "")).success).toBe(false);
  });

  it("tự hủy: được khi còn ≥ 2 giờ, bị chặn khi < 2 giờ, bắt buộc có lý do", async () => {
    const { appointment } = await book({ date: TODAY, startTime: "14:00", staffId: "stf_003" });
    const payload = { appointmentId: appointment.id, phone: "0911222333", reason: "bận việc" };

    setNow("2026-11-04T06:30:00Z"); // 13:30 => còn 30 phút
    const late = await bookingService.customerCancelAppointment(payload);
    expect(late.success).toBe(false);
    expect(late.message).toMatch(/tối thiểu 2 giờ/);

    setNow(NOW_UTC); // 12:00 => còn đúng 120 phút
    expect((await bookingService.customerCancelAppointment({ ...payload, reason: "  " })).success).toBe(false);
    const ok = await bookingService.customerCancelAppointment(payload);
    expect(ok.success).toBe(true);
    expect(store.appointments.getById(appointment.id).status).toBe("cancelled");

    // slot được giải phóng
    const slots = availabilityEngine.generateSlots({ date: TODAY, totalDuration: 75, staffId: "stf_003", serviceIds: ["srv_002"] });
    expect(slots.find((s) => s.time === "14:00").available).toBe(true);
  });

  it("tự hủy sai SĐT bị từ chối", async () => {
    const { appointment } = await book();
    const res = await bookingService.customerCancelAppointment({ appointmentId: appointment.id, phone: "0900000000", reason: "x" });
    expect(res.success).toBe(false);
  });
});

describe("quy trình trạng thái & thanh toán (local)", () => {
  it("không cho nhảy cóc pending -> completed; đúng quy trình thì chuyển được", async () => {
    const { appointment } = await book();
    expect((await store.appointments.transitionStatus(appointment.id, "completed")).success).toBe(false);
    expect((await store.appointments.transitionStatus(appointment.id, "confirmed")).success).toBe(true);
    expect((await store.appointments.transitionStatus(appointment.id, "checked_in")).success).toBe(true);
  });

  it("markPaid cộng dồn tiền và doanh thu đã thu dùng paidAmount", async () => {
    const { appointment } = await book();
    await store.appointments.markPaid(appointment.id, 100000, "cash");
    let apt = store.appointments.getById(appointment.id);
    expect(apt.paidAmount).toBe(100000);
    expect(apt.paymentStatus).toBe("partially_paid");

    await store.appointments.markPaid(appointment.id, 220000, "cash");
    apt = store.appointments.getById(appointment.id);
    expect(apt.paymentStatus).toBe("paid");

    const metrics = statisticsService.calculateFinancialMetrics(store.appointments.getAll());
    expect(metrics.markedAsPaidValue).toBe(320000);
  });

  it("reschedule: không đè lên lịch khác của thợ", async () => {
    const a = await book();
    const b = await book({ startTime: "14:00", phone: "0944555666" });
    const res = await store.appointments.rescheduleAppointment({
      appointmentId: b.appointment.id,
      newDate: NEXT_WED,
      newStartTime: "10:30",
      staffList: store.staff.getAll()
    });
    expect(res.success).toBe(false);
    expect(store.appointments.getById(b.appointment.id).startTime).toBe("14:00");
    expect(a.success).toBe(true);
  });
});
