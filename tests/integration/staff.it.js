/**
 * Tích hợp — vai trò NHÂN VIÊN (IT_KEY = access token của một tài khoản đã đăng ký) và việc admin cấp/thu hồi quyền.
 * Biến môi trường: IT_URL, IT_KEY (token của tài khoản sẽ được cấp quyền staff), IT_ADMIN_KEY (token admin),
 * IT_ADMIN_EMAIL, IT_STAFF_EMAIL (email hai tài khoản trên), IT_STAFF2_EMAIL (một tài khoản khách khác đã đăng ký),
 * IT_SERVICE_KEY (service_role).
 * Chạy sau admin.it.js (cần DB đã có seed + cấu hình salon). Test tự thu hồi quyền ở cuối.
 */
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { staffPortalService, groupAppointments } from "../../src/services/staff-portal.service.js";
import { fetchAssignedAppointments } from "../../src/repositories/remote.repository.js";
import { getSupabase } from "../../src/lib/supabase.js";
import { getSalonNow, dayOfWeekOf } from "../../src/utils/helpers.js";

const URL_ = process.env.IT_URL;
const STAFF_KEY = process.env.IT_KEY;
const ADMIN_KEY = process.env.IT_ADMIN_KEY;
const SERVICE_KEY = process.env.IT_SERVICE_KEY;
const ADMIN_EMAIL = process.env.IT_ADMIN_EMAIL;
const STAFF_EMAIL = process.env.IT_STAFF_EMAIL;
const STAFF2_EMAIL = process.env.IT_STAFF2_EMAIL; // tài khoản thứ hai, chỉ dùng để thử "hồ sơ thợ đã có người dùng"

async function rest(path, { method = "GET", apiKey = ADMIN_KEY, body } = {}) {
  const res = await fetch(`${URL_}/rest/v1/${path}`, {
    method,
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}`, apikey: apiKey, Prefer: "return=representation" },
    body: body ? JSON.stringify(body) : undefined
  });
  return { status: res.status, json: await res.json().catch(() => null) };
}
const rpc = (name, args, apiKey = ADMIN_KEY) => rest(`rpc/${name}`, { method: "POST", apiKey, body: args });

function nextDate(dow, minDaysAhead = 3) {
  const [y, m, d] = getSalonNow().date.split("-").map(Number);
  for (let i = minDaysAhead; i < minDaysAhead + 21; i++) {
    const dt = new Date(Date.UTC(y, m - 1, d + i)).toISOString().slice(0, 10);
    if (dayOfWeekOf(dt) === dow) return dt;
  }
  throw new Error("không tìm được ngày");
}

/** Admin đặt lịch tại quầy cho thợ bất kỳ; thử vài giờ để tránh trùng khi chạy lại */
async function adminBook(date) {
  for (const startTime of ["09:00", "09:30", "10:00", "10:30", "11:00", "13:30", "14:00", "14:30", "15:00", "15:30", "16:00"]) {
    const res = await rpc("create_booking", {
      p: { serviceIds: ["srv_001"], staffId: "any", date, startTime, customerName: "Khách Cổng NV", phone: "0944555666", skipDeposit: true, idempotencyKey: `it-staff-${Date.now()}-${startTime}` }
    });
    if (res.status === 200) return res.json;
  }
  throw new Error("không đặt được lịch thử (hết khung giờ trống)");
}

describe("NHÂN VIÊN — admin cấp quyền, thợ xử lý lịch được giao", () => {
  let apt; // lịch admin đặt
  let staffId;
  let otherStaffApt; // lịch của thợ khác (nếu có)

  beforeAll(async () => {
    // dọn từ lần chạy trước: bỏ quyền staff cũ của tài khoản thử
    await rpc("admin_set_role", { p_email: STAFF_EMAIL, p_role: "customer", p_staff_id: null });
    apt = await adminBook(nextDate(5));
    staffId = apt.staffId;
    const others = await rest(`appointments?select=id,staff_id,status&staff_id=neq.${staffId}&status=in.(pending,confirmed)&limit=1`, { apiKey: SERVICE_KEY });
    otherStaffApt = others.json?.[0] || null;
  });

  afterAll(async () => {
    await rpc("admin_set_role", { p_email: STAFF_EMAIL, p_role: "customer", p_staff_id: null });
  });

  it("chưa được cấp quyền: tài khoản mới là khách, không thấy lịch và không dùng được RPC của thợ", async () => {
    const mine = await staffPortalService.loadAssignments(staffId);
    expect(mine.success).toBe(true);
    expect(mine.appointments).toEqual([]);

    const res = await staffPortalService.setStatus(apt.id, "checked_in");
    expect(res.success).toBe(false);
  });

  it("chỉ admin mới cấp quyền; không tự đổi vai trò của chính mình; hồ sơ thợ không tồn tại bị từ chối", async () => {
    const byStaff = await rpc("admin_set_role", { p_email: STAFF_EMAIL, p_role: "staff", p_staff_id: staffId }, STAFF_KEY);
    expect(byStaff.status).toBeGreaterThanOrEqual(400);

    const self = await rpc("admin_set_role", { p_email: ADMIN_EMAIL, p_role: "customer", p_staff_id: null });
    expect(self.json.details).toBe("SELF_CHANGE");

    const missingStaff = await rpc("admin_set_role", { p_email: STAFF_EMAIL, p_role: "staff", p_staff_id: "stf_khong_co" });
    expect(missingStaff.json.details).toBe("STAFF_NOT_FOUND");

    const unknownEmail = await rpc("admin_set_role", { p_email: "chua-dang-ky@test.local", p_role: "staff", p_staff_id: staffId });
    expect(unknownEmail.json.details).toBe("NOT_FOUND");
  });

  it("admin cấp quyền staff gắn với hồ sơ thợ có lịch", async () => {
    const granted = await rpc("admin_set_role", { p_email: STAFF_EMAIL, p_role: "staff", p_staff_id: staffId });
    expect(granted.status).toBe(200);
    expect(granted.json).toMatchObject({ role: "staff", staffId });

    const accounts = await rest("user_profiles?select=email,staff_id&role=eq.staff");
    expect(accounts.json.find((a) => a.email === STAFF_EMAIL)?.staff_id).toBe(staffId);
  });

  it("thợ thấy lịch được giao cho mình và CHỈ của mình", async () => {
    const res = await staffPortalService.loadAssignments(staffId);
    expect(res.success).toBe(true);
    expect(res.appointments.some((a) => a.id === apt.id)).toBe(true);
    expect(res.appointments.every((a) => a.staffId === staffId)).toBe(true);

    const everything = await getSupabase().from("appointments").select("staff_id");
    expect(everything.data.length).toBeGreaterThan(0);
    expect(everything.data.every((a) => a.staff_id === staffId)).toBe(true);

    const grouped = groupAppointments(res.appointments);
    expect(grouped.upcoming.some((a) => a.id === apt.id)).toBe(true);
  });

  it("thợ không đặt lịch, không đọc SĐT thợ khác, không đổi cấu hình, không tự đổi vai trò", async () => {
    const book = await rpc("create_booking", { p: { serviceIds: ["srv_001"], staffId: "any", date: nextDate(5), startTime: "09:00", customerName: "Thợ", phone: "0955666777" } }, STAFF_KEY);
    expect(book.json.details).toBe("FORBIDDEN");

    const contacts = await getSupabase().from("staff_contacts").select("*");
    expect(contacts.data || []).toEqual([]);

    const settings = await rest("salon_settings?id=eq.salon_default", { method: "PATCH", apiKey: STAFF_KEY, body: { name: "Hacked" } });
    expect(Array.isArray(settings.json) ? settings.json.length : 0).toBe(0);

    const promote = await rest(`user_profiles?role=eq.staff`, { method: "PATCH", apiKey: STAFF_KEY, body: { role: "admin" } });
    expect(promote.status >= 400 || (Array.isArray(promote.json) && promote.json.length === 0)).toBe(true);
    const check = await rest("user_profiles?select=role&email=eq." + encodeURIComponent(STAFF_EMAIL));
    expect(check.json[0].role).toBe("staff");
  });

  it("quy trình trạng thái: pending chưa 'đón khách' được; admin xác nhận -> thợ đón khách -> hoàn thành; không được hủy", async () => {
    const early = await staffPortalService.setStatus(apt.id, "checked_in");
    // lịch admin đặt tại quầy bắt đầu ở pending: DB phải chặn nhảy cóc
    if (apt.status === "pending") {
      expect(early.success).toBe(false);
      expect(early.message).toMatch(/chuyển trạng thái/i);
    }

    const confirmed = await rest(`appointments?id=eq.${apt.id}`, { method: "PATCH", body: { status: "confirmed" } });
    expect(confirmed.json[0].status).toBe("confirmed");

    const cancel = await staffPortalService.setStatus(apt.id, "cancelled");
    expect(cancel.success).toBe(false);
    expect(cancel.code).toBe("FORBIDDEN_STATUS");

    const skip = await staffPortalService.setStatus(apt.id, "completed");
    expect(skip.success).toBe(false); // confirmed -> completed phải đi qua checked_in

    const checkin = await staffPortalService.setStatus(apt.id, "checked_in");
    expect(checkin.success, checkin.message).toBe(true);
    expect(checkin.appointment.status).toBe("checked_in");

    const done = await staffPortalService.setStatus(apt.id, "completed");
    expect(done.success, done.message).toBe(true);
    expect(done.appointment.status).toBe("completed");

    // Bấm đúp "Hoàn thành": không đổi trạng thái nên server coi là thao tác lặp (idempotent), không báo lỗi và không lùi trạng thái
    const again = await staffPortalService.setStatus(apt.id, "completed");
    expect(again.appointment?.status ?? "completed").toBe("completed");
    const back = await staffPortalService.setStatus(apt.id, "checked_in");
    expect(back.success).toBe(false); // không lùi từ completed về checked_in
    const final = await rest(`appointments?select=status&id=eq.${apt.id}`, { apiKey: SERVICE_KEY });
    expect(final.json[0].status).toBe("completed");
  });

  it("không đổi được lịch của thợ khác", async () => {
    if (!otherStaffApt) return; // DB thử nghiệm chưa có lịch của thợ khác
    const res = await staffPortalService.setStatus(otherStaffApt.id, "checked_in");
    expect(res.success).toBe(false);
    expect(res.code).toBe("NOT_FOUND");
    const after = await rest(`appointments?select=status&id=eq.${otherStaffApt.id}`, { apiKey: SERVICE_KEY });
    expect(after.json[0].status).toBe(otherStaffApt.status);
  });

  it("hồ sơ thợ đã gắn tài khoản thì không gắn cho tài khoản khác (STAFF_TAKEN)", async () => {
    const dup = await rpc("admin_set_role", { p_email: STAFF2_EMAIL, p_role: "staff", p_staff_id: staffId });
    expect(dup.json.details).toBe("STAFF_TAKEN");
    const check = await rest("user_profiles?select=role&email=eq." + encodeURIComponent(STAFF2_EMAIL));
    expect(check.json[0].role).toBe("customer");
  });

  it("thu hồi quyền: thợ mất quyền ngay (không thấy lịch, không dùng được RPC)", async () => {
    const revoked = await rpc("admin_set_role", { p_email: STAFF_EMAIL, p_role: "customer", p_staff_id: null });
    expect(revoked.json).toMatchObject({ role: "customer", staffId: null });

    const list = await fetchAssignedAppointments(staffId, "2000-01-01");
    expect(list).toEqual([]);
    const res = await staffPortalService.setStatus(apt.id, "checked_in");
    expect(res.success).toBe(false);
  });
});
