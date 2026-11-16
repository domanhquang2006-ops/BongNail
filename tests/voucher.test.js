/**
 * Voucher: công thức giảm giá phía khách (phải khớp SQL _voucher_discount), kiểm tra form admin,
 * các lệnh gọi RPC. remote.repository được giả lập.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";

const remoteApi = { getMyVouchers: vi.fn(), claimVoucher: vi.fn(), adminGrantVoucher: vi.fn(), adminGrantVoucherAll: vi.fn(), adminSetRole: vi.fn() };
const repo = { fetchVouchers: vi.fn(), insertVoucher: vi.fn(), updateVoucher: vi.fn(), deleteVoucher: vi.fn(), fetchAccounts: vi.fn() };
let remote = true;

vi.mock("../src/core/config.js", async (importOriginal) => ({ ...(await importOriginal()), isRemote: () => remote }));
vi.mock("../src/repositories/remote.repository.js", async (importOriginal) => ({ ...(await importOriginal()), remoteApi, ...repo }));

const { computeDiscount, stateForOrder, describeVoucher, voucherService } = await import("../src/services/voucher.service.js");
const { normalizeVoucherForm, voucherAdminService } = await import("../src/services/voucher-admin.service.js");
const { accountsAdminService } = await import("../src/services/accounts-admin.service.js");
const { voucherFromRow, voucherToRow } = await vi.importActual("../src/repositories/remote.repository.js");

beforeEach(() => {
  remote = true;
  Object.values(remoteApi).forEach((fn) => fn.mockReset());
  Object.values(repo).forEach((fn) => fn.mockReset());
});

describe("computeDiscount (khớp các ca đã kiểm chứng ở integration test với SQL)", () => {
  const pct = (value, max = null) => ({ discountType: "percent", discountValue: value, maxDiscount: max });
  const fixed = (value) => ({ discountType: "fixed", discountValue: value });

  it("giảm % có trần: 10% của 250.000 = 25.000 nhưng trần 20.000", () => {
    expect(computeDiscount(pct(10, 20000), 250000)).toBe(20000);
  });
  it("giảm % không trần và làm tròn xuống", () => {
    expect(computeDiscount(pct(50), 250000)).toBe(125000);
    expect(computeDiscount(pct(15), 99999)).toBe(14999); // 14999.85 -> 14999
  });
  it("giảm cố định; vượt giá trị đơn thì bằng giá trị đơn", () => {
    expect(computeDiscount(fixed(30000), 250000)).toBe(30000);
    expect(computeDiscount(fixed(999999), 250000)).toBe(250000);
  });
  it("đơn bằng 0 hoặc giá trị lạ không âm", () => {
    expect(computeDiscount(pct(10), 0)).toBe(0);
    expect(computeDiscount(fixed(-5), 1000)).toBe(0);
    expect(computeDiscount(null, 1000)).toBe(0);
  });
});

describe("stateForOrder / describeVoucher", () => {
  it("giữ trạng thái của server; thêm min_order theo đơn hiện tại", () => {
    expect(stateForOrder({ state: "usable", minOrder: 300000 }, 250000)).toBe("min_order");
    expect(stateForOrder({ state: "usable", minOrder: 300000 }, 300000)).toBe("usable");
    expect(stateForOrder({ state: "expired", minOrder: 0 }, 1)).toBe("expired");
    expect(stateForOrder({ state: "used" }, 1)).toBe("used");
  });

  it("mô tả điều kiện áp dụng", () => {
    const text = describeVoucher({ discountType: "percent", discountValue: 10, maxDiscount: 50000, minOrder: 200000, validTo: "2026-11-30" });
    expect(text).toMatch(/Giảm 10%/);
    expect(text).toMatch(/tối đa/);
    expect(text).toMatch(/đơn từ/);
    expect(text).toMatch(/HSD/);
    expect(describeVoucher({ discountType: "fixed", discountValue: 30000, minOrder: 0 })).toMatch(/^Giảm 30\.000/);
  });
});

describe("voucherService.loadWallet", () => {
  it("trả ví từ RPC; demo không có ví và không gọi server", async () => {
    remoteApi.getMyVouchers.mockResolvedValue([{ code: "ABC" }]);
    expect(await voucherService.loadWallet()).toEqual({ success: true, vouchers: [{ code: "ABC" }] });
    remote = false;
    remoteApi.getMyVouchers.mockClear();
    expect(await voucherService.loadWallet()).toEqual({ success: true, vouchers: [] });
    expect(remoteApi.getMyVouchers).not.toHaveBeenCalled();
  });

  it("chưa đăng nhập / lỗi mạng trả lỗi kèm mã", async () => {
    remoteApi.getMyVouchers.mockRejectedValue({ code: "P0001", message: "Vui lòng đăng nhập.", details: "AUTH_REQUIRED" });
    expect(await voucherService.loadWallet()).toMatchObject({ success: false, code: "AUTH_REQUIRED", vouchers: [] });
    remoteApi.getMyVouchers.mockRejectedValue(new TypeError("Failed to fetch"));
    expect(await voucherService.loadWallet()).toMatchObject({ success: false, isNetwork: true });
  });
});

describe("normalizeVoucherForm (form admin)", () => {
  const good = { code: " sinhnhat20 ", name: " Quà sinh nhật ", discountType: "percent", discountValue: "20", maxDiscount: "50000", minOrder: "100000", validFrom: "2026-11-01", validTo: "2026-11-30", usageLimit: "100", autoGrant: true, status: "active" };

  it("chuẩn hóa mã chữ hoa, ép kiểu số, bỏ trường rỗng", () => {
    const res = normalizeVoucherForm(good);
    expect(res.ok).toBe(true);
    expect(res.value).toMatchObject({ code: "SINHNHAT20", name: "Quà sinh nhật", discountValue: 20, maxDiscount: 50000, minOrder: 100000, usageLimit: 100, autoGrant: true });
    const open = normalizeVoucherForm({ ...good, maxDiscount: "", usageLimit: "", validFrom: "", validTo: "" });
    expect(open.value).toMatchObject({ maxDiscount: null, usageLimit: null, validFrom: null, validTo: null });
  });

  it("giảm cố định không có trần", () => {
    expect(normalizeVoucherForm({ ...good, discountType: "fixed", maxDiscount: "5000" }).value.maxDiscount).toBeNull();
  });

  it("báo lỗi theo từng trường", () => {
    const res = normalizeVoucherForm({ code: "a b", name: "", discountType: "percent", discountValue: "150", minOrder: "-1", usageLimit: "0", validFrom: "2026-12-01", validTo: "2026-11-01" });
    expect(res.ok).toBe(false);
    expect(Object.keys(res.errors).sort()).toEqual(["code", "discountValue", "minOrder", "name", "usageLimit", "validTo"]);
  });
});

describe("voucherAdminService", () => {
  it("lỗi form không gọi server; tạo mới sinh id; sửa dùng id có sẵn", async () => {
    const bad = await voucherAdminService.save({ code: "x" });
    expect(bad.success).toBe(false);
    expect(repo.insertVoucher).not.toHaveBeenCalled();

    repo.insertVoucher.mockImplementation(async (v) => v);
    const form = { code: "abc", name: "A", discountType: "fixed", discountValue: 1000 };
    const created = await voucherAdminService.save(form);
    expect(created.voucher.id).toMatch(/^vch_/);
    expect(created.voucher.code).toBe("ABC");

    repo.updateVoucher.mockImplementation(async (id, v) => ({ id, ...v }));
    expect((await voucherAdminService.save(form, "vch_1")).voucher.id).toBe("vch_1");
  });

  it("dịch lỗi trùng mã và lỗi xóa voucher đã tặng", async () => {
    repo.insertVoucher.mockRejectedValue({ code: "23505", message: "dup" });
    expect((await voucherAdminService.save({ code: "abc", name: "A", discountType: "fixed", discountValue: 1000 })).message).toMatch(/đã tồn tại/);
    repo.deleteVoucher.mockRejectedValue({ code: "23503", message: "fk" });
    expect((await voucherAdminService.remove("vch_1")).message).toMatch(/Tắt|tắt/);
  });

  it("tặng một khách / tất cả: trả số phiếu mới", async () => {
    remoteApi.adminGrantVoucher.mockResolvedValue(1);
    remoteApi.adminGrantVoucherAll.mockResolvedValue(7);
    expect(await voucherAdminService.grantTo("vch_1", "cus_1")).toEqual({ success: true, granted: 1 });
    expect(await voucherAdminService.grantAll("vch_1")).toEqual({ success: true, granted: 7 });
    expect((await voucherAdminService.grantTo("vch_1", "")).success).toBe(false);
  });
});

describe("mapper voucher", () => {
  it("fromRow/toRow: bỏ trường chỉ-đọc (usedCount, createdAt), đúng tên cột", () => {
    const row = voucherToRow({ id: "v1", code: "ABC", discountType: "percent", discountValue: 10, usedCount: 99, createdAt: "x", maxDiscount: null });
    expect(row).toEqual({ id: "v1", code: "ABC", discount_type: "percent", discount_value: 10, max_discount: null });
    expect(voucherFromRow({ id: "v1", discount_type: "fixed", used_count: 3, auto_grant: true })).toEqual({ id: "v1", discountType: "fixed", usedCount: 3, autoGrant: true });
  });
});

describe("accountsAdminService (trang Tài khoản)", () => {
  it("setRole kiểm tra đầu vào; staff không kèm hồ sơ thì để server tự tạo; vai trò khác không gửi staffId", async () => {
    expect((await accountsAdminService.setRole("", "customer")).success).toBe(false);
    expect((await accountsAdminService.setRole("a@b.com", "boss")).success).toBe(false);
    expect(remoteApi.adminSetRole).not.toHaveBeenCalled();

    remoteApi.adminSetRole.mockResolvedValue({});
    expect(await accountsAdminService.setRole("  A@B.com ", "staff", "stf_001")).toEqual({ success: true, staffCreated: false });
    expect(remoteApi.adminSetRole).toHaveBeenLastCalledWith("a@b.com", "staff", "stf_001");
    await accountsAdminService.setRole("a@b.com", "admin", "stf_001");
    expect(remoteApi.adminSetRole).toHaveBeenLastCalledWith("a@b.com", "admin", null);

    remoteApi.adminSetRole.mockResolvedValue({ staffId: "stf_new", staffCreated: true });
    expect(await accountsAdminService.setRole("a@b.com", "staff", null)).toEqual({ success: true, staffCreated: true });
    expect(remoteApi.adminSetRole).toHaveBeenLastCalledWith("a@b.com", "staff", null);
  });

  it("giữ thông điệp server (tự đổi vai trò, hồ sơ thợ đã có người dùng)", async () => {
    remoteApi.adminSetRole.mockRejectedValue({ code: "P0001", message: "Không thể tự đổi vai trò của chính mình.", details: "SELF_CHANGE" });
    expect(await accountsAdminService.setRole("a@b.com", "customer")).toMatchObject({ success: false, code: "SELF_CHANGE" });
  });

  it("list: demo trả rỗng; lỗi mạng giữ cờ", async () => {
    repo.fetchAccounts.mockResolvedValue([{ userId: "u1" }]);
    expect((await accountsAdminService.list()).accounts).toEqual([{ userId: "u1" }]);
    repo.fetchAccounts.mockRejectedValue(new TypeError("Failed to fetch"));
    expect(await accountsAdminService.list()).toMatchObject({ success: false, isNetwork: true });
    remote = false;
    expect(await accountsAdminService.list()).toEqual({ success: true, accounts: [] });
  });
});

describe("voucherService.claim — khách nhập mã", () => {
  it("chuẩn hóa mã (cắt khoảng trắng, chữ hoa) rồi gọi server; trả tên và cờ đã có", async () => {
    remoteApi.claimVoucher.mockResolvedValue({ code: "WELCOME10", name: "Chào mừng", alreadyHad: false });
    const res = await voucherService.claim("  welcome10 ");
    expect(remoteApi.claimVoucher).toHaveBeenCalledWith("WELCOME10");
    expect(res).toEqual({ success: true, code: "WELCOME10", name: "Chào mừng", alreadyHad: false });
  });

  it("server trả { ok: false } cho mã sai: giao diện nhận thông báo chung, không có thông tin về mã", async () => {
    remoteApi.claimVoucher.mockResolvedValue({ ok: false, error: "VOUCHER_INVALID", message: "Mã voucher không hợp lệ hoặc đã hết hạn." });
    const res = await voucherService.claim("NOPE123");
    expect(res).toEqual({ success: false, message: "Mã voucher không hợp lệ hoặc đã hết hạn.", code: "VOUCHER_INVALID" });
  });

  it("mã sai định dạng bị chặn ngay ở client, không gọi server", async () => {
    for (const bad of ["", "ab", "a b c", "mã-có-dấu", "X".repeat(21)]) {
      const res = await voucherService.claim(bad);
      expect(res.success).toBe(false);
      expect(res.code).toBe("VOUCHER_INVALID");
    }
    expect(remoteApi.claimVoucher).not.toHaveBeenCalled();
  });

  it("lỗi từ server (mã hết hạn, bị giới hạn lượt thử) được trả về cho giao diện", async () => {
    remoteApi.claimVoucher.mockRejectedValue({ code: "P0001", message: "Mã voucher không hợp lệ hoặc đã hết hạn.", details: "VOUCHER_INVALID" });
    const res = await voucherService.claim("OLDCODE");
    expect(res.success).toBe(false);
    expect(res.code).toBe("VOUCHER_INVALID");
    expect(res.message).toMatch(/không hợp lệ/);
  });
});
