/**
 * Móc khóa chat vào đăng nhập/đăng ký/đăng xuất (services/account.service.js):
 * đăng nhập xong thì mở (hoặc tự tạo) khóa chat bằng chính mật khẩu vừa nhập mà KHÔNG chờ; đăng xuất thì xóa khóa trước khi hủy phiên.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";

const order = [];
const signIn = vi.fn();
const signUpCustomer = vi.fn();
const signOut = vi.fn();
const getSession = vi.fn();
const getMyProfile = vi.fn();
const onSignedIn = vi.fn();
const forget = vi.fn();

vi.mock("../src/core/config.js", async (importOriginal) => ({ ...(await importOriginal()), isRemote: () => true }));
vi.mock("../src/lib/auth.js", () => ({
  readSession: async () => ({ session: await getSession(), failed: false }),
  readMyProfile: async (s) => ({ profile: await getMyProfile(s), failed: false }),
  hasStoredSession: () => false,
  syncPendingProfile: async (p) => p,
  signIn: (...a) => signIn(...a),
  signUpCustomer: (...a) => signUpCustomer(...a),
  signOut: (...a) => signOut(...a),
  updateMyProfile: vi.fn(),
  onAuthChange: vi.fn()
}));
vi.mock("../src/services/e2ee.service.js", () => ({ e2eeService: { onSignedIn: (...a) => onSignedIn(...a), forget: (...a) => forget(...a) } }));

const { loginWithPassword, registerCustomer, logout, KEY_WAIT_MS } = await import("../src/services/account.service.js");

beforeEach(() => {
  order.length = 0;
  [signIn, signUpCustomer, signOut, getSession, getMyProfile, onSignedIn, forget].forEach((fn) => fn.mockReset());
  getSession.mockResolvedValue({ user: { id: "u1" } });
  getMyProfile.mockResolvedValue({ userId: "u1", role: "customer", email: "k@x.vn" });
  onSignedIn.mockImplementation(async () => order.push("onSignedIn"));
  forget.mockImplementation(async () => order.push("forget"));
  signOut.mockImplementation(async () => order.push("signOut"));
});

describe("đăng nhập", () => {
  it("thành công: mở/tạo khóa chat bằng đúng mật khẩu vừa nhập và CHỜ xong rồi mới trả kết quả (trang có thể chuyển hướng ngay sau đó)", async () => {
    signIn.mockResolvedValue({ success: true });
    const res = await loginWithPassword("k@x.vn", "mat-khau-cua-toi");
    expect(res.success).toBe(true);
    expect(onSignedIn).toHaveBeenCalledTimes(1);
    expect(onSignedIn).toHaveBeenCalledWith("mat-khau-cua-toi");
    expect(order).toEqual(["onSignedIn"]);
  });

  it("khóa chat chậm quá KEY_WAIT_MS: vẫn đăng nhập xong, không bị giữ chân", async () => {
    vi.useFakeTimers();
    try {
      signIn.mockResolvedValue({ success: true });
      onSignedIn.mockReturnValue(new Promise(() => {})); // không bao giờ xong
      const pending = loginWithPassword("k@x.vn", "mat-khau-cua-toi");
      await vi.advanceTimersByTimeAsync(KEY_WAIT_MS + 10);
      expect((await pending).success).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });

  it("khóa chat lỗi: không làm hỏng đăng nhập", async () => {
    signIn.mockResolvedValue({ success: true });
    onSignedIn.mockRejectedValue(new Error("hỏng"));
    expect((await loginWithPassword("k@x.vn", "mat-khau-cua-toi")).success).toBe(true);
  });

  it("quản trị viên không dùng chat: không tạo khóa", async () => {
    signIn.mockResolvedValue({ success: true });
    getMyProfile.mockResolvedValue({ userId: "a1", role: "admin", email: "admin@x.vn" });
    expect((await loginWithPassword("admin@x.vn", "mat-khau-admin")).success).toBe(true);
    expect(onSignedIn).not.toHaveBeenCalled();
  });

  it("sai mật khẩu: không mở/tạo khóa", async () => {
    signIn.mockResolvedValue({ success: false, message: "Sai email hoặc mật khẩu." });
    expect((await loginWithPassword("k@x.vn", "sai")).success).toBe(false);
    expect(onSignedIn).not.toHaveBeenCalled();
  });
});

describe("đăng ký", () => {
  const data = { fullName: "Khách", phone: "0911000111", email: "k@x.vn", password: "mat-khau-dang-ky" };

  it("đăng ký xong có phiên: tạo khóa chat bằng mật khẩu vừa đặt", async () => {
    signUpCustomer.mockResolvedValue({ success: true });
    await registerCustomer(data);
    expect(onSignedIn).toHaveBeenCalledWith("mat-khau-dang-ky");
  });

  it("cần xác nhận email (chưa có phiên) hoặc đăng ký lỗi: chưa tạo khóa", async () => {
    signUpCustomer.mockResolvedValue({ success: true, needsConfirm: true });
    await registerCustomer(data);
    signUpCustomer.mockResolvedValue({ success: false, message: "Email đã tồn tại." });
    await registerCustomer(data);
    expect(onSignedIn).not.toHaveBeenCalled();
  });
});

describe("đăng xuất", () => {
  it("xóa khóa chat TRƯỚC khi hủy phiên", async () => {
    await logout();
    expect(order).toEqual(["forget", "signOut"]);
  });

  it("dọn khóa lỗi cũng không chặn đăng xuất", async () => {
    forget.mockRejectedValue(new Error("keystore hỏng"));
    await expect(logout()).resolves.toBeUndefined();
    expect(signOut).toHaveBeenCalledTimes(1);
  });
});
