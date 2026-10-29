/**
 * Cổng /admin: tài khoản đã đăng nhập nhưng KHÔNG phải admin được tự chuyển tới giao diện của vai trò đó
 * (thợ -> /staff/, khách -> /booking.html) thay vì thấy một thẻ có nút. Supabase Auth được giả lập; DOM thật (jsdom).
 */
import { describe, it, expect, vi, beforeEach } from "vitest";

const getSession = vi.fn();
const getMyProfile = vi.fn();

vi.mock("../src/lib/auth.js", async (importOriginal) => ({
  ...(await importOriginal()),
  getSession: (...args) => getSession(...args),
  getMyProfile: (...args) => getMyProfile(...args),
  signIn: vi.fn(),
  signOut: vi.fn()
}));

const { requireAdminSession } = await import("../src/admin/auth/login.view.js");

const tick = () => new Promise((resolve) => setTimeout(resolve, 0));
const flush = async () => {
  for (let i = 0; i < 5; i++) await tick();
};
const PENDING = Symbol("pending");
/** Kết quả của lời hứa nếu đã xong, ngược lại PENDING (lời hứa "đứng yên" khi đang chuyển trang) */
const settled = (promise) => Promise.race([promise, flush().then(() => PENDING)]);

describe("requireAdminSession: chuyển trang theo vai trò", () => {
  let root;
  let navigate;
  beforeEach(() => {
    document.body.innerHTML = '<div id="admin-app"></div>';
    root = document.getElementById("admin-app");
    navigate = vi.fn();
    getSession.mockReset();
    getMyProfile.mockReset();
  });

  it("admin: cho vào, không chuyển trang", async () => {
    getSession.mockResolvedValue({ user: { id: "u1" } });
    getMyProfile.mockResolvedValue({ role: "admin" });
    expect(await requireAdminSession(root, navigate)).toBe(true);
    expect(navigate).not.toHaveBeenCalled();
  });

  it.each([
    ["staff", "/staff/"],
    ["customer", "/booking.html"]
  ])("đã đăng nhập bằng tài khoản %s: tự chuyển tới %s, không hiện thẻ", async (role, path) => {
    getSession.mockResolvedValue({ user: { id: "u1" } });
    getMyProfile.mockResolvedValue({ role });
    expect(await settled(requireAdminSession(root, navigate))).toBe(PENDING);
    expect(navigate).toHaveBeenCalledTimes(1);
    expect(navigate).toHaveBeenCalledWith(path);
    expect(root.querySelector(".login-card")).toBeNull();
  });

  it("có phiên nhưng chưa đọc được hồ sơ: không chuyển trang, hiện thẻ cho phép đăng xuất", async () => {
    getSession.mockResolvedValue({ user: { id: "u1" } });
    getMyProfile.mockResolvedValue(null);
    expect(await settled(requireAdminSession(root, navigate))).toBe(PENDING);
    expect(navigate).not.toHaveBeenCalled();
    expect(root.textContent).toContain("không có quyền quản trị");
    expect([...root.querySelectorAll("button")].some((b) => b.textContent === "Đăng xuất")).toBe(true);
  });

  it("chưa đăng nhập: hiện form đăng nhập, không chuyển trang", async () => {
    getSession.mockResolvedValue(null);
    expect(await settled(requireAdminSession(root, navigate))).toBe(PENDING);
    expect(navigate).not.toHaveBeenCalled();
    expect(root.querySelector("#login-email")).toBeTruthy();
    expect(root.querySelector("#login-password")).toBeTruthy();
  });
});
