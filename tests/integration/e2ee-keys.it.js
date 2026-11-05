// @vitest-environment node
/**
 * Tích hợp — KHÓA MÃ HÓA ĐẦU CUỐI (user_keys): quyền truy cập, kiểm tra hình dạng, chỉ thêm không ghi đè, và vòng đời thật
 * (hai người dùng tự tạo khóa bằng core/crypto, trao khóa công khai qua máy chủ, mã hóa/giải mã chéo).
 * Biến môi trường: IT_URL, IT_KEY (token khách), IT_STAFF2_KEY (token người dùng thứ hai), IT_ANON_KEY, IT_SERVICE_KEY.
 * Test tự dọn khóa của hai tài khoản trước và sau khi chạy.
 */
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { exportPublicKey, generateIdentityKeyPair } from "../../src/core/crypto/keys.js";
import { unwrapPrivateKey, wrapPrivateKey } from "../../src/core/crypto/wrap.js";
import { decryptMessage, deriveConversationKey, encryptMessage } from "../../src/core/crypto/message.js";

const URL_ = process.env.IT_URL;
const ANON_KEY = process.env.IT_ANON_KEY;
const SERVICE_KEY = process.env.IT_SERVICE_KEY;
const A = process.env.IT_KEY; // người dùng A (khách)
const B = process.env.IT_STAFF2_KEY; // người dùng B (tài khoản thứ hai)
const uidOf = (token) => JSON.parse(Buffer.from(String(token).split(".")[1], "base64url").toString()).sub;
const A_ID = uidOf(A);
const B_ID = uidOf(B);

async function rest(path, { method = "GET", apiKey = SERVICE_KEY, body } = {}) {
  const res = await fetch(`${URL_}/rest/v1/${path}`, {
    method,
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}`, apikey: ANON_KEY, Prefer: "return=representation" },
    body: body ? JSON.stringify(body) : undefined
  });
  return { status: res.status, json: await res.json().catch(() => null) };
}
const rpc = (name, args, apiKey) => rest(`rpc/${name}`, { method: "POST", apiKey, body: args });
const wipe = () => rest(`user_keys?user_id=in.(${A_ID},${B_ID})`, { method: "DELETE" });

const FAST = { iterations: 300000 }; // đúng mức tối thiểu máy chủ chấp nhận, để test nhanh
async function newIdentity(passphrase, opts = FAST) {
  const pair = await generateIdentityKeyPair();
  const publicKey = await exportPublicKey(pair.publicKey);
  const wrapped = await wrapPrivateKey(pair.privateKey, passphrase, publicKey, opts);
  return { pair, publicKey, wrapped };
}

let a; // định danh của A
let b;

beforeAll(async () => {
  await wipe();
  a = await newIdentity("mat khau chat cua A");
  b = await newIdentity("mat khau chat cua B");
});
afterAll(wipe);

describe("quyền truy cập", () => {
  it("khách (anon) không gọi được bất kỳ hàm khóa nào và không đọc được bảng", async () => {
    for (const [name, args] of [["publish_my_keys", { p_public_key: a.publicKey, p_wrapped: a.wrapped }], ["get_my_keys", {}], ["get_public_key", { p_user_id: A_ID }]]) {
      const res = await rpc(name, args, ANON_KEY);
      expect([401, 403], `${name}: ${JSON.stringify(res.json)}`).toContain(res.status);
    }
    const table = await rest("user_keys?select=*", { apiKey: ANON_KEY });
    expect([401, 403]).toContain(table.status);
  });

  it("người dùng đã đăng nhập cũng không đọc/ghi thẳng bảng user_keys", async () => {
    const read = await rest("user_keys?select=*", { apiKey: A });
    expect([401, 403]).toContain(read.status);
    const write = await rest("user_keys", { method: "POST", apiKey: A, body: { user_id: A_ID, public_key: a.publicKey, wrapped_private: a.wrapped } });
    expect([401, 403]).toContain(write.status);
    expect((await rest(`user_keys?user_id=eq.${A_ID}`)).json).toEqual([]); // dùng service key kiểm chứng: chưa có gì được ghi
  });
});

describe("publish_my_keys / get_my_keys / get_public_key", () => {
  it("chưa có khóa: get_my_keys trả null, get_public_key trả null", async () => {
    expect((await rpc("get_my_keys", {}, A)).json).toBeNull();
    expect((await rpc("get_public_key", { p_user_id: A_ID }, B)).json).toBeNull();
  });

  it("từ chối khóa công khai sai và bản bọc sai hình dạng (INVALID_KEYS), không ghi gì", async () => {
    const bad = [
      ["khóa công khai quá ngắn", { p_public_key: "abc", p_wrapped: a.wrapped }],
      ["khóa công khai có ký tự lạ", { p_public_key: "+".repeat(87), p_wrapped: a.wrapped }],
      ["số vòng PBKDF2 quá thấp", { p_public_key: a.publicKey, p_wrapped: { ...a.wrapped, iterations: 1000 } }],
      ["số vòng PBKDF2 quá cao", { p_public_key: a.publicKey, p_wrapped: { ...a.wrapped, iterations: 9000000 } }],
      ["thêm trường lạ", { p_public_key: a.publicKey, p_wrapped: { ...a.wrapped, extra: "x" } }],
      ["thiếu trường", { p_public_key: a.publicKey, p_wrapped: { v: 1, kdf: a.wrapped.kdf, iterations: 300000 } }],
      ["kdf lạ", { p_public_key: a.publicKey, p_wrapped: { ...a.wrapped, kdf: "MD5" } }],
      ["salt sai độ dài", { p_public_key: a.publicKey, p_wrapped: { ...a.wrapped, salt: "AAAA" } }],
      ["bản mã quá dài", { p_public_key: a.publicKey, p_wrapped: { ...a.wrapped, ct: "A".repeat(256) } }],
      ["null", { p_public_key: a.publicKey, p_wrapped: null }]
    ];
    for (const [label, args] of bad) {
      const res = await rpc("publish_my_keys", args, A);
      expect(res.status, label).toBe(400);
      expect(res.json?.details, `${label}: ${JSON.stringify(res.json)}`).toBe("INVALID_KEYS");
    }
    expect((await rest(`user_keys?user_id=eq.${A_ID}`)).json).toEqual([]);
  });

  it("công bố khóa lần đầu thành công; lần hai bị từ chối KEYS_EXIST và khóa cũ giữ nguyên", async () => {
    const first = await rpc("publish_my_keys", { p_public_key: a.publicKey, p_wrapped: a.wrapped }, A);
    expect(first.status, JSON.stringify(first.json)).toBe(200);
    expect(first.json).toEqual({ publicKey: a.publicKey, keyVersion: 1 });
    const other = await newIdentity("mat khau khac");
    const second = await rpc("publish_my_keys", { p_public_key: other.publicKey, p_wrapped: other.wrapped }, A);
    expect(second.status).toBe(400);
    expect(second.json.details).toBe("KEYS_EXIST");
    expect((await rpc("get_my_keys", {}, A)).json.publicKey).toBe(a.publicKey);
  });

  it("get_my_keys trả đúng khóa của chính mình; người khác không lấy được bản bọc của mình", async () => {
    await rpc("publish_my_keys", { p_public_key: b.publicKey, p_wrapped: b.wrapped }, B);
    const mineA = (await rpc("get_my_keys", {}, A)).json;
    const mineB = (await rpc("get_my_keys", {}, B)).json;
    expect(mineA).toEqual({ publicKey: a.publicKey, wrapped: a.wrapped, keyVersion: 1 });
    expect(mineB).toEqual({ publicKey: b.publicKey, wrapped: b.wrapped, keyVersion: 1 });
    expect(JSON.stringify(mineB)).not.toContain(a.wrapped.ct);
  });

  it("get_public_key: trả khóa CÔNG KHAI của chính mình (không có bản bọc); người chưa có cuộc trò chuyện với mình và uuid lạ thì null", async () => {
    // Từ Phase 4 (migration chat) hàm này được thu hẹp; quyền theo cuộc trò chuyện được test ở chat.it.js
    const own = await rpc("get_public_key", { p_user_id: A_ID }, A);
    expect(own.json).toBe(a.publicKey);
    expect(JSON.stringify(own.json)).not.toContain(a.wrapped.ct);
    expect((await rpc("get_public_key", { p_user_id: A_ID }, B)).json).toBeNull();
    expect((await rpc("get_public_key", { p_user_id: "00000000-0000-0000-0000-000000000000" }, A)).json).toBeNull();
  });
});

describe("vòng đời thật: hai người trao khóa qua máy chủ rồi nhắn tin mã hóa", () => {
  it("A mở khóa như trên thiết bị mới, mã hóa cho B; B giải mã được; máy chủ chỉ thấy khóa công khai và bản bọc", async () => {
    // A "thiết bị mới": tải bản bọc từ máy chủ và mở bằng mật khẩu chat
    const mineA = (await rpc("get_my_keys", {}, A)).json;
    const privA = await unwrapPrivateKey(mineA.wrapped, "mat khau chat cua A", mineA.publicKey, { minIterations: 300000 });
    const keyOfB = (await rest(`user_keys?select=public_key&user_id=eq.${B_ID}`)).json[0].public_key; // trao đổi khóa công khai (ở app thật: qua cuộc trò chuyện)
    const kA = await deriveConversationKey(privA, keyOfB, "conv_it");
    const payload = await encryptMessage(kA, "Mai 10h tôi đến nhé", `conv_it|${A_ID}`);

    // B mở khóa rồi đọc
    const mineB = (await rpc("get_my_keys", {}, B)).json;
    const privB = await unwrapPrivateKey(mineB.wrapped, "mat khau chat cua B", mineB.publicKey, { minIterations: 300000 });
    const keyOfA = (await rest(`user_keys?select=public_key&user_id=eq.${A_ID}`)).json[0].public_key;
    const kB = await deriveConversationKey(privB, keyOfA, "conv_it");
    expect(await decryptMessage(kB, payload, `conv_it|${A_ID}`)).toBe("Mai 10h tôi đến nhé");

    // Toàn bộ dữ liệu máy chủ nắm giữ về hai người không chứa nội dung tin nhắn hay mật khẩu chat
    const stored = JSON.stringify((await rest("user_keys?select=*")).json);
    for (const secret of ["Mai 10h", "mat khau chat cua A", "mat khau chat cua B"]) expect(stored).not.toContain(secret);
  });

  it("mật khẩu chat sai không mở được bản bọc lấy từ máy chủ", async () => {
    const mineA = (await rpc("get_my_keys", {}, A)).json;
    await expect(unwrapPrivateKey(mineA.wrapped, "mat khau sai het roi", mineA.publicKey, { minIterations: 300000 })).rejects.toMatchObject({ code: "WRONG_PASSPHRASE" });
  });
});

describe("reset_my_keys — khóa cũ không mở được nên tạo khóa mới", () => {
  it("khách vãng lai bị chặn; dữ liệu sai bị từ chối (INVALID_KEYS) và không đổi gì", async () => {
    const fresh = await newIdentity("mat khau chat moi 1");
    for (const apiKey of [ANON_KEY]) {
      const res = await rpc("reset_my_keys", { p_public_key: fresh.publicKey, p_wrapped: fresh.wrapped }, apiKey);
      expect([401, 403]).toContain(res.status);
    }
    const before = (await rpc("get_my_keys", {}, A)).json;
    for (const args of [
      { p_public_key: "abc", p_wrapped: fresh.wrapped },
      { p_public_key: fresh.publicKey, p_wrapped: { ...fresh.wrapped, iterations: 1000 } },
      { p_public_key: fresh.publicKey, p_wrapped: { ...fresh.wrapped, extra: 1 } },
      { p_public_key: fresh.publicKey, p_wrapped: null }
    ]) {
      const res = await rpc("reset_my_keys", args, A);
      expect(res.status).toBe(400);
      expect(res.json.details).toBe("INVALID_KEYS");
    }
    expect((await rpc("get_my_keys", {}, A)).json).toEqual(before);
  });

  it("ghi đè khóa của CHÍNH MÌNH: key_version tăng 1; khóa của người khác giữ nguyên", async () => {
    const bBefore = (await rpc("get_my_keys", {}, B)).json;
    const before = (await rpc("get_my_keys", {}, A)).json;
    const fresh = await newIdentity("mat khau chat moi 2");
    const res = await rpc("reset_my_keys", { p_public_key: fresh.publicKey, p_wrapped: fresh.wrapped }, A);
    expect(res.status, JSON.stringify(res.json)).toBe(200);
    expect(res.json).toEqual({ publicKey: fresh.publicKey, keyVersion: before.keyVersion + 1 });
    const after = (await rpc("get_my_keys", {}, A)).json;
    expect(after).toEqual({ publicKey: fresh.publicKey, wrapped: fresh.wrapped, keyVersion: before.keyVersion + 1 });
    expect(after.publicKey).not.toBe(before.publicKey);
    expect((await rpc("get_my_keys", {}, B)).json).toEqual(bBefore);
  });

  it("chưa có khóa mà gọi reset: vẫn tạo được (version 1); khóa mới mở được bằng mật khẩu mới", async () => {
    await rest(`user_keys?user_id=eq.${B_ID}`, { method: "DELETE" });
    const fresh = await newIdentity("mat khau chat moi 3");
    const res = await rpc("reset_my_keys", { p_public_key: fresh.publicKey, p_wrapped: fresh.wrapped }, B);
    expect(res.status).toBe(200);
    expect(res.json.keyVersion).toBe(1);
    const mine = (await rpc("get_my_keys", {}, B)).json;
    await expect(unwrapPrivateKey(mine.wrapped, "mat khau chat moi 3", mine.publicKey, { minIterations: 300000 })).resolves.toBeTruthy();
    await expect(unwrapPrivateKey(mine.wrapped, "mat khau chat cu cua B", mine.publicKey, { minIterations: 300000 })).rejects.toMatchObject({ code: "WRONG_PASSPHRASE" });
  });
});
