// @vitest-environment node
/**
 * E2EE service (services/e2ee.service.js) — khóa gắn với tài khoản, bọc bằng MẬT KHẨU ĐĂNG NHẬP:
 * tự tạo khi đăng nhập lần đầu, tự mở khi đăng nhập, khôi phục từ keystore khi tải lại trang, needsReset khi mật khẩu đã bị đặt lại,
 * tạo khóa mới, quên khóa khi đăng xuất, khóa tự động khi đổi tài khoản, mã hóa/giải mã giữa hai người.
 * Máy chủ và keystore được giả lập trong bộ nhớ; mật mã là Web Crypto thật.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";

let remote = true;
let sessionUser = "user-a";
const server = new Map(); // userId -> { publicKey, wrapped, keyVersion }
const store = new Map(); // keystore giả lập: userId -> { privateKey, publicKey }
const received = []; // mọi tham số máy chủ nhận được (để kiểm tra không lộ mật khẩu)
let publishBehaviour = null;
let getKeysScript = null; // mô phỏng đọc "chưa có khóa" rồi "đã có khóa" (hai thiết bị đăng nhập cùng lúc)

vi.mock("../src/core/config.js", async (importOriginal) => ({ ...(await importOriginal()), isRemote: () => remote }));
vi.mock("../src/lib/auth.js", () => ({ getSession: async () => (sessionUser ? { user: { id: sessionUser } } : null) }));
vi.mock("../src/core/crypto/keystore.js", () => ({
  saveKey: async (userId, entry) => (store.set(userId, { privateKey: entry.privateKey, publicKey: entry.publicKey }), true),
  loadKey: async (userId) => store.get(userId) ?? null,
  deleteKey: async (userId) => (store.delete(userId), true)
}));
vi.mock("../src/repositories/remote.repository.js", async (importOriginal) => ({
  ...(await importOriginal()),
  remoteApi: {
    publishMyKeys: async (publicKey, wrapped) => {
      received.push({ publicKey, wrapped });
      if (publishBehaviour) return publishBehaviour(publicKey, wrapped);
      if (server.has(sessionUser)) throw { code: "P0001", message: "Bạn đã thiết lập khóa chat rồi.", details: "KEYS_EXIST" };
      server.set(sessionUser, { publicKey, wrapped, keyVersion: 1 });
      return { publicKey, keyVersion: 1 };
    },
    resetMyKeys: async (publicKey, wrapped) => {
      received.push({ publicKey, wrapped, reset: true });
      const version = (server.get(sessionUser)?.keyVersion ?? 0) + 1;
      server.set(sessionUser, { publicKey, wrapped, keyVersion: version });
      return { publicKey, keyVersion: version };
    },
    getMyKeys: async () => (getKeysScript ? getKeysScript() : server.has(sessionUser) ? { ...server.get(sessionUser) } : null),
    getPublicKey: async (id) => server.get(id)?.publicKey ?? null
  }
}));

const { e2eeService } = await import("../src/services/e2ee.service.js");

const PASS_A = "mat-khau-dang-nhap-a";
const PASS_B = "mat-khau-dang-nhap-b";

/** Giả lập "vừa tải lại trang": bộ nhớ trống nhưng keystore và máy chủ còn nguyên */
const reload = () => e2eeService.lock();
const as = (user) => {
  e2eeService.lock();
  sessionUser = user;
};

beforeEach(async () => {
  remote = true;
  sessionUser = "user-a";
  publishBehaviour = null;
  getKeysScript = null;
  server.clear();
  store.clear();
  received.length = 0;
  await e2eeService.forget();
});

describe("đăng nhập: tự tạo và tự mở khóa", () => {
  it("lần đầu: tự tạo khóa, bọc bằng mật khẩu đăng nhập, gửi lên khóa công khai + bản bọc; máy chủ không nhận mật khẩu; khóa đã mở và đã cất vào keystore", async () => {
    await e2eeService.onSignedIn(PASS_A);
    expect(received).toHaveLength(1);
    expect(received[0].publicKey).toMatch(/^[A-Za-z0-9_-]{87}$/);
    expect(received[0].wrapped).toMatchObject({ v: 1, kdf: "PBKDF2-SHA256", iterations: 600000 });
    expect(JSON.stringify(received)).not.toContain(PASS_A);
    expect(e2eeService.isUnlocked()).toBe(true);
    expect(store.get("user-a").publicKey).toBe(received[0].publicKey);
    expect(store.get("user-a").privateKey.extractable).toBe(false); // cất dạng không xuất được
    expect(await e2eeService.status()).toEqual({ success: true, hasKeys: true, unlocked: true, needsReset: false });
  }, 20000);

  it("đã có khóa + đúng mật khẩu: mở khóa mà không gửi gì lên máy chủ", async () => {
    await e2eeService.onSignedIn(PASS_A);
    received.length = 0;
    reload();
    store.clear(); // máy mới: chưa có keystore
    await e2eeService.onSignedIn(PASS_A);
    expect(received).toHaveLength(0);
    expect(e2eeService.isUnlocked()).toBe(true);
  }, 30000);

  it("mật khẩu không mở được khóa cũ (bị đặt lại ngoài app): needsReset = true, vẫn khóa", async () => {
    await e2eeService.onSignedIn(PASS_A);
    reload();
    store.clear();
    await e2eeService.onSignedIn("mat-khau-moi-sau-khi-bi-dat-lai");
    expect(e2eeService.isUnlocked()).toBe(false);
    expect(await e2eeService.status()).toMatchObject({ hasKeys: true, unlocked: false, needsReset: true });
  }, 30000);

  it("hai thiết bị đăng nhập cùng lúc: thiết bị đến sau gặp KEYS_EXIST thì dùng khóa đã có, không tạo khóa thứ hai", async () => {
    await e2eeService.onSignedIn(PASS_A); // thiết bị 1 tạo khóa
    const first = server.get("user-a").publicKey;
    reload();
    store.clear();
    received.length = 0;
    // thiết bị 2: lần đọc đầu thấy "chưa có khóa", nên đi tạo; publish bị từ chối vì thiết bị 1 vừa tạo; đọc lại thì đã có
    let reads = 0;
    getKeysScript = () => (reads++ === 0 ? null : { ...server.get("user-a") });
    await e2eeService.onSignedIn(PASS_A);
    expect(received).toHaveLength(1); // đã thử publish
    expect(server.get("user-a").publicKey).toBe(first); // nhưng không ghi đè khóa của thiết bị 1
    expect(e2eeService.isUnlocked()).toBe(true);
    expect(store.get("user-a").publicKey).toBe(first);
  }, 30000);

  it("không ở chế độ Supabase: không làm gì", async () => {
    remote = false;
    await e2eeService.onSignedIn(PASS_A);
    expect(received).toHaveLength(0);
    expect(await e2eeService.status()).toEqual({ success: true, hasKeys: false, unlocked: false, needsReset: false });
    expect(await e2eeService.unlockWithPassword(PASS_A)).toMatchObject({ success: false, code: "UNSUPPORTED" });
    expect(await e2eeService.resetKeys(PASS_A)).toMatchObject({ success: false, code: "UNSUPPORTED" });
  });
});

describe("tải lại trang: khôi phục từ keystore", () => {
  it("bộ nhớ trống nhưng keystore còn khóa khớp máy chủ: status() mở khóa lại, không cần mật khẩu", async () => {
    await e2eeService.onSignedIn(PASS_A);
    reload();
    expect(e2eeService.isUnlocked()).toBe(false);
    expect(await e2eeService.status()).toMatchObject({ hasKeys: true, unlocked: true, needsReset: false });
    expect(e2eeService.isUnlocked()).toBe(true);
  }, 20000);

  it("khóa trong keystore không còn khớp máy chủ (khóa đã đổi ở nơi khác): bị xóa và coi như đang khóa", async () => {
    await e2eeService.onSignedIn(PASS_A);
    reload();
    server.get("user-a").publicKey = "B".repeat(87);
    expect(await e2eeService.status()).toMatchObject({ hasKeys: true, unlocked: false });
    expect(store.has("user-a")).toBe(false);
  }, 20000);

  it("khóa đang mở trong bộ nhớ nhưng máy chủ đã đổi khóa: tự khóa", async () => {
    await e2eeService.onSignedIn(PASS_A);
    server.get("user-a").publicKey = "C".repeat(87);
    expect(await e2eeService.status()).toMatchObject({ unlocked: false });
    expect(e2eeService.isUnlocked()).toBe(false);
  }, 20000);
});

describe("dự phòng: nhập mật khẩu đăng nhập", () => {
  it("máy chưa có khóa và tài khoản chưa có khóa: tạo; tài khoản đã có khóa: mở; sai mật khẩu: WRONG_PASSPHRASE và vẫn khóa", async () => {
    expect(await e2eeService.unlockWithPassword(PASS_A)).toMatchObject({ success: true });
    expect(received).toHaveLength(1);
    reload();
    store.clear();
    expect(await e2eeService.unlockWithPassword("sai-mat-khau-roi")).toMatchObject({ success: false, code: "WRONG_PASSPHRASE", message: "Sai mật khẩu." });
    expect(e2eeService.isUnlocked()).toBe(false);
    expect(await e2eeService.unlockWithPassword(PASS_A)).toMatchObject({ success: true });
    expect(e2eeService.isUnlocked()).toBe(true);
    expect(received).toHaveLength(1); // mở khóa không gửi gì thêm
  }, 40000);

  it("chưa đăng nhập: authRequired; mật khẩu rỗng bị từ chối khi tạo khóa", async () => {
    sessionUser = null;
    expect(await e2eeService.unlockWithPassword(PASS_A)).toMatchObject({ success: false, authRequired: true });
    sessionUser = "user-a";
    expect(await e2eeService.unlockWithPassword("")).toMatchObject({ success: false, code: "WEAK_PASSPHRASE" });
    expect(received).toHaveLength(0);
  });

  it("máy chủ hạ số vòng PBKDF2 để dễ dò mật khẩu: từ chối DOWNGRADED_KEY", async () => {
    await e2eeService.onSignedIn(PASS_A);
    reload();
    store.clear();
    server.get("user-a").wrapped = { ...server.get("user-a").wrapped, iterations: 1000 };
    expect(await e2eeService.unlockWithPassword(PASS_A)).toMatchObject({ success: false, code: "DOWNGRADED_KEY" });
  }, 20000);
});

describe("tạo khóa mới và đăng xuất", () => {
  it("resetKeys: thay khóa trên máy chủ (version +1), mở khóa mới; tin mã hóa bằng khóa cũ không còn giải mã được", async () => {
    await e2eeService.onSignedIn(PASS_A);
    const oldPublic = server.get("user-a").publicKey;
    // người kia (user-b) có khóa; user-a mã hóa một tin bằng khóa cũ
    as("user-b");
    await e2eeService.onSignedIn(PASS_B);
    const bPublic = server.get("user-b").publicKey;
    as("user-a");
    store.delete("user-a");
    await e2eeService.unlockWithPassword(PASS_A);
    const old = await e2eeService.encryptFor({ peerPublicKey: bPublic, conversationId: "c1", aad: "c1|user-a", text: "tin cũ" });
    expect(old.success).toBe(true);

    reload();
    expect(await e2eeService.resetKeys("mat-khau-hien-tai-moi")).toMatchObject({ success: true });
    expect(server.get("user-a").keyVersion).toBe(2);
    expect(server.get("user-a").publicKey).not.toBe(oldPublic);
    expect(received.at(-1).reset).toBe(true);
    expect(await e2eeService.status()).toMatchObject({ unlocked: true, needsReset: false });

    // người kia vẫn dùng khóa CŨ của user-a? Không: giải mã tin cũ bằng khóa mới của user-a thất bại
    const read = await e2eeService.decryptFrom({ peerPublicKey: bPublic, conversationId: "c1", aad: "c1|user-a", payload: old.payload });
    expect(read).toMatchObject({ success: false, code: "DECRYPT_FAILED" });
    // tin mới nhắn bình thường
    const fresh = await e2eeService.encryptFor({ peerPublicKey: bPublic, conversationId: "c1", aad: "c1|user-a", text: "tin mới" });
    expect((await e2eeService.decryptFrom({ peerPublicKey: bPublic, conversationId: "c1", aad: "c1|user-a", payload: fresh.payload })).text).toBe("tin mới");
  }, 60000);

  it("forget() (đăng xuất): xóa khóa khỏi bộ nhớ và keystore; sau đó status() cho thấy đang khóa", async () => {
    await e2eeService.onSignedIn(PASS_A);
    expect(store.has("user-a")).toBe(true);
    await e2eeService.forget();
    expect(e2eeService.isUnlocked()).toBe(false);
    expect(store.has("user-a")).toBe(false);
    expect(await e2eeService.status()).toMatchObject({ hasKeys: true, unlocked: false, needsReset: false });
  }, 20000);

  it("forget() không đụng khóa của tài khoản khác trong cùng trình duyệt", async () => {
    await e2eeService.onSignedIn(PASS_A);
    as("user-b");
    await e2eeService.onSignedIn(PASS_B);
    await e2eeService.forget(); // đăng xuất user-b
    expect(store.has("user-b")).toBe(false);
    expect(store.has("user-a")).toBe(true);
  }, 30000);
});

describe("khóa gắn với tài khoản đang đăng nhập", () => {
  it("đổi tài khoản trong cùng tab thì tự khóa, không dùng khóa của người trước", async () => {
    await e2eeService.onSignedIn(PASS_A);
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
  it("A mã hóa cho B, B đăng nhập ở máy khác giải mã được; máy chủ không thấy nội dung; sai mã cuộc trò chuyện thì không đọc được", async () => {
    await e2eeService.onSignedIn(PASS_A);
    const aKey = server.get("user-a").publicKey;
    as("user-b");
    await e2eeService.onSignedIn(PASS_B);
    const bKey = server.get("user-b").publicKey;

    const sent = await e2eeService.encryptFor({ peerPublicKey: aKey, conversationId: "conv_1", aad: "conv_1|user-b", text: "Mai 10h được không?" });
    expect(sent.success).toBe(true);
    expect(JSON.stringify(sent.payload)).not.toContain("Mai 10h");
    expect(JSON.stringify(received)).not.toContain("Mai 10h");

    // B tự đọc lại được (ECDH đối xứng)
    expect(await e2eeService.decryptFrom({ peerPublicKey: aKey, conversationId: "conv_1", aad: "conv_1|user-b", payload: sent.payload })).toEqual({ success: true, text: "Mai 10h được không?" });

    // A đăng nhập ở máy khác (keystore trống): mở bằng mật khẩu rồi đọc
    as("user-a");
    store.clear();
    await e2eeService.onSignedIn(PASS_A);
    expect(await e2eeService.decryptFrom({ peerPublicKey: bKey, conversationId: "conv_1", aad: "conv_1|user-b", payload: sent.payload })).toEqual({ success: true, text: "Mai 10h được không?" });
    expect(await e2eeService.decryptFrom({ peerPublicKey: bKey, conversationId: "conv_X", aad: "conv_1|user-b", payload: sent.payload })).toMatchObject({ success: false, code: "DECRYPT_FAILED" });
  }, 60000);

  it("getPeerPublicKey: có thì trả khóa, chưa có thì null", async () => {
    await e2eeService.onSignedIn(PASS_A);
    expect(await e2eeService.getPeerPublicKey("user-a")).toEqual({ success: true, publicKey: server.get("user-a").publicKey });
    expect(await e2eeService.getPeerPublicKey("nobody")).toEqual({ success: true, publicKey: null });
  }, 20000);

  it("khóa công khai của người kia sai định dạng -> INVALID_PUBLIC_KEY", async () => {
    await e2eeService.onSignedIn(PASS_A);
    expect(await e2eeService.encryptFor({ peerPublicKey: "rac", conversationId: "c", aad: "", text: "hi" })).toMatchObject({ success: false, code: "INVALID_PUBLIC_KEY" });
  }, 20000);
});
