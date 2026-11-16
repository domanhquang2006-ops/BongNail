/**
 * Tích hợp — BÀI ĐĂNG CỦA KHÁCH: chỉ đăng cho dịch vụ trong lịch ĐÃ HOÀN THÀNH của chính mình, bắt buộc có ảnh và số sao,
 * mỗi (lịch hẹn, dịch vụ) một bài, công khai không lộ mã người dùng/mã lịch hẹn, ảnh chỉ ghi vào thư mục của mình.
 * Biến môi trường: IT_URL, IT_KEY (token khách), IT_STAFF_KEY (token tài khoản khách thứ hai), IT_ADMIN_KEY, IT_ANON_KEY, IT_SERVICE_KEY.
 */
import { describe, it, expect, beforeAll, afterAll } from "vitest";

const URL_ = process.env.IT_URL;
const CUSTOMER_KEY = process.env.IT_KEY;
const OTHER_KEY = process.env.IT_STAFF_KEY;
const ADMIN_KEY = process.env.IT_ADMIN_KEY;
const ANON_KEY = process.env.IT_ANON_KEY;
const SERVICE_KEY = process.env.IT_SERVICE_KEY;
const uidOf = (token) => JSON.parse(Buffer.from(String(token).split(".")[1], "base64url").toString()).sub;
const CUSTOMER_UID = uidOf(CUSTOMER_KEY);
const OTHER_UID = uidOf(OTHER_KEY);
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==", "base64");

async function rest(path, { method = "GET", apiKey = SERVICE_KEY, body } = {}) {
  const res = await fetch(`${URL_}/rest/v1/${path}`, {
    method,
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}`, apikey: ANON_KEY, Prefer: "return=representation" },
    body: body ? JSON.stringify(body) : undefined
  });
  return { status: res.status, json: await res.json().catch(() => null) };
}
const rpc = (name, args, apiKey = CUSTOMER_KEY) => rest(`rpc/${name}`, { method: "POST", apiKey, body: args });
async function upload(path, apiKey = CUSTOMER_KEY) {
  const res = await fetch(`${URL_}/storage/v1/object/media/${path}`, {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}`, apikey: ANON_KEY, "Content-Type": "image/png", "x-upsert": "true" },
    body: PNG
  });
  return res.status;
}

let customerId, otherCustomerId, staffId, svcA, svcB;
const stamp = Date.now().toString(36).toUpperCase();
let counter = 0;
const created = [];
const postPath = (uid = CUSTOMER_UID) => `customers/${uid}/posts/it-${stamp}-${++counter}.png`;

async function seedAppointment({ status = "completed", customer = customerId, services = [svcA, svcB] } = {}) {
  counter += 1;
  const date = new Date(Date.now() + (500 + counter) * 86400000).toISOString().slice(0, 10);
  const id = `apt_it_cp_${stamp}_${counter}`;
  const res = await rest("appointments", {
    method: "POST",
    body: {
      id, booking_code: `ITCP${stamp}${counter}`.slice(0, 20), customer_id: customer, customer_name: "Khách IT", phone: "0911000998",
      service_ids: services, services_snapshot: services.map((s) => ({ id: s })), staff_id: staffId, appointment_date: date,
      start_time: `${String(9 + (counter % 8)).padStart(2, "0")}:00`, end_time: `${String(10 + (counter % 8)).padStart(2, "0")}:00`,
      total_duration: 60, total_price: 100000, status
    }
  });
  expect(res.status, JSON.stringify(res.json)).toBe(201);
  created.push(id);
  return id;
}
const post = (over, apiKey = CUSTOMER_KEY) =>
  rpc("customer_create_post", { p_appointment_id: null, p_service_id: svcA, p_image_path: postPath(), p_caption: "Làm xong rất ưng", p_half_stars: 9, ...over }, apiKey);

beforeAll(async () => {
  customerId = (await rest(`user_profiles?select=customer_id&user_id=eq.${CUSTOMER_UID}`)).json[0].customer_id;
  expect(customerId).toBeTruthy();
  // tài khoản thứ hai cũng cần hồ sơ khách hàng để thử "lịch của người khác"
  await rpc("update_my_profile", { p_full_name: "Khách Hai", p_phone: "0911000777" }, OTHER_KEY);
  otherCustomerId = (await rest(`user_profiles?select=customer_id&user_id=eq.${OTHER_UID}`)).json[0]?.customer_id;
  expect(otherCustomerId).toBeTruthy();
  const staffRows = (await rest("staff?select=id&status=eq.active&is_deleted=eq.false&limit=1")).json;
  staffId = staffRows[0].id;
  const svcs = (await rest("services?select=id&is_deleted=eq.false&limit=2")).json;
  [svcA, svcB] = svcs.map((s) => s.id);
  expect(svcA && svcB).toBeTruthy();
});

afterAll(async () => {
  for (const id of created) {
    await rest(`staff_posts?appointment_id=eq.${id}`, { method: "DELETE" });
    await rest(`appointments?id=eq.${id}`, { method: "DELETE" }); // đánh giá bị xóa theo (on delete cascade)
  }
});

describe("BÀI ĐĂNG CỦA KHÁCH — đăng bài", () => {
  it("lịch đã hoàn thành: dịch vụ hiện trong danh sách đăng được; đăng xong thì ghi cả sao, bài hiện công khai ở hồ sơ thợ", async () => {
    const apt = await seedAppointment();
    const list = (await rpc("my_postable_services", {})).json.filter((x) => x.appointmentId === apt);
    expect(list.map((x) => x.serviceId).sort()).toEqual([svcA, svcB].sort());
    expect(list[0]).toMatchObject({ staffId });

    const res = await post({ p_appointment_id: apt });
    expect(res.status, JSON.stringify(res.json)).toBe(200);
    expect(res.json).toMatchObject({ staffId, caption: "Làm xong rất ưng", halfStars: 9 });
    expect(res.json.authorName).toBeTruthy();
    expect(res.json.serviceName).toBeTruthy();

    // sao đã được ghi vào đánh giá dịch vụ
    const mine = (await rpc("my_service_ratings", { p_appointment_ids: [apt] })).json;
    expect(mine.find((r) => r.serviceId === svcA).halfStars).toBe(9);
    // dịch vụ đã đăng không còn trong danh sách đăng được
    expect((await rpc("my_postable_services", {})).json.filter((x) => x.appointmentId === apt).map((x) => x.serviceId)).toEqual([svcB]);

    // công khai (anon): thấy tên gọi, dịch vụ, sao; KHÔNG đọc được mã người dùng và mã lịch hẹn
    const pub = await rest(`staff_posts?id=eq.${res.json.id}&select=id,staff_id,caption,author_name,service_name,half_stars`, { apiKey: ANON_KEY });
    expect(pub.status).toBe(200);
    expect(pub.json[0]).toMatchObject({ staff_id: staffId, half_stars: 9 });
    for (const col of ["author_user_id", "appointment_id"]) {
      const leak = await rest(`staff_posts?id=eq.${res.json.id}&select=${col}`, { apiKey: ANON_KEY });
      expect(leak.status, col).toBeGreaterThanOrEqual(400);
    }
    // bài của tôi
    expect((await rpc("my_customer_posts", {})).json.some((p) => p.id === res.json.id)).toBe(true);
  });

  it("mỗi dịch vụ một bài: đăng lần hai bị từ chối; dịch vụ khác đăng được; xóa bài thì đăng lại được", async () => {
    const apt = await seedAppointment();
    const first = await post({ p_appointment_id: apt });
    expect(first.status, JSON.stringify(first.json)).toBe(200);
    const dup = await post({ p_appointment_id: apt });
    expect(dup.status).toBeGreaterThanOrEqual(400);
    expect(dup.json.details).toBe("ALREADY_POSTED");
    expect((await post({ p_appointment_id: apt, p_service_id: svcB, p_half_stars: 7 })).status).toBe(200);

    expect((await rpc("customer_delete_post", { p_id: first.json.id })).status).toBe(200);
    expect((await rpc("my_postable_services", {})).json.some((x) => x.appointmentId === apt && x.serviceId === svcA)).toBe(true);
    expect((await post({ p_appointment_id: apt })).status).toBe(200);
  });
});

describe("BÀI ĐĂNG CỦA KHÁCH — từ chối", () => {
  it("lịch chưa hoàn thành, lịch của người khác, dịch vụ không thuộc lịch", async () => {
    const pending = await seedAppointment({ status: "confirmed" });
    expect((await post({ p_appointment_id: pending })).json.details).toBe("NOT_COMPLETED");
    expect((await rpc("my_postable_services", {})).json.some((x) => x.appointmentId === pending)).toBe(false);

    const theirs = await seedAppointment({ customer: otherCustomerId });
    expect((await post({ p_appointment_id: theirs })).json.details).toBe("NOT_FOUND");

    const apt = await seedAppointment({ services: [svcA] });
    expect((await post({ p_appointment_id: apt, p_service_id: svcB })).json.details).toBe("SERVICE_NOT_IN_APPOINTMENT");
  });

  it("thiếu hoặc sai số sao, ảnh ngoài thư mục của mình, chú thích quá dài", async () => {
    const apt = await seedAppointment();
    for (const stars of [0, 11, null]) expect((await post({ p_appointment_id: apt, p_half_stars: stars })).json.details).toBe("INVALID_RATING");
    expect((await post({ p_appointment_id: apt, p_image_path: postPath(OTHER_UID) })).json.details).toBe("INVALID_IMAGE");
    expect((await post({ p_appointment_id: apt, p_image_path: `staff/${staffId}/posts/x.png` })).json.details).toBe("INVALID_IMAGE");
    expect((await post({ p_appointment_id: apt, p_caption: "x".repeat(301) })).json.details).toBe("INVALID_CAPTION");
  });

  it("anon không đăng; người khác không xóa được bài của mình", async () => {
    const apt = await seedAppointment();
    expect((await post({ p_appointment_id: apt }, ANON_KEY)).status).toBeGreaterThanOrEqual(400);
    const mine = await post({ p_appointment_id: apt });
    expect((await rpc("customer_delete_post", { p_id: mine.json.id }, OTHER_KEY)).json.details).toBe("NOT_FOUND");
    expect((await rpc("customer_delete_post", { p_id: mine.json.id }, ANON_KEY)).status).toBeGreaterThanOrEqual(400);
    expect((await rest(`staff_posts?id=eq.${mine.json.id}&select=is_deleted`)).json[0].is_deleted).toBe(false);
  });
});

describe("BÀI ĐĂNG CỦA KHÁCH — kho ảnh", () => {
  it("khách ghi được vào thư mục của mình, không ghi được vào thư mục người khác hay thư mục thợ", async () => {
    expect(await upload(postPath())).toBe(200);
    expect(await upload(postPath(OTHER_UID))).toBeGreaterThanOrEqual(400);
    expect(await upload(`staff/${staffId}/posts/it-${stamp}.png`)).toBeGreaterThanOrEqual(400);
    expect(await upload(`services/it-${stamp}.png`, ADMIN_KEY)).toBe(200);
  });
});
