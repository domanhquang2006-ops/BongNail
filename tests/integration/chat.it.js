// @vitest-environment node
/**
 * Tích hợp — CHAT RIÊNG TƯ KHÁCH <-> THỢ: điều kiện mở cuộc trò chuyện, cô lập giữa người dùng, kiểm bản mã, giới hạn tần suất,
 * đánh dấu đã đọc, thông báo KHÔNG chứa nội dung, thu hẹp get_public_key, và vòng mã hóa thật qua máy chủ.
 * Biến môi trường: IT_URL, IT_KEY (khách), IT_STAFF_KEY (được cấp quyền thợ), IT_STAFF2_KEY (người ngoài cuộc: khách không có lịch),
 * IT_ADMIN_KEY, IT_STAFF_EMAIL, IT_ANON_KEY, IT_SERVICE_KEY. Test tự cấp/thu hồi quyền thợ, đặt và hủy lịch, dọn cuộc trò chuyện và khóa.
 */
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { getSalonNow, dayOfWeekOf } from "../../src/utils/helpers.js";
import { exportPublicKey, generateIdentityKeyPair } from "../../src/core/crypto/keys.js";
import { wrapPrivateKey } from "../../src/core/crypto/wrap.js";
import { decryptMessage, deriveConversationKey, encryptMessage } from "../../src/core/crypto/message.js";

const URL_ = process.env.IT_URL;
const CUSTOMER_KEY = process.env.IT_KEY;
const STAFF_KEY = process.env.IT_STAFF_KEY;
const OUTSIDER_KEY = process.env.IT_STAFF2_KEY;
const ADMIN_KEY = process.env.IT_ADMIN_KEY;
const ANON_KEY = process.env.IT_ANON_KEY;
const SERVICE_KEY = process.env.IT_SERVICE_KEY;
const uidOf = (token) => JSON.parse(Buffer.from(String(token).split(".")[1], "base64url").toString()).sub;
const CUSTOMER_UID = uidOf(CUSTOMER_KEY);
const STAFF_UID = uidOf(STAFF_KEY);
const OUTSIDER_UID = uidOf(OUTSIDER_KEY);
const PHONE = "0911222333";

async function rest(path, { method = "GET", apiKey = SERVICE_KEY, body } = {}) {
  const res = await fetch(`${URL_}/rest/v1/${path}`, {
    method,
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}`, apikey: ANON_KEY, Prefer: "return=representation" },
    body: body ? JSON.stringify(body) : undefined
  });
  return { status: res.status, json: await res.json().catch(() => null) };
}
const rpc = (name, args, apiKey = SERVICE_KEY) => rest(`rpc/${name}`, { method: "POST", apiKey, body: args });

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
const DATE = nextDate(5); // thứ Sáu (khác bộ thông báo dùng thứ Năm)
const TIMES = ["09:00", "09:30", "10:00", "10:30", "11:00", "13:30", "14:00", "14:30", "15:00", "15:30", "16:00", "16:30"];
const unique = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`.toUpperCase();
let seq = 0;
const key = () => `it-chat-${unique()}-${seq++}`;

/** Bản mã giả đúng hình dạng (máy chủ chỉ kiểm hình dạng, không đọc được nội dung) */
const fake = (ctLength = 40) => ({ v: 1, iv: "A".repeat(16), ct: "B".repeat(ctLength) });
const lastId = async () => (await rest("notifications?select=id&order=id.desc&limit=1")).json[0]?.id ?? 0;
const notesFor = async (apiKey, since, kind) =>
  (await rest(`notifications?select=*&id=gt.${since}&order=id.asc${kind ? `&kind=eq.${kind}` : ""}`, { apiKey })).json;

let customerId;
let staffId;
let convId;
const FAST = { iterations: 300000 };

async function book() {
  for (const startTime of TIMES) {
    const res = await rpc(
      "create_booking",
      { p: { serviceIds: ["srv_001"], staffId, date: DATE, startTime, customerName: "Khách IT", phone: PHONE, idempotencyKey: key() } },
      CUSTOMER_KEY
    );
    const slotProblem = res.status !== 200 && ["SLOT_TAKEN", "STAFF_UNAVAILABLE", "NO_STAFF", "TOO_MANY_HOLDS"].includes(res.json?.details);
    if (!slotProblem) return res;
  }
  throw new Error("không đặt được lịch thử (hết khung giờ trống)");
}
const cancelBookings = () =>
  rest(`appointments?customer_id=eq.${customerId}&status=in.(pending,confirmed)`, { method: "PATCH", body: { status: "cancelled", cancellation_reason: "dọn test" } });
const cleanConversations = () => rest(`chat_conversations?customer_user_id=in.(${CUSTOMER_UID},${OUTSIDER_UID})`, { method: "DELETE" });
const cleanNotifications = () => rest(`notifications?kind=in.(chat_message,chat_request)&user_id=in.(${CUSTOMER_UID},${STAFF_UID},${OUTSIDER_UID})`, { method: "DELETE" });
const cleanKeys = () => rest(`user_keys?user_id=in.(${CUSTOMER_UID},${STAFF_UID},${OUTSIDER_UID})`, { method: "DELETE" });

async function publishKeys(apiKey, passphrase) {
  const pair = await generateIdentityKeyPair();
  const publicKey = await exportPublicKey(pair.publicKey);
  const wrapped = await wrapPrivateKey(pair.privateKey, passphrase, publicKey, FAST);
  const res = await rpc("publish_my_keys", { p_public_key: publicKey, p_wrapped: wrapped }, apiKey);
  expect(res.status, JSON.stringify(res.json)).toBe(200);
  return { pair, publicKey };
}

beforeAll(async () => {
  await cleanConversations();
  await cleanNotifications();
  await cleanKeys();
  const linked = await rpc("update_my_profile", { p_full_name: "Khách IT", p_phone: PHONE }, CUSTOMER_KEY);
  expect(linked.status, JSON.stringify(linked.json)).toBe(200);
  customerId = (await rest(`user_profiles?select=customer_id&user_id=eq.${CUSTOMER_UID}`)).json[0].customer_id;
  expect(customerId).toBeTruthy();

  const staffRows = (await rest("staff?select=id,assigned_service_ids&status=eq.active&is_deleted=eq.false")).json;
  const taken = new Set((await rest("user_profiles?select=staff_id&staff_id=not.is.null")).json.map((r) => r.staff_id));
  staffId = staffRows.find((s) => (s.assigned_service_ids || []).includes("srv_001") && !taken.has(s.id))?.id;
  expect(staffId, "cần một thợ đang hoạt động, làm dịch vụ srv_001 và chưa gắn tài khoản nào").toBeTruthy();
  const email = process.env.IT_STAFF_EMAIL;
  await rpc("admin_set_role", { p_email: email, p_role: "customer", p_staff_id: null }, ADMIN_KEY);
  const grant = await rpc("admin_set_role", { p_email: email, p_role: "staff", p_staff_id: staffId }, ADMIN_KEY);
  expect(grant.status, JSON.stringify(grant.json)).toBe(200);
  await cancelBookings();
});

afterAll(async () => {
  await cleanConversations();
  await cleanNotifications();
  await cleanKeys();
  await cancelBookings();
  await rpc("admin_set_role", { p_email: process.env.IT_STAFF_EMAIL, p_role: "customer", p_staff_id: null }, ADMIN_KEY);
});

describe("quyền truy cập", () => {
  it("khách vãng lai không gọi được hàm chat nào và không đọc được bảng; người đăng nhập cũng không đọc/ghi thẳng bảng", async () => {
    const calls = [
      ["start_conversation", { p_staff_id: staffId }],
      ["list_my_conversations", {}],
      ["list_chat_messages", { p_conversation_id: "cnv_x" }],
      ["send_chat_message", { p_conversation_id: "cnv_x", p_payload: fake() }],
      ["mark_conversation_read", { p_conversation_id: "cnv_x" }]
    ];
    for (const [name, args] of calls) {
      const res = await rpc(name, args, ANON_KEY);
      expect([401, 403], `${name}: ${JSON.stringify(res.json)}`).toContain(res.status);
    }
    for (const table of ["chat_conversations", "chat_messages"]) {
      expect([401, 403]).toContain((await rest(`${table}?select=*`, { apiKey: ANON_KEY })).status);
      expect([401, 403]).toContain((await rest(`${table}?select=*`, { apiKey: CUSTOMER_KEY })).status);
    }
    const write = await rest("chat_messages", { method: "POST", apiKey: CUSTOMER_KEY, body: { conversation_id: "cnv_x", sender_id: CUSTOMER_UID, payload: fake() } });
    expect([401, 403]).toContain(write.status);
  });
});

describe("start_conversation — điều kiện", () => {
  it("chưa có lịch hẹn với thợ: NOT_ELIGIBLE; người ngoài cuộc cũng vậy", async () => {
    for (const apiKey of [CUSTOMER_KEY, OUTSIDER_KEY]) {
      const res = await rpc("start_conversation", { p_staff_id: staffId }, apiKey);
      expect(res.status).toBe(400);
      expect(res.json.details).toBe("NOT_ELIGIBLE");
    }
    expect((await rest("chat_conversations?select=id")).json).toEqual([]);
  });

  it("thợ không tự mở cuộc trò chuyện (NOT_ALLOWED); thợ không tồn tại hoặc chưa có tài khoản: NOT_AVAILABLE", async () => {
    expect((await rpc("start_conversation", { p_staff_id: staffId }, STAFF_KEY)).json.details).toBe("NOT_ALLOWED");
    expect((await rpc("start_conversation", { p_staff_id: "stf_khong_co" }, CUSTOMER_KEY)).json.details).toBe("NOT_AVAILABLE");
    const free = (await rest("staff?select=id&status=eq.active&is_deleted=eq.false")).json.map((s) => s.id);
    const taken = new Set((await rest("user_profiles?select=staff_id&staff_id=not.is.null")).json.map((r) => r.staff_id));
    const noAccount = free.find((id) => !taken.has(id));
    if (noAccount) expect((await rpc("start_conversation", { p_staff_id: noAccount }, CUSTOMER_KEY)).json.details).toBe("NOT_AVAILABLE");
  });

  it("đã có lịch hẹn: mở được; thợ chưa có khóa nên peerPublicKey = null; thợ nhận thông báo; mở lại trả đúng cuộc cũ, không thêm thông báo", async () => {
    expect((await book()).status).toBe(200);
    const since = await lastId();
    const res = await rpc("start_conversation", { p_staff_id: staffId }, CUSTOMER_KEY);
    expect(res.status, JSON.stringify(res.json)).toBe(200);
    convId = res.json.id;
    expect(res.json).toMatchObject({ peerUserId: STAFF_UID, peerRole: "staff", peerStaffId: staffId, peerPublicKey: null, unread: 0, lastMessage: null });
    expect(res.json.peerName).toBeTruthy();

    const notes = await notesFor(STAFF_KEY, since, "chat_request");
    expect(notes).toHaveLength(1);
    expect(notes[0].link).toBe(`/chat?c=${convId}`);
    expect(notes[0].data).toEqual({ conversationId: convId });

    const again = await rpc("start_conversation", { p_staff_id: staffId }, CUSTOMER_KEY);
    expect(again.json.id).toBe(convId);
    expect(await notesFor(STAFF_KEY, since, "chat_request")).toHaveLength(1);
    expect((await rest("chat_conversations?select=id")).json).toHaveLength(1);
  });

  it("thợ thấy cuộc trò chuyện ở phía mình (peer là khách); người ngoài cuộc thấy danh sách rỗng", async () => {
    const mine = (await rpc("list_my_conversations", {}, STAFF_KEY)).json;
    expect(mine).toHaveLength(1);
    expect(mine[0]).toMatchObject({ id: convId, peerUserId: CUSTOMER_UID, peerRole: "customer", peerStaffId: null });
    expect((await rpc("list_my_conversations", {}, OUTSIDER_KEY)).json).toEqual([]);
    expect((await rpc("list_my_conversations", {}, ADMIN_KEY)).json).toEqual([]);
  });
});

describe("gửi và đọc tin (bản mã)", () => {
  it("từ chối bản mã sai hình dạng", async () => {
    const bad = [
      ["thiếu ct", { v: 1, iv: "A".repeat(16) }],
      ["thêm trường", { ...fake(), plain: "xin chào" }],
      ["iv sai độ dài", { ...fake(), iv: "AAAA" }],
      ["ct quá ngắn", fake(5)],
      ["ct quá dài", fake(22001)],
      ["ct có ký tự lạ", { ...fake(), ct: "B".repeat(39) + "!" }],
      ["sai phiên bản", { ...fake(), v: 2 }],
      ["là chuỗi", "xin chào"],
      ["null", null]
    ];
    for (const [label, payload] of bad) {
      const res = await rpc("send_chat_message", { p_conversation_id: convId, p_payload: payload }, CUSTOMER_KEY);
      expect(res.status, label).toBe(400);
      expect(res.json.details, `${label}: ${JSON.stringify(res.json)}`).toBe("INVALID_PAYLOAD");
    }
    expect((await rest("chat_messages?select=id")).json).toEqual([]);
  });

  it("người ngoài cuộc và admin không gửi, không đọc, không đánh dấu đã đọc cuộc trò chuyện này (NOT_FOUND)", async () => {
    for (const apiKey of [OUTSIDER_KEY, ADMIN_KEY]) {
      for (const [name, args] of [
        ["send_chat_message", { p_conversation_id: convId, p_payload: fake() }],
        ["list_chat_messages", { p_conversation_id: convId }],
        ["mark_conversation_read", { p_conversation_id: convId }]
      ]) {
        const res = await rpc(name, args, apiKey);
        expect(res.status, name).toBe(400);
        expect(res.json.details, name).toBe("NOT_FOUND");
      }
    }
  });

  it("khách gửi: lưu đúng bản mã; thợ thấy chưa đọc 1 và nhận thông báo KHÔNG chứa nội dung; tin thứ hai không thêm thông báo mới", async () => {
    const since = await lastId();
    const first = await rpc("send_chat_message", { p_conversation_id: convId, p_payload: fake(60) }, CUSTOMER_KEY);
    expect(first.status, JSON.stringify(first.json)).toBe(200);
    expect(first.json).toMatchObject({ senderId: CUSTOMER_UID, mine: true, payload: fake(60) });

    const notes = await notesFor(STAFF_KEY, since, "chat_message");
    expect(notes).toHaveLength(1);
    expect(notes[0].body).toBe("Mở cuộc trò chuyện để đọc.");
    expect(JSON.stringify(notes[0])).not.toContain("B".repeat(10)); // không lộ bản mã
    expect(notes[0].link).toBe(`/chat?c=${convId}`);

    expect((await rpc("send_chat_message", { p_conversation_id: convId, p_payload: fake(61) }, CUSTOMER_KEY)).status).toBe(200);
    expect(await notesFor(STAFF_KEY, since, "chat_message")).toHaveLength(1);

    const staffView = (await rpc("list_my_conversations", {}, STAFF_KEY)).json[0];
    expect(staffView.unread).toBe(2);
    expect(staffView.lastMessage.payload).toEqual(fake(61));
    const customerView = (await rpc("list_my_conversations", {}, CUSTOMER_KEY)).json[0];
    expect(customerView.unread).toBe(0);
  });

  it("thợ đánh dấu đã đọc: chưa đọc về 0, thông báo chat được đánh dấu đã đọc; tin kế tiếp lại tạo thông báo mới", async () => {
    const read = await rpc("mark_conversation_read", { p_conversation_id: convId }, STAFF_KEY);
    expect(read.status).toBe(200);
    expect((await rpc("list_my_conversations", {}, STAFF_KEY)).json[0].unread).toBe(0);
    const unreadNotes = (await rest("notifications?select=id&kind=in.(chat_message,chat_request)&read_at=is.null", { apiKey: STAFF_KEY })).json;
    expect(unreadNotes).toEqual([]);

    const since = await lastId();
    await rpc("send_chat_message", { p_conversation_id: convId, p_payload: fake(62) }, CUSTOMER_KEY);
    expect(await notesFor(STAFF_KEY, since, "chat_message")).toHaveLength(1);
    // đánh dấu quá mốc không làm hỏng: bị cắt về tin mới nhất
    const over = await rpc("mark_conversation_read", { p_conversation_id: convId, p_upto: 999999999 }, STAFF_KEY);
    expect(over.json.readUpTo).toBeLessThan(999999999);
  });

  it("danh sách tin: mặc định trang mới nhất tăng dần; p_before lùi về trang cũ; p_after chỉ lấy tin mới hơn", async () => {
    const all = (await rest(`chat_messages?select=id&conversation_id=eq.${convId}&order=id.asc`)).json.map((r) => r.id);
    expect(all.length).toBeGreaterThanOrEqual(3);
    const lastTwo = (await rpc("list_chat_messages", { p_conversation_id: convId, p_limit: 2 }, CUSTOMER_KEY)).json;
    expect(lastTwo.messages.map((m) => m.id)).toEqual(all.slice(-2));
    expect(lastTwo.hasMore).toBe(true);
    const older = (await rpc("list_chat_messages", { p_conversation_id: convId, p_before: lastTwo.messages[0].id, p_limit: 50 }, CUSTOMER_KEY)).json;
    expect(older.messages.map((m) => m.id)).toEqual(all.slice(0, -2));
    expect(older.hasMore).toBe(false);
    const fresh = (await rpc("list_chat_messages", { p_conversation_id: convId, p_after: all[0] }, STAFF_KEY)).json;
    expect(fresh.messages.map((m) => m.id)).toEqual(all.slice(1));
    expect(fresh.messages.every((m) => m.mine === false)).toBe(true); // thợ không phải người gửi
    expect((await rpc("list_chat_messages", { p_conversation_id: convId, p_after: all.at(-1) }, STAFF_KEY)).json.messages).toEqual([]);
  });

  it("giới hạn tần suất: đã gửi 20 tin trong 1 phút thì tin kế tiếp bị chặn RATE_LIMITED", async () => {
    await rest(`chat_messages?conversation_id=eq.${convId}`, { method: "DELETE" });
    const rows = Array.from({ length: 20 }, () => ({ conversation_id: convId, sender_id: CUSTOMER_UID, payload: fake() }));
    expect((await rest("chat_messages", { method: "POST", body: rows })).status).toBe(201);
    const res = await rpc("send_chat_message", { p_conversation_id: convId, p_payload: fake() }, CUSTOMER_KEY);
    expect(res.status).toBe(400);
    expect(res.json.details).toBe("RATE_LIMITED");
    // người kia (thợ) có hạn mức riêng nên vẫn gửi được
    expect((await rpc("send_chat_message", { p_conversation_id: convId, p_payload: fake() }, STAFF_KEY)).status).toBe(200);
    await rest(`chat_messages?conversation_id=eq.${convId}`, { method: "DELETE" });
  });
});

describe("get_public_key thu hẹp và vòng mã hóa thật", () => {
  let customer;
  let staff;
  let outsider;

  it("chỉ trả khóa của chính mình hoặc của người đã có cuộc trò chuyện; người ngoài nhận null", async () => {
    customer = await publishKeys(CUSTOMER_KEY, "mat khau chat cua khach");
    staff = await publishKeys(STAFF_KEY, "mat khau chat cua tho");
    outsider = await publishKeys(OUTSIDER_KEY, "mat khau chat nguoi ngoai");
    const get = async (apiKey, userId) => (await rpc("get_public_key", { p_user_id: userId }, apiKey)).json;
    expect(await get(CUSTOMER_KEY, CUSTOMER_UID)).toBe(customer.publicKey); // của chính mình
    expect(await get(CUSTOMER_KEY, STAFF_UID)).toBe(staff.publicKey); // có cuộc trò chuyện
    expect(await get(STAFF_KEY, CUSTOMER_UID)).toBe(customer.publicKey);
    expect(await get(OUTSIDER_KEY, CUSTOMER_UID)).toBeNull(); // không có cuộc trò chuyện
    expect(await get(OUTSIDER_KEY, STAFF_UID)).toBeNull();
    expect(await get(CUSTOMER_KEY, OUTSIDER_UID)).toBeNull();
  });

  it("danh sách cuộc trò chuyện mang khóa công khai của người kia khi họ đã thiết lập", async () => {
    expect((await rpc("list_my_conversations", {}, CUSTOMER_KEY)).json[0].peerPublicKey).toBe(staff.publicKey);
    expect((await rpc("list_my_conversations", {}, STAFF_KEY)).json[0].peerPublicKey).toBe(customer.publicKey);
  });

  it("khách mã hóa, máy chủ chỉ giữ bản mã, thợ giải mã đúng; người ngoài cuộc tự suy khóa thì không đọc được", async () => {
    const secret = "Mai 10h tôi đến, nhớ chuẩn bị màu đỏ nhé 💅";
    const aad = `${convId}|${CUSTOMER_UID}`;
    const kCustomer = await deriveConversationKey(customer.pair.privateKey, staff.publicKey, convId);
    const payload = await encryptMessage(kCustomer, secret, aad);
    const sent = await rpc("send_chat_message", { p_conversation_id: convId, p_payload: payload }, CUSTOMER_KEY);
    expect(sent.status, JSON.stringify(sent.json)).toBe(200);

    // Máy chủ (đọc bằng service role) không có nội dung rõ nào
    const stored = JSON.stringify((await rest(`chat_messages?select=*&conversation_id=eq.${convId}`)).json);
    expect(stored).not.toContain("Mai 10h");
    expect(stored).not.toContain("màu đỏ");

    // Thợ nhận qua máy chủ rồi giải mã bằng khóa riêng của mình + khóa công khai của khách
    const received = (await rpc("list_chat_messages", { p_conversation_id: convId }, STAFF_KEY)).json.messages.at(-1);
    const kStaff = await deriveConversationKey(staff.pair.privateKey, customer.publicKey, convId);
    expect(await decryptMessage(kStaff, received.payload, `${convId}|${received.senderId}`)).toBe(secret);

    // Người ngoài cuộc có khóa của chính họ nhưng không ra được khóa chung
    const kOutsider = await deriveConversationKey(outsider.pair.privateKey, staff.publicKey, convId);
    await expect(decryptMessage(kOutsider, received.payload, aad)).rejects.toMatchObject({ code: "DECRYPT_FAILED" });
  });
});
