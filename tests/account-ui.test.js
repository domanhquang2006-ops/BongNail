/**
 * Giao diện tài khoản khách (pages/account.ui.js): nút header, hộp thoại Đăng nhập/Đăng ký, hộp thoại Hồ sơ.
 * services/account.service.js được giả lập; modal và toast dùng bản thật trên jsdom.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";

let account = null;
let accountStatus = "ready";
const refreshAccount = vi.fn();
const loginWithPassword = vi.fn();
const registerCustomer = vi.fn();
const saveProfile = vi.fn();
const logout = vi.fn();

vi.mock("../src/services/account.service.js", () => ({
  getAccount: () => account,
  getAccountStatus: () => accountStatus,
  refreshAccount,
  loginWithPassword,
  registerCustomer,
  saveProfile,
  logout
}));

const { AccountUI, shortName } = await import("../src/pages/account.ui.js");

const tick = () => new Promise((resolve) => setTimeout(resolve, 0));
const submit = (id) => document.getElementById(id).dispatchEvent(new Event("submit", { cancelable: true, bubbles: true }));
const type = (id, value) => {
  document.getElementById(id).value = value;
};
const profile = (role = "customer", over = {}) => ({ userId: "u1", role, fullName: "Nguyễn Mai", phone: "0911222333", email: "mai@example.com", ...over });

/** Promise đã xong chưa (không chờ) */
async function settled(promise) {
  const pending = Symbol("pending");
  return (await Promise.race([promise, tick().then(() => pending)])) !== pending;
}

beforeEach(() => {
  document.body.innerHTML = '<span id="account-area"></span>';
  account = null;
  accountStatus = "ready";
  [loginWithPassword, registerCustomer, saveProfile, logout, refreshAccount].forEach((fn) => fn.mockReset());
});

const makeUI = (opts = {}) => new AccountUI({ mountEl: document.getElementById("account-area"), ...opts });

describe("nút tài khoản ở header", () => {
  it("chưa đăng nhập: nút Đăng nhập mở hộp thoại đăng nhập (tab Đăng nhập đang chọn)", () => {
    const ui = makeUI();
    ui.renderHeader(null);
    const btn = document.getElementById("btn-account-login");
    expect(btn.textContent).toBe("Đăng nhập");
    btn.click();
    expect(document.getElementById("auth-login-form").classList.contains("d-none")).toBe(false);
    expect(document.getElementById("auth-register-form").classList.contains("d-none")).toBe(true);
    expect(document.getElementById("auth-tab-login").classList.contains("is-active")).toBe(true);
  });

  it("máy còn phiên đã lưu và đang xác nhận (loading): hiện khung chờ, KHÔNG hiện nút Đăng nhập", () => {
    accountStatus = "loading";
    makeUI().renderHeader(null);
    expect(document.getElementById("btn-account-login")).toBeNull();
    expect(document.querySelector(".ah-account-wait").getAttribute("aria-busy")).toBe("true");
  });

  it("đọc tài khoản lỗi (error): hiện nút Thử lại; bấm thì đọc lại tài khoản; không hiện Đăng nhập", async () => {
    accountStatus = "error";
    makeUI().renderHeader(null);
    expect(document.getElementById("btn-account-login")).toBeNull();
    const retry = document.getElementById("btn-account-retry");
    expect(retry.textContent).toBe("Thử lại");
    refreshAccount.mockResolvedValue(null);
    retry.click();
    await tick();
    expect(refreshAccount).toHaveBeenCalledTimes(1);
    expect(retry.disabled).toBe(false); // vẫn lỗi: cho bấm lại
  });

  it("đã đăng nhập: hiện tên ngắn gọn và mở hộp thoại hồ sơ", () => {
    account = profile("customer", { fullName: "Nguyễn Thị Phương Mai Lan Anh" });
    const ui = makeUI();
    ui.renderHeader(account);
    const btn = document.getElementById("btn-account-menu");
    expect(btn.textContent).toContain("…");
    expect(shortName({ fullName: "", email: "abc@x.com" })).toBe("abc");
    btn.click();
    // Menu thả xuống: mở khi bấm nút; không còn mục "Chỉnh sửa thông tin" (sửa hồ sơ ở Trang của tôi); hộp thoại hồ sơ vẫn mở được
    const menu = document.getElementById("account-menu");
    expect(menu.hidden).toBe(false);
    expect(btn.getAttribute("aria-expanded")).toBe("true");
    expect(document.getElementById("menu-edit-profile")).toBeNull();
    ui.openAccountModal();
    expect(document.getElementById("profile-form")).toBeTruthy();
  });

  it("menu theo vai trò: khách có Trang của tôi; admin có nút vào quản trị; thợ có cổng nhân viên + hồ sơ công khai", () => {
    account = profile("customer");
    makeUI().renderHeader(account);
    expect(document.getElementById("menu-my-page").getAttribute("href")).toBe("/me");
    expect(document.getElementById("menu-open-admin")).toBeNull();
    expect(document.getElementById("btn-role-entry")).toBeNull();

    document.body.innerHTML = '<span id="account-area"></span>';
    account = profile("admin");
    makeUI().renderHeader(account);
    expect(document.getElementById("menu-open-admin").getAttribute("href")).toBe("/admin");
    expect(document.getElementById("btn-role-entry").getAttribute("href")).toBe("/admin");
    expect(document.getElementById("menu-my-page")).toBeNull();

    document.body.innerHTML = '<span id="account-area"></span>';
    account = profile("staff", { staffId: "stf_001" });
    makeUI().renderHeader(account);
    expect(document.getElementById("menu-open-staff").getAttribute("href")).toBe("/staff/");
    expect(document.getElementById("menu-public-profile").getAttribute("href")).toBe("/team?s=stf_001");
    expect(document.querySelector('a[href="/admin"]')).toBeNull();
  });

  it("menu có mục Tin nhắn (/chat) cho khách và thợ, admin thì không", () => {
    for (const [role, extra, expected] of [["customer", {}, true], ["staff", { staffId: "stf_001" }, true], ["admin", {}, false]]) {
      document.body.innerHTML = '<span id="account-area"></span>';
      account = profile(role, extra);
      makeUI().renderHeader(account);
      const item = document.getElementById("menu-chat");
      expect(Boolean(item), role).toBe(expected);
      if (expected) expect(item.getAttribute("href")).toBe("/chat");
    }
  });

  it("mọi vai trò đều có mục Giao diện sáng/tối trong menu: bấm đổi data-theme, có icon mặt trời và trăng", () => {
    ["customer", "admin", "staff"].forEach((role) => {
      document.body.innerHTML = '<span id="account-area"></span>';
      document.documentElement.dataset.theme = "dark";
      account = profile(role, role === "staff" ? { staffId: "stf_001" } : {});
      makeUI().renderHeader(account);
      const item = document.getElementById("menu-theme");
      expect(item.textContent).toContain("Giao diện sáng/tối");
      expect(item.querySelector(".ah-theme-sun")).toBeTruthy();
      expect(item.querySelector(".ah-theme-moon")).toBeTruthy();
      item.click();
      expect(document.documentElement.dataset.theme).toBe("light");
      item.click();
      expect(document.documentElement.dataset.theme).toBe("dark");
    });
  });

  it("thanh đầu có lớp is-signed-in khi đã đăng nhập (ẩn nút sáng/tối ở header) và bỏ lớp khi đăng xuất", () => {
    document.body.innerHTML = '<header class="app-header"><span id="account-area"></span></header>';
    const ui = makeUI();
    ui.renderHeader(null);
    expect(document.querySelector(".app-header").classList.contains("is-signed-in")).toBe(false);
    account = profile("customer");
    ui.renderHeader(account);
    expect(document.querySelector(".app-header").classList.contains("is-signed-in")).toBe(true);
    ui.renderHeader(null);
    expect(document.querySelector(".app-header").classList.contains("is-signed-in")).toBe(false);
  });

  it("đăng xuất từ menu gọi logout và onLoggedOut", async () => {
    account = profile("customer");
    const onLoggedOut = vi.fn();
    makeUI({ onLoggedOut }).renderHeader(account);
    document.getElementById("menu-logout").click();
    await tick();
    expect(logout).toHaveBeenCalled();
    expect(onLoggedOut).toHaveBeenCalled();
  });
});

describe("hộp thoại Đăng nhập / Đăng ký", () => {
  it("đăng nhập đúng: trả về hồ sơ và đóng hộp thoại", async () => {
    const ui = makeUI();
    const result = ui.openAuthModal({ notice: "Đăng nhập để đặt lịch" });
    expect(document.querySelector(".auth-dialog").textContent).toContain("Đăng nhập để đặt lịch");

    loginWithPassword.mockResolvedValue({ success: true, profile: profile() });
    type("auth-login-email", "mai@example.com");
    type("auth-login-password", "mat-khau-123");
    submit("auth-login-form");

    expect(await result).toMatchObject({ role: "customer", fullName: "Nguyễn Mai" });
    expect(loginWithPassword).toHaveBeenCalledWith("mai@example.com", "mat-khau-123");
  });

  it.each([
    ["staff", "/staff/"],
    ["admin", "/admin"]
  ])("đăng nhập bằng tài khoản %s: chuyển thẳng tới giao diện %s", async (role, path) => {
    const navigate = vi.fn();
    const result = makeUI({ navigate }).openAuthModal();
    loginWithPassword.mockResolvedValue({ success: true, profile: profile(role) });
    type("auth-login-email", "x@example.com");
    type("auth-login-password", "mat-khau-123");
    submit("auth-login-form");
    await result;
    expect(navigate).toHaveBeenCalledWith(path);
  });

  it("khách đăng nhập thì ở lại trang đặt lịch (không chuyển trang)", async () => {
    const navigate = vi.fn();
    const result = makeUI({ navigate }).openAuthModal();
    loginWithPassword.mockResolvedValue({ success: true, profile: profile("customer") });
    type("auth-login-email", "x@example.com");
    type("auth-login-password", "mat-khau-123");
    submit("auth-login-form");
    await result;
    expect(navigate).not.toHaveBeenCalled();
  });

  it("đăng nhập sai: hiện thông báo lỗi, xóa ô mật khẩu, hộp thoại vẫn mở", async () => {
    const ui = makeUI();
    const result = ui.openAuthModal();
    loginWithPassword.mockResolvedValue({ success: false, message: "Email hoặc mật khẩu không đúng." });
    type("auth-login-email", "mai@example.com");
    type("auth-login-password", "sai");
    submit("auth-login-form");
    await tick();
    await tick();

    expect(document.querySelector("#auth-login-form [role=alert]").textContent).toBe("Email hoặc mật khẩu không đúng.");
    expect(document.getElementById("auth-login-password").value).toBe("");
    expect(await settled(result)).toBe(false);
  });

  it("thiếu email/mật khẩu: báo ngay, không gọi server", async () => {
    makeUI().openAuthModal();
    submit("auth-login-form");
    await tick();
    expect(document.querySelector("#auth-login-form [role=alert]").textContent).toMatch(/nhập email và mật khẩu/);
    expect(loginWithPassword).not.toHaveBeenCalled();
  });

  it("đăng ký xong có phiên: trả về hồ sơ", async () => {
    const ui = makeUI();
    const result = ui.openAuthModal({ tab: "register" });
    expect(document.getElementById("auth-register-form").classList.contains("d-none")).toBe(false);

    registerCustomer.mockResolvedValue({ success: true, needsConfirm: false, profile: profile() });
    type("auth-reg-name", "Nguyễn Mai");
    type("auth-reg-phone", "0911222333");
    type("auth-reg-email", "mai@example.com");
    type("auth-reg-password", "mat-khau-123");
    submit("auth-register-form");

    expect(await result).toMatchObject({ role: "customer" });
    expect(registerCustomer).toHaveBeenCalledWith({ fullName: "Nguyễn Mai", phone: "0911222333", email: "mai@example.com", password: "mat-khau-123" });
  });

  it("đăng ký cần xác nhận email: chuyển sang tab Đăng nhập, điền sẵn email, chưa đóng", async () => {
    const ui = makeUI();
    const result = ui.openAuthModal({ tab: "register" });
    registerCustomer.mockResolvedValue({ success: true, needsConfirm: true, message: "Đã gửi thư xác nhận." });
    type("auth-reg-name", "Nguyễn Mai");
    type("auth-reg-phone", "0911222333");
    type("auth-reg-email", "  mai@example.com ");
    type("auth-reg-password", "mat-khau-123");
    submit("auth-register-form");
    await tick();
    await tick();

    expect(document.getElementById("auth-login-form").classList.contains("d-none")).toBe(false);
    expect(document.getElementById("auth-login-email").value).toBe("mai@example.com");
    expect(document.querySelector("#auth-login-form [role=alert]").textContent).toBe("Đã gửi thư xác nhận.");
    expect(await settled(result)).toBe(false);
  });

  it("đăng ký lỗi (email đã có): hiện lỗi ở tab Đăng ký", async () => {
    makeUI().openAuthModal({ tab: "register" });
    registerCustomer.mockResolvedValue({ success: false, message: "Email này đã có tài khoản." });
    submit("auth-register-form");
    await tick();
    await tick();
    expect(document.querySelector("#auth-register-form [role=alert]").textContent).toBe("Email này đã có tài khoản.");
  });

  it("đóng bằng nút × trả về null (khách bỏ qua đăng nhập)", async () => {
    const result = makeUI().openAuthModal();
    document.querySelector(".modal-header button").click();
    expect(await result).toBeNull();
  });
});

describe("hộp thoại Hồ sơ", () => {
  it("khách: có nút Lịch của tôi; không có link quản trị", () => {
    account = profile("customer");
    const onOpenMyBookings = vi.fn();
    makeUI({ onOpenMyBookings }).openAccountModal();
    expect(document.getElementById("account-email").textContent).toBe("mai@example.com");
    expect(document.getElementById("profile-name").value).toBe("Nguyễn Mai");
    expect(document.querySelector('a[href="/admin"]')).toBeNull();
    document.getElementById("profile-open-bookings").click();
    expect(onOpenMyBookings).toHaveBeenCalled();
  });

  it("admin có link Trang quản trị; nhân viên không có Lịch của tôi", () => {
    account = profile("admin");
    makeUI().openAccountModal();
    expect(document.querySelector('a[href="/admin"]')).toBeTruthy();
    expect(document.getElementById("profile-open-bookings")).toBeNull();

    document.body.innerHTML = '<span id="account-area"></span>';
    account = profile("staff");
    makeUI().openAccountModal();
    expect(document.getElementById("profile-open-bookings")).toBeNull();
    expect(document.querySelector('a[href="/admin"]')).toBeNull();
  });

  it("lưu hồ sơ gọi saveProfile; lỗi (SĐT của người khác) hiện thông báo", async () => {
    account = profile("customer");
    makeUI().openAccountModal();
    saveProfile.mockResolvedValue({ success: false, message: "Số điện thoại này đã thuộc về tài khoản khác." });
    type("profile-phone", "0912345678");
    submit("profile-form");
    await tick();
    await tick();
    expect(saveProfile).toHaveBeenCalledWith({ fullName: "Nguyễn Mai", phone: "0912345678" });
    expect(document.querySelector("#profile-form [role=alert]").textContent).toMatch(/đã thuộc về tài khoản khác/);

    saveProfile.mockResolvedValue({ success: true });
    submit("profile-form");
    await tick();
    await tick();
    expect(document.querySelector("#profile-form [role=alert]").textContent).toBe("Đã lưu hồ sơ.");
  });

  it("đăng xuất: gọi logout rồi báo cho trang (xóa bản nháp)", async () => {
    account = profile("customer");
    const onLoggedOut = vi.fn();
    makeUI({ onLoggedOut }).openAccountModal();
    logout.mockResolvedValue();
    [...document.querySelectorAll(".modal-footer button")].find((b) => b.textContent === "Đăng xuất").click();
    await tick();
    await tick();
    expect(logout).toHaveBeenCalled();
    expect(onLoggedOut).toHaveBeenCalled();
  });
});
