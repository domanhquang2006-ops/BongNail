/**
 * Tích hợp — vai trò KHÁCH ĐÃ ĐĂNG NHẬP (IT_KEY = access token của một tài khoản khách có vai trò customer):
 * catalog, quyền đọc theo RLS, đặt lịch bắt buộc đăng nhập, "Lịch của tôi", hủy lịch, thanh toán SePay.
 * Biến môi trường: IT_URL, IT_KEY (token khách), IT_ANON_KEY (anon key), IT_SERVICE_KEY (service_role).
 * Yêu cầu DB đã có seed và salon_settings đã cấu hình bank_account (để bật cọc) — xem docs/SUPABASE_SETUP.md.
 */
import { describe, it, expect } from "vitest";
import { store } from "../../src/core/store.js";
import { startSync, syncNow } from "../../src/core/sync.service.js";
import { bookingService } from "../../src/services/booking.service.js";
import { availabilityEngine } from "../../src/services/availability.service.js";
import { describePayment } from "../../src/services/payment.service.js";
import { fetchMyAppointments } from "../../src/repositories/remote.repository.js";
import { getSupabase } from "../../src/lib/supabase.js";
import { getSalonNow, dayOfWeekOf, BOOKING_CODE_PATTERN } from "../../src/utils/helpers.js";

const URL_ = process.env.IT_URL;
const SERVICE_KEY = process.env.IT_SERVICE_KEY;
const ANON_KEY = process.env.IT_ANON_KEY;
const MY_USER_ID = JSON.parse(Buffer.from(String(process.env.IT_KEY).split(".")[1], "base64url").toString()).sub;

function nextDate(dow, minDaysAhead = 3) {
  const [y, m, d] = getSalonNow().date.split("-").map(Number);
  for (let i = minDaysAhead; i < minDaysAhead + 21; i++) {
    const dt = new Date(Date.UTC(y, m - 1, d + i)).toISOString().slice(0, 10);
    if (dayOfWeekOf(dt) === dow) return dt;
  }
  throw new Error("không tìm được ngày");
}

const DATE = nextDate(3); // thứ Tư
const PHONE = "0911222333";
const key = () => `it-${Date.now()}-${Math.random().toString(36).slice(2)}`;
const base = (over = {}) => ({
  serviceIds: ["srv_001"],
  staffId: "any",
  date: DATE,
  startTime: "10:00",
  customerName: "Khách IT",
  phone: PHONE,
  email: "",
  notes: "",
  ...over
});

async function rest(path, { method = "GET", apiKey = SERVICE_KEY, body } = {}) {
  const res = await fetch(`${URL_}/rest/v1/${path}`, {
    method,
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}`, apikey: apiKey },
    body: body ? JSON.stringify(body) : undefined
  });
  return { status: res.status, json: await res.json().catch(() => null) };
}

/** Khách không còn tự hủy lịch (RPC bị thu hồi quyền): dọn lịch thử bằng quyền hệ thống, như admin hủy */
const adminCancel = (bookingCode) => rest(`appointments?booking_code=eq.${bookingCode}`, { method: "PATCH", body: { status: "cancelled", cancellation_reason: "dọn test" } });

const webhook = async (payload) => (await rest("rpc/process_sepay_payment", { method: "POST", body: { p: payload } })).json;

describe("KHÁCH — đồng bộ catalog & quyền đọc (RLS)", () => {
  it("tải danh mục, dịch vụ, thợ vào cache; ẩn SĐT nhân viên", async () => {
    expect(await startSync({ role: "public" })).toBe(true);
    expect(store.categories.getAll().length).toBeGreaterThanOrEqual(3);
    expect(store.services.getAll().length).toBeGreaterThanOrEqual(6);
    const staff = store.staff.getAll();
    expect(staff.length).toBeGreaterThanOrEqual(3);
    expect(staff.every((s) => s.phone === undefined)).toBe(true);
    expect(store.getSettings().openTime).toBe("09:00");
  });

  it("khách KHÔNG đọc được SĐT nhân viên, thanh toán, sự kiện webhook", async () => {
    for (const table of ["staff_contacts", "payments", "payment_events"]) {
      const { data, error } = await getSupabase().from(table).select("*").limit(5);
      expect(error || data.length === 0, table).toBeTruthy();
      if (!error) expect(data, table).toEqual([]);
    }
  });

  it("chỉ thấy hồ sơ của chính mình và không tự nâng quyền được", async () => {
    const { data, error } = await getSupabase().from("user_profiles").select("user_id,role");
    expect(error).toBeNull();
    expect(data).toEqual([{ user_id: MY_USER_ID, role: "customer" }]);

    // Dù bị từ chối (không có quyền UPDATE) hay RLS lọc hết (0 dòng), vai trò phải giữ nguyên
    const promote = await getSupabase().from("user_profiles").update({ role: "admin" }).eq("user_id", MY_USER_ID).select();
    expect(promote.error || promote.data.length === 0).toBeTruthy();
    const check = await rest(`user_profiles?user_id=eq.${MY_USER_ID}&select=role`);
    expect(check.json[0].role).toBe("customer");
  });

  it("khách KHÔNG sửa được cấu hình salon", async () => {
    const saved = await store.updateSettings({ name: "Hacked" });
    expect(saved).toBeNull();
    expect(store.lastError).toBeTruthy();
  });

  it.skipIf(!ANON_KEY)("người CHƯA đăng nhập (anon) không đặt/xem/hủy được lịch nhưng vẫn xem được khung giờ bận", async () => {
    const book = await rest("rpc/create_booking", { method: "POST", apiKey: ANON_KEY, body: { p: base() } });
    expect(book.status).toBeGreaterThanOrEqual(400);
    expect(book.json.code).toBe("42501");

    const mine = await rest("rpc/get_my_booking", { method: "POST", apiKey: ANON_KEY, body: { p_code: "BB22222222" } });
    expect(mine.status).toBeGreaterThanOrEqual(400);

    const busy = await rest("rpc/get_busy_slots", { method: "POST", apiKey: ANON_KEY, body: { p_from: DATE, p_to: DATE } });
    expect(busy.status).toBe(200);
    expect(Array.isArray(busy.json)).toBe(true);
  });
});

describe("KHÁCH — đặt lịch qua RPC (cần đăng nhập)", () => {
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

  it("khách không thể tự bỏ cọc bằng cờ skipDeposit", async () => {
    const res = await rest("rpc/create_booking", {
      method: "POST",
      apiKey: process.env.IT_KEY,
      body: { p: { ...base({ startTime: "13:00", idempotencyKey: key() }), skipDeposit: true } }
    });
    expect(res.status).toBe(200);
    expect(res.json.depositAmount).toBeGreaterThan(0);
    await adminCancel(res.json.bookingCode);
  });

  it("thợ 'bất kỳ' tự chuyển sang thợ còn trống; hết thợ thì báo SLOT_TAKEN", async () => {
    const second = await bookingService.createBooking(base({ idempotencyKey: key() }));
    expect(second.success, second.message).toBe(true);
    expect(second.appointment.staffId).not.toBe(first.staffId);

    const third = await bookingService.createBooking(base({ idempotencyKey: key() }));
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
    const outside = await bookingService.createBooking(base({ startTime: "08:00", staffId: "stf_001", idempotencyKey: key() }));
    expect(outside.success).toBe(false);
  });

  it("server chặn đặt sát giờ (TOO_SOON) theo min_lead_minutes", async () => {
    // Ngày mai 09:00 chỉ "sát giờ" khi đặt trước tối thiểu 24 giờ và bây giờ đã qua 09:00 giờ salon; nếu chạy trước 09:00 thì bỏ qua
    const now = getSalonNow();
    if (now.minutes <= 9 * 60) return;
    const [y, m, d] = now.date.split("-").map(Number);
    const tomorrow = new Date(Date.UTC(y, m - 1, d + 1)).toISOString().slice(0, 10);
    const patch = (minutes) => rest("salon_settings?id=eq.salon_default", { method: "PATCH", body: { min_lead_minutes: minutes } });
    expect((await patch(1440)).status).toBeLessThan(300);
    try {
      const res = await bookingService.createBooking(base({ date: tomorrow, startTime: "09:00", idempotencyKey: key() }));
      expect(res.success).toBe(false);
      expect(res.code).toBe("TOO_SOON");
    } finally {
      await patch(60);
    }
  });
});

describe("KHÁCH — Lịch của tôi, xem & hủy theo tài khoản", () => {
  let myCustomerId;

  it("danh sách chỉ gồm lịch của mình; RLS không trả lịch/khách hàng của người khác", async () => {
    const profile = await getSupabase().from("user_profiles").select("customer_id").eq("user_id", MY_USER_ID).single();
    myCustomerId = profile.data.customer_id;
    expect(myCustomerId).toBeTruthy();

    const mine = await fetchMyAppointments(myCustomerId);
    expect(mine.length).toBeGreaterThanOrEqual(2);
    expect(mine.every((a) => a.customerId === myCustomerId)).toBe(true);
    expect(await fetchMyAppointments(null)).toEqual([]);

    const allVisible = await getSupabase().from("appointments").select("customer_id");
    expect(allVisible.data.every((a) => a.customer_id === myCustomerId)).toBe(true);
    const customersVisible = await getSupabase().from("customers").select("id");
    expect(customersVisible.data.map((c) => c.id)).toEqual([myCustomerId]);
  });

  it("xem lịch của mình theo mã (không phân biệt hoa thường); mã lạ không trả gì", async () => {
    const res = await bookingService.createBooking(base({ startTime: "15:00", idempotencyKey: key() }));
    expect(res.success, res.message).toBe(true);
    const { bookingCode } = res;

    const ok = await bookingService.lookupBooking(bookingCode.toLowerCase());
    expect(ok.appointment?.bookingCode).toBe(bookingCode);
    expect((await bookingService.lookupBooking("BB22222222")).appointment).toBeNull();

    // Khách không còn tự hủy: RPC bị thu hồi quyền ở server, lịch giữ nguyên (muốn hủy phải liên hệ admin)
    const refused = await bookingService.customerCancelAppointment({ bookingCode, reason: "Bận việc" });
    expect(refused.success).toBe(false);
    expect((await bookingService.lookupBooking(bookingCode)).appointment.status).not.toBe("cancelled");

    // Admin hủy theo yêu cầu khách => slot được nhả
    const adminCancel = await rest(`appointments?booking_code=eq.${bookingCode}`, { method: "PATCH", body: { status: "cancelled", cancellation_reason: "Admin hủy theo yêu cầu khách" } });
    expect(adminCancel.status, JSON.stringify(adminCancel.json)).toBeLessThan(300);

    // slot đã nhả: đặt lại đúng giờ đó được
    const rebook = await bookingService.createBooking(base({ startTime: "15:00", idempotencyKey: key() }));
    expect(rebook.success, rebook.message).toBe(true);
  });

  it("KHÔNG xem/hủy được lịch của khách khác (dù biết mã)", async () => {
    const others = await rest(`appointments?select=booking_code,status&customer_id=neq.${myCustomerId}&status=in.(pending,confirmed)&limit=1`);
    if (!others.json?.length) return; // chưa có lịch của người khác trong DB thử nghiệm (admin.it.js tạo sẵn khi chạy trước)
    const code = others.json[0].booking_code;

    expect((await bookingService.lookupBooking(code)).appointment).toBeNull();
    const cancel = await bookingService.customerCancelAppointment({ bookingCode: code, reason: "thử hủy lịch người khác" });
    expect(cancel.success).toBe(false);
    const after = await rest(`appointments?select=status&booking_code=eq.${code}`);
    expect(after.json[0].status).toBe(others.json[0].status);
  });
});

describe("KHÁCH — thanh toán SePay (webhook)", () => {
  it("thiếu tiền -> chờ; đủ cọc -> tự xác nhận; gọi trùng không cộng thêm; chuyển khoản lạ không khớp", async () => {
    const mine = await fetchMyAppointments((await getSupabase().from("user_profiles").select("customer_id").eq("user_id", MY_USER_ID).single()).data.customer_id);
    const target = mine.find((a) => a.status === "pending" && describePayment(a).state === "awaiting");
    expect(target, "cần một lịch đang chờ cọc").toBeTruthy();
    const { bookingCode } = target;
    const accountNumber = store.getSettings().bankAccount;
    const txId = Number(`${Date.now()}`.slice(-9));

    const under = await webhook({ id: txId, transferType: "in", transferAmount: 50000, accountNumber, content: `MBBank ${bookingCode}` });
    expect(under.result).toBe("underpaid");
    let look = (await bookingService.lookupBooking(bookingCode)).appointment;
    expect(look.status).toBe("pending");
    expect(describePayment(look).state).toBe("underpaid");

    const dup = await webhook({ id: txId, transferType: "in", transferAmount: 50000, accountNumber, content: bookingCode });
    expect(dup.result).toBe("duplicate");

    const full = await webhook({ id: txId + 1, transferType: "in", transferAmount: 25000, accountNumber, content: bookingCode.toLowerCase() });
    expect(full.result).toBe("applied");
    look = (await bookingService.lookupBooking(bookingCode)).appointment;
    expect(look.status).toBe("confirmed");
    expect(look.paidAmount).toBe(75000);
    expect(describePayment(look).state).toBe("deposit_paid");

    const stranger = await webhook({ id: txId + 2, transferType: "in", transferAmount: 10000, accountNumber, content: "khong lien quan" });
    expect(stranger.result).toBe("unmatched");
  });
});

describe("KHÁCH — chọn hình thức thanh toán để giữ chỗ (cọc % hoặc trả đủ)", () => {
  const patchSettings = (body) => rest("salon_settings?id=eq.salon_default", { method: "PATCH", body });
  const created = [];
  // Giới hạn 3 lịch chờ cọc mỗi SĐT: hủy các lịch chờ của các test trước để không chạm giới hạn này
  const releaseHolds = () => rest(`appointments?phone=eq.${PHONE}&status=eq.pending`, { method: "PATCH", body: { status: "cancelled", cancellation_reason: "dọn test" } });

  it("mặc định cọc theo %, giữ chỗ theo hold_minutes; paymentOption=full thì cần thanh toán đủ tổng", async () => {
    await releaseHolds();
    expect((await patchSettings({ deposit_percent: 50, hold_minutes: 5 })).status).toBeLessThan(300);
    try {
      const dep = await bookingService.createBooking(base({ startTime: "15:00", paymentOption: "deposit", idempotencyKey: key() }));
      expect(dep.success, dep.message).toBe(true);
      created.push(dep.appointment.bookingCode);
      expect(dep.appointment.depositAmount).toBe(125000); // 50% của 250.000
      const heldMs = new Date(dep.appointment.paymentExpiresAt).getTime() - Date.now();
      expect(heldMs).toBeGreaterThan(4 * 60 * 1000);
      expect(heldMs).toBeLessThanOrEqual(5 * 60 * 1000 + 5000); // giữ chỗ 5 phút

      const full = await bookingService.createBooking(base({ startTime: "16:00", paymentOption: "full", idempotencyKey: key() }));
      expect(full.success, full.message).toBe(true);
      created.push(full.appointment.bookingCode);
      expect(full.appointment.totalPrice).toBe(250000);
      expect(full.appointment.depositAmount).toBe(250000); // trả đủ
      expect(describePayment(full.appointment).state).toBe("awaiting");

      // Trả đủ: chuyển 50% thì CHƯA đủ; chuyển nốt thì xác nhận và đánh dấu đã thanh toán đủ
      const accountNumber = store.getSettings().bankAccount;
      const txId = Number(`${Date.now()}`.slice(-9)) + 50;
      const half = await webhook({ id: txId, transferType: "in", transferAmount: 125000, accountNumber, content: full.appointment.bookingCode });
      expect(half.result).toBe("underpaid");
      let look = (await bookingService.lookupBooking(full.appointment.bookingCode)).appointment;
      expect(look.status).toBe("pending");
      const rest2 = await webhook({ id: txId + 1, transferType: "in", transferAmount: 125000, accountNumber, content: full.appointment.bookingCode });
      expect(rest2.result).toBe("applied");
      look = (await bookingService.lookupBooking(full.appointment.bookingCode)).appointment;
      expect(look.status).toBe("confirmed");
      expect(look.paymentStatus).toBe("paid");
      expect(look.paidAmount).toBe(250000);
    } finally {
      for (const code of created) await adminCancel(code);
      await patchSettings({ deposit_percent: 30, hold_minutes: 15 });
    }
  });

  it("gửi lại cùng khóa chống trùng không đổi lịch cũ sang hình thức khác", async () => {
    await releaseHolds();
    const idem = key();
    const first = await bookingService.createBooking(base({ startTime: "17:00", paymentOption: "deposit", idempotencyKey: idem }));
    expect(first.success, first.message).toBe(true);
    const retry = await bookingService.createBooking(base({ startTime: "17:00", paymentOption: "full", idempotencyKey: idem }));
    expect(retry.success).toBe(true);
    expect(retry.appointment.id).toBe(first.appointment.id);
    expect(retry.appointment.depositAmount).toBe(first.appointment.depositAmount);
    await adminCancel(first.appointment.bookingCode);
  });
});
