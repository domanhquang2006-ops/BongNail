/**
 * Tích hợp — HỘP THƯ HỖ TRỢ và THƯ CỦA ADMIN: khách/thợ liên hệ admin, admin trả lời và gửi thư theo đối tượng,
 * khách không còn tự hủy lịch (thu hồi quyền ở server), hủy lịch đã nhận tiền thì gắn cờ hoàn tiền.
 * Biến môi trường: IT_URL, IT_KEY (token khách), IT_STAFF_KEY (token tài khoản thứ hai, vai trò khách), IT_ADMIN_KEY (token admin),
 * IT_CUSTOMER_EMAIL, IT_ANON_KEY, IT_SERVICE_KEY. Test tự dọn cuộc trao đổi, thư và lịch thử.
 */
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { getSalonNow, dayOfWeekOf } from "../../src/utils/helpers.js";

const URL_ = process.env.IT_URL;
const CUSTOMER_KEY = process.env.IT_KEY;
const OTHER_KEY = process.env.IT_STAFF_KEY;
const ADMIN_KEY = process.env.IT_ADMIN_KEY;
const ANON_KEY = process.env.IT_ANON_KEY;
const SERVICE_KEY = process.env.IT_SERVICE_KEY;
const CUSTOMER_EMAIL = process.env.IT_CUSTOMER_EMAIL;
const uidOf = (token) => JSON.parse(Buffer.from(String(token).split(".")[1], "base64url").toString()).sub;
const CUSTOMER_UID = uidOf(CUSTOMER_KEY);
const OTHER_UID = uidOf(OTHER_KEY);
const ADMIN_UID = uidOf(ADMIN_KEY);
const PHONE = "0911222333";

async function rest(path, { method = "GET", apiKey = SERVICE_KEY, body } = {}) {
  const res = await fetch(`${URL_}/rest/v1/${path}`, {
    method,
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}`, apikey: ANON_KEY, Prefer: "return=representation" },
    body: body ? JSON.stringify(body) : undefined
  });
  return { status: res.status, json: await res.json().catch(() => null) };
}
const rpc = (name, args, apiKey = ADMIN_KEY) => rest(`rpc/${name}`, { method: "POST", apiKey, body: args });
const send = (args, apiKey = CUSTOMER_KEY) => rpc("support_send", { p_thread_id: null, p_appointment_code: null, ...args }, apiKey);
const notesOf = async (uid, kind) => (await rest(`notifications?select=kind,title,body,link&user_id=eq.${uid}&kind=eq.${kind}&order=id.desc&limit=5`)).json;

function addDays(dateStr, days) {
  const [y, m, d] = dateStr.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}
function nextDate(dow, minDaysAhead = 3) {
  const today = getSalonNow().date;
  for (let i = minDaysAhead; i < minDaysAhead + 21; i++) if (dayOfWeekOf(addDays(today, i)) === dow) return addDays(today, i);
  throw new Error("không tìm được ngày");
}
const DATE = nextDate(4); // thứ Năm
const TIMES = ["09:00", "09:30", "10:00", "10:30", "11:00", "13:30", "14:00", "14:30", "15:00", "15:30", "16:00"];
let seq = 0;
async function book() {
  for (const startTime of TIMES) {
    const res = await rpc(
      "create_booking",
      { p: { serviceIds: ["srv_001"], staffId: "any", date: DATE, startTime, customerName: "Khách IT", phone: PHONE, idempotencyKey: `it-sup-${Date.now()}-${seq++}` } },
      CUSTOMER_KEY
    );
    if (res.status === 200) return res.json;
    if (!["SLOT_TAKEN", "STAFF_UNAVAILABLE", "NO_STAFF", "TOO_MANY_HOLDS"].includes(res.json?.details)) throw new Error(JSON.stringify(res.json));
  }
  throw new Error("hết khung giờ trống để đặt lịch thử");
}

async function cleanup() {
  await rest(`support_threads?user_id=in.(${CUSTOMER_UID},${OTHER_UID})`, { method: "DELETE" });
  await rest(`admin_messages?created_by=eq.${ADMIN_UID}`, { method: "DELETE" });
  await rest(`appointments?phone=eq.${PHONE}&status=in.(pending,confirmed)`, { method: "PATCH", body: { status: "cancelled", cancellation_reason: "dọn test" } });
}
beforeAll(async () => {
  await rpc("update_my_profile", { p_full_name: "Khách IT", p_phone: PHONE }, CUSTOMER_KEY);
  await cleanup();
});
afterAll(cleanup);

describe("HỖ TRỢ — khách liên hệ admin", () => {
  it("mở cuộc trao đổi mới: admin thấy chưa đọc và được báo; khách xem lại được toàn bộ", async () => {
    const created = await send({ p_subject: "Xin hủy lịch", p_body: "Em bận đột xuất, xin hủy giúp em ạ." });
    expect(created.status, JSON.stringify(created.json)).toBe(200);
    const threadId = created.json.threadId;

    const list = await rpc("support_admin_threads", {});
    const row = list.json.find((t) => t.id === threadId);
    expect(row).toMatchObject({ subject: "Xin hủy lịch", unread: true, status: "open", userEmail: CUSTOMER_EMAIL });
    expect(row.lastBody).toMatch(/xin hủy/);
    expect((await notesOf(ADMIN_UID, "support_message"))[0]).toMatchObject({ link: "/admin/support" });

    const mine = (await rpc("support_my_threads", {}, CUSTOMER_KEY)).json;
    const t = mine.find((x) => x.id === threadId);
    expect(t.messages.map((m) => [m.sender, m.body])).toEqual([["user", "Em bận đột xuất, xin hủy giúp em ạ."]]);
  });

  it("admin trả lời: khách được báo và thấy chưa đọc; đọc xong thì hết chưa đọc; khách nhắn tiếp thì cuộc đóng được mở lại", async () => {
    const threadId = (await send({ p_subject: "Hỏi giờ làm", p_body: "Tiệm mở cửa mấy giờ ạ?" })).json.threadId;

    const opened = await rpc("support_admin_thread", { p_thread_id: threadId });
    expect(opened.json.messages).toHaveLength(1);
    expect((await rpc("support_admin_threads", {})).json.find((t) => t.id === threadId).unread).toBe(false);

    const reply = await rpc("support_admin_reply", { p_thread_id: threadId, p_body: "Tiệm mở từ 9 giờ ạ." });
    expect(reply.status, JSON.stringify(reply.json)).toBe(200);
    expect((await notesOf(CUSTOMER_UID, "support_reply"))[0].link).toBe("/booking.html?open=support");

    let mine = (await rpc("support_my_threads", {}, CUSTOMER_KEY)).json.find((x) => x.id === threadId);
    expect(mine.unread).toBe(true);
    expect(mine.messages.map((m) => m.sender)).toEqual(["user", "admin"]);
    await rpc("support_mark_read", { p_thread_id: threadId }, CUSTOMER_KEY);
    mine = (await rpc("support_my_threads", {}, CUSTOMER_KEY)).json.find((x) => x.id === threadId);
    expect(mine.unread).toBe(false);

    await rpc("support_admin_set_status", { p_thread_id: threadId, p_status: "closed" });
    expect((await rpc("support_admin_threads", { p_status: "open" })).json.some((t) => t.id === threadId)).toBe(false);
    const again = await send({ p_thread_id: threadId, p_body: "Cảm ơn tiệm, em hỏi thêm ạ." });
    expect(again.status, JSON.stringify(again.json)).toBe(200);
    const row = (await rpc("support_admin_threads", {})).json.find((t) => t.id === threadId);
    expect(row).toMatchObject({ status: "open", unread: true });
  });

  it("kiểm tra đầu vào: nội dung rỗng/quá dài, thiếu tiêu đề, mã lịch không phải của mình", async () => {
    expect((await send({ p_subject: "x", p_body: "   " })).json.details).toBe("INVALID_BODY");
    expect((await send({ p_subject: "x", p_body: "a".repeat(2001) })).json.details).toBe("INVALID_BODY");
    expect((await send({ p_subject: "  ", p_body: "nội dung" })).json.details).toBe("INVALID_SUBJECT");
    expect((await send({ p_subject: "Lịch lạ", p_body: "nội dung", p_appointment_code: "BB22222222" })).json.details).toBe("NOT_FOUND");
  });

  it("gắn mã lịch của chính mình được", async () => {
    const booked = await book();
    const res = await send({ p_subject: `Lịch ${booked.bookingCode}`, p_body: "Xin dời lịch giúp em", p_appointment_code: booked.bookingCode.toLowerCase() });
    expect(res.status, JSON.stringify(res.json)).toBe(200);
    expect((await rpc("support_admin_threads", {})).json.find((t) => t.id === res.json.threadId).appointmentCode).toBe(booked.bookingCode);
  });
});

describe("HỖ TRỢ — phân quyền", () => {
  it("người khác không đọc hay nhắn vào cuộc trao đổi của khách; không gọi được hàm của admin; anon bị từ chối; admin không dùng support_send", async () => {
    const threadId = (await send({ p_subject: "Riêng tư", p_body: "Chỉ admin và em được thấy" })).json.threadId;

    expect((await rpc("support_my_threads", {}, OTHER_KEY)).json.some((t) => t.id === threadId)).toBe(false);
    expect((await send({ p_thread_id: threadId, p_body: "chen ngang" }, OTHER_KEY)).json.details).toBe("NOT_FOUND");
    for (const [name, args] of [
      ["support_admin_threads", {}],
      ["support_admin_thread", { p_thread_id: threadId }],
      ["support_admin_reply", { p_thread_id: threadId, p_body: "giả danh admin" }],
      ["support_admin_set_status", { p_thread_id: threadId, p_status: "closed" }],
      ["admin_send_message", { p_audience: "all", p_email: null, p_title: "x", p_body: "y" }],
      ["admin_sent_messages", {}]
    ]) {
      expect((await rpc(name, args, CUSTOMER_KEY)).status, name).toBeGreaterThanOrEqual(400);
    }
    expect((await rpc("support_my_threads", {}, ANON_KEY)).status).toBeGreaterThanOrEqual(400);
    expect((await send({ p_subject: "x", p_body: "y" }, ADMIN_KEY)).status).toBeGreaterThanOrEqual(400);

    const direct = await rest("support_threads?select=*", { apiKey: CUSTOMER_KEY });
    expect(direct.status === 200 ? direct.json : []).toEqual([]);
  });

  it("chống spam: tối đa 10 tin trong 10 phút", async () => {
    let last;
    for (let i = 0; i < 11; i++) last = await send({ p_subject: "Spam", p_body: `tin ${i}` }, OTHER_KEY);
    expect(last.status).toBeGreaterThanOrEqual(400);
    expect(last.json.details).toBe("RATE_LIMITED");
  });
});

describe("THƯ CỦA ADMIN — gửi tới tài khoản", () => {
  it("gửi theo email: người nhận thấy thông báo; có nhật ký", async () => {
    const n = await rpc("admin_send_message", { p_audience: "email", p_email: ` ${CUSTOMER_EMAIL.toUpperCase()} `, p_title: "Thông báo nghỉ lễ", p_body: "Salon nghỉ ngày 2/9." });
    expect(n.status, JSON.stringify(n.json)).toBe(200);
    expect(n.json).toBe(1);
    expect((await notesOf(CUSTOMER_UID, "admin_message"))[0]).toMatchObject({ title: "Thông báo nghỉ lễ", body: "Salon nghỉ ngày 2/9." });
    const log = (await rpc("admin_sent_messages", {})).json;
    expect(log[0]).toMatchObject({ audience: "email", title: "Thông báo nghỉ lễ", recipients: 1 });
  });

  it("gửi cho mọi khách và cho tất cả tài khoản: số người nhận khớp số hồ sơ", async () => {
    const customers = (await rest("user_profiles?select=user_id&role=eq.customer")).json.length;
    const all = (await rest("user_profiles?select=user_id")).json.length;
    expect((await rpc("admin_send_message", { p_audience: "customer", p_email: null, p_title: "Ưu đãi", p_body: "Tặng voucher" })).json).toBe(customers);
    expect((await rpc("admin_send_message", { p_audience: "all", p_email: null, p_title: "Chào cả nhà", p_body: "Cập nhật mới" })).json).toBe(all);
  });

  it("từ chối: email không tồn tại, đối tượng sai, tiêu đề hoặc nội dung quá dài/rỗng, người không phải admin", async () => {
    const bad = (over) => rpc("admin_send_message", { p_audience: "all", p_email: null, p_title: "t", p_body: "b", ...over });
    expect((await bad({ p_audience: "email", p_email: "khong-co@test.local" })).json.details).toBe("NOT_FOUND");
    expect((await bad({ p_audience: "email", p_email: "  " })).json.details).toBe("INVALID_EMAIL");
    expect((await bad({ p_audience: "admin" })).json.details).toBe("INVALID_AUDIENCE");
    expect((await bad({ p_title: "" })).json.details).toBe("INVALID_TITLE");
    expect((await bad({ p_body: "x".repeat(301) })).json.details).toBe("INVALID_BODY");
    expect((await rpc("admin_send_message", { p_audience: "all", p_email: null, p_title: "t", p_body: "b" }, CUSTOMER_KEY)).status).toBeGreaterThanOrEqual(400);
  });
});

describe("HỦY LỊCH — khách không tự hủy, admin hủy thì gắn cờ hoàn tiền", () => {
  it("khách không gọi được cancel_my_booking và cancel_booking; lịch giữ nguyên", async () => {
    const booked = await book();
    expect((await rpc("cancel_my_booking", { p_code: booked.bookingCode, p_reason: "đổi ý" }, CUSTOMER_KEY)).status).toBeGreaterThanOrEqual(400);
    if (ANON_KEY) expect((await rpc("cancel_booking", { p_code: booked.bookingCode, p_phone: PHONE, p_reason: "đổi ý" }, ANON_KEY)).status).toBeGreaterThanOrEqual(400);
    expect((await rest(`appointments?select=status&id=eq.${booked.id}`)).json[0].status).not.toBe("cancelled");
  });

  it("admin hủy lịch đã nhận tiền => refund_status = required và admin được báo; lịch chưa nhận tiền thì không gắn cờ", async () => {
    const paid = await book();
    await rest(`appointments?id=eq.${paid.id}`, { method: "PATCH", body: { paid_amount: 50000 } });
    const cancel = await rest(`appointments?id=eq.${paid.id}`, { method: "PATCH", apiKey: ADMIN_KEY, body: { status: "cancelled", cancellation_reason: "Admin hủy theo yêu cầu khách" } });
    expect(cancel.status, JSON.stringify(cancel.json)).toBeLessThan(300);
    expect((await rest(`appointments?select=refund_status&id=eq.${paid.id}`)).json[0].refund_status).toBe("required");

    const free = await book();
    await rest(`appointments?id=eq.${free.id}`, { method: "PATCH", apiKey: ADMIN_KEY, body: { status: "cancelled", cancellation_reason: "Admin hủy theo yêu cầu khách" } });
    expect((await rest(`appointments?select=refund_status&id=eq.${free.id}`)).json[0].refund_status).toBe("none");
  });
});
