// @vitest-environment node
/**
 * E2EE service (services/e2ee.service.js): thiết lập khóa, mở khóa, khóa tự động khi đổi tài khoản, mã hóa/giải mã qua service.
 * Repository và phiên đăng nhập được giả lập (một "máy chủ" trong bộ nhớ); mật mã là Web Crypto thật.
 * Kiểm tra quan trọng: thứ máy chủ nhận được KHÔNG chứa mật khẩu chat, khóa riêng dạng rõ hay nội dung tin nhắn.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";

let remote = true;
let sessionUser = "user-a";
const server = new Map(); // userId -> { publicKey, wrapped }
const received = []; // mọi tham số máy chủ nhận được

vi.mock("../src/core/config.js", async (importOriginal) => ({ ...(await importOriginal()), isRemote: () => remote }));
vi.mock("../src/lib/auth.js", () => ({ getSession: async () => (sessionUser ? { user: { id: sessionUser } } : null) }));
vi.mock("../src/repositories/remote.repository.js", async (importOriginal) => ({
  ...(await importOriginal()),
  remoteApi: {
    publishMyKeys: async (publicKey, wrapped) => {
      received.push({ publicKey, wrapped });
      if (server.has(sessionUser)) throw { code: "P0001", message: "Bạn đã thiết lập khóa chat rồi.", details: "KEYS_EXIST" };
      server.set(sessionUser, { publicKey, wrapped });
      return { publicKey, keyVersion: 1 };
    },
    getMyKeys: async () => (server.has(sessionUser) ? { ...server.get(sessionUser), keyVersion: 1 } : null),
    getPublicKey: async (userId) => server.get(userId)?.publicKey ?? null
  }
}));

const { e2eeService } = await import("../src/services/e2ee.service.js");

const PASS = "mat khau chat du dai";

beforeEach(() => {
  remote = true;
  sessionUser = "user-a";
  server.clear();
  received.length = 0;
  e2eeService.lock();
});

describe("setup và unlock", () => {
  it("setup gửi lên máy chủ khóa công khai + bản bọc, không có mật khẩu chat; sau đó khóa đã mở", async () => {
    const res = await e2eeService.setup(PASS);
    expect(res.success).toBe(true);
    expect(res.publicKey).toMatch(/^[A-Za-z0-9_-]{87}$/);
    expect(e2eeService.isUnlocked()).toBe(true);
    const sent = JSON.stringify(received);
    expect(sent).not.toContain(PASS);
    expect(received[0].wrapped).toMatchObject({ v: 1, kdf: "PBKDF2-SHA256", iterations: 600000 });
    expect(await e2eeService.status()).toEqual({ success: true, hasKeys: true, unlocked: true });
  }, 20000);

  it("mật khẩu chat yếu bị từ chối trước khi gọi máy chủ; chưa đăng nhập thì authRequired", async () => {
    expect(await e2eeService.setup("ngan")).toMatchObject({ success: false, code: "WEAK_PASSPHRASE" });
    expect(received).toHaveLength(0);
    sessionUser = null;
    expect(await e2eeService.setup(PASS)).toMatchObject({ success: false, authRequired: true });
    expect(await e2eeService.unlock(PASS)).toMatchObject({ success: false, authRequired: true });
  });

  it("setup lần hai bị máy chủ từ chối KEYS_EXIST và không đổi khóa đã có", async () => {
    await e2eeService.setup(PASS);
    const before = server.get("user-a").publicKey;
    expect(await e2eeService.setup("mat khau khac hoan toan")).toMatchObject({ success: false, code: "KEYS_EXIST" });
    expect(server.get("user-a").publicKey).toBe(before);
  }, 20000);

  it("thiết bị mới: unlock đúng mật khẩu mở được; sai mật khẩu thì WRONG_PASSPHRASE và vẫn khóa; chưa có khóa thì NO_KEYS", async () => {
    expect(await e2eeService.unlock(PASS)).toMatchObject({ success: false, code: "NO_KEYS" });
    await e2eeService.setup(PASS);
    e2eeService.lock();
    expect(e2eeService.isUnlocked()).toBe(false);
    expect(await e2eeService.unlock("sai mat khau chat roi")).toMatchObject({ success: false, code: "WRONG_PASSPHRASE" });
    expect(e2eeService.isUnlocked()).toBe(false);
    expect(await e2eeService.unlock(PASS)).toMatchObject({ success: true });
    expect(e2eeService.isUnlocked()).toBe(true);
  }, 30000);

  it("máy chủ hạ số vòng PBKDF2 để dễ dò mật khẩu: unlock từ chối DOWNGRADED_KEY", async () => {
    await e2eeService.setup(PASS);
    e2eeService.lock();
    server.get("user-a").wrapped = { ...server.get("user-a").wrapped, iterations: 1000 };
    expect(await e2eeService.unlock(PASS)).toMatchObject({ success: false, code: "DOWNGRADED_KEY" });
  }, 20000);

  it("không ở chế độ Supabase thì từ chối rõ ràng", async () => {
    remote = false;
    expect(await e2eeService.setup(PASS)).toMatchObject({ success: false, code: "UNSUPPORTED" });
    expect(await e2eeService.status()).toEqual({ success: true, hasKeys: false, unlocked: false });
  });
});

describe("khóa gắn với tài khoản đang đăng nhập", () => {
  it("đổi tài khoản trong cùng tab thì tự khóa, không dùng khóa của người trước", async () => {
    await e2eeService.setup(PASS);
    sessionUser = "user-b";
    const res = await e2eeService.encryptFor({ peerPublicKey: server.get("user-a").publicKey, conversationId: "c1", aad: "c1|b", text: "hi" });
    expect(res).toMatchObject({ success: false, code: "LOCKED" });
    expect(e2eeService.isUnlocked()).toBe(false);
  }, 20000);

  it("chưa mở khóa thì không mã hóa/giải mã được (LOCKED)", async () => {
    expect(await e2eeService.encryptFor({ peerPublicKey: "x", conversationId: "c", aad: "", text: "hi" })).toMatchObject({ success: false, code: "LOCKED" });
    expect(await e2eeService.decryptFrom({ peerPublicKey: "x", conversationId: "c", aad: "", payload: {} })).toMatchObject({ success: false, code: "LOCKED" });
  });
});

describe("mã hóa giữa hai người qua service", () => {
  it("A mã hóa cho B, B giải mã được; máy chủ không thấy nội dung; người thứ ba không đọc được", async () => {
    await e2eeService.setup(PASS);
    const aKey = server.get("user-a").publicKey;
    e2eeService.lock();
    sessionUser = "user-b";
    await e2eeService.setup("mat khau cua be bi mat");
    const bKey = server.get("user-b").publicKey;

    // B gửi cho A
    const sent = await e2eeService.encryptFor({ peerPublicKey: aKey, conversationId: "conv_1", aad: "conv_1|user-b", text: "Mai 10h được không?" });
    expect(sent.success).toBe(true);
    expect(JSON.stringify(sent.payload)).not.toContain("Mai 10h");

    // B tự đọc lại được (ECDH đối xứng)
    const own = await e2eeService.decryptFrom({ peerPublicKey: aKey, conversationId: "conv_1", aad: "conv_1|user-b", payload: sent.payload });
    expect(own).toEqual({ success: true, text: "Mai 10h được không?" });

    // A mở khóa trên "thiết bị mới" rồi đọc
    e2eeService.lock();
    sessionUser = "user-a";
    await e2eeService.unlock(PASS);
    const read = await e2eeService.decryptFrom({ peerPublicKey: bKey, conversationId: "conv_1", aad: "conv_1|user-b", payload: sent.payload });
    expect(read).toEqual({ success: true, text: "Mai 10h được không?" });

    // Sai mã cuộc trò chuyện -> không đọc được
    const wrong = await e2eeService.decryptFrom({ peerPublicKey: bKey, conversationId: "conv_X", aad: "conv_1|user-b", payload: sent.payload });
    expect(wrong).toMatchObject({ success: false, code: "DECRYPT_FAILED" });
  }, 40000);

  it("getPeerPublicKey: có thì trả khóa, chưa thiết lập thì null", async () => {
    await e2eeService.setup(PASS);
    expect(await e2eeService.getPeerPublicKey("user-a")).toEqual({ success: true, publicKey: server.get("user-a").publicKey });
    expect(await e2eeService.getPeerPublicKey("nobody")).toEqual({ success: true, publicKey: null });
  }, 20000);

  it("khóa công khai của người kia sai định dạng -> INVALID_PUBLIC_KEY", async () => {
    await e2eeService.setup(PASS);
    expect(await e2eeService.encryptFor({ peerPublicKey: "rac", conversationId: "c", aad: "", text: "hi" })).toMatchObject({ success: false, code: "INVALID_PUBLIC_KEY" });
  }, 20000);
});
