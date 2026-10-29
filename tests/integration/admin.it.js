/**
 * Tích hợp — vai trò ADMIN (access token của tài khoản có vai trò admin trong user_profiles): đồng bộ đầy đủ, CRUD qua RLS,
 * quy trình trạng thái, chống đè lịch ở tầng DB, ghi nhận thanh toán, cập nhật cấu hình.
 */
import { describe, it, expect } from "vitest";
import { store } from "../../src/core/store.js";
import { startSync, syncNow } from "../../src/core/sync.service.js";
import { getSupabase } from "../../src/lib/supabase.js";
import { bookingService } from "../../src/services/booking.service.js";
import { getSalonNow, dayOfWeekOf } from "../../src/utils/helpers.js";

function nextDate(dow, minDaysAhead = 3) {
  const [y, m, d] = getSalonNow().date.split("-").map(Number);
  for (let i = minDaysAhead; i < minDaysAhead + 21; i++) {
    const dt = new Date(Date.UTC(y, m - 1, d + i)).toISOString().slice(0, 10);
    if (dayOfWeek(dt) === dow) return dt;
  }
  throw new Error("không tìm được ngày");
}
const dayOfWeek = dayOfWeekOf;

const DATE = nextDate(4); // thứ Năm
const stamp = Date.now().toString(36);
const book = (over = {}) =>
  bookingService.createBooking(
    {
      serviceIds: ["srv_002"],
      staffId: "stf_003",
      date: DATE,
      startTime: "10:00",
      customerName: "Khách Admin IT",
      phone: "0911000222",
      email: "",
      notes: "",
      ...over
    },
    over.__asAdmin === false ? {} : { asAdmin: true }
  );

describe("ADMIN — đồng bộ đầy đủ", () => {
  it("tải khách hàng, lịch hẹn và cả SĐT nhân viên", async () => {
    expect(await startSync({ role: "admin" })).toBe(true);
    expect(store.staff.getAll().some((s) => s.phone)).toBe(true);
    expect(Array.isArray(store.customers.getAll())).toBe(true);
  });
});

describe("ADMIN — CRUD danh mục / dịch vụ / thợ / khách", () => {
  const catId = `cat_it_${stamp}`;
  const srvId = `srv_it_${stamp}`;
  const stfId = `stf_it_${stamp}`;
  const cusId = `cus_it_${stamp}`;

  it("danh mục: tạo, sửa, trùng slug bị DB chặn, xóa", async () => {
    const created = await store.categories.create({ id: catId, salonId: "salon_default", name: "Danh mục IT", slug: `it-${stamp}`, order: 9, status: "active", description: "x" });
    expect(created?.id).toBe(catId);
    expect(created.order).toBe(9);

    const updated = await store.categories.update(catId, { name: "Danh mục IT (sửa)" });
    expect(updated.name).toBe("Danh mục IT (sửa)");

    const dup = await store.categories.create({ id: `${catId}_2`, salonId: "salon_default", name: "Trùng slug", slug: `it-${stamp}`, order: 10, status: "active" });
    expect(dup).toBeNull();
    expect(store.categories.lastError.message).toMatch(/trùng/i);
  });

  it("dịch vụ: tạo (kiểm tra danh mục), sửa giá, tắt/bật, xóa cứng khi chưa có lịch", async () => {
    const created = await store.services.create({ id: srvId, salonId: "salon_default", categoryId: catId, category: `it-${stamp}`, name: "Dịch vụ IT", price: 100000, duration: 30, status: "active", description: "" });
    expect(created?.price).toBe(100000);

    expect((await store.services.update(srvId, { price: 120000 })).price).toBe(120000);
    expect((await store.services.toggleStatus(srvId)).status).toBe("inactive");
    expect((await store.services.toggleStatus(srvId)).status).toBe("active");

    // danh mục không tồn tại bị repo chặn trước khi gọi server
    expect(await store.services.create({ id: `${srvId}_x`, categoryId: "cat_khong_co", name: "X", price: 1000, duration: 10, status: "active" })).toBeNull();
  });

  it("nhân viên: mảng kỹ năng, ngày nghỉ, ca làm lưu và đọc lại đúng", async () => {
    const created = await store.staff.create({
      id: stfId, fullName: "Thợ IT", phone: "0900111222", position: "KTV",
      assignedServiceIds: [srvId], workingHours: { start: "09:00", end: "17:00" }, breakTime: { start: "12:00", end: "13:00" }, daysOff: [0, 6], status: "active"
    });
    expect(created.assignedServiceIds).toEqual([srvId]);
    expect(created.daysOff).toEqual([0, 6]);
    expect(created.breakTime).toEqual({ start: "12:00", end: "13:00" });
    expect(created.phone).toBe("0900111222");

    // Đổi kỹ năng: giữ nguyên SĐT trong cache; đổi riêng SĐT: chỉ ghi bảng staff_contacts
    const updated = await store.staff.update(stfId, { assignedServiceIds: [srvId, "srv_001"] });
    expect(updated.assignedServiceIds).toHaveLength(2);
    expect(updated.phone).toBe("0900111222");
    expect((await store.staff.update(stfId, { phone: "0900333444" })).phone).toBe("0900333444");

    // Đọc lại từ server: SĐT được gộp từ staff_contacts, và KHÔNG nằm trong bảng staff (cột extra là công khai)
    await syncNow();
    expect(store.staff.getById(stfId).phone).toBe("0900333444");
    const { data } = await getSupabase().from("staff").select("*").eq("id", stfId).single();
    expect(JSON.stringify(data)).not.toContain("0900333444");
  });

  it("khách hàng: tạo; số điện thoại trùng (khác định dạng) bị DB chặn", async () => {
    const created = await store.customers.create({ id: cusId, fullName: "Khách IT", phone: `0955${stamp.replace(/\D/g, "").padEnd(6, "1").slice(0, 6)}`, email: "", membershipTier: "standard", status: "active", notes: "" });
    expect(created?.id).toBe(cusId);
    const dup = await store.customers.create({ id: `${cusId}_2`, fullName: "Khách trùng", phone: created.phone.replace(/^0/, "+84"), email: "", membershipTier: "standard", status: "active", notes: "" });
    expect(dup).toBeNull();
    expect(store.customers.lastError.message).toMatch(/trùng/i);
  });

  it("dọn dữ liệu test: xóa thợ/dịch vụ/danh mục/khách tạo ở trên", async () => {
    expect((await store.staff.deleteStaff(stfId)).success).toBe(true);
    expect((await store.services.deleteService(srvId)).success).toBe(true);
    expect((await store.categories.deleteCategory(catId)).success).toBe(true);
    expect((await store.customers.deleteCustomer(cusId)).success).toBe(true);
  });
});

describe("ADMIN — lịch hẹn", () => {
  it("admin đặt tại quầy: không bắt cọc, chuyển trạng thái đúng quy trình", async () => {
    const res = await book();
    expect(res.success, res.message).toBe(true);
    const apt = res.appointment;
    expect(apt.depositAmount).toBe(0);
    expect(apt.paymentExpiresAt).toBeNull();

    for (const next of ["confirmed", "checked_in", "completed"]) {
      const r = await store.appointments.transitionStatus(apt.id, next);
      expect(r.success, r.message).toBe(true);
    }
    expect(store.appointments.getById(apt.id).status).toBe("completed");
  });

  it("DB chặn chuyển trạng thái sai kể cả khi cache client lỗi thời", async () => {
    const res = await book({ startTime: "12:30" });
    expect(res.success, res.message).toBe(true);
    // đi vòng qua kiểm tra phía client để mô phỏng cache cũ
    const bypass = await store.appointments.update(res.appointment.id, { status: "completed" });
    expect(bypass).toBeNull();
    expect(store.appointments.lastError.message).toMatch(/chuyển trạng thái/i);
  });

  it("DB chặn đè lịch (EXCLUDE) khi đổi giờ", async () => {
    const a = await book({ startTime: "14:00", phone: "0911000333" });
    const b = await book({ startTime: "16:30", phone: "0911000444" });
    expect(a.success && b.success).toBe(true);
    // ép bỏ qua kiểm tra phía client (cờ nội bộ) => phải do DB từ chối
    const moved = await store.appointments.update(b.appointment.id, { startTime: "14:30", endTime: "15:45" }, true);
    expect(moved).toBeNull();
    expect(store.appointments.lastError.message).toMatch(/trùng/i);
  });

  it("ghi nhận thanh toán tại quầy: đủ cọc thì tự xác nhận", async () => {
    // đặt như khách (không skipDeposit) để có cọc 30%
    const res = await bookingService.createBooking({
      serviceIds: ["srv_001"], staffId: "stf_001", date: nextDate(5), startTime: "11:00",
      customerName: "Khách cọc", phone: "0911000555", email: "", notes: ""
    });
    expect(res.success, res.message).toBe(true);
    expect(res.appointment.depositAmount).toBe(75000);

    const paid = await store.appointments.markPaid(res.appointment.id, 75000, "cash", "IT");
    expect(paid.success, paid.message).toBe(true);
    const apt = store.appointments.getById(res.appointment.id);
    expect(apt.status).toBe("confirmed");
    expect(apt.paymentStatus).toBe("partially_paid");
    expect(apt.paidAmount).toBe(75000);

    const bad = await store.appointments.markPaid(res.appointment.id, -5);
    expect(bad.success).toBe(false);
  });
});

describe("ADMIN — cấu hình salon", () => {
  it("cập nhật và khôi phục hotline qua RLS", async () => {
    const original = store.getSettings().hotline;
    const saved = await store.updateSettings({ hotline: "0900 000 000" });
    expect(saved?.hotline).toBe("0900 000 000");
    const restored = await store.updateSettings({ hotline: original });
    expect(restored?.hotline).toBe(original);
  });

  it("DB từ chối giá trị cấu hình vô lý (cọc 150%)", async () => {
    const res = await store.updateSettings({ depositPercent: 150 });
    expect(res).toBeNull();
    expect(store.lastError).toBeTruthy();
  });
});
