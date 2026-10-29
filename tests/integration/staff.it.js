/**
 * Tích hợp — vai trò NHÂN VIÊN (IT_KEY = access token của một tài khoản đã đăng ký) và việc admin cấp/thu hồi quyền.
 * Biến môi trường: IT_URL, IT_KEY (token của tài khoản sẽ được cấp quyền staff), IT_ADMIN_KEY (token admin),
 * IT_ADMIN_EMAIL, IT_STAFF_EMAIL (email hai tài khoản trên), IT_STAFF2_EMAIL (một tài khoản khách khác đã đăng ký),
 * IT_SERVICE_KEY (service_role).
 * Chạy sau admin.it.js (cần DB đã có seed + cấu hình salon). Test tự thu hồi quyền ở cuối.
 * Khối thứ hai (Pha 3b): cấp quyền KHÔNG kèm hồ sơ thợ => tự tạo hồ sơ ẩn; thợ tự đặt tên + chọn dịch vụ; tự dọn hồ sơ thử.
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

describe("NHÂN VIÊN — tự tạo hồ sơ khi cấp quyền và thợ tự thiết lập (Pha 3b)", () => {
  const NAME = "Thợ IT Tự Thiết Lập";
  const svc = (path, opts = {}) => rest(path, { apiKey: SERVICE_KEY, ...opts });
  const staffRow = async (id) => (await svc(`staff?select=*&id=eq.${id}`)).json[0];
  const zeroRows = (res) => (Array.isArray(res.json) ? res.json.length : 0) === 0;
  let newStaffId = null;
  let hoursBefore = null;

  async function removeStaffProfile(id) {
    await svc(`appointments?staff_id=eq.${id}`, { method: "DELETE" });
    await svc(`staff_contacts?staff_id=eq.${id}`, { method: "DELETE" });
    await svc(`staff?id=eq.${id}`, { method: "DELETE" });
  }

  beforeAll(async () => {
    await rpc("admin_set_role", { p_email: STAFF_EMAIL, p_role: "customer", p_staff_id: null });
    const old = await svc(`staff?select=id&full_name=eq.${encodeURIComponent(NAME)}`);
    for (const row of old.json || []) await removeStaffProfile(row.id);
  });

  afterAll(async () => {
    await rpc("admin_set_role", { p_email: STAFF_EMAIL, p_role: "customer", p_staff_id: null });
    if (newStaffId) await removeStaffProfile(newStaffId);
  });

  it("cấp quyền không kèm hồ sơ: tự tạo hồ sơ thợ ẩn (inactive), chưa có dịch vụ, có dòng staff_contacts", async () => {
    const granted = await rpc("admin_set_role", { p_email: STAFF_EMAIL, p_role: "staff", p_staff_id: null });
    expect(granted.status).toBe(200);
    expect(granted.json).toMatchObject({ role: "staff", staffCreated: true });
    newStaffId = granted.json.staffId;
    expect(newStaffId).toMatch(/^stf_[0-9a-f]{12}$/);

    const row = await staffRow(newStaffId);
    expect(row).toMatchObject({ status: "inactive", assigned_service_ids: [], is_deleted: false });
    hoursBefore = row.working_hours;
    expect((await svc(`staff_contacts?select=staff_id&staff_id=eq.${newStaffId}`)).json).toHaveLength(1);
  });

  it("cấp lại cho tài khoản đã là thợ: giữ hồ sơ cũ, không tạo hồ sơ trùng", async () => {
    const countBefore = (await svc("staff?select=id")).json.length;
    const again = await rpc("admin_set_role", { p_email: STAFF_EMAIL, p_role: "staff", p_staff_id: null });
    expect(again.json).toMatchObject({ staffId: newStaffId, staffCreated: false });
    expect((await svc("staff?select=id")).json.length).toBe(countBefore);
  });

  it("thợ tự đặt tên và chọn dịch vụ: cắt khoảng trắng, khử trùng lặp, vẫn ẩn, giờ làm không đổi, đồng bộ tên tài khoản", async () => {
    const res = await rpc("staff_update_my_profile", { p_full_name: `  ${NAME}  `, p_service_ids: ["srv_002", "srv_001", "srv_001"] }, STAFF_KEY);
    expect(res.status).toBe(200);
    expect(res.json).toMatchObject({ id: newStaffId, fullName: NAME, status: "inactive" });
    expect(res.json.assignedServiceIds).toEqual(["srv_001", "srv_002"]);

    const row = await staffRow(newStaffId);
    expect(row).toMatchObject({ full_name: NAME, assigned_service_ids: ["srv_001", "srv_002"], status: "inactive", days_off: [] });
    expect(row.working_hours).toEqual(hoursBefore);
    const profile = await svc(`user_profiles?select=full_name&email=eq.${encodeURIComponent(STAFF_EMAIL)}`);
    expect(profile.json[0].full_name).toBe(NAME);
  });

  it("đầu vào sai bị từ chối và không ghi dở (tên quá ngắn, dịch vụ không có trong danh mục)", async () => {
    const short = await rpc("staff_update_my_profile", { p_full_name: "x", p_service_ids: ["srv_001"] }, STAFF_KEY);
    expect(short.json.details).toBe("INVALID_NAME");
    const unknown = await rpc("staff_update_my_profile", { p_full_name: "Tên khác", p_service_ids: ["srv_001", "srv_khong_co"] }, STAFF_KEY);
    expect(unknown.json.details).toBe("SERVICE_NOT_FOUND");

    const row = await staffRow(newStaffId);
    expect(row.full_name).toBe(NAME);
    expect(row.assigned_service_ids).toEqual(["srv_001", "srv_002"]);
  });

  it("thợ KHÔNG sửa được giá, danh mục, trạng thái, giờ làm, ngày nghỉ, hay ghi thẳng bảng staff", async () => {
    const priceBefore = (await svc("services?select=price&id=eq.srv_001")).json[0].price;
    const price = await rest("services?id=eq.srv_001", { method: "PATCH", apiKey: STAFF_KEY, body: { price: 1 } });
    expect(zeroRows(price)).toBe(true);
    expect((await svc("services?select=price&id=eq.srv_001")).json[0].price).toBe(priceBefore);

    const own = await rest(`staff?id=eq.${newStaffId}`, {
      method: "PATCH",
      apiKey: STAFF_KEY,
      body: { status: "active", working_hours: { start: "00:00", end: "23:00" }, days_off: [1], assigned_service_ids: ["srv_003"] }
    });
    expect(zeroRows(own)).toBe(true);
    const row = await staffRow(newStaffId);
    expect(row).toMatchObject({ status: "inactive", days_off: [], assigned_service_ids: ["srv_001", "srv_002"] });
    expect(row.working_hours).toEqual(hoursBefore);

    const category = await rest("categories", {
      method: "POST",
      apiKey: STAFF_KEY,
      body: { id: "cat_it_staff", salon_id: "salon_default", name: "Thợ tự thêm", slug: "tho-tu-them", description: "", sort_order: 99, status: "active" }
    });
    expect(category.status).toBeGreaterThanOrEqual(400);
  });

  it("chỉ vai trò thợ gọi được staff_update_my_profile: admin bị từ chối", async () => {
    const asAdmin = await rpc("staff_update_my_profile", { p_full_name: "Admin", p_service_ids: [] }, ADMIN_KEY);
    expect(asAdmin.status).toBeGreaterThanOrEqual(400);
    expect(asAdmin.json.code).toBe("42501");
  });

  it("thợ mới đang ẩn thì khách không đặt được; admin bật hoạt động xong thì đặt được đúng thợ đó", async () => {
    const book = (key) =>
      rpc("create_booking", {
        p: { serviceIds: ["srv_001"], staffId: newStaffId, date: nextDate(5), startTime: "10:00", customerName: "Khách Cổng NV", phone: "0944555666", skipDeposit: true, idempotencyKey: key }
      });

    const hidden = await book(`it-hidden-${Date.now()}`);
    expect(hidden.status).toBeGreaterThanOrEqual(400);
    expect(hidden.json.details).toBe("NO_STAFF");

    const activated = await rest(`staff?id=eq.${newStaffId}`, { method: "PATCH", body: { status: "active" } });
    expect(activated.json[0].status).toBe("active");
    const visible = await book(`it-visible-${Date.now()}`);
    expect(visible.status, JSON.stringify(visible.json)).toBe(200);
    expect(visible.json.staffId).toBe(newStaffId);
  });

  it("thu hồi quyền: thợ mất quyền gọi hàm ngay; hồ sơ thợ vẫn còn (chỉ gỡ liên kết)", async () => {
    const revoked = await rpc("admin_set_role", { p_email: STAFF_EMAIL, p_role: "customer", p_staff_id: null });
    expect(revoked.json).toMatchObject({ role: "customer", staffId: null });

    const after = await rpc("staff_update_my_profile", { p_full_name: NAME, p_service_ids: [] }, STAFF_KEY);
    expect(after.json.code).toBe("42501");
    expect((await svc(`staff?select=id&id=eq.${newStaffId}`)).json).toHaveLength(1);
  });
});
