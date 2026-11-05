/**
 * Cổng nhân viên: quy tắc nút theo trạng thái (service) và giao diện /staff/ (jsdom).
 * Tài khoản và truy vấn lịch được giả lập; DOM, toast thật.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";

let account = null;
let accountStatus = "ready";
const loginWithPassword = vi.fn();
const logout = vi.fn();
const refreshAccount = vi.fn();
const accountListeners = [];
const loadAssignments = vi.fn();
const setStatus = vi.fn();

vi.mock("../src/core/config.js", async (importOriginal) => ({
  ...(await importOriginal()),
  isRemote: () => true
}));
vi.mock("../src/services/account.service.js", () => ({
  getAccount: () => account,
  getAccountStatus: () => accountStatus,
  startAccount: vi.fn().mockResolvedValue(null),
  onAccountChange: (fn) => accountListeners.push(fn),
  loginWithPassword,
  logout,
  refreshAccount
}));
vi.mock("../src/services/staff-portal.service.js", async (importOriginal) => {
  const real = await importOriginal();
  return { ...real, staffPortalService: { loadAssignments, setStatus } };
});

const { addDays, nextActionFor, groupAppointments } = await vi.importActual(
  "../src/services/staff-portal.service.js"
);
const { StaffPortal, paymentLabel } = await import("../src/staff/portal.js");
const { getSalonNow } = await import("../src/utils/helpers.js");

const TODAY = getSalonNow().date;
const apt = (over = {}) => ({
  id: "apt_1",
  customerName: "Nguyễn Mai",
  phone: "0911 222 333",
  appointmentDate: TODAY,
  startTime: "10:00",
  endTime: "11:00",
  status: "confirmed",
  servicesSnapshot: [{ name: "Gội đầu dưỡng sinh" }],
  notes: "Làm nhẹ tay",
  depositAmount: 75000,
  paidAmount: 75000,
  paymentStatus: "partially_paid",
  ...over
});

const tick = () => new Promise((resolve) => setTimeout(resolve, 0));
const flush = async () => {
  for (let i = 0; i < 5; i++) await tick();
};

describe("quy tắc nút của thợ (nextActionFor)", () => {
  it("confirmed hôm nay -> Khách đã đến; checked_in -> Hoàn thành", () => {
    expect(nextActionFor(apt({ status: "confirmed" }), TODAY)).toMatchObject({ next: "checked_in", label: "Khách đã đến", disabled: false });
    expect(nextActionFor(apt({ status: "checked_in" }), TODAY)).toMatchObject({ next: "completed", label: "Hoàn thành", disabled: false });
  });

  it("lịch confirmed của ngày mai: nút bị khóa kèm lý do", () => {
    const action = nextActionFor(apt({ appointmentDate: addDays(TODAY, 1) }), TODAY);
    expect(action.disabled).toBe(true);
    expect(action.hint).toMatch(/từ ngày hẹn/);
  });

  it("pending / completed / cancelled không có nút", () => {
    ["pending", "completed", "cancelled", "no_show"].forEach((status) => expect(nextActionFor(apt({ status }), TODAY)).toBeNull());
  });
});

describe("groupAppointments", () => {
  it("chia hôm nay / sắp tới / đã qua và sắp theo thời gian", () => {
    const list = [
      apt({ id: "c", appointmentDate: addDays(TODAY, 2), startTime: "09:00" }),
      apt({ id: "a", startTime: "14:00" }),
      apt({ id: "b", startTime: "09:30" }),
      apt({ id: "old1", appointmentDate: addDays(TODAY, -3) }),
      apt({ id: "old2", appointmentDate: addDays(TODAY, -1) })
    ];
    const g = groupAppointments(list, TODAY);
    expect(g.today.map((a) => a.id)).toEqual(["b", "a"]);
    expect(g.upcoming.map((a) => a.id)).toEqual(["c"]);
    expect(g.history.map((a) => a.id)).toEqual(["old2", "old1"]); // mới nhất trước
  });

  it("lịch tương lai đã hủy/hoàn thành không nằm ở Sắp tới mà vào Lịch sử; hôm nay giữ đủ", () => {
    const list = [
      apt({ id: "act", appointmentDate: addDays(TODAY, 1), status: "confirmed" }),
      apt({ id: "can", appointmentDate: addDays(TODAY, 2), status: "cancelled" }),
      apt({ id: "done", appointmentDate: addDays(TODAY, 3), status: "completed" }),
      apt({ id: "todayCancelled", status: "cancelled" })
    ];
    const g = groupAppointments(list, TODAY);
    expect(g.upcoming.map((a) => a.id)).toEqual(["act"]);
    expect(g.history.map((a) => a.id)).toEqual(["done", "can"]);
    expect(g.today.map((a) => a.id)).toEqual(["todayCancelled"]);
  });

  it("addDays không lệch múi giờ và qua tháng", () => {
    expect(addDays("2026-11-30", 1)).toBe("2026-12-01");
    expect(addDays("2026-03-01", -1)).toBe("2026-02-28");
  });
});

describe("paymentLabel", () => {
  it("cho thợ biết có phải thu tiền tại quầy không", () => {
    expect(paymentLabel(apt({ paymentStatus: "paid" }))).toBe("Đã thanh toán đủ");
    expect(paymentLabel(apt())).toMatch(/Đã cọc/);
    expect(paymentLabel(apt({ paymentStatus: "unpaid", paidAmount: 0 }))).toBe("Chờ khách đặt cọc");
    expect(paymentLabel(apt({ paymentStatus: "unpaid", depositAmount: 0 }))).toBe("Thanh toán tại quầy");
  });
});

describe("giao diện /staff/", () => {
  let root;
  beforeEach(() => {
    document.body.innerHTML = '<div id="staff-app"></div>';
    root = document.getElementById("staff-app");
    account = null;
    accountStatus = "ready";
    accountListeners.length = 0;
    [loginWithPassword, logout, refreshAccount, loadAssignments, setStatus].forEach((fn) => fn.mockReset());
    loadAssignments.mockResolvedValue({ success: true, appointments: [] });
  });

  const staffProfile = { userId: "u1", role: "staff", staffId: "stf_001", fullName: "Thợ Ánh", email: "tho@example.com" };
  const start = async () => {
    const portal = new StaffPortal({ root, pollMs: 1e9 });
    await portal.start();
    await flush();
    return portal;
  };

  it("đọc tài khoản lỗi (phiên có thể còn): hiện nút Thử lại, KHÔNG hiện form đăng nhập; thử lại thành công thì vào cổng", async () => {
    accountStatus = "error";
    await start();
    expect(document.getElementById("sp-login-form")).toBeNull();
    expect(document.getElementById("sp-account-retry")).toBeTruthy();

    refreshAccount.mockImplementation(async () => {
      account = staffProfile;
      accountStatus = "ready";
      return account;
    });
    document.getElementById("sp-account-retry").click();
    await flush();
    expect(refreshAccount).toHaveBeenCalledTimes(1);
    expect(document.getElementById("sp-login-form")).toBeNull();
    expect(document.getElementById("sp-role-pill")).toBeTruthy();
  });

  it("chưa đăng nhập: hiện form đăng nhập; sai mật khẩu hiện lỗi", async () => {
    await start();
    expect(document.getElementById("sp-login-form")).toBeTruthy();

    loginWithPassword.mockResolvedValue({ success: false, message: "Email hoặc mật khẩu không đúng." });
    document.getElementById("sp-email").value = "tho@example.com";
    document.getElementById("sp-password").value = "sai";
    document.getElementById("sp-login-form").dispatchEvent(new Event("submit", { cancelable: true, bubbles: true }));
    await flush();
    expect(root.querySelector(".sp-error").textContent).toBe("Email hoặc mật khẩu không đúng.");
  });

  it.each([
    ["admin", "/admin"],
    ["customer", "/booking.html"]
  ])("đăng nhập ở cổng thợ bằng tài khoản %s: chuyển tới %s", async (role, path) => {
    const navigate = vi.fn();
    const portal = new StaffPortal({ root, pollMs: 1e9, navigate });
    await portal.start();
    await flush();
    loginWithPassword.mockResolvedValue({ success: true, profile: { role, email: "x@example.com" } });
    document.getElementById("sp-email").value = "x@example.com";
    document.getElementById("sp-password").value = "mat-khau-123";
    document.getElementById("sp-login-form").dispatchEvent(new Event("submit", { cancelable: true, bubbles: true }));
    await flush();
    expect(navigate).toHaveBeenCalledWith(path);
  });

  it.each([
    ["customer", "/booking.html"],
    ["admin", "/admin"]
  ])("đã đăng nhập bằng tài khoản %s: mở /staff/ tự chuyển tới %s, không tải lịch", async (role, path) => {
    account = { role, email: "x@example.com", staffId: null };
    const navigate = vi.fn();
    const portal = new StaffPortal({ root, pollMs: 1e9, navigate });
    await portal.start();
    await flush();
    expect(navigate).toHaveBeenCalledTimes(1);
    expect(navigate).toHaveBeenCalledWith(path);
    expect(loadAssignments).not.toHaveBeenCalled();
  });

  it("role staff nhưng thiếu hồ sơ thợ: giữ thông báo, không chuyển trang", async () => {
    account = { role: "staff", email: "tho@example.com", staffId: null };
    const navigate = vi.fn();
    const portal = new StaffPortal({ root, pollMs: 1e9, navigate });
    await portal.start();
    await flush();
    expect(navigate).not.toHaveBeenCalled();
    expect(root.textContent).toContain("chưa được cấp quyền nhân viên");
    expect(loadAssignments).not.toHaveBeenCalled();
  });

  it("quay lại tab: đọc lại vai trò; admin vừa cấp quyền thợ thì cổng tự vẽ lại, không cần tải lại trang", async () => {
    account = { role: "customer", email: "tho@example.com", staffId: null };
    const navigate = vi.fn();
    const portal = new StaffPortal({ root, pollMs: 1e9, navigate });
    await portal.start();
    await flush();
    expect(navigate).toHaveBeenCalledWith("/booking.html");

    // giả lập: admin đổi vai trò, lần đọc lại báo hồ sơ mới => account.service gọi các trình nghe
    refreshAccount.mockImplementation(async () => {
      account = staffProfile;
      accountListeners.forEach((fn) => fn(account));
      return account;
    });
    Object.defineProperty(document, "visibilityState", { value: "visible", configurable: true });
    document.dispatchEvent(new Event("visibilitychange"));
    await flush();

    expect(refreshAccount).toHaveBeenCalled();
    expect(loadAssignments).toHaveBeenCalledWith("stf_001");
    expect(root.querySelector('[data-tab="today"]')).toBeTruthy();
  });

  it("staff: tải lịch của đúng hồ sơ thợ và vẽ thẻ theo tab", async () => {
    account = staffProfile;
    loadAssignments.mockResolvedValue({
      success: true,
      appointments: [apt({ id: "a1" }), apt({ id: "a2", appointmentDate: addDays(TODAY, 1), status: "pending" }), apt({ id: "a3", appointmentDate: addDays(TODAY, -2), status: "completed" })]
    });
    await start();
    expect(loadAssignments).toHaveBeenCalledWith("stf_001");
    expect(root.textContent).toContain("Thợ Ánh");
    expect(root.querySelectorAll(".sp-appointment")).toHaveLength(1); // tab Hôm nay
    expect(root.querySelector(".sp-customer").textContent).toBe("Nguyễn Mai");
    expect(root.querySelector(".sp-phone").getAttribute("href")).toBe("tel:0911222333");

    root.querySelector('[data-tab="upcoming"]').click();
    expect(root.querySelector(".sp-appointment").textContent).toContain("Chờ salon xác nhận");
    expect(root.querySelector("[data-action]")).toBeNull();

    root.querySelector('[data-tab="history"]').click();
    expect(root.querySelectorAll(".sp-appointment")).toHaveLength(1);
  });

  it("bấm 2 lần mới gửi: lần 1 chỉ hỏi lại, lần 2 gọi setStatus(id, 'checked_in') một lần", async () => {
    account = staffProfile;
    loadAssignments.mockResolvedValue({ success: true, appointments: [apt()] });
    setStatus.mockResolvedValue({ success: true, appointment: { id: "apt_1", status: "checked_in" } });
    await start();

    root.querySelector("[data-action]").click();
    expect(setStatus).not.toHaveBeenCalled();
    expect(root.querySelector("[data-action]").textContent).toMatch(/Bấm lại để xác nhận/);

    root.querySelector("[data-action]").click();
    await flush();
    expect(setStatus).toHaveBeenCalledTimes(1);
    expect(setStatus).toHaveBeenCalledWith("apt_1", "checked_in");
    // sau khi khách đã đến, nút chuyển thành Hoàn thành
    expect(root.querySelector("[data-action]").dataset.action).toBe("completed");
  });

  it("server từ chối: không đổi trạng thái hiển thị", async () => {
    account = staffProfile;
    loadAssignments.mockResolvedValue({ success: true, appointments: [apt()] });
    setStatus.mockResolvedValue({ success: false, message: "Không thể chuyển trạng thái từ pending sang completed" });
    await start();
    root.querySelector("[data-action]").click();
    root.querySelector("[data-action]").click();
    await flush();
    expect(root.querySelector(".badge").textContent).toBe("Đã xác nhận");
  });

  it("lịch confirmed của ngày mai: nút bị khóa", async () => {
    account = staffProfile;
    loadAssignments.mockResolvedValue({ success: true, appointments: [apt({ appointmentDate: addDays(TODAY, 1) })] });
    await start();
    root.querySelector('[data-tab="upcoming"]').click();
    expect(root.querySelector("[data-action]").disabled).toBe(true);
  });

  it("mất mạng khi tải: giữ dữ liệu cũ và báo trạng thái", async () => {
    account = staffProfile;
    loadAssignments.mockResolvedValueOnce({ success: true, appointments: [apt()] });
    const portal = await start();
    loadAssignments.mockResolvedValue({ success: false, appointments: [], isNetwork: true, message: "x" });
    await portal.refresh();
    expect(root.querySelectorAll(".sp-appointment")).toHaveLength(1);
    expect(root.querySelector(".sp-status").textContent).toMatch(/Mất kết nối/);
  });

  it("đăng xuất ở tab khác: tự về form đăng nhập", async () => {
    account = staffProfile;
    await start();
    account = null;
    accountListeners.forEach((fn) => fn(null));
    expect(document.getElementById("sp-login-form")).toBeTruthy();
  });
});
