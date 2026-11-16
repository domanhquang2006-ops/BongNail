/**
 * Tích hợp — BÁO CÁO DOANH THU (revenue_report): thực thu theo NGÀY THU (giờ salon), tách theo hình thức, lịch cần hoàn tiền không tính
 * vào doanh thu, giá trị hoàn thành theo ngày hẹn, còn phải thu, theo thợ/dịch vụ, chi tiết, quyền truy cập.
 * Biến môi trường: IT_URL, IT_KEY (token khách), IT_ADMIN_KEY, IT_ANON_KEY, IT_SERVICE_KEY. Dữ liệu thử nằm ở năm 2030 để không lẫn dữ liệu thật.
 */
import { describe, it, expect, beforeAll, afterAll } from "vitest";

const URL_ = process.env.IT_URL;
const CUSTOMER_KEY = process.env.IT_KEY;
const ADMIN_KEY = process.env.IT_ADMIN_KEY;
const ANON_KEY = process.env.IT_ANON_KEY;
const SERVICE_KEY = process.env.IT_SERVICE_KEY;

async function rest(path, { method = "GET", apiKey = SERVICE_KEY, body } = {}) {
  const res = await fetch(`${URL_}/rest/v1/${path}`, {
    method,
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}`, apikey: ANON_KEY, Prefer: "return=representation" },
    body: body ? JSON.stringify(body) : undefined
  });
  return { status: res.status, json: await res.json().catch(() => null) };
}
const report = (args, apiKey = ADMIN_KEY) => rest("rpc/revenue_report", { method: "POST", apiKey, body: args });

const stamp = Date.now().toString(36).toUpperCase();
const ids = { a1: `apt_it_rv_${stamp}_1`, a2: `apt_it_rv_${stamp}_2`, a3: `apt_it_rv_${stamp}_3` };
let staffId, staffName, customerId;

async function seedAppointment(id, n, over) {
  const res = await rest("appointments", {
    method: "POST",
    body: {
      id, booking_code: `ITRV${stamp}${n}`.slice(0, 20), customer_id: customerId, customer_name: "Khách Doanh Thu", phone: "0911000555",
      service_ids: [], services_snapshot: [{ id: "x", name: "Dịch vụ A", price: 300000 }], staff_id: staffId,
      start_time: `${String(n + 7).padStart(2, "0")}:00`, end_time: `${String(n + 8).padStart(2, "0")}:00`, total_duration: 60, ...over
    }
  });
  expect(res.status, JSON.stringify(res.json)).toBe(201);
}
const pay = async (appointmentId, amount, method, paidAt) => {
  const res = await rest("payments", { method: "POST", body: { appointment_id: appointmentId, amount, method, paid_at: paidAt } });
  expect(res.status, JSON.stringify(res.json)).toBe(201);
};

beforeAll(async () => {
  const staff = (await rest("staff?select=id,full_name&status=eq.active&is_deleted=eq.false&limit=1")).json[0];
  staffId = staff.id;
  staffName = staff.full_name;
  customerId = (await rest("customers?select=id&is_deleted=eq.false&limit=1")).json[0].id;

  // A1: hoàn thành 10/05/2030, thu 100k chuyển khoản lúc 10:00 ngày 10 và 200k tiền mặt lúc 01:00 sáng ngày 11 (giờ salon)
  await seedAppointment(ids.a1, 1, { appointment_date: "2030-05-10", total_price: 300000, paid_amount: 300000, status: "completed", payment_status: "paid" });
  await pay(ids.a1, 100000, "sepay_transfer", "2030-05-10T03:00:00Z");
  await pay(ids.a1, 200000, "cash", "2030-05-10T18:00:00Z");
  // A2: đã hủy nhưng đã nhận 50k => cần hoàn tiền, không tính vào doanh thu
  await seedAppointment(ids.a2, 2, { appointment_date: "2030-05-10", total_price: 150000, paid_amount: 50000, status: "cancelled", refund_status: "required", payment_status: "partially_paid" });
  await pay(ids.a2, 50000, "manual", "2030-05-10T04:00:00Z");
  // A3: đã xác nhận 11/05/2030, chưa thu đồng nào
  await seedAppointment(ids.a3, 3, { appointment_date: "2030-05-11", total_price: 200000, paid_amount: 0, status: "confirmed", payment_status: "unpaid" });
});

afterAll(async () => {
  for (const id of Object.values(ids)) {
    await rest(`payments?appointment_id=eq.${id}`, { method: "DELETE" });
    await rest(`appointments?id=eq.${id}`, { method: "DELETE" });
  }
});

describe("BÁO CÁO DOANH THU — số liệu", () => {
  it("theo ngày: thu tiền tính theo NGÀY THU giờ salon (01:00 sáng ngày 11 thuộc ngày 11), lịch cần hoàn tách riêng", async () => {
    const res = await report({ p_from: "2030-05-10", p_to: "2030-05-11", p_group: "day" });
    expect(res.status, JSON.stringify(res.json)).toBe(200);
    const byDay = Object.fromEntries(res.json.rows.map((r) => [r.period, r]));
    expect(byDay["2030-05-10"]).toMatchObject({ collected: 100000, sepay: 100000, cash: 0, manual: 0, refundDue: 50000, completedValue: 300000, completedCount: 1 });
    expect(byDay["2030-05-11"]).toMatchObject({ collected: 200000, sepay: 0, cash: 200000, refundDue: 0, completedValue: 0, bookings: 1 });
    expect(res.json.rows.map((r) => r.period)).toEqual(["2030-05-10", "2030-05-11"]);
  });

  it("tổng: thực thu, theo hình thức, cần hoàn, giá trị hoàn thành, còn phải thu, số lịch", async () => {
    const { json } = await report({ p_from: "2030-05-10", p_to: "2030-05-11", p_group: "day" });
    expect(json.summary).toMatchObject({
      collected: 300000, sepay: 100000, cash: 200000, manual: 0, refundDue: 50000, paymentCount: 2,
      completedValue: 300000, completedCount: 1, bookings: 2, cancelled: 1, outstanding: 200000
    });
    expect(json.truncated).toBe(false);
  });

  it("nhóm theo tháng và theo năm gộp đúng; khoảng một ngày chỉ lấy khoản thu của ngày đó", async () => {
    const month = (await report({ p_from: "2030-05-01", p_to: "2030-05-31", p_group: "month" })).json;
    expect(month.rows).toHaveLength(1);
    expect(month.rows[0]).toMatchObject({ period: "2030-05", collected: 300000, refundDue: 50000, completedValue: 300000 });
    const year = (await report({ p_from: "2030-01-01", p_to: "2030-12-31", p_group: "year" })).json;
    expect(year.rows).toHaveLength(1);
    expect(year.rows[0]).toMatchObject({ period: "2030", collected: 300000 });
    const oneDay = (await report({ p_from: "2030-05-11", p_to: "2030-05-11", p_group: "day" })).json;
    expect(oneDay.summary).toMatchObject({ collected: 200000, completedValue: 0, bookings: 1, outstanding: 200000 });
  });

  it("toàn thời gian (không giới hạn đầu cuối) gồm cả dữ liệu thử; khoảng không có dữ liệu trả rỗng", async () => {
    const all = (await report({ p_from: null, p_to: null, p_group: "year" })).json;
    expect(all.summary.collected).toBeGreaterThanOrEqual(300000);
    expect(all.rows.some((r) => r.period === "2030")).toBe(true);
    const none = (await report({ p_from: "2031-01-01", p_to: "2031-01-31", p_group: "day" })).json;
    expect(none.rows).toEqual([]);
    expect(none.summary).toMatchObject({ collected: 0, completedValue: 0, bookings: 0, outstanding: 0 });
  });

  it("theo thợ và theo dịch vụ hoàn thành", async () => {
    const { json } = await report({ p_from: "2030-05-10", p_to: "2030-05-11", p_group: "day" });
    const staff = json.byStaff.find((s) => s.staffId === staffId);
    expect(staff).toMatchObject({ staffName, collected: 300000, completedValue: 300000, completedCount: 1, bookings: 2 });
    expect(json.byService).toEqual([{ name: "Dịch vụ A", count: 1, value: 300000 }]);
  });

  it("chi tiết từng khoản thu: mới nhất trước, đủ trường để xuất Excel, gồm cả khoản của lịch cần hoàn (đánh dấu)", async () => {
    const { json } = await report({ p_from: "2030-05-10", p_to: "2030-05-11", p_group: "day" });
    expect(json.details).toHaveLength(3);
    expect(json.details.map((d) => d.amount)).toEqual([200000, 50000, 100000]);
    expect(json.details[0]).toMatchObject({
      paidDay: "2030-05-11", method: "cash", status: "completed", totalPrice: 300000, services: "Dịch vụ A", staffName, customerName: "Khách Doanh Thu", refundStatus: "none"
    });
    expect(json.details[0].bookingCode).toMatch(/^ITRV/);
    expect(json.details[1]).toMatchObject({ method: "manual", refundStatus: "required" });
  });
});

describe("BÁO CÁO DOANH THU — quyền và đầu vào", () => {
  it("khách và anon không gọi được; nhóm hoặc khoảng không hợp lệ bị từ chối", async () => {
    expect((await report({ p_from: null, p_to: null, p_group: "day" }, CUSTOMER_KEY)).status).toBeGreaterThanOrEqual(400);
    expect((await report({ p_from: null, p_to: null, p_group: "day" }, ANON_KEY)).status).toBeGreaterThanOrEqual(400);
    expect((await report({ p_from: null, p_to: null, p_group: "week" })).json.details).toBe("INVALID_GROUP");
    expect((await report({ p_from: "2030-06-01", p_to: "2030-05-01", p_group: "day" })).json.details).toBe("INVALID_RANGE");
  });
});
