/**
 * Kiểm thử tài khoản khách (lib/auth.js): đăng ký, hồ sơ, vai trò, đồng bộ SĐT sau khi xác nhận email.
 * Supabase được giả lập, không gọi mạng.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";

const signUp = vi.fn();
const getSessionMock = vi.fn();
const rpc = vi.fn();
let profileResult = { data: null, error: null };

vi.mock("../src/lib/supabase.js", () => ({
  getSupabase: () => ({
    auth: { signUp, getSession: getSessionMock, signOut: vi.fn(), signInWithPassword: vi.fn() },
    rpc,
    from: () => ({
      select: () => ({ eq: () => ({ maybeSingle: async () => profileResult }) })
    })
  })
}));

const auth = await import("../src/lib/auth.js");

const goodSignUp = { fullName: "Nguyễn Mai", phone: "0911 222 333", email: " Mai@Example.com ", password: "mat-khau-123" };

beforeEach(() => {
  signUp.mockReset();
  rpc.mockReset();
  getSessionMock.mockReset();
  profileResult = { data: null, error: null };
});

describe("signUpCustomer — kiểm tra đầu vào trước khi gọi server", () => {
  it("từ chối tên ngắn, SĐT sai, email sai, mật khẩu ngắn; không gọi signUp", async () => {
    expect((await auth.signUpCustomer({ ...goodSignUp, fullName: "A" })).message).toMatch(/họ tên/i);
    expect((await auth.signUpCustomer({ ...goodSignUp, phone: "12345" })).message).toMatch(/số điện thoại/i);
    expect((await auth.signUpCustomer({ ...goodSignUp, email: "khong-phai-email" })).message).toMatch(/email/i);
    expect((await auth.signUpCustomer({ ...goodSignUp, password: "1234567" })).message).toMatch(/mật khẩu/i);
    expect(signUp).not.toHaveBeenCalled();
  });
});

describe("signUpCustomer — kết quả từ Supabase", () => {
  it("có phiên ngay (tắt xác nhận email): gửi tên/SĐT trong metadata, KHÔNG gửi vai trò, rồi lưu hồ sơ bằng RPC", async () => {
    signUp.mockResolvedValue({ data: { user: { id: "u1", identities: [{}] }, session: { access_token: "t" } }, error: null });
    rpc.mockResolvedValue({ data: { userId: "u1", role: "customer", fullName: "Nguyễn Mai", phone: "0911 222 333", email: "mai@example.com" }, error: null });

    const res = await auth.signUpCustomer(goodSignUp);

    expect(res).toEqual({ success: true, needsConfirm: false });
    const arg = signUp.mock.calls[0][0];
    expect(arg.email).toBe("mai@example.com");
    expect(arg.options.data).toEqual({ full_name: "Nguyễn Mai", phone: "0911 222 333" });
    expect(JSON.stringify(arg)).not.toMatch(/role|admin|staff/i);
    expect(rpc).toHaveBeenCalledWith("update_my_profile", { p_full_name: "Nguyễn Mai", p_phone: "0911 222 333" });
  });

  it("chưa có phiên (bật xác nhận email): báo cần xác nhận, chưa gọi RPC", async () => {
    signUp.mockResolvedValue({ data: { user: { id: "u1", identities: [{}] }, session: null }, error: null });
    const res = await auth.signUpCustomer(goodSignUp);
    expect(res.success).toBe(true);
    expect(res.needsConfirm).toBe(true);
    expect(rpc).not.toHaveBeenCalled();
  });

  it("email đã đăng ký: Supabase trả user không có identities hoặc lỗi 'already registered'", async () => {
    signUp.mockResolvedValue({ data: { user: { id: "u1", identities: [] }, session: null }, error: null });
    expect((await auth.signUpCustomer(goodSignUp)).message).toMatch(/đã có tài khoản/);

    signUp.mockResolvedValue({ data: null, error: { message: "User already registered" } });
    expect((await auth.signUpCustomer(goodSignUp)).message).toMatch(/đã có tài khoản/);
  });

  it("đăng ký đóng: báo chưa mở đăng ký", async () => {
    signUp.mockResolvedValue({ data: null, error: { message: "Signups not allowed for this instance" } });
    expect((await auth.signUpCustomer(goodSignUp)).message).toMatch(/chưa mở đăng ký/);
  });

  it("tạo tài khoản được nhưng SĐT thuộc người khác: vẫn thành công kèm cảnh báo hồ sơ", async () => {
    signUp.mockResolvedValue({ data: { user: { id: "u1", identities: [{}] }, session: { access_token: "t" } }, error: null });
    rpc.mockResolvedValue({ data: null, error: { code: "P0001", message: "Số điện thoại này đã thuộc về tài khoản khác.", details: "PHONE_IN_USE" } });
    const res = await auth.signUpCustomer(goodSignUp);
    expect(res.success).toBe(true);
    expect(res.profileWarning).toMatch(/đã thuộc về tài khoản khác/);
  });

  it("lỗi mạng khi đăng ký cho thông báo mất kết nối", async () => {
    signUp.mockRejectedValue(new TypeError("Failed to fetch"));
    expect((await auth.signUpCustomer(goodSignUp)).message).toMatch(/mất kết nối/i);
  });
});

describe("hồ sơ và vai trò", () => {
  const session = { user: { id: "u1", email: "mai@example.com", user_metadata: {} } };
  const row = (role) => ({ user_id: "u1", role, full_name: "Mai", phone: "", email: "mai@example.com", staff_id: null, customer_id: null });

  it("getMyProfile ánh xạ cột SQL sang camelCase; null khi lỗi hoặc chưa đăng nhập", async () => {
    profileResult = { data: row("customer"), error: null };
    expect(await auth.getMyProfile(session)).toMatchObject({ userId: "u1", role: "customer", fullName: "Mai", phone: "" });

    profileResult = { data: null, error: { message: "boom" } };
    expect(await auth.getMyProfile(session)).toBeNull();

    getSessionMock.mockResolvedValue({ data: { session: null } });
    expect(await auth.getMyProfile()).toBeNull();
  });

  it("isAdminSession chỉ đúng với vai trò admin", async () => {
    profileResult = { data: row("admin"), error: null };
    expect(await auth.isAdminSession(session)).toBe(true);
    profileResult = { data: row("customer"), error: null };
    expect(await auth.isAdminSession(session)).toBe(false);
    profileResult = { data: row("staff"), error: null };
    expect(await auth.isAdminSession(session)).toBe(false);
  });

  it("updateMyProfile kiểm tra đầu vào rồi gọi RPC", async () => {
    expect((await auth.updateMyProfile({ fullName: "M", phone: "0911222333" })).code).toBe("INVALID_NAME");
    expect((await auth.updateMyProfile({ fullName: "Mai", phone: "abc" })).code).toBe("INVALID_PHONE");
    expect(rpc).not.toHaveBeenCalled();

    rpc.mockResolvedValue({ data: { userId: "u1", role: "customer", fullName: "Mai", phone: "0911222333", email: "x" }, error: null });
    const ok = await auth.updateMyProfile({ fullName: " Mai ", phone: "0911222333" });
    expect(ok.success).toBe(true);
    expect(rpc).toHaveBeenCalledWith("update_my_profile", { p_full_name: "Mai", p_phone: "0911222333" });
  });

  it("syncPendingProfile: lưu SĐT còn trong metadata sau khi xác nhận email, chỉ với khách chưa có SĐT", async () => {
    const withMeta = { user: { id: "u1", user_metadata: { phone: "0911 222 333", full_name: "Mai" } } };
    rpc.mockResolvedValue({ data: {}, error: null });
    profileResult = { data: { ...row("customer"), phone: "0911 222 333" }, error: null };

    const updated = await auth.syncPendingProfile(auth_profile("customer", ""), withMeta);
    expect(rpc).toHaveBeenCalledWith("update_my_profile", { p_full_name: "Mai", p_phone: "0911 222 333" });
    expect(updated.phone).toBe("0911 222 333");

    rpc.mockClear();
    await auth.syncPendingProfile(auth_profile("customer", "0911222333"), withMeta); // đã có SĐT
    await auth.syncPendingProfile(auth_profile("admin", ""), withMeta); // không phải khách
    await auth.syncPendingProfile(auth_profile("customer", ""), { user: { user_metadata: {} } }); // metadata không có SĐT
    expect(rpc).not.toHaveBeenCalled();
  });
});

function auth_profile(role, phone) {
  return { userId: "u1", role, fullName: "Mai", phone, email: "mai@example.com", staffId: null, customerId: null };
}
