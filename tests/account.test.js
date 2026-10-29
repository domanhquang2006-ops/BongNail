/**
 * Kiểm thử quản lý tài khoản admin (đổi mật khẩu / đổi email): hàm trong lib/auth.js và hộp thoại ở header.
 * Supabase được giả lập, không gọi mạng.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";

const updateUser = vi.fn();
const getSessionMock = vi.fn();

vi.mock("../src/lib/supabase.js", () => ({
  getSupabase: () => ({
    auth: { updateUser, getSession: getSessionMock, signOut: vi.fn() },
    from: vi.fn()
  })
}));

// Hộp thoại "Tài khoản" chỉ hiện ở chế độ Supabase
vi.mock("../src/core/config.js", async (importOriginal) => ({
  ...(await importOriginal()),
  isRemote: () => true
}));

const { changePassword, changeEmail, MIN_PASSWORD_LENGTH } = await import("../src/lib/auth.js");
const { AdminHeaderComponent } = await import("../src/admin/shell/admin-header.js");

beforeEach(() => {
  updateUser.mockReset();
  getSessionMock.mockReset();
  getSessionMock.mockResolvedValue({ data: { session: { user: { id: "u1", email: "admin@bongnail.vn" } } } });
});

describe("changePassword", () => {
  it("từ chối mật khẩu ngắn, không gọi server", async () => {
    const res = await changePassword("1234567");
    expect(res.success).toBe(false);
    expect(res.message).toContain(String(MIN_PASSWORD_LENGTH));
    expect(updateUser).not.toHaveBeenCalled();
  });

  it("gọi updateUser({ password }) khi hợp lệ", async () => {
    updateUser.mockResolvedValue({ error: null });
    const res = await changePassword("mat-khau-moi-123");
    expect(updateUser).toHaveBeenCalledWith({ password: "mat-khau-moi-123" });
    expect(res.success).toBe(true);
  });

  it("dịch lỗi của Supabase sang thông báo thân thiện", async () => {
    updateUser.mockResolvedValue({ error: { message: "New password should be different from the old password." } });
    expect((await changePassword("mat-khau-moi-123")).message).toMatch(/khác mật khẩu hiện tại/);

    updateUser.mockResolvedValue({ error: { message: "Password update requires reauthentication" } });
    expect((await changePassword("mat-khau-moi-123")).message).toMatch(/đăng nhập lại/);

    updateUser.mockResolvedValue({ error: { message: "Auth session missing!" } });
    expect((await changePassword("mat-khau-moi-123")).message).toMatch(/hết hạn/);
  });

  it("lỗi mạng cho thông báo mất kết nối", async () => {
    updateUser.mockRejectedValue(new TypeError("Failed to fetch"));
    expect((await changePassword("mat-khau-moi-123")).message).toMatch(/mất kết nối/i);
  });
});

describe("changeEmail", () => {
  it("từ chối email sai định dạng hoặc trùng email hiện tại", async () => {
    expect((await changeEmail("khong-phai-email")).success).toBe(false);
    const same = await changeEmail("  ADMIN@bongnail.vn ");
    expect(same.success).toBe(false);
    expect(same.message).toMatch(/trùng/);
    expect(updateUser).not.toHaveBeenCalled();
  });

  it("gọi updateUser({ email }) với email đã chuẩn hóa và báo cần xác nhận qua thư", async () => {
    updateUser.mockResolvedValue({ error: null });
    const res = await changeEmail("  Moi@Example.com ");
    expect(updateUser).toHaveBeenCalledWith({ email: "moi@example.com" });
    expect(res.success).toBe(true);
    expect(res.message).toMatch(/xác nhận/);
  });

  it("email đã thuộc tài khoản khác", async () => {
    updateUser.mockResolvedValue({ error: { message: "A user with this email address has already been registered" } });
    expect((await changeEmail("khac@example.com")).message).toMatch(/đã được dùng/);
  });
});

describe("hộp thoại Tài khoản ở header", () => {
  function mountHeader() {
    document.body.innerHTML = '<header id="admin-header"></header><div id="admin-modal-root"></div>';
    const header = new AdminHeaderComponent();
    header.mount(document.getElementById("admin-header"));
    return header;
  }
  const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

  it("có nút Tài khoản và mở hộp thoại hiện email đang đăng nhập", async () => {
    mountHeader();
    document.querySelector('[data-action="admin-account"]').click();
    await tick();
    const modal = document.getElementById("modal-admin-account");
    expect(modal.classList.contains("d-none")).toBe(false);
    expect(document.getElementById("account-current-email").textContent).toBe("admin@bongnail.vn");
  });

  it("đổi mật khẩu: kiểm tra độ dài, khớp, rồi gọi server", async () => {
    mountHeader();
    document.querySelector('[data-action="admin-account"]').click();
    await tick();

    const form = document.getElementById("form-change-password");
    const submit = () => form.dispatchEvent(new Event("submit", { cancelable: true }));
    const msg = () => document.getElementById("msg-account-password").textContent;
    const pwd = document.getElementById("account-new-password");
    const confirm = document.getElementById("account-confirm-password");

    pwd.value = "ngan";
    confirm.value = "ngan";
    submit();
    await tick();
    expect(msg()).toMatch(/ít nhất/);
    expect(updateUser).not.toHaveBeenCalled();

    pwd.value = "mat-khau-moi-123";
    confirm.value = "mat-khau-khac-456";
    submit();
    await tick();
    expect(msg()).toMatch(/không khớp/);
    expect(updateUser).not.toHaveBeenCalled();

    confirm.value = "mat-khau-moi-123";
    updateUser.mockResolvedValue({ error: null });
    submit();
    await tick();
    await tick();
    expect(updateUser).toHaveBeenCalledWith({ password: "mat-khau-moi-123" });
    expect(msg()).toMatch(/thành công/);
    expect(pwd.value).toBe("");
  });

  it("đổi email: gửi yêu cầu và hiện thông báo cần xác nhận", async () => {
    mountHeader();
    document.querySelector('[data-action="admin-account"]').click();
    await tick();
    updateUser.mockResolvedValue({ error: null });

    document.getElementById("account-new-email").value = "moi@example.com";
    document.getElementById("form-change-email").dispatchEvent(new Event("submit", { cancelable: true }));
    await tick();
    await tick();
    expect(updateUser).toHaveBeenCalledWith({ email: "moi@example.com" });
    expect(document.getElementById("msg-account-email").textContent).toMatch(/xác nhận/);
  });
});
