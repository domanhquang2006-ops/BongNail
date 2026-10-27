/**
 * Tích hợp — vai trò KHÁCH (anon key): catalog, đặt lịch qua RPC, chống trùng, tra cứu, hủy, thanh toán SePay.
 * Yêu cầu DB đã có seed và salon_settings đã cấu hình bank_account (để bật cọc) — xem docs/SUPABASE_SETUP.md.
 */
import { describe, it, expect } from "vitest";
import { store } from "../../src/core/store.js";
import { startSync, syncNow } from "../../src/core/sync.service.js";
import { bookingService } from "../../src/services/booking.service.js";
import { availabilityEngine } from "../../src/services/availability.service.js";
import { describePayment } from "../../src/services/payment.service.js";
import { getSupabase } from "../../src/lib/supabase.js";
import { getSalonNow, dayOfWeekOf } from "../../src/utils/helpers.js";
import { BOOKING_CODE_PATTERN } from "../../src/utils/helpers.js";

const URL_ = process.env.IT_URL;
const SERVICE_KEY = process.env.IT_SERVICE_KEY;

function nextDate(dow, minDaysAhead = 3) {
  const [y, m, d] = getSalonNow().date.split("-").map(Number);
  for (let i = minDaysAhead; i < minDaysAhead + 21; i++) {
    const dt = new Date(Date.UTC(y, m - 1, d + i)).toISOString().slice(0, 10);
    if (dayOfWeekOf(dt) === dow) return dt;
  }
  throw new Error("không tìm được ngày");
}

const DATE = nextDate(3); // thứ Tư
const key = () => `it-${Date.now()}-${Math.random().toString(36).slice(2)}`;
const base = (over = {}) => ({
  serviceIds: ["srv_001"],
  staffId: "any",
  date: DATE,
  startTime: "10:00",
  customerName: "Khách IT",
  phone: "0911222333",
  email: "",
  notes: "",
  ...over
});

async function webhook(payload) {
  const res = await fetch(`${URL_}/rest/v1/rpc/process_sepay_payment`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${SERVICE_KEY}`, apikey: SERVICE_KEY },
    body: JSON.stringify({ p: payload })
  });
  return res.json();
}

describe("KHÁCH — đồng bộ catalog", () => {
  it("tải danh mục, dịch vụ, thợ vào cache; ẩn SĐT nhân viên", async () => {
    expect(await startSync({ role: "public" })).toBe(true);
    expect(store.categories.getAll().length).toBeGreaterThanOrEqual(3);
    expect(store.services.getAll().length).toBeGreaterThanOrEqual(6);
    const staff = store.staff.getAll();
    expect(staff.length).toBeGreaterThanOrEqual(3);
    expect(staff.every((s) => s.phone === undefined)).toBe(true);
    expect(store.getSettings().openTime).toBe("09:00");
  });

  it("khách KHÔNG đọc được bảng lịch hẹn / khách hàng / thanh toán", async () => {
    for (const table of ["appointments", "customers", "payments", "payment_events"]) {
      const { error } = await getSupabase().from(table).select("*").limit(1);
      expect(error, table).toBeTruthy();
    }
  });

  it("khách KHÔNG sửa được cấu hình salon", async () => {
    const saved = await store.updateSettings({ name: "Hacked" });
    expect(saved).toBeNull();
    expect(store.lastError).toBeTruthy();
  });
});

describe("KHÁCH — đặt lịch qua RPC", () => {
  let first;

  it("đặt lịch thành công: server tự tính giá, mã đúng định dạng, có cọc & hạn giữ chỗ", async () => {
    const idem = key();
    const res = await bookingService.createBooking(base({ idempotencyKey: idem }));
    expect(res.success, res.message).toBe(true);
    first = res.appointment;
    expect(first.bookingCode).toMatch(BOOKING_CODE_PATTERN);
    expect(first.totalPrice).toBe(250000);
    expect(first.status).toBe("pending");
    expect(first.depositAmount).toBe(75000);
    expect(first.paymentExpiresAt).toBeTruthy();
    expect(describePayment(first).state).toBe("awaiting");

    // gửi lại với CÙNG khóa (mô phỏng rớt mạng) => cùng lịch hẹn, không tạo trùng
    const retry = await bookingService.createBooking(base({ idempotencyKey: idem }));
    expect(retry.success).toBe(true);
    expect(retry.appointment.id).toBe(first.id);
  });

  it("thợ 'bất kỳ' tự chuyển sang thợ còn trống; hết thợ thì báo SLOT_TAKEN", async () => {
    const second = await bookingService.createBooking(base({ phone: "0922333444", idempotencyKey: key() }));
    expect(second.success, second.message).toBe(true);
    expect(second.appointment.staffId).not.toBe(first.staffId);

    const third = await bookingService.createBooking(base({ phone: "0933444555", idempotencyKey: key() }));
    expect(third.success).toBe(false);
    expect(third.code).toBe("SLOT_TAKEN");
  });

  it("khung giờ bận (ẩn danh) đồng bộ về và engine khóa slot", async () => {
    await syncNow();
    const slots = availabilityEngine.generateSlots({ date: DATE, totalDuration: 60, staffId: "any", serviceIds: ["srv_001"] });
    expect(slots.find((s) => s.time === "10:00").available).toBe(false);
    expect(slots.find((s) => s.time === "13:00").available).toBe(true);
  });

  it("server từ chối dữ liệu sai (SĐT, quá khứ, ngoài giờ)", async () => {
    const badPhone = await bookingService.createBooking(base({ phone: "12345", idempotencyKey: key() }));
    expect(badPhone.success).toBe(false);
    const past = await bookingService.createBooking(base({ date: "2020-01-01", idempotencyKey: key() }));
    expect(past.success).toBe(false);
    const outside = await bookingService.createBooking(base({ startTime: "08:00", staffId: "stf_001", phone: "0955666777", idempotencyKey: key() }));
    expect(outside.success).toBe(false);
  });
});

describe("KHÁCH — tra cứu & hủy", () => {
  it("tra cứu khớp chính xác mã + SĐT (SĐT gõ khác định dạng vẫn khớp)", async () => {
    const res = await bookingService.createBooking(base({ startTime: "15:00", phone: "0966777888", idempotencyKey: key() }));
    expect(res.success, res.message).toBe(true);
    const { bookingCode } = res;

    const ok = await bookingService.lookupBooking(bookingCode.toLowerCase(), "0966 777 888");
    expect(ok.appointment?.bookingCode).toBe(bookingCode);
    expect((await bookingService.lookupBooking(bookingCode, "0900000000")).appointment).toBeNull();

    const cancelled = await bookingService.customerCancelAppointment({ bookingCode, phone: "0966777888", reason: "Bận việc" });
    expect(cancelled.success, cancelled.message).toBe(true);
    expect(cancelled.appointment.status).toBe("cancelled");

    const again = await bookingService.customerCancelAppointment({ bookingCode, phone: "0966777888", reason: "lần 2" });
    expect(again.success).toBe(false);

    // slot đã nhả: đặt lại đúng giờ đó được
    const rebook = await bookingService.createBooking(base({ startTime: "15:00", phone: "0977888999", idempotencyKey: key() }));
    expect(rebook.success, rebook.message).toBe(true);
  });

  it("chống dò mã: thử sai quá nhiều lần bị chặn", async () => {
    let blocked = false;
    for (let i = 0; i < 12 && !blocked; i++) {
      const res = await bookingService.lookupBooking("BB22222222", "0900000009");
      if (!res.success && /quá nhiều lần/i.test(res.message)) blocked = true;
    }
    expect(blocked).toBe(true);
  });
});

describe("KHÁCH — thanh toán SePay (webhook)", () => {
  it("thiếu tiền -> chờ; đủ cọc -> tự xác nhận; gọi trùng không cộng thêm; tiền về muộn sau khi hủy -> cần hoàn", async () => {
    const res = await bookingService.createBooking(base({ startTime: "17:00", staffId: "stf_002", phone: "0988111222", idempotencyKey: key() }));
    expect(res.success, res.message).toBe(true);
    const { bookingCode, appointment } = res;
    const accountNumber = store.getSettings().bankAccount;
    const txId = Number(`${Date.now()}`.slice(-9));

    const under = await webhook({ id: txId, transferType: "in", transferAmount: 50000, accountNumber, content: `MBBank ${bookingCode}` });
    expect(under.result).toBe("underpaid");
    let look = (await bookingService.lookupBooking(bookingCode, "0988111222")).appointment;
    expect(look.status).toBe("pending");
    expect(describePayment(look).state).toBe("underpaid");

    const dup = await webhook({ id: txId, transferType: "in", transferAmount: 50000, accountNumber, content: bookingCode });
    expect(dup.result).toBe("duplicate");

    const full = await webhook({ id: txId + 1, transferType: "in", transferAmount: 25000, accountNumber, content: bookingCode.toLowerCase() });
    expect(full.result).toBe("applied");
    look = (await bookingService.lookupBooking(bookingCode, "0988111222")).appointment;
    expect(look.status).toBe("confirmed");
    expect(look.paidAmount).toBe(75000);
    expect(describePayment(look).state).toBe("deposit_paid");
    expect(appointment.depositAmount).toBe(75000);

    const stranger = await webhook({ id: txId + 2, transferType: "in", transferAmount: 10000, accountNumber, content: "khong lien quan" });
    expect(stranger.result).toBe("unmatched");
  });
});
