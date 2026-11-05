// @vitest-environment node
/**
 * Lõi mật mã mã hóa đầu cuối (core/crypto): khóa, bọc khóa bằng mật khẩu, mã hóa tin nhắn.
 * Chạy bằng Web Crypto thật của Node (jsdom không có crypto.subtle). Số vòng PBKDF2 hạ thấp để test nhanh,
 * riêng một test dùng số vòng mặc định để chắc chắn cấu hình thật chạy được.
 */
import { describe, it, expect } from "vitest";
import { E2eeError, fromB64u, toB64u } from "../src/core/crypto/bytes.js";
import { PUBLIC_KEY_CHARS, exportPrivateKey, exportPublicKey, generateIdentityKeyPair, importPublicKey } from "../src/core/crypto/keys.js";
import { KDF_ITERATIONS, MIN_ITERATIONS, unwrapPrivateKey, validatePassphrase, wrapPrivateKey } from "../src/core/crypto/wrap.js";
import { MESSAGE_MAX_CHARS, decryptMessage, deriveConversationKey, encryptMessage } from "../src/core/crypto/message.js";

const FAST = { iterations: 1000 };
const FAST_OPEN = { minIterations: 1000 };
const PASS = "mat khau chat du dai";

async function identity() {
  const pair = await generateIdentityKeyPair();
  return { ...pair, publicB64: await exportPublicKey(pair.publicKey) };
}
const code = async (promise) => {
  try {
    await promise;
    return null;
  } catch (err) {
    expect(err).toBeInstanceOf(E2eeError);
    return err.code;
  }
};

describe("bytes: base64url", () => {
  it("khứ hồi mọi độ dài, không có '+', '/', '='; từ chối ký tự lạ và độ dài vô lý", () => {
    for (const n of [0, 1, 2, 3, 4, 31, 32, 65, 300]) {
      const bytes = crypto.getRandomValues(new Uint8Array(n));
      const text = toB64u(bytes);
      expect(text).not.toMatch(/[+/=]/);
      expect(Array.from(fromB64u(text))).toEqual(Array.from(bytes));
    }
    expect(() => fromB64u("ab+/")).toThrow(E2eeError);
    expect(() => fromB64u("a")).toThrow(E2eeError);
  });
});

describe("keys", () => {
  it("khóa công khai xuất ra đúng 87 ký tự base64url và nhập lại được", async () => {
    const { publicB64 } = await identity();
    expect(publicB64).toHaveLength(PUBLIC_KEY_CHARS);
    expect(publicB64).toMatch(/^[A-Za-z0-9_-]{87}$/);
    expect((await importPublicKey(publicB64)).type).toBe("public");
  });

  it("từ chối khóa công khai sai độ dài, sai tiền tố, không nằm trên đường cong, hoặc không phải chuỗi", async () => {
    expect(await code(importPublicKey(""))).toBe("INVALID_PUBLIC_KEY");
    expect(await code(importPublicKey("A".repeat(87)))).toBe("INVALID_PUBLIC_KEY"); // 0x00... sai tiền tố
    expect(await code(importPublicKey(undefined))).toBe("INVALID_PUBLIC_KEY");
    const offCurve = new Uint8Array(65);
    offCurve[0] = 4;
    offCurve.fill(7, 1);
    expect(await code(importPublicKey(toB64u(offCurve)))).toBe("INVALID_PUBLIC_KEY");
  });
});

describe("wrap: bọc khóa riêng bằng mật khẩu chat", () => {
  it("khứ hồi: mở lại được khóa riêng, không xuất được (non-extractable), và dùng được để ECDH", async () => {
    const alice = await identity();
    const bob = await identity();
    const bundle = await wrapPrivateKey(alice.privateKey, PASS, alice.publicB64, FAST);
    expect(bundle).toMatchObject({ v: 1, kdf: "PBKDF2-SHA256", iterations: 1000 });
    const reopened = await unwrapPrivateKey(bundle, PASS, alice.publicB64, FAST_OPEN);
    expect(reopened.extractable).toBe(false);
    await expect(exportPrivateKey(reopened)).rejects.toThrow(/not extractable/i); // Web Crypto từ chối xuất khóa riêng
    // Khóa mở lại phải ra cùng khóa chung với khóa gốc
    const k1 = await deriveConversationKey(alice.privateKey, bob.publicB64, "c1");
    const k2 = await deriveConversationKey(reopened, bob.publicB64, "c1");
    const payload = await encryptMessage(k1, "xin chào", "c1|a");
    expect(await decryptMessage(k2, payload, "c1|a")).toBe("xin chào");
  });

  it("bản bọc không chứa khóa riêng dạng rõ và mỗi lần bọc có salt, iv mới", async () => {
    const alice = await identity();
    const pkcs8 = toB64u(await exportPrivateKey(alice.privateKey));
    const a = await wrapPrivateKey(alice.privateKey, PASS, alice.publicB64, FAST);
    const b = await wrapPrivateKey(alice.privateKey, PASS, alice.publicB64, FAST);
    expect(JSON.stringify(a)).not.toContain(pkcs8.slice(0, 20));
    expect(a.salt).not.toBe(b.salt);
    expect(a.iv).not.toBe(b.iv);
    expect(a.ct).not.toBe(b.ct);
  });

  it("sai mật khẩu, sửa 1 bit bản mã, hoặc bị tráo khóa công khai đều ném WRONG_PASSPHRASE", async () => {
    const alice = await identity();
    const other = await identity();
    const bundle = await wrapPrivateKey(alice.privateKey, PASS, alice.publicB64, FAST);
    expect(await code(unwrapPrivateKey(bundle, "mat khau chat sai!!", alice.publicB64, FAST_OPEN))).toBe("WRONG_PASSPHRASE");
    const ct = fromB64u(bundle.ct);
    ct[0] ^= 1;
    expect(await code(unwrapPrivateKey({ ...bundle, ct: toB64u(ct) }, PASS, alice.publicB64, FAST_OPEN))).toBe("WRONG_PASSPHRASE");
    expect(await code(unwrapPrivateKey(bundle, PASS, other.publicB64, FAST_OPEN))).toBe("WRONG_PASSPHRASE");
  });

  it("chống hạ cấp: số vòng dưới mức tối thiểu bị từ chối trước khi tính; số vòng quá lớn và bản bọc sai hình dạng bị từ chối", async () => {
    const alice = await identity();
    const bundle = await wrapPrivateKey(alice.privateKey, PASS, alice.publicB64, FAST);
    expect(await code(unwrapPrivateKey(bundle, PASS, alice.publicB64))).toBe("DOWNGRADED_KEY"); // mặc định đòi >= MIN_ITERATIONS
    expect(await code(unwrapPrivateKey({ ...bundle, iterations: 10 ** 9 }, PASS, alice.publicB64, FAST_OPEN))).toBe("CORRUPT_KEY");
    expect(await code(unwrapPrivateKey({ ...bundle, v: 2 }, PASS, alice.publicB64, FAST_OPEN))).toBe("CORRUPT_KEY");
    expect(await code(unwrapPrivateKey({ ...bundle, salt: "AAAA" }, PASS, alice.publicB64, FAST_OPEN))).toBe("CORRUPT_KEY");
    expect(await code(unwrapPrivateKey(null, PASS, alice.publicB64, FAST_OPEN))).toBe("CORRUPT_KEY");
  });

  it("mật khẩu chat: từ chối quá ngắn và quá dài; Unicode được chuẩn hóa NFKC (cùng chữ, khác cách gõ vẫn mở được)", async () => {
    expect(validatePassphrase("ngan")).toMatch(/ít nhất 10/);
    expect(validatePassphrase("x".repeat(201))).toMatch(/tối đa 200/);
    expect(validatePassphrase("x".repeat(10))).toBe("");
    const alice = await identity();
    expect(await code(wrapPrivateKey(alice.privateKey, "ngan", alice.publicB64, FAST))).toBe("WEAK_PASSPHRASE");
    const composed = "mật khẩu chat dài"; // "ậ" dạng dựng sẵn
    const decomposed = composed.normalize("NFD");
    expect(decomposed).not.toBe(composed);
    const bundle = await wrapPrivateKey(alice.privateKey, composed, alice.publicB64, FAST);
    await expect(unwrapPrivateKey(bundle, decomposed, alice.publicB64, FAST_OPEN)).resolves.toBeTruthy();
  });

  it("checkStrength=false (mật khẩu đăng nhập): nhận mật khẩu ngắn 8 ký tự và mở lại được; vẫn chặn mật khẩu rỗng", async () => {
    const alice = await identity();
    const loginPassword = "matkhau8";
    expect(await code(wrapPrivateKey(alice.privateKey, loginPassword, alice.publicB64, FAST))).toBe("WEAK_PASSPHRASE"); // mặc định vẫn đòi >= 10
    const bundle = await wrapPrivateKey(alice.privateKey, loginPassword, alice.publicB64, { ...FAST, checkStrength: false });
    await expect(unwrapPrivateKey(bundle, loginPassword, alice.publicB64, FAST_OPEN)).resolves.toBeTruthy();
    expect(await code(unwrapPrivateKey(bundle, "matkhau9", alice.publicB64, FAST_OPEN))).toBe("WRONG_PASSPHRASE");
    expect(await code(wrapPrivateKey(alice.privateKey, "", alice.publicB64, { ...FAST, checkStrength: false }))).toBe("WEAK_PASSPHRASE");
  });

  it("cấu hình thật (600.000 vòng) chạy được và đạt mức tối thiểu", async () => {
    expect(KDF_ITERATIONS).toBeGreaterThanOrEqual(MIN_ITERATIONS);
    const alice = await identity();
    const bundle = await wrapPrivateKey(alice.privateKey, PASS, alice.publicB64);
    expect(bundle.iterations).toBe(600000);
    await expect(unwrapPrivateKey(bundle, PASS, alice.publicB64)).resolves.toBeTruthy();
  }, 20000);
});

describe("message: mã hóa tin nhắn giữa hai người", () => {
  async function pairKeys(conversationId = "conv_1") {
    const alice = await identity();
    const bob = await identity();
    return {
      aliceKey: await deriveConversationKey(alice.privateKey, bob.publicB64, conversationId),
      bobKey: await deriveConversationKey(bob.privateKey, alice.publicB64, conversationId),
      alice,
      bob
    };
  }

  it("hai bên tính ra cùng một khóa: Alice mã hóa, Bob giải mã được (cả Unicode, emoji, xuống dòng)", async () => {
    const { aliceKey, bobKey } = await pairKeys();
    for (const text of ["Chào Bob", "Đặt lịch 14:30 nhé 💅\nCảm ơn!", "x".repeat(MESSAGE_MAX_CHARS)]) {
      const payload = await encryptMessage(aliceKey, text, "conv_1|alice");
      expect(payload).toMatchObject({ v: 1 });
      expect(JSON.stringify(payload)).not.toContain(text.slice(0, 8));
      expect(await decryptMessage(bobKey, payload, "conv_1|alice")).toBe(text);
    }
  });

  it("cùng nội dung mã hóa hai lần cho bản mã khác nhau (IV ngẫu nhiên)", async () => {
    const { aliceKey } = await pairKeys();
    const a = await encryptMessage(aliceKey, "giống nhau", "x");
    const b = await encryptMessage(aliceKey, "giống nhau", "x");
    expect(a.iv).not.toBe(b.iv);
    expect(a.ct).not.toBe(b.ct);
  });

  it("người thứ ba, sai cuộc trò chuyện, sai AAD hoặc sửa 1 bit đều DECRYPT_FAILED", async () => {
    const { aliceKey, bobKey, alice } = await pairKeys("conv_1");
    const eve = await identity();
    const payload = await encryptMessage(aliceKey, "bí mật", "conv_1|alice");
    const eveKey = await deriveConversationKey(eve.privateKey, alice.publicB64, "conv_1");
    expect(await code(decryptMessage(eveKey, payload, "conv_1|alice"))).toBe("DECRYPT_FAILED");
    const otherConv = await deriveConversationKey((await identity()).privateKey, alice.publicB64, "conv_2");
    expect(await code(decryptMessage(otherConv, payload, "conv_1|alice"))).toBe("DECRYPT_FAILED");
    expect(await code(decryptMessage(bobKey, payload, "conv_1|bob"))).toBe("DECRYPT_FAILED"); // tráo người gửi
    const ct = fromB64u(payload.ct);
    ct[ct.length - 1] ^= 1;
    expect(await code(decryptMessage(bobKey, { ...payload, ct: toB64u(ct) }, "conv_1|alice"))).toBe("DECRYPT_FAILED");
    expect(await code(decryptMessage(bobKey, { ...payload, v: 9 }, "conv_1|alice"))).toBe("DECRYPT_FAILED");
    expect(await code(decryptMessage(bobKey, null, "conv_1|alice"))).toBe("DECRYPT_FAILED");
  });

  it("cùng hai người nhưng khác mã cuộc trò chuyện thì khóa khác nhau", async () => {
    const alice = await identity();
    const bob = await identity();
    const k1 = await deriveConversationKey(alice.privateKey, bob.publicB64, "conv_1");
    const k2 = await deriveConversationKey(alice.privateKey, bob.publicB64, "conv_2");
    const payload = await encryptMessage(k1, "chỉ conv_1", "a");
    expect(await code(decryptMessage(k2, payload, "a"))).toBe("DECRYPT_FAILED");
  });

  it("từ chối tin rỗng, quá dài, thiếu mã cuộc trò chuyện và khóa công khai sai", async () => {
    const { aliceKey, alice } = await pairKeys();
    expect(await code(encryptMessage(aliceKey, "", "a"))).toBe("BAD_MESSAGE");
    expect(await code(encryptMessage(aliceKey, "x".repeat(MESSAGE_MAX_CHARS + 1), "a"))).toBe("BAD_MESSAGE");
    expect(await code(deriveConversationKey(alice.privateKey, alice.publicB64, ""))).toBe("BAD_CONTEXT");
    expect(await code(deriveConversationKey(alice.privateKey, "khong-phai-khoa", "c"))).toBe("INVALID_PUBLIC_KEY");
  });
});
