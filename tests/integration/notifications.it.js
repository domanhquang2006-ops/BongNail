/**
 * Tích hợp — THÔNG BÁO TRONG APP: trigger phát đúng người nhận theo sự kiện, RLS cô lập, đánh dấu đã đọc, chống lặp, giới hạn 100 dòng.
 * Biến môi trường: IT_URL, IT_KEY (token khách), IT_STAFF_KEY (token tài khoản sẽ được cấp quyền thợ), IT_ADMIN_KEY (token admin),
 * IT_STAFF_EMAIL, IT_ANON_KEY, IT_SERVICE_KEY. Chạy sau admin.it.js; test tự cấp và thu hồi quyền thợ, dọn lịch của khách thử.
 */
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { getSalonNow, dayOfWeekOf } from "../../src/utils/helpers.js";

const URL_ = process.env.IT_URL;
const CUSTOMER_KEY = process.env.IT_KEY;
const STAFF_KEY = process.env.IT_STAFF_KEY;
const ADMIN_KEY = process.env.IT_ADMIN_KEY;
const ANON_KEY = process.env.IT_ANON_KEY;
const SERVICE_KEY = process.env.IT_SERVICE_KEY;
const uidOf = (token) => JSON.parse(Buffer.from(String(token).split(".")[1], "base64url").toString()).sub;
const CUSTOMER_UID = uidOf(CUSTOMER_KEY);
const STAFF_UID = uidOf(STAFF_KEY);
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

const DATE = nextDate(4); // thứ Năm
const TIMES = ["09:00", "09:30", "10:00", "10:30", "11:00", "13:30", "14:00", "14:30", "15:00", "15:30", "16:00", "16:30"];
const unique = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`.toUpperCase();
let seq = 0;
const key = () => `it-ntf-${unique()}-${seq++}`;

let customerId;
let staffId;
let bankAccount;

const lastId = async () => (await rest("notifications?select=id&order=id.desc&limit=1")).json[0]?.id ?? 0;
const notesFor = async (apiKey, since) => (await rest(`notifications?select=*&id=gt.${since}&order=id.asc`, { apiKey })).json;
const kinds = (rows) => rows.map((r) => r.kind);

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

async function cleanup() {
  await rest(`appointments?customer_id=eq.${customerId}&status=in.(pending,confirmed)`, {
    method: "PATCH",
    apiKey: SERVICE_KEY,
    body: { status: "cancelled", cancellation_reason: "dọn test" }
  });
}

beforeAll(async () => {
  const linked = await rpc("update_my_profile", { p_full_name: "Khách IT", p_phone: PHONE }, CUSTOMER_KEY);
  expect(linked.status, JSON.stringify(linked.json)).toBe(200);
  customerId = (await rest(`user_profiles?select=customer_id&user_id=eq.${CUSTOMER_UID}`)).json[0].customer_id;
  expect(customerId).toBeTruthy();

  bankAccount = (await rest("salon_settings?select=bank_account&id=eq.salon_default")).json[0]?.bank_account;

  // Cấp quyền thợ cho tài khoản thử, gắn vào một thợ đang hoạt động có làm srv_001 (để đặt lịch trực tiếp cho thợ đó)
  const staffRows = (await rest("staff?select=id,assigned_service_ids&status=eq.active&is_deleted=eq.false")).json;
  const taken = new Set((await rest("user_profiles?select=staff_id&staff_id=not.is.null")).json.map((r) => r.staff_id));
  staffId = staffRows.find((s) => (s.assigned_service_ids || []).includes("srv_001") && !taken.has(s.id))?.id;
  expect(staffId, "cần một thợ đang hoạt động, làm dịch vụ srv_001 và chưa gắn tài khoản nào").toBeTruthy();
  const email = process.env.IT_STAFF_EMAIL;
  await rpc("admin_set_role", { p_email: email, p_role: "customer", p_staff_id: null }, ADMIN_KEY);
  const grant = await rpc("admin_set_role", { p_email: email, p_role: "staff", p_staff_id: staffId }, ADMIN_KEY);
  expect(grant.status, JSON.stringify(grant.json)).toBe(200);
  await cleanup();
});

afterAll(async () => {
  await cleanup();
  await rpc("admin_set_role", { p_email: process.env.IT_STAFF_EMAIL, p_role: "customer", p_staff_id: null }, ADMIN_KEY);
});

describe("THÔNG BÁO — đặt lịch, xác nhận, hủy", () => {
  it("đặt lịch: khách, thợ được giao và admin đều nhận đúng thông báo; mỗi người chỉ thấy dòng của mình", async () => {
    const since = await lastId();
    const booked = await book();
    expect(booked.status, JSON.stringify(booked.json)).toBe(200);
    const code = booked.json.bookingCode;

    const mine = await notesFor(CUSTOMER_KEY, since);
    expect(kinds(mine)).toEqual(["booking_created"]);
    expect(mine[0].title).toContain(code);
    expect(mine[0].link).toBe("/me");
    expect(mine[0].read_at).toBeNull();
    expect(mine[0].user_id).toBe(CUSTOMER_UID);

    const theirs = await notesFor(STAFF_KEY, since);
    expect(kinds(theirs)).toEqual(["booking_assigned"]);
    expect(theirs[0].link).toBe("/staff/");
    expect(theirs[0].user_id).toBe(STAFF_UID);

    const admins = await notesFor(ADMIN_KEY, since);
    expect(kinds(admins)).toEqual(["booking_new"]);
    expect(admins[0].link).toBe("/admin/appointments");
    expect(admins[0].user_id).toBe(ADMIN_UID);
    await cleanup();
  });

  it("admin xác nhận lịch: khách và thợ được báo, admin (người làm) không tự nhận", async () => {
    const booked = await book();
    const since = await lastId();
    const res = await rest(`appointments?id=eq.${booked.json.id}`, { method: "PATCH", apiKey: ADMIN_KEY, body: { status: "confirmed" } });
    expect(res.status, JSON.stringify(res.json)).toBe(200);

    expect(kinds(await notesFor(CUSTOMER_KEY, since))).toEqual(["booking_confirmed"]);
    expect(kinds(await notesFor(STAFF_KEY, since))).toEqual(["booking_confirmed"]);
    expect(kinds(await notesFor(ADMIN_KEY, since))).toEqual([]);
    await cleanup();
  });

  it("khách không còn tự hủy qua RPC (bị thu hồi quyền): không đổi lịch, không phát thông báo", async () => {
    const booked = await book();
    const since = await lastId();
    const cancel = await rpc("cancel_my_booking", { p_code: booked.json.bookingCode, p_reason: "đổi kế hoạch" }, CUSTOMER_KEY);
    expect(cancel.status).toBeGreaterThanOrEqual(400);
    expect((await rest(`appointments?select=status&id=eq.${booked.json.id}`)).json[0].status).not.toBe("cancelled");
    expect(kinds(await notesFor(STAFF_KEY, since))).toEqual([]);
    expect(kinds(await notesFor(ADMIN_KEY, since))).toEqual([]);
  });

  it("salon hủy: khách và thợ được báo kèm lý do, admin không tự nhận", async () => {
    const booked = await book();
    const since = await lastId();
    const res = await rest(`appointments?id=eq.${booked.json.id}`, {
      method: "PATCH",
      apiKey: ADMIN_KEY,
      body: { status: "cancelled", cancellation_reason: "Thợ nghỉ đột xuất" }
    });
    expect(res.status, JSON.stringify(res.json)).toBe(200);

    const mine = await notesFor(CUSTOMER_KEY, since);
    expect(kinds(mine)).toEqual(["booking_cancelled"]);
    expect(mine[0].title).toMatch(/đã bị hủy/);
    expect(mine[0].body).toBe("Thợ nghỉ đột xuất");
    expect(kinds(await notesFor(STAFF_KEY, since))).toEqual(["booking_cancelled"]);
    expect(kinds(await notesFor(ADMIN_KEY, since))).toEqual([]);
  });
});

describe("THÔNG BÁO — thanh toán", () => {
  it("SePay: nhận cọc báo khách và admin; chuyển khoản không khớp mã báo admin (nội dung chỉ admin thấy)", async () => {
    if (!bankAccount) return; // chưa cấu hình ngân hàng thì không có cọc để thử
    const booked = await book();
    const deposit = booked.json.depositAmount;
    expect(deposit).toBeGreaterThan(0);
    const txId = Number(`${Date.now()}`.slice(-9));

    let since = await lastId();
    const applied = await rpc("process_sepay_payment", { p: { id: txId, transferType: "in", transferAmount: deposit, accountNumber: bankAccount, content: booked.json.bookingCode } });
    expect(applied.json.result).toBe("applied");
    const mine = await notesFor(CUSTOMER_KEY, since);
    expect(kinds(mine)).toContain("payment_received");
    expect(mine.find((n) => n.kind === "payment_received").body).toBe("Đã nhận cọc");
    expect(kinds(await notesFor(ADMIN_KEY, since))).toContain("payment_received");
    expect(kinds(await notesFor(STAFF_KEY, since))).not.toContain("payment_received");

    since = await lastId();
    const stranger = await rpc("process_sepay_payment", { p: { id: txId + 1, transferType: "in", transferAmount: 10000, accountNumber: bankAccount, content: "khong lien quan" } });
    expect(stranger.json.result).toBe("unmatched");
    const alert = (await notesFor(ADMIN_KEY, since)).find((n) => n.kind === "payment_unmatched");
    expect(alert).toBeTruthy();
    expect(alert.body).toContain("10.000 đ");
    expect(kinds(await notesFor(CUSTOMER_KEY, since))).toEqual([]);
    expect(kinds(await notesFor(STAFF_KEY, since))).toEqual([]);
    await cleanup();
  });

  it("cần hoàn tiền: admin được báo một lần khi refund_status chuyển sang required", async () => {
    const booked = await book();
    const since = await lastId();
    const res = await rest(`appointments?id=eq.${booked.json.id}`, { method: "PATCH", apiKey: SERVICE_KEY, body: { refund_status: "required" } });
    expect(res.status, JSON.stringify(res.json)).toBe(200);
    expect(kinds(await notesFor(ADMIN_KEY, since))).toEqual(["refund_required"]);
    await rest(`appointments?id=eq.${booked.json.id}`, { method: "PATCH", apiKey: SERVICE_KEY, body: { refund_status: "required" } });
    expect(kinds(await notesFor(ADMIN_KEY, since))).toEqual(["refund_required"]); // cập nhật lại cùng giá trị không báo lại
    await cleanup();
  });
});

describe("THÔNG BÁO — voucher, bài đăng, theo dõi", () => {
  it("tặng voucher báo khách; thợ đăng bài báo người theo dõi; theo dõi lại không báo lặp", async () => {
    // voucher
    const code = `NT${unique()}`.slice(0, 20);
    const voucher = (await rest("vouchers", { method: "POST", apiKey: ADMIN_KEY, body: { id: `vch_ntf_${unique()}`, code, name: `Thông báo ${code}`, discount_type: "percent", discount_value: 5, min_order: 0, status: "active" } })).json[0];
    let since = await lastId();
    const gift = await rpc("admin_grant_voucher", { p_voucher_id: voucher.id, p_customer_id: customerId }, ADMIN_KEY);
    expect(gift.status, JSON.stringify(gift.json)).toBe(200);
    const got = (await notesFor(CUSTOMER_KEY, since)).find((n) => n.kind === "voucher_granted");
    expect(got).toBeTruthy();
    expect(got.body).toBe(`Thông báo ${code}`);
    await rest(`vouchers?id=eq.${voucher.id}`, { method: "PATCH", apiKey: ADMIN_KEY, body: { status: "inactive" } });

    // theo dõi -> thợ được báo (không lộ danh tính người theo dõi)
    await rest(`staff_follows?staff_id=eq.${staffId}&user_id=eq.${CUSTOMER_UID}`, { method: "DELETE" });
    await rest(`notifications?user_id=eq.${STAFF_UID}&kind=eq.follow_new`, { method: "DELETE" }); // lần chạy trước (trong 7 ngày) có thể còn dòng chống lặp
    since = await lastId();
    expect((await rpc("follow_staff", { p_staff_id: staffId }, CUSTOMER_KEY)).status).toBe(200);
    const followNotes = await notesFor(STAFF_KEY, since);
    expect(kinds(followNotes)).toEqual(["follow_new"]);
    expect(JSON.stringify(followNotes[0])).not.toContain(CUSTOMER_UID);

    // đăng bài -> người theo dõi được báo
    since = await lastId();
    await rest(`staff?id=eq.${staffId}`, { method: "PATCH", body: { status: "active" } });
    const post = await rpc("staff_create_post", { p_image_path: `staff/${staffId}/posts/ntf-${Date.now()}.webp`, p_caption: "Bộ móng thử thông báo" }, STAFF_KEY);
    expect(post.status, JSON.stringify(post.json)).toBe(200);
    const postNote = (await notesFor(CUSTOMER_KEY, since)).find((n) => n.kind === "post_new");
    expect(postNote).toBeTruthy();
    expect(postNote.link).toBe(`/team?s=${staffId}`);
    expect(postNote.body).toBe("Bộ móng thử thông báo");

    // bỏ theo dõi rồi theo dõi lại trong 7 ngày: không báo lặp
    await rpc("unfollow_staff", { p_staff_id: staffId }, CUSTOMER_KEY);
    since = await lastId();
    await rpc("follow_staff", { p_staff_id: staffId }, CUSTOMER_KEY);
    expect(kinds(await notesFor(STAFF_KEY, since))).toEqual([]);

    await rpc("unfollow_staff", { p_staff_id: staffId }, CUSTOMER_KEY);
    await rest(`staff_posts?id=eq.${post.json.id}`, { method: "DELETE" });
  });
});

describe("THÔNG BÁO — quyền truy cập và đánh dấu đã đọc", () => {
  it("không ghi/sửa/xóa trực tiếp; anon bị từ chối; chỉ đọc dòng của mình", async () => {
    const since = await lastId();
    await book();
    await cleanup();
    const mine = await notesFor(CUSTOMER_KEY, since);
    expect(mine.length).toBeGreaterThan(0);

    const forge = await rest("notifications", { method: "POST", apiKey: CUSTOMER_KEY, body: { user_id: CUSTOMER_UID, kind: "x", title: "giả" } });
    expect(forge.status).toBeGreaterThanOrEqual(400);
    const edit = await rest(`notifications?id=eq.${mine[0].id}`, { method: "PATCH", apiKey: CUSTOMER_KEY, body: { title: "sửa" } });
    expect(edit.status === 200 ? edit.json : []).toEqual([]);
    const del = await rest(`notifications?id=eq.${mine[0].id}`, { method: "DELETE", apiKey: CUSTOMER_KEY });
    expect(del.status === 200 ? del.json : []).toEqual([]);
    expect((await rest(`notifications?id=eq.${mine[0].id}&select=title`)).json[0].title).not.toBe("sửa");

    const anon = await rest("notifications?select=id", { apiKey: ANON_KEY });
    expect(anon.status === 200 ? anon.json : []).toEqual([]);
    expect((await rest("notifications?select=user_id", { apiKey: CUSTOMER_KEY })).json.every((r) => r.user_id === CUSTOMER_UID)).toBe(true);
    expect((await rest("notifications?select=user_id", { apiKey: STAFF_KEY })).json.every((r) => r.user_id === STAFF_UID)).toBe(true);

    const direct = await rpc("notify", { p_user: CUSTOMER_UID, p_kind: "x", p_title: "giả" }, CUSTOMER_KEY);
    expect(direct.status).toBeGreaterThanOrEqual(400);
  });

  it("mark_notifications_read: chỉ đánh dấu dòng của chính mình, null là tất cả, anon bị từ chối", async () => {
    const since = await lastId();
    await book();
    await cleanup();
    const mine = await notesFor(CUSTOMER_KEY, since);
    const theirs = await notesFor(STAFF_KEY, since);
    expect(mine.length).toBeGreaterThan(1);
    expect(theirs.length).toBeGreaterThan(0);

    // thợ thử đánh dấu dòng của khách: không tác dụng
    const other = await rpc("mark_notifications_read", { p_ids: [mine[0].id] }, STAFF_KEY);
    expect(other.json).toBe(0);
    expect((await notesFor(CUSTOMER_KEY, since)).find((n) => n.id === mine[0].id).read_at).toBeNull();

    // khách đánh dấu đúng một dòng
    const one = await rpc("mark_notifications_read", { p_ids: [mine[0].id] }, CUSTOMER_KEY);
    expect(one.json).toBe(1);
    const after = await notesFor(CUSTOMER_KEY, since);
    expect(after.find((n) => n.id === mine[0].id).read_at).not.toBeNull();
    expect(after.filter((n) => n.read_at === null).length).toBe(mine.length - 1);

    // null: tất cả của mình; dòng của thợ không bị đụng
    await rpc("mark_notifications_read", { p_ids: null }, CUSTOMER_KEY);
    expect((await notesFor(CUSTOMER_KEY, since)).every((n) => n.read_at)).toBe(true);
    expect((await notesFor(STAFF_KEY, since)).some((n) => n.read_at === null)).toBe(true);

    const anon = await rpc("mark_notifications_read", { p_ids: null }, ANON_KEY);
    expect(anon.status).toBeGreaterThanOrEqual(400);
  });

  it("giữ tối đa 100 thông báo mới nhất mỗi người", async () => {
    const since = await lastId();
    for (let i = 0; i < 105; i++) {
      const res = await rpc("notify", { p_user: CUSTOMER_UID, p_kind: "test_cap", p_title: `thử ${i}`, p_body: "", p_link: "", p_data: {} });
      expect(res.status, JSON.stringify(res.json)).toBeLessThan(300);
    }
    const count = (await rest(`notifications?select=id&user_id=eq.${CUSTOMER_UID}`)).json.length;
    expect(count).toBeLessThanOrEqual(100);
    const newest = (await rest(`notifications?select=title&user_id=eq.${CUSTOMER_UID}&order=id.desc&limit=1`)).json[0];
    expect(newest.title).toBe("thử 104");
    await rest(`notifications?user_id=eq.${CUSTOMER_UID}&kind=eq.test_cap`, { method: "DELETE" });
    expect(since).toBeGreaterThanOrEqual(0);
  });
});

describe("THÔNG BÁO — nhắc lịch đến hạn (emit_due_reminders)", () => {
  const resetThrottle = () => rest("reminder_state?id=eq.1", { method: "PATCH", body: { last_run: "1970-01-01T00:00:00Z" } });
  const hhmm = (mins) => `${String(Math.floor(mins / 60)).padStart(2, "0")}:${String(mins % 60).padStart(2, "0")}`;
  let apt;
  let suiteStartId = 0; // mốc thông báo ngay trước khi bộ này tạo dữ liệu: không nhặt thông báo của lần chạy trước

  /** Đặt một lịch rồi dờisang "30 phút nữa" (giờ salon) và xác nhận. Trả null nếu quá muộn trong ngày (không dời được trong cùng ngày). */
  async function bookStartingSoon() {
    const soon = getSalonNow(new Date(Date.now() + 30 * 60000));
    if (soon.minutes + 45 >= 24 * 60) return null;
    const booked = await book();
    expect(booked.status, JSON.stringify(booked.json)).toBe(200);
    const patched = await rest(`appointments?id=eq.${booked.json.id}`, {
      method: "PATCH",
      body: { status: "confirmed", appointment_date: soon.date, start_time: hhmm(soon.minutes), end_time: hhmm(soon.minutes + 45) }
    });
    expect(patched.status, JSON.stringify(patched.json)).toBeLessThan(300);
    return { id: booked.json.id, code: booked.json.bookingCode, soon };
  }

  beforeAll(async () => {
    await rest("reminder_log?kind=in.(h1,today_c,today_s,today_a)", { method: "DELETE" });
    await resetThrottle();
    suiteStartId = await lastId();
    apt = await bookStartingSoon();
  });

  it("còn 30 phút: khách và thợ nhận nhắc 1 giờ kèm giờ bắt đầu; admin không nhận", async () => {
    if (!apt) return;
    const since = suiteStartId; // lấy cả thông báo vừa tạo ở bước xác nhận
    const made = await rpc("emit_due_reminders", {});
    expect(made.status, JSON.stringify(made.json)).toBe(200);
    expect(typeof made.json).toBe("number"); // số nhắc vừa tạo; có thể là 0 nếu pg_cron (chạy mỗi phút) đã tạo trước, nên kiểm bằng thông báo bên dưới

    const mine = (await notesFor(CUSTOMER_KEY, since)).filter((n) => n.kind === "reminder_1h" && n.data.appointmentId === apt.id);
    expect(mine).toHaveLength(1);
    expect(mine[0].data.audience).toBe("customer");
    const aheadMin = (new Date(mine[0].data.startAt).getTime() - Date.now()) / 60000;
    expect(aheadMin).toBeGreaterThan(25);
    expect(aheadMin).toBeLessThan(35);

    const theirs = (await notesFor(STAFF_KEY, since)).filter((n) => n.kind === "reminder_1h" && n.data.appointmentId === apt.id);
    expect(theirs).toHaveLength(1);
    expect(theirs[0].data.audience).toBe("staff");
    expect(theirs[0].data.customerName).toBe("Khách IT");

    const admin = (await notesFor(ADMIN_KEY, since)).filter((n) => n.kind === "reminder_1h" && n.data.appointmentId === apt.id);
    expect(admin).toHaveLength(0);
  });

  it("gọi dồn bị chặn; sau khi hết chặn gọi lại cũng không tạo trùng", async () => {
    if (!apt) return;
    const blocked = await rpc("emit_due_reminders", {});
    expect(blocked.json).toBe(0); // vừa chạy ở bước trước (chưa quá 20 giây)

    await resetThrottle();
    const since = suiteStartId;
    const before = (await notesFor(CUSTOMER_KEY, since)).filter((n) => n.kind === "reminder_1h" && n.data.appointmentId === apt.id).length;
    await rpc("emit_due_reminders", {});
    const after = (await notesFor(CUSTOMER_KEY, since)).filter((n) => n.kind === "reminder_1h" && n.data.appointmentId === apt.id).length;
    expect(after).toBe(before);
  });

  it("hôm nay: thợ và admin nhận một bản tóm tắt; khách không nhận vì lịch đặt trong ngày (đã có thông báo giữ chỗ)", async () => {
    if (!apt || getSalonNow().minutes < 7 * 60) return; // bản tóm tắt chỉ phát từ 07:00 giờ salon
    const since = suiteStartId;
    await resetThrottle();
    await rpc("emit_due_reminders", {});
    const staffToday= (await notesFor(STAFF_KEY, since)).filter((n) => n.kind === "booking_today");
    expect(staffToday).toHaveLength(1);
    expect(staffToday[0].data.count).toBeGreaterThanOrEqual(1);
    const adminToday = (await notesFor(ADMIN_KEY, since)).filter((n) => n.kind === "booking_today");
    expect(adminToday).toHaveLength(1);
    const customerToday = (await notesFor(CUSTOMER_KEY, since)).filter((n) => n.kind === "booking_today");
    expect(customerToday).toHaveLength(0);

    // Chạy lại trong cùng ngày không phát lại bản tóm tắt
    await resetThrottle();
    await rpc("emit_due_reminders", {});
    expect((await notesFor(STAFF_KEY, since)).filter((n) => n.kind === "booking_today")).toHaveLength(1);
  });

  it("lịch bị hủy: nhắc 1 giờ chưa đọc của lịch đó được thu (đánh dấu đã đọc)", async () => {
    if (!apt) return;
    const cancelled = await rest(`appointments?id=eq.${apt.id}`, { method: "PATCH", body: { status: "cancelled", cancellation_reason: "dọn test" } });
    expect(cancelled.status).toBeLessThan(300);
    const since = (await lastId()) - 1000;
    for (const token of [CUSTOMER_KEY, STAFF_KEY]) {
      const rows = (await notesFor(token, since)).filter((n) => n.kind === "reminder_1h" && n.data.appointmentId === apt.id);
      expect(rows.length).toBeGreaterThan(0);
      expect(rows.every((n) => n.read_at !== null)).toBe(true);
    }
  });
});
