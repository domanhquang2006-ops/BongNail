/**
 * Trạng thái tài khoản (services/account.service.js): lỗi ĐỌC phiên/hồ sơ không được coi là "đã đăng xuất".
 * lib/auth.js được giả lập; kiểm tra: loading/ready/error, thử lại, giữ hồ sơ cũ khi lỗi, thông báo đúng lúc.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";

let stored = false;
const readSession = vi.fn();
const readMyProfile = vi.fn();

vi.mock("../src/core/config.js", async (importOriginal) => ({ ...(await importOriginal()), isRemote: () => true }));
vi.mock("../src/lib/auth.js", () => ({
  readSession: (...a) => readSession(...a),
  readMyProfile: (...a) => readMyProfile(...a),
  hasStoredSession: () => stored,
  syncPendingProfile: async (p) => p,
  signIn: vi.fn(),
  signUpCustomer: vi.fn(),
  signOut: vi.fn(),
  updateMyProfile: vi.fn(),
  onAuthChange: vi.fn()
}));
vi.mock("../src/services/e2ee.service.js", () => ({ e2eeService: { onSignedIn: vi.fn(), forget: vi.fn() } }));

const SESSION = { user: { id: "u1" } };
const PROFILE = { userId: "u1", role: "staff", staffId: "stf_1", fullName: "Thợ", email: "t@x.vn" };
const ok = { session: SESSION, failed: false };
const none = { session: null, failed: false };
const bad = { session: null, failed: true };

/** Mỗi test nạp lại module để trạng thái (hồ sơ, status) bắt đầu sạch */
async function load() {
  vi.resetModules();
  const svc = await import("../src/services/account.service.js");
  svc.RETRY_DELAYS_MS.splice(0, svc.RETRY_DELAYS_MS.length, 0, 0); // không chờ thật
  const seen = [];
  svc.onAccountChange((p) => seen.push(p));
  return { svc, seen };
}

beforeEach(() => {
  stored = false;
  readSession.mockReset();
  readMyProfile.mockReset();
  vi.spyOn(console, "warn").mockImplementation(() => {});
});

describe("getAccountStatus trước khi đọc xong", () => {
  it("không có phiên lưu trên máy: ready ngay (giao diện hiện nút Đăng nhập luôn)", async () => {
    const { svc } = await load();
    expect(svc.getAccountStatus()).toBe("ready");
  });

  it("còn phiên lưu: loading (giao diện hiện khung chờ, không nháy nút Đăng nhập)", async () => {
    stored = true;
    const { svc } = await load();
    expect(svc.getAccountStatus()).toBe("loading");
  });
});

describe("refreshAccount", () => {
  it("phiên + hồ sơ đọc được: ready, có hồ sơ, thông báo một lần", async () => {
    stored = true;
    readSession.mockResolvedValue(ok);
    readMyProfile.mockResolvedValue({ profile: PROFILE, failed: false });
    const { svc, seen } = await load();
    await svc.refreshAccount();
    expect(svc.getAccountStatus()).toBe("ready");
    expect(svc.getAccount()).toEqual(PROFILE);
    expect(seen).toEqual([PROFILE]);
  });

  it("phiên lưu nhưng đã hết hạn thật (không còn phiên): ready, chưa đăng nhập, báo giao diện đổi khung chờ thành nút Đăng nhập", async () => {
    stored = true;
    readSession.mockResolvedValue(none);
    const { svc, seen } = await load();
    await svc.refreshAccount();
    expect(svc.getAccountStatus()).toBe("ready");
    expect(svc.getAccount()).toBeNull();
    expect(seen).toEqual([null]);
  });

  it("không có phiên lưu và không có phiên: không thông báo thừa", async () => {
    readSession.mockResolvedValue(none);
    const { svc, seen } = await load();
    await svc.refreshAccount();
    expect(seen).toEqual([]);
  });

  it("đọc phiên lỗi một lần rồi được: thử lại, không đăng xuất", async () => {
    stored = true;
    readSession.mockResolvedValueOnce(bad).mockResolvedValue(ok);
    readMyProfile.mockResolvedValue({ profile: PROFILE, failed: false });
    const { svc } = await load();
    await svc.refreshAccount();
    expect(readSession).toHaveBeenCalledTimes(2);
    expect(svc.getAccount()).toEqual(PROFILE);
    expect(svc.getAccountStatus()).toBe("ready");
  });

  it("đọc hồ sơ lỗi một lần rồi được: thử lại", async () => {
    stored = true;
    readSession.mockResolvedValue(ok);
    readMyProfile.mockResolvedValueOnce({ profile: null, failed: true }).mockResolvedValue({ profile: PROFILE, failed: false });
    const { svc } = await load();
    await svc.refreshAccount();
    expect(readMyProfile).toHaveBeenCalledTimes(2);
    expect(svc.getAccount()).toEqual(PROFILE);
  });

  it("lỗi mãi và chưa có hồ sơ: status error, KHÔNG coi là đăng xuất, báo giao diện đúng một lần", async () => {
    stored = true;
    readSession.mockResolvedValue(bad);
    const { svc, seen } = await load();
    await svc.refreshAccount();
    expect(svc.getAccountStatus()).toBe("error");
    expect(svc.getAccount()).toBeNull();
    expect(seen).toEqual([null]); // để header/cổng thợ đổi sang nút Thử lại
    await svc.refreshAccount();
    expect(seen).toHaveLength(1); // vẫn lỗi: không thông báo lặp
  });

  it("đã có hồ sơ rồi mới gặp lỗi đọc (ví dụ đổi tab): giữ nguyên hồ sơ, không thông báo đăng xuất", async () => {
    stored = true;
    readSession.mockResolvedValue(ok);
    readMyProfile.mockResolvedValue({ profile: PROFILE, failed: false });
    const { svc, seen } = await load();
    await svc.refreshAccount();
    seen.length = 0;

    readSession.mockResolvedValue(bad);
    expect(await svc.refreshAccount()).toEqual(PROFILE);
    expect(svc.getAccount()).toEqual(PROFILE);
    expect(svc.getAccountStatus()).toBe("error");
    expect(seen).toEqual([]);

    readSession.mockResolvedValue(ok); // mạng hồi lại
    await svc.refreshAccount();
    expect(svc.getAccountStatus()).toBe("ready");
    expect(seen).toEqual([]); // hồ sơ không đổi: không vẽ lại cổng thợ
  });

  it("có phiên nhưng không có dòng hồ sơ: giữ hồ sơ cũ như trước (không thành đăng xuất)", async () => {
    stored = true;
    readSession.mockResolvedValue(ok);
    readMyProfile.mockResolvedValue({ profile: null, failed: false });
    const { svc } = await load();
    await svc.refreshAccount();
    expect(svc.getAccount()).toBeNull();
    expect(svc.getAccountStatus()).toBe("error");
  });

  it("đăng xuất thật (phiên biến mất): hồ sơ về null và có thông báo", async () => {
    stored = true;
    readSession.mockResolvedValue(ok);
    readMyProfile.mockResolvedValue({ profile: PROFILE, failed: false });
    const { svc, seen } = await load();
    await svc.refreshAccount();
    seen.length = 0;
    readSession.mockResolvedValue(none);
    await svc.refreshAccount();
    expect(svc.getAccount()).toBeNull();
    expect(seen).toEqual([null]);
  });
});
