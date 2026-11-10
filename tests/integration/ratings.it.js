/**
 * Tích hợp — ĐÁNH GIÁ SAO THEO DỊCH VỤ: chỉ lịch đã hoàn thành của chính mình, thang nửa sao, điểm = tổng sao / số lượt theo dịch vụ,
 * sửa trong 30 ngày rồi khóa, đọc công khai không lộ danh tính, bảng không truy cập trực tiếp, thông báo đúng người.
 * Biến môi trường: IT_URL, IT_KEY (token khách), IT_STAFF_KEY và IT_STAFF2_KEY (token hai tài khoản được cấp quyền thợ),
 * IT_ADMIN_KEY, IT_STAFF_EMAIL, IT_ANON_KEY, IT_SERVICE_KEY. Test tự tạo lịch hẹn thử (đã hoàn thành) và tự dọn.
 */
import { describe, it, expect, beforeAll, afterAll } from "vitest";

const URL_ = process.env.IT_URL;
const CUSTOMER_KEY = process.env.IT_KEY;
const STAFF1_KEY = process.env.IT_STAFF_KEY;
const STAFF2_KEY = process.env.IT_STAFF2_KEY;
const ADMIN_KEY = process.env.IT_ADMIN_KEY;
const ANON_KEY = process.env.IT_ANON_KEY;
const SERVICE_KEY = process.env.IT_SERVICE_KEY;
const uidOf = (token) => JSON.parse(Buffer.from(String(token).split(".")[1], "base64url").toString()).sub;
const CUSTOMER_UID = uidOf(CUSTOMER_KEY);

async function rest(path, { method = "GET", apiKey = SERVICE_KEY, body } = {}) {
  const res = await fetch(`${URL_}/rest/v1/${path}`, {
    method,
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}`, apikey: ANON_KEY, Prefer: "return=representation" },
    body: body ? JSON.stringify(body) : undefined
  });
  return { status: res.status, json: await res.json().catch(() => null) };
}
const rpc = (name, args, apiKey = SERVICE_KEY) => rest(`rpc/${name}`, { method: "POST", apiKey, body: args });
const rate = (apt, service, half, apiKey = CUSTOMER_KEY) => rpc("rate_service", { p_appointment_id: apt, p_service_id: service, p_half_stars: half }, apiKey);
const stats = async (ids) => Object.fromEntries((await rpc("service_rating_stats", { p_service_ids: ids }, ANON_KEY)).json.map((r) => [r.serviceId, r]));
const lastId = async () => (await rest("notifications?select=id&order=id.desc&limit=1")).json[0]?.id ?? 0;
const notesFor = async (apiKey, since) => (await rest(`notifications?select=*&id=gt.${since}&order=id.asc`, { apiKey })).json;

const stamp = Date.now();
const SRV_A = `srv_it_rt_a_${stamp}`; // dịch vụ thử (không cần có trong danh mục: đánh giá không khóa ngoại tới dịch vụ)
const SRV_B = `srv_it_rt_b_${stamp}`;
const created = [];
let customerId;
let staffId;
let counter = 0;

/** Tạo lịch hẹn thử trực tiếp bằng quyền dịch vụ (đã hoàn thành hoặc trạng thái khác) */
async function seedAppointment({ status = "completed", customer = customerId, services = [SRV_A, SRV_B], dayOffset = 0 } = {}) {
  counter += 1;
  const date = new Date(Date.now() + (dayOffset + 400) * 86400000).toISOString().slice(0, 10); // xa hiện tại để không đụng khung giờ test khác
  const id = `apt_it_rt_${stamp}_${counter}`;
  const res = await rest("appointments", {
    method: "POST",
    body: {
      id, booking_code: `ITRT${stamp}${counter}`.slice(0, 20), customer_id: customer, customer_name: "Khách IT", phone: "0911000999",
      service_ids: services, services_snapshot: services.map((s, i) => ({ id: s, name: i === 0 ? "Gội đầu" : "Sơn gel" })),
      staff_id: staffId, appointment_date: date, start_time: `${String(9 + counter).padStart(2, "0")}:00`, end_time: `${String(10 + counter).padStart(2, "0")}:00`,
      total_duration: 60, total_price: 100000, status
    }
  });
  expect(res.status, JSON.stringify(res.json)).toBe(201);
  created.push(id);
  return id;
}

beforeAll(async () => {
  customerId = (await rest(`user_profiles?select=customer_id&user_id=eq.${CUSTOMER_UID}`)).json[0].customer_id;
  expect(customerId).toBeTruthy();
  const staffRows = (await rest("staff?select=id&status=eq.active&is_deleted=eq.false")).json;
  const taken = new Set((await rest("user_profiles?select=staff_id&staff_id=not.is.null")).json.map((r) => r.staff_id));
  staffId = staffRows.map((s) => s.id).find((id) => !taken.has(id));
  expect(staffId, "cần một thợ đang hoạt động chưa gắn tài khoản").toBeTruthy();
  await rpc("admin_set_role", { p_email: process.env.IT_STAFF_EMAIL, p_role: "customer", p_staff_id: null }, ADMIN_KEY);
  const grant = await rpc("admin_set_role", { p_email: process.env.IT_STAFF_EMAIL, p_role: "staff", p_staff_id: staffId }, ADMIN_KEY);
  expect(grant.status, JSON.stringify(grant.json)).toBe(200);
});

afterAll(async () => {
  for (const id of created) await rest(`appointments?id=eq.${id}`, { method: "DELETE" }); // đánh giá bị xóa theo (on delete cascade)
  await rpc("admin_set_role", { p_email: process.env.IT_STAFF_EMAIL, p_role: "customer", p_staff_id: null }, ADMIN_KEY);
});

describe("ĐÁNH GIÁ SAO — quyền truy cập", () => {
  it("anon đọc được điểm trung bình nhưng không đánh giá, không đọc đánh giá của ai; không truy cập bảng trực tiếp", async () => {
    expect((await rpc("service_rating_stats", { p_service_ids: [SRV_A] }, ANON_KEY)).status).toBe(200);
    expect((await rpc("rate_service", { p_appointment_id: "x", p_service_id: SRV_A, p_half_stars: 8 }, ANON_KEY)).status).toBeGreaterThanOrEqual(400);
    expect((await rpc("my_service_ratings", { p_appointment_ids: ["x"] }, ANON_KEY)).status).toBeGreaterThanOrEqual(400);
    for (const key of [ANON_KEY, CUSTOMER_KEY]) {
      const res = await rest("service_ratings?select=*", { apiKey: key });
      expect(res.status === 200 ? res.json : [], "đọc trực tiếp").toEqual([]);
    }
    const write = await rest("service_ratings", { method: "POST", apiKey: CUSTOMER_KEY, body: { appointment_id: "x", service_id: SRV_A, user_id: CUSTOMER_UID, half_stars: 10 } });
    expect(write.status).toBeGreaterThanOrEqual(400);
  });
});

describe("ĐÁNH GIÁ SAO — quy tắc gửi", () => {
  it("chỉ lịch ĐÃ HOÀN THÀNH: lịch đang chờ hoặc đã xác nhận bị từ chối NOT_COMPLETED", async () => {
    const confirmed = await seedAppointment({ status: "confirmed" });
    const res = await rate(confirmed, SRV_A, 8);
    expect(res.status).toBe(400);
    expect(res.json.details).toBe("NOT_COMPLETED");
    expect((await stats([SRV_A]))[SRV_A]).toBeUndefined();
  });

  it("chỉ lịch CỦA CHÍNH MÌNH: người khác, lịch không tồn tại và khách vãng lai (không gắn tài khoản) đều NOT_FOUND", async () => {
    const mine = await seedAppointment();
    expect((await rate(mine, SRV_A, 8, STAFF2_KEY)).json.details).toBe("NOT_FOUND"); // tài khoản khác
    expect((await rate("apt_khong_co", SRV_A, 8)).json.details).toBe("NOT_FOUND");
    const walkIn = await seedAppointment({ customer: null });
    expect((await rate(walkIn, SRV_A, 8)).json.details).toBe("NOT_FOUND");
  });

  it("dịch vụ phải thuộc lịch hẹn; điểm phải từ 1 đến 10 nửa sao", async () => {
    const apt = await seedAppointment({ services: [SRV_A] });
    expect((await rate(apt, SRV_B, 8)).json.details).toBe("SERVICE_NOT_IN_APPOINTMENT");
    for (const bad of [0, 11, -3]) {
      const res = await rate(apt, SRV_A, bad);
      expect(res.status).toBe(400);
      expect(res.json.details).toBe("INVALID_RATING");
    }
    expect((await stats([SRV_A]))[SRV_A]).toBeUndefined();
  });
});

describe("ĐÁNH GIÁ SAO — điểm theo dịch vụ", () => {
  it("điểm = tổng sao / số lượt của dịch vụ: mỗi (lịch, dịch vụ) một lượt, sửa không tăng số lượt, nhiều lịch cộng dồn", async () => {
    const a1 = await seedAppointment({ services: [SRV_A, SRV_B] });
    const a2 = await seedAppointment({ services: [SRV_A] });

    const first = await rate(a1, SRV_A, 7); // 3,5 sao
    expect(first.status, JSON.stringify(first.json)).toBe(200);
    expect(first.json).toMatchObject({ halfStars: 7, count: 1, average: 3.5 });

    const edited = await rate(a1, SRV_A, 9); // sửa thành 4,5 sao: vẫn một lượt
    expect(edited.json).toMatchObject({ count: 1, average: 4.5 });

    const second = await rate(a2, SRV_A, 10); // lượt thứ hai của cùng dịch vụ ở lịch khác: (9 + 10) / 2 / 2 = 4,75 làm tròn 4,8
    expect(second.json).toMatchObject({ count: 2, average: 4.8 });

    await rate(a1, SRV_B, 2); // dịch vụ khác tính riêng: 1 sao
    const pub = await stats([SRV_A, SRV_B, "srv_chua_co"]);
    expect(pub[SRV_A]).toMatchObject({ count: 2, average: 4.8 });
    expect(pub[SRV_B]).toMatchObject({ count: 1, average: 1 });
    expect(pub.srv_chua_co).toBeUndefined();
    // công khai không lộ danh tính
    expect(Object.keys(pub[SRV_A]).sort()).toEqual(["average", "count", "serviceId"]);
  });

  it("đánh giá của mình theo lịch hẹn: đúng dịch vụ, đúng nửa sao, không lẫn người khác", async () => {
    const apt = await seedAppointment({ services: [SRV_A, SRV_B] });
    await rate(apt, SRV_A, 5);
    const mine = (await rpc("my_service_ratings", { p_appointment_ids: [apt] }, CUSTOMER_KEY)).json;
    expect(mine).toHaveLength(1);
    expect(mine[0]).toMatchObject({ appointmentId: apt, serviceId: SRV_A, halfStars: 5, locked: false });
    expect((await rpc("my_service_ratings", { p_appointment_ids: [apt] }, STAFF2_KEY)).json).toEqual([]);
  });

  it("sửa chỉ trong 30 ngày kể từ lần đánh giá đầu: sau đó LOCKED, điểm không đổi, my_service_ratings báo locked", async () => {
    const apt = await seedAppointment({ services: [SRV_A] });
    await rate(apt, SRV_A, 6);
    await rest(`service_ratings?appointment_id=eq.${apt}`, { method: "PATCH", body: { created_at: new Date(Date.now() - 31 * 86400000).toISOString() } });
    const locked = await rate(apt, SRV_A, 10);
    expect(locked.status).toBe(400);
    expect(locked.json.details).toBe("LOCKED");
    const mine = (await rpc("my_service_ratings", { p_appointment_ids: [apt] }, CUSTOMER_KEY)).json;
    expect(mine[0]).toMatchObject({ halfStars: 6, locked: true });
  });
});

describe("ĐÁNH GIÁ SAO — thông báo", () => {
  it("thợ của lịch hẹn nhận 'service_rated' kèm tên dịch vụ và số sao khi có đánh giá MỚI; sửa không báo lại; khách không nhận gì", async () => {
    const apt = await seedAppointment({ services: [SRV_A] });
    const since = await lastId();
    expect((await rate(apt, SRV_A, 7)).status).toBe(200);
    const notes = (await notesFor(STAFF1_KEY, since)).filter((n) => n.kind === "service_rated");
    expect(notes).toHaveLength(1);
    expect(notes[0].body).toBe("Gội đầu: 3,5 sao");
    expect(notes[0].link).toBe("/staff/");
    expect(notes[0].data).toMatchObject({ appointmentId: apt, serviceId: SRV_A, halfStars: 7 });

    await rate(apt, SRV_A, 9); // sửa
    expect((await notesFor(STAFF1_KEY, since)).filter((n) => n.kind === "service_rated")).toHaveLength(1);
    expect(await notesFor(CUSTOMER_KEY, since)).toEqual([]);
  });
});
