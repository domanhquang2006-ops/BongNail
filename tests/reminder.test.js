/**
 * Nhắc lịch hẹn: trạng thái thời gian của lịch trong Admin (services/reminder.service.js) và khung nổi
 * "sắp đến giờ hẹn" cho khách/thợ (components/reminder-banner.js, gắn cùng chuông thông báo).
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

const fetchNotifications = vi.fn();
const fetchUnreadCount = vi.fn();
const markNotificationsRead = vi.fn();
const emitDueReminders = vi.fn();

vi.mock("../src/core/config.js", async (importOriginal) => ({ ...(await importOriginal()), isRemote: () => true }));
vi.mock("../src/repositories/remote.repository.js", async (importOriginal) => ({
  ...(await importOriginal()),
  fetchNotifications: (...a) => fetchNotifications(...a),
  fetchUnreadCount: (...a) => fetchUnreadCount(...a),
  remoteApi: {
    markNotificationsRead: (...a) => markNotificationsRead(...a),
    emitDueReminders: (...a) => emitDueReminders(...a)
  }
}));

const { appointmentTiming, summarizeTimings } = await import("../src/services/reminder.service.js");
const { pickReminder, reminderText } = await import("../src/components/reminder-banner.js");
const { createNotificationBell } = await import("../src/components/notification-bell.js");
const { notificationService } = await import("../src/services/notification.service.js");

const apt = (over = {}) => ({ appointmentDate: "2026-11-13", startTime: "14:00", status: "confirmed", ...over });
// Giờ salon = UTC+7: 13/11/2026 05:00Z = 12:00, 06:30Z = 13:30, 07:10Z = 14:10
const at = (iso) => new Date(iso);

describe("appointmentTiming (Admin)", () => {
  it("hôm nay còn xa: today; còn tối đa 60 phút: soon; quá giờ: due", () => {
    expect(appointmentTiming(apt(), at("2026-11-13T05:00:00Z"))).toEqual({ kind: "today", minutes: 120 });
    expect(appointmentTiming(apt(), at("2026-11-13T06:30:00Z"))).toEqual({ kind: "soon", minutes: 30 });
    expect(appointmentTiming(apt(), at("2026-11-13T06:00:00Z"))).toEqual({ kind: "soon", minutes: 60 });
    expect(appointmentTiming(apt(), at("2026-11-13T07:00:00Z"))).toEqual({ kind: "due", minutes: 0 });
    expect(appointmentTiming(apt(), at("2026-11-13T07:10:00Z"))).toEqual({ kind: "due", minutes: 10 });
  });

  it("không phải hôm nay hoặc không còn cần chú ý thì null", () => {
    const now = at("2026-11-13T06:30:00Z");
    expect(appointmentTiming(apt({ appointmentDate: "2026-11-14" }), now)).toBeNull();
    expect(appointmentTiming(apt({ appointmentDate: "2026-11-12" }), now)).toBeNull();
    for (const status of ["cancelled", "completed", "checked_in"]) expect(appointmentTiming(apt({ status }), now)).toBeNull();
    expect(appointmentTiming(apt({ startTime: "" }), now)).toBeNull();
    expect(appointmentTiming(null, now)).toBeNull();
  });

  it("tính theo giờ salon, không theo múi giờ trình duyệt: 17:30Z ngày 12 đã là 00:30 ngày 13", () => {
    expect(appointmentTiming(apt({ startTime: "01:00" }), at("2026-11-12T17:30:00Z"))).toEqual({ kind: "soon", minutes: 30 });
  });

  it("summarizeTimings đếm theo loại, bỏ lịch hủy", () => {
    const now = at("2026-11-13T06:30:00Z");
    const list = [apt({ startTime: "18:00" }), apt({ startTime: "14:00" }), apt({ startTime: "13:00" }), apt({ status: "cancelled" })];
    expect(summarizeTimings(list, now)).toEqual({ today: 1, soon: 1, due: 1 });
  });
});

const reminder = (id, minutesAhead, over = {}) => ({
  id,
  kind: "reminder_1h",
  title: "Sắp đến giờ hẹn",
  body: "",
  link: "/me",
  read: false,
  createdAt: new Date().toISOString(),
  data: { audience: "customer", startTime: "14:00", bookingCode: "BB123", startAt: new Date(Date.now() + minutesAhead * 60000).toISOString() },
  ...over
});

describe("pickReminder / reminderText", () => {
  it("chọn nhắc chưa đọc, trong khoảng hiển thị, sắp đến giờ nhất", () => {
    const items = [reminder(1, 50), reminder(2, 20), reminder(3, 30, { read: true }), reminder(4, 200), reminder(5, -40)];
    expect(pickReminder(items)?.id).toBe(2);
  });

  it("còn trong 15 phút sau giờ hẹn vẫn hiện; quá hơn thì ẩn; thông báo khác loại bị bỏ", () => {
    expect(pickReminder([reminder(1, -10)])?.id).toBe(1);
    expect(pickReminder([reminder(1, -16)])).toBeNull();
    expect(pickReminder([reminder(1, 20, { kind: "booking_new" })])).toBeNull();
    expect(pickReminder([])).toBeNull();
  });

  it("câu chữ theo người nhận: khách đến đúng giờ, thợ chuẩn bị đón khách", () => {
    expect(reminderText(reminder(1, 52))).toMatch(/Còn 5[12] phút nữa đến lịch hẹn lúc 14:00/);
    const staff = reminder(2, 30, { data: { audience: "staff", startTime: "14:00", customerName: "Nguyễn A", startAt: new Date(Date.now() + 30 * 60000).toISOString() } });
    expect(reminderText(staff)).toMatch(/Chuẩn bị đón Nguyễn A lúc 14:00/);
    expect(reminderText(reminder(3, 0))).toContain("Đã đến giờ hẹn 14:00");
  });
});

const tick = () => new Promise((r) => setTimeout(r, 0));
const flush = async () => {
  for (let i = 0; i < 6; i++) await tick();
};

let bell;
async function mount(items) {
  fetchNotifications.mockResolvedValue(items);
  fetchUnreadCount.mockResolvedValue(items.filter((i) => !i.read).length);
  bell = createNotificationBell();
  document.body.appendChild(bell.root);
  await flush();
}

beforeEach(() => {
  notificationService._reset();
  document.body.innerHTML = "";
  [fetchNotifications, fetchUnreadCount, markNotificationsRead, emitDueReminders].forEach((fn) => fn.mockReset());
  markNotificationsRead.mockResolvedValue(1);
  emitDueReminders.mockResolvedValue(0);
});
afterEach(() => {
  bell?.destroy();
  bell = null;
  notificationService._reset();
});

describe("khung nổi nhắc giờ (gắn cùng chuông)", () => {
  it("có nhắc 1 giờ chưa đọc: hiện khung đính cố định; hỏi thông báo lần nào cũng gọi tạo nhắc đến hạn", async () => {
    await mount([reminder(7, 40)]);
    const box = document.getElementById("bb-reminder-banner");
    expect(box.hidden).toBe(false);
    expect(box.textContent).toContain("Mời bạn đến đúng giờ");
    expect(emitDueReminders).toHaveBeenCalled();
  });

  it("bấm Đã biết: ẩn ngay và đánh dấu đã đọc trên server", async () => {
    await mount([reminder(7, 40)]);
    document.querySelector("#bb-reminder-banner .rb-ok").click();
    expect(document.getElementById("bb-reminder-banner").hidden).toBe(true);
    expect(markNotificationsRead).toHaveBeenCalledWith([7]);
  });

  it("không có nhắc (ví dụ Admin) hoặc nhắc đã đọc: khung ẩn", async () => {
    await mount([{ ...reminder(1, 40), kind: "booking_new" }, reminder(2, 30, { read: true })]);
    expect(document.getElementById("bb-reminder-banner").hidden).toBe(true);
  });

  it("lỗi khi tạo nhắc đến hạn không làm hỏng việc tải thông báo", async () => {
    emitDueReminders.mockRejectedValue(new Error("mạng"));
    await mount([reminder(7, 40)]);
    expect(document.getElementById("bb-reminder-banner").hidden).toBe(false);
    expect(bell.state.error).toBe(false);
  });

  it("hủy chuông thì gỡ luôn khung; dựng lại không nhân đôi khung", async () => {
    await mount([reminder(7, 40)]);
    bell.destroy();
    expect(document.getElementById("bb-reminder-banner")).toBeNull();
    await mount([reminder(7, 40)]);
    expect(document.querySelectorAll("#bb-reminder-banner")).toHaveLength(1);
  });
});
