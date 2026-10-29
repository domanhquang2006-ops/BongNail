/**
 * Admin cấp / thu hồi tài khoản nhân viên (services/staff-account.service.js). remote.repository được giả lập.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";

const remoteApi = { adminSetRole: vi.fn() };
const fetchStaffAccounts = vi.fn();
let remote = true;

vi.mock("../src/core/config.js", async (importOriginal) => ({
  ...(await importOriginal()),
  isRemote: () => remote
}));
vi.mock("../src/repositories/remote.repository.js", async (importOriginal) => ({
  ...(await importOriginal()),
  remoteApi,
  fetchStaffAccounts
}));

const { staffAccountService } = await import("../src/services/staff-account.service.js");

beforeEach(() => {
  remote = true;
  remoteApi.adminSetRole.mockReset();
  fetchStaffAccounts.mockReset();
});

describe("staffAccountService.grant", () => {
  it("chuẩn hóa email rồi gọi admin_set_role(email, 'staff', staffId)", async () => {
    remoteApi.adminSetRole.mockResolvedValue({ role: "staff" });
    const res = await staffAccountService.grant("  Tho.Anh@Example.com ", "stf_001");
    expect(res.success).toBe(true);
    expect(remoteApi.adminSetRole).toHaveBeenCalledWith("tho.anh@example.com", "staff", "stf_001");
  });

  it("email sai hoặc thiếu hồ sơ thợ: không gọi server", async () => {
    expect((await staffAccountService.grant("khong-phai-email", "stf_001")).message).toMatch(/email/i);
    expect((await staffAccountService.grant("a@b.com", "")).message).toMatch(/lưu hồ sơ/i);
    expect(remoteApi.adminSetRole).not.toHaveBeenCalled();
  });

  it("giữ nguyên thông điệp nghiệp vụ của server (chưa đăng ký / hồ sơ đã gắn tài khoản khác)", async () => {
    remoteApi.adminSetRole.mockRejectedValue({ code: "P0001", message: "Chưa có tài khoản với email này. Người đó cần đăng ký trước.", details: "NOT_FOUND" });
    const res = await staffAccountService.grant("a@b.com", "stf_001");
    expect(res).toMatchObject({ success: false, code: "NOT_FOUND" });
    expect(res.message).toMatch(/cần đăng ký trước/);

    remoteApi.adminSetRole.mockRejectedValue({ code: "P0001", message: "Hồ sơ thợ này đã gắn với một tài khoản khác.", details: "STAFF_TAKEN" });
    expect((await staffAccountService.grant("c@d.com", "stf_001")).code).toBe("STAFF_TAKEN");
  });

  it("lỗi mạng giữ cờ isNetwork", async () => {
    remoteApi.adminSetRole.mockRejectedValue(new TypeError("Failed to fetch"));
    expect(await staffAccountService.grant("a@b.com", "stf_001")).toMatchObject({ success: false, isNetwork: true });
  });
});

describe("staffAccountService.revoke / list", () => {
  it("thu hồi = trả tài khoản về vai trò customer, không gắn hồ sơ thợ", async () => {
    remoteApi.adminSetRole.mockResolvedValue({ role: "customer" });
    expect((await staffAccountService.revoke("Tho@Example.com")).success).toBe(true);
    expect(remoteApi.adminSetRole).toHaveBeenCalledWith("tho@example.com", "customer", null);
  });

  it("list trả danh sách tài khoản nhân viên; chế độ demo trả rỗng và không gọi server", async () => {
    fetchStaffAccounts.mockResolvedValue([{ userId: "u1", email: "a@b.com", staffId: "stf_001" }]);
    expect(await staffAccountService.list()).toEqual({ success: true, accounts: [{ userId: "u1", email: "a@b.com", staffId: "stf_001" }] });

    remote = false;
    fetchStaffAccounts.mockClear();
    expect(staffAccountService.isSupported()).toBe(false);
    expect(await staffAccountService.list()).toEqual({ success: true, accounts: [] });
    expect(fetchStaffAccounts).not.toHaveBeenCalled();
  });
});
