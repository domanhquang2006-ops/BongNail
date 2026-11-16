/**
 * Tích hợp — VOUCHER: tạo (admin), tặng, ví của khách, áp khi đặt lịch (giảm giá + cọc trên giá đã giảm),
 * các lỗi (hết hạn, đơn tối thiểu...), trả phiếu khi hủy, chào mừng tự động.
 * Biến môi trường: IT_URL, IT_KEY (token khách), IT_ADMIN_KEY (token admin), IT_ANON_KEY, IT_SERVICE_KEY.
 * Chạy sau admin.it.js. Mỗi test tự dọn lịch của tài khoản khách thử; voucher thử dùng mã ngẫu nhiên.
 */
import { describe, it, expect, beforeAll, afterEach, afterAll } from "vitest";
import { getSalonNow, dayOfWeekOf } from "../../src/utils/helpers.js";

const URL_ = process.env.IT_URL;
const CUSTOMER_KEY = process.env.IT_KEY;
const ADMIN_KEY = process.env.IT_ADMIN_KEY;
const ANON_KEY = process.env.IT_ANON_KEY;
const SERVICE_KEY = process.env.IT_SERVICE_KEY;
const MY_USER_ID = JSON.parse(Buffer.from(String(CUSTOMER_KEY).split(".")[1], "base64url").toString()).sub;
const PHONE = "0911222333";

async function rest(path, { method = "GET", apiKey = ADMIN_KEY, body } = {}) {
  const res = await fetch(`${URL_}/rest/v1/${path}`, {
    method,
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}`, apikey: apiKey, Prefer: "return=representation" },
    body: body ? JSON.stringify(body) : undefined
  });
  return { status: res.status, json: await res.json().catch(() => null) };
}
const rpc = (name, args, apiKey = ADMIN_KEY) => rest(`rpc/${name}`, { method: "POST", apiKey, body: args });

function addDays(dateStr, days) {
  const [y, m, d] = dateStr.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}
function nextDate(dow, minDaysAhead = 3) {
  const today = getSalonNow().date;
  for (let i = minDaysAhead; i < minDaysAhead + 21; i++) {
    if (dayOfWeekOf(addDays(today, i)) === dow) return addDays(today, i);
  }
  throw new Error("không tìm được ngày");
}

const DATE = nextDate(5); // thứ Sáu
const TIMES = ["09:00", "09:30", "10:00", "10:30", "11:00", "13:30", "14:00", "14:30", "15:00", "15:30", "16:00", "16:30"];
const SUB = 250000; // srv_001
const unique = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`.toUpperCase();
let seq = 0;
const key = () => `it-vch-${unique()}-${seq++}`;

let customerId;
const createdVoucherIds = [];

/** Admin tạo voucher thử với mã ngẫu nhiên */
async function makeVoucher(over = {}) {
  const code = `T${unique()}`.slice(0, 20);
  const row = { id: `vch_it_${unique()}`, code, name: `IT ${code}`, discount_type: "percent", discount_value: 10, min_order: 0, status: "active", ...over };
  const res = await rest("vouchers", { method: "POST", body: row });
  expect(res.status, JSON.stringify(res.json)).toBe(201);
  createdVoucherIds.push(row.id);
  return res.json[0];
}
const grant = (voucherId) => rpc("admin_grant_voucher", { p_voucher_id: voucherId, p_customer_id: customerId });
const wallet = async () => (await rpc("get_my_vouchers", {}, CUSTOMER_KEY)).json;

/** Đặt lịch như khách; thử lần lượt các giờ nếu trùng. Lỗi voucher trả về ngay (kèm idempotency key đã dùng). */
async function book({ voucherCode, serviceIds = ["srv_001"], idem = key(), apiKey = CUSTOMER_KEY, extra = {} } = {}) {
  for (const startTime of TIMES) {
    const res = await rpc(
      "create_booking",
      { p: { serviceIds, staffId: "any", date: DATE, startTime, customerName: "Khách IT", phone: PHONE, idempotencyKey: idem, ...(voucherCode ? { voucherCode } : {}), ...extra } },
      apiKey
    );
    const slotProblem = res.status !== 200 && ["SLOT_TAKEN", "STAFF_UNAVAILABLE", "NO_STAFF", "TOO_MANY_HOLDS"].includes(res.json?.details);
    if (!slotProblem) return { ...res, idem };
  }
  throw new Error("không đặt được lịch thử (hết khung giờ trống)");
}

async function cleanup() {
  await rest(`appointments?customer_id=eq.${customerId}&status=in.(pending,confirmed)`, { method: "PATCH", body: { status: "cancelled", cancellation_reason: "dọn test" } });
}

beforeAll(async () => {
  // bảo đảm tài khoản khách đã có hồ sơ khách hàng
  const linked = await rpc("update_my_profile", { p_full_name: "Khách IT", p_phone: PHONE }, CUSTOMER_KEY);
  expect(linked.status, JSON.stringify(linked.json)).toBe(200);
  const prof = await rest(`user_profiles?select=customer_id&user_id=eq.${MY_USER_ID}`);
  customerId = prof.json[0].customer_id;
  expect(customerId).toBeTruthy();
  await cleanup();
});

afterEach(cleanup);

afterAll(async () => {
  await cleanup();
  // tắt voucher thử còn hoạt động (đặc biệt voucher tự tặng) để không ảnh hưởng người khác
  for (const id of createdVoucherIds) await rest(`vouchers?id=eq.${id}`, { method: "PATCH", body: { status: "inactive", auto_grant: false } });
});

describe("VOUCHER — quyền truy cập", () => {
  it("khách không đọc/ghi bảng voucher; anon không xem ví; chỉ admin tặng voucher", async () => {
    const v = await makeVoucher();
    const read = await rest("vouchers?select=*", { apiKey: CUSTOMER_KEY });
    expect(read.status === 200 ? read.json : []).toEqual([]);
    const insert = await rest("vouchers", { method: "POST", apiKey: CUSTOMER_KEY, body: { id: "vch_hack", code: "HACK10", name: "x", discount_type: "fixed", discount_value: 999999 } });
    expect(insert.status).toBeGreaterThanOrEqual(400);
    const cvRead = await rest("customer_vouchers?select=*", { apiKey: CUSTOMER_KEY });
    expect(cvRead.status === 200 ? cvRead.json : []).toEqual([]);

    const selfGrant = await rpc("admin_grant_voucher", { p_voucher_id: v.id, p_customer_id: customerId }, CUSTOMER_KEY);
    expect(selfGrant.status).toBeGreaterThanOrEqual(400);
    if (ANON_KEY) {
      const anon = await rpc("get_my_vouchers", {}, ANON_KEY);
      expect(anon.status).toBeGreaterThanOrEqual(400);
    }
  });

  it("DB từ chối cấu hình vô lý (giảm > 100%, hạn ngược, mã sai định dạng)", async () => {
    const bad = (over) => rest("vouchers", { method: "POST", body: { id: `vch_bad_${unique()}`, code: `B${unique()}`.slice(0, 20), name: "x", discount_type: "percent", discount_value: 10, ...over } });
    expect((await bad({ discount_value: 150 })).status).toBeGreaterThanOrEqual(400);
    expect((await bad({ valid_from: "2030-02-01", valid_to: "2030-01-01" })).status).toBeGreaterThanOrEqual(400);
    expect((await bad({ code: "a b" })).status).toBeGreaterThanOrEqual(400);
    expect((await bad({ discount_type: "fixed", max_discount: 1000 })).status).toBeGreaterThanOrEqual(400);
  });

  it("mã voucher được chuẩn hóa chữ hoa và không trùng", async () => {
    const code = `L${unique()}`.slice(0, 20);
    const first = await makeVoucher({ code: code.toLowerCase() });
    expect(first.code).toBe(code);
    const dup = await rest("vouchers", { method: "POST", body: { id: `vch_dup_${unique()}`, code, name: "dup", discount_type: "fixed", discount_value: 1000 } });
    expect(dup.status).toBeGreaterThanOrEqual(400);
  });
});

describe("VOUCHER — ví và tặng", () => {
  it("tặng một lần/khách, ví hiển thị đúng; tặng lại không nhân đôi", async () => {
    const v = await makeVoucher({ discount_value: 15, max_discount: 30000, min_order: 100000 });
    expect((await wallet()).some((w) => w.code === v.code)).toBe(false);

    expect((await grant(v.id)).json).toBe(1);
    expect((await grant(v.id)).json).toBe(0);
    const item = (await wallet()).find((w) => w.code === v.code);
    expect(item).toMatchObject({ discountType: "percent", discountValue: 15, maxDiscount: 30000, minOrder: 100000, state: "usable" });
  });

  it("tặng cho tất cả khách đang hoạt động (chạy lại không tặng thêm)", async () => {
    const v = await makeVoucher({ discount_type: "fixed", discount_value: 20000 });
    const total = (await rest("customers?select=id&status=eq.active&is_deleted=eq.false")).json.length;
    const first = await rpc("admin_grant_voucher_all", { p_voucher_id: v.id });
    expect(first.json).toBe(total);
    expect((await rpc("admin_grant_voucher_all", { p_voucher_id: v.id })).json).toBe(0);
    expect((await wallet()).some((w) => w.code === v.code)).toBe(true);
  });

  it("tặng cho khách không tồn tại / voucher không tồn tại bị từ chối", async () => {
    const v = await makeVoucher();
    expect((await rpc("admin_grant_voucher", { p_voucher_id: v.id, p_customer_id: "cus_khong_co" })).json.details).toBe("CUSTOMER_NOT_FOUND");
    expect((await rpc("admin_grant_voucher", { p_voucher_id: "vch_khong_co", p_customer_id: customerId })).json.details).toBe("VOUCHER_NOT_FOUND");
  });

  it("voucher đã tặng không xóa được (phải tắt), chưa tặng thì xóa được", async () => {
    const used = await makeVoucher();
    await grant(used.id);
    const del = await rest(`vouchers?id=eq.${used.id}`, { method: "DELETE" });
    expect(del.status).toBeGreaterThanOrEqual(400);
    const free = await makeVoucher();
    expect((await rest(`vouchers?id=eq.${free.id}`, { method: "DELETE" })).status).toBe(200);
  });
});

describe("VOUCHER — áp khi đặt lịch", () => {
  it("giảm % có trần: server tính giá và cọc trên giá đã giảm; phiếu chuyển sang 'đã dùng'", async () => {
    const v = await makeVoucher({ discount_value: 10, max_discount: 20000, min_order: 100000 });
    await grant(v.id);
    const res = await book({ voucherCode: v.code });
    expect(res.status, JSON.stringify(res.json)).toBe(200);
    // 10% của 250.000 = 25.000 nhưng trần 20.000
    expect(res.json).toMatchObject({ subtotal: SUB, discountAmount: 20000, totalPrice: 230000, voucherCode: v.code, depositAmount: 69000 });
    expect(res.json.paymentExpiresAt).toBeTruthy();

    expect((await wallet()).find((w) => w.code === v.code).state).toBe("used");
    expect((await rest(`vouchers?select=used_count&id=eq.${v.id}`)).json[0].used_count).toBe(1);
  });

  it("giảm cố định, giảm % không trần, và giảm vượt giá trị đơn bị chặn bằng giá trị đơn", async () => {
    const fixed = await makeVoucher({ discount_type: "fixed", discount_value: 30000 });
    const pct = await makeVoucher({ discount_value: 50 });
    const huge = await makeVoucher({ discount_type: "fixed", discount_value: 999999 });
    for (const x of [fixed, pct, huge]) await grant(x.id);

    const a = await book({ voucherCode: fixed.code });
    expect(a.json).toMatchObject({ discountAmount: 30000, totalPrice: 220000 });
    const b = await book({ voucherCode: pct.code });
    expect(b.json).toMatchObject({ discountAmount: 125000, totalPrice: 125000, depositAmount: 38000 });
    await cleanup();

    // giảm hết giá trị đơn: không cần cọc, không hạn giữ chỗ
    const c = await book({ voucherCode: huge.code });
    expect(c.json).toMatchObject({ discountAmount: SUB, totalPrice: 0, depositAmount: 0, paymentExpiresAt: null });
  });

  it("mỗi phiếu dùng một lần; mã không có trong ví bị từ chối và lịch không được tạo", async () => {
    const v = await makeVoucher();
    await grant(v.id);
    expect((await book({ voucherCode: v.code })).status).toBe(200);

    const again = await book({ voucherCode: v.code });
    expect(again.json.details).toBe("VOUCHER_NOT_FOUND");
    expect((await rest(`appointments?select=id&idempotency_key=eq.${again.idem}`)).json).toEqual([]);

    const stranger = await makeVoucher(); // chưa tặng cho khách này
    expect((await book({ voucherCode: stranger.code })).json.details).toBe("VOUCHER_NOT_FOUND");
  });

  it.each([
    ["đơn dưới mức tối thiểu", { min_order: 300000 }, "VOUCHER_MIN_ORDER"],
    ["hết hạn", { valid_to: addDays(getSalonNow().date, -1) }, "VOUCHER_EXPIRED"],
    ["chưa đến ngày áp dụng", { valid_from: addDays(getSalonNow().date, 5) }, "VOUCHER_NOT_STARTED"],
    ["đang tạm ngưng", { status: "inactive" }, "VOUCHER_INACTIVE"]
  ])("voucher %s bị từ chối và cả lịch được hoàn tác", async (_label, over, detail) => {
    const v = await makeVoucher(over);
    await grant(v.id);
    const res = await book({ voucherCode: v.code });
    expect(res.json.details).toBe(detail);
    expect((await rest(`appointments?select=id&idempotency_key=eq.${res.idem}`)).json).toEqual([]);
    expect((await wallet()).find((w) => w.code === v.code).state).not.toBe("used");
  });

  it("hết lượt dùng chung của chiến dịch", async () => {
    const v = await makeVoucher({ usage_limit: 1 });
    await grant(v.id);
    await rest(`vouchers?id=eq.${v.id}`, { method: "PATCH", body: { used_count: 1 } }); // đã có người khác dùng hết lượt
    const res = await book({ voucherCode: v.code });
    expect(res.json.details).toBe("VOUCHER_EXHAUSTED");
    expect((await wallet()).find((w) => w.code === v.code).state).toBe("exhausted");
  });

  it("gửi lại cùng idempotencyKey (rớt mạng) trả về đúng lịch cũ và KHÔNG tiêu thêm phiếu", async () => {
    const v = await makeVoucher({ usage_limit: 5 });
    await grant(v.id);
    const first = await book({ voucherCode: v.code });
    expect(first.status).toBe(200);
    const retry = await rpc("create_booking", { p: { serviceIds: ["srv_001"], staffId: "any", date: DATE, startTime: first.json.startTime, customerName: "Khách IT", phone: PHONE, idempotencyKey: first.idem, voucherCode: v.code } }, CUSTOMER_KEY);
    expect(retry.status).toBe(200);
    expect(retry.json.id).toBe(first.json.id);
    expect(retry.json.discountAmount).toBe(first.json.discountAmount);
    expect((await rest(`vouchers?select=used_count&id=eq.${v.id}`)).json[0].used_count).toBe(1);
  });

  it("client không tự đặt giá giảm: trường discount/total gửi lên bị bỏ qua", async () => {
    const res = await book({ extra: { discountAmount: 999999, totalPrice: 1, subtotal: 1 } });
    expect(res.status).toBe(200);
    expect(res.json).toMatchObject({ totalPrice: SUB, discountAmount: 0, voucherCode: null });
  });

  it("admin đặt tại quầy: voucherCode bị bỏ qua (không giảm, không tiêu phiếu)", async () => {
    const v = await makeVoucher();
    await grant(v.id);
    const res = await book({ apiKey: ADMIN_KEY, voucherCode: v.code, extra: { skipDeposit: true, customerName: "Khách quầy", phone: "0944555666" } });
    expect(res.status, JSON.stringify(res.json)).toBe(200);
    expect(res.json).toMatchObject({ discountAmount: 0, totalPrice: SUB, depositAmount: 0 });
    expect((await wallet()).find((w) => w.code === v.code).state).toBe("usable");
    await rest(`appointments?id=eq.${res.json.id}`, { method: "PATCH", body: { status: "cancelled" } });
  });
});

describe("VOUCHER — trả phiếu khi hủy", () => {
  it("admin hủy lịch chưa trả tiền => phiếu về ví, lượt dùng giảm lại (khách không còn tự hủy)", async () => {
    const v = await makeVoucher({ usage_limit: 3 });
    await grant(v.id);
    const booked = await book({ voucherCode: v.code });
    expect(booked.status).toBe(200);
    expect((await wallet()).find((w) => w.code === v.code).state).toBe("used");

    expect((await rpc("cancel_my_booking", { p_code: booked.json.bookingCode, p_reason: "đổi kế hoạch" }, CUSTOMER_KEY)).status).toBeGreaterThanOrEqual(400);
    const cancel = await rest(`appointments?id=eq.${booked.json.id}`, { method: "PATCH", body: { status: "cancelled", cancellation_reason: "Admin hủy theo yêu cầu khách" } });
    expect(cancel.status, JSON.stringify(cancel.json)).toBeLessThan(300);
    expect((await wallet()).find((w) => w.code === v.code).state).toBe("usable");
    expect((await rest(`vouchers?select=used_count&id=eq.${v.id}`)).json[0].used_count).toBe(0);

    // dùng lại được cho lịch mới
    expect((await book({ voucherCode: v.code })).status).toBe(200);
  });

  it("hết hạn giữ chỗ chưa trả tiền => phiếu về ví", async () => {
    const v = await makeVoucher();
    await grant(v.id);
    const booked = await book({ voucherCode: v.code });
    await rest(`appointments?id=eq.${booked.json.id}`, { method: "PATCH", apiKey: SERVICE_KEY, body: { payment_expires_at: new Date(Date.now() - 60000).toISOString() } });
    await rpc("expire_unpaid_bookings", {}, ADMIN_KEY);
    expect((await rest(`appointments?select=status&id=eq.${booked.json.id}`)).json[0].status).toBe("cancelled");
    expect((await wallet()).find((w) => w.code === v.code).state).toBe("usable");
  });

  it("đã nhận tiền cọc rồi hủy => phiếu KHÔNG được trả (tiền cần hoàn thủ công)", async () => {
    const v = await makeVoucher();
    await grant(v.id);
    const booked = await book({ voucherCode: v.code });
    const settings = (await rest("salon_settings?select=bank_account&id=eq.salon_default")).json[0];
    const paid = await rpc("process_sepay_payment", { p: { id: Number(`${Date.now()}`.slice(-9)), transferType: "in", transferAmount: booked.json.depositAmount, accountNumber: settings.bank_account, content: booked.json.bookingCode } }, SERVICE_KEY);
    expect(["applied", "overpaid"]).toContain(paid.json.result);

    await rest(`appointments?id=eq.${booked.json.id}`, { method: "PATCH", body: { status: "cancelled" } });
    expect((await wallet()).find((w) => w.code === v.code).state).toBe("used");
  });
});

describe("VOUCHER — chào mừng tự động", () => {
  it("tài khoản mới có hồ sơ khách hàng lần đầu nhận voucher tự tặng đang hoạt động (không nhận voucher tạm ngưng)", async () => {
    if (!ANON_KEY) return;
    const welcome = await makeVoucher({ auto_grant: true, status: "active", discount_value: 10 });
    const paused = await makeVoucher({ auto_grant: true, status: "inactive" });

    const email = `it-new-${unique().toLowerCase()}@test.local`;
    const signup = await fetch(`${URL_}/auth/v1/signup`, {
      method: "POST",
      headers: { apikey: ANON_KEY, "Content-Type": "application/json" },
      body: JSON.stringify({ email, password: "it-pass-12345", data: { full_name: "Khách Mới IT" } })
    });
    const session = await signup.json();
    expect(session.access_token, JSON.stringify(session)).toBeTruthy();
    const phone = `09${String(Date.now()).slice(-8)}`;

    // chưa có hồ sơ khách hàng thì chưa có ví
    expect((await rpc("get_my_vouchers", {}, session.access_token)).json).toEqual([]);
    const linked = await rpc("update_my_profile", { p_full_name: "Khách Mới IT", p_phone: phone }, session.access_token);
    expect(linked.status, JSON.stringify(linked.json)).toBe(200);

    const items = (await rpc("get_my_vouchers", {}, session.access_token)).json;
    expect(items.some((w) => w.code === welcome.code && w.state === "usable")).toBe(true);
    expect(items.some((w) => w.code === paused.code)).toBe(false);

    // sửa hồ sơ lần nữa không tặng thêm
    await rpc("update_my_profile", { p_full_name: "Khách Mới IT 2", p_phone: phone }, session.access_token);
    expect((await rpc("get_my_vouchers", {}, session.access_token)).json.filter((w) => w.code === welcome.code)).toHaveLength(1);
  });
});

describe("VOUCHER — khách tự nhập mã (claim_voucher)", () => {
  const claim = (code, apiKey = CUSTOMER_KEY) => rpc("claim_voucher", { p_code: code }, apiKey);

  it("nhập đúng mã (không phân biệt hoa thường, dư khoảng trắng) thì phiếu vào ví; nhập lại không nhân đôi", async () => {
    const v = await makeVoucher({ discount_value: 12 });
    const first = await claim(`  ${v.code.toLowerCase()} `);
    expect(first.status, JSON.stringify(first.json)).toBe(200);
    expect(first.json).toMatchObject({ ok: true, code: v.code, alreadyHad: false });
    const again = await claim(v.code);
    expect(again.json.alreadyHad).toBe(true);
    expect((await wallet()).filter((w) => w.code === v.code)).toHaveLength(1);
  });

  it("mã không có, tạm ngưng, hết hạn, chưa đến ngày, hết lượt đều trả CÙNG một lỗi (không lộ mã nào tồn tại)", async () => {
    const today = getSalonNow().date;
    const inactive = await makeVoucher({ status: "inactive" });
    const expired = await makeVoucher({ valid_from: addDays(today, -30), valid_to: addDays(today, -1) });
    const future = await makeVoucher({ valid_from: addDays(today, 10) });
    const used = await makeVoucher({ usage_limit: 1, used_count: 1 });
    const messages = new Set();
    for (const code of ["KHONGTONTAI9", inactive.code, expired.code, future.code, used.code]) {
      const res = await claim(code);
      expect(res.status, JSON.stringify(res.json)).toBe(200);
      expect(res.json).toMatchObject({ ok: false, error: "VOUCHER_INVALID" });
      messages.add(res.json.message);
      expect((await wallet()).some((w) => w.code === code)).toBe(false);
    }
    expect(messages.size).toBe(1);
  });

  it("anon không gọi được; admin (không phải khách) bị từ chối", async () => {
    const v = await makeVoucher();
    if (ANON_KEY) expect((await claim(v.code, ANON_KEY)).status).toBeGreaterThanOrEqual(400);
    const asAdmin = await claim(v.code, ADMIN_KEY);
    expect(asAdmin.status).toBeGreaterThanOrEqual(400);
  });

  it("chống dò mã: nhập sai quá 8 lần trong 10 phút thì bị RATE_LIMITED (kể cả khi sau đó nhập mã đúng)", async () => {
    const email = `it-claim-${unique().toLowerCase()}@test.local`;
    const signup = await fetch(`${URL_}/auth/v1/signup`, {
      method: "POST",
      headers: { apikey: ANON_KEY, "Content-Type": "application/json" },
      body: JSON.stringify({ email, password: "it-pass-12345", data: { full_name: "Khách Dò Mã" } })
    });
    const session = await signup.json();
    expect(session.access_token, JSON.stringify(session)).toBeTruthy();
    const linked = await rpc("update_my_profile", { p_full_name: "Khách Dò Mã", p_phone: `09${String(Date.now()).slice(-8)}` }, session.access_token);
    expect(linked.status, JSON.stringify(linked.json)).toBe(200);

    for (let i = 0; i < 8; i++) {
      expect((await claim(`SAI${i}XYZ`, session.access_token)).json.error).toBe("VOUCHER_INVALID");
    }
    const good = await makeVoucher();
    const blocked = await claim(good.code, session.access_token);
    expect(blocked.status).toBeGreaterThanOrEqual(400);
    expect(blocked.json.details).toBe("RATE_LIMITED");
  });
});

