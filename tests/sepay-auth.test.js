/**
 * Xác thực webhook SePay (supabase/functions/sepay-webhook/auth.ts): API Key và HMAC-SHA256.
 * Giá trị chuẩn được tính độc lập bằng node:crypto theo mô tả của SePay: sha256=hex(HMAC(secret, `${timestamp}.${rawBody}`)).
 */
import { describe, it, expect } from "vitest";
import { createHmac } from "node:crypto";
import { HMAC_TOLERANCE_SECONDS, safeEqual, signPayload, verifyApiKey, verifyHmacSignature } from "../supabase/functions/sepay-webhook/auth.ts";

const SECRET = "whsec_test_secret_123";
const BODY = '{"id":92704,"gateway":"MBBank","transferType":"in","transferAmount":160000,"content":"BBP76S6B","accountNumber":"0988993985"}';
const NOW = 1_800_000_000;
const reference = (ts, body = BODY, secret = SECRET) => `sha256=${createHmac("sha256", secret).update(`${ts}.${body}`).digest("hex")}`;

describe("safeEqual", () => {
  it("bằng nhau, khác nội dung, khác độ dài", () => {
    expect(safeEqual("abc", "abc")).toBe(true);
    expect(safeEqual("abc", "abd")).toBe(false);
    expect(safeEqual("abc", "abcd")).toBe(false);
    expect(safeEqual("", "")).toBe(true);
  });
});

describe("verifyApiKey", () => {
  it("đúng khóa (không phân biệt hoa thường của chữ Apikey), sai khóa, thiếu header, chưa cấu hình khóa", () => {
    expect(verifyApiKey("Apikey abc123", "abc123")).toBe(true);
    expect(verifyApiKey("apikey abc123", "abc123")).toBe(true);
    expect(verifyApiKey("Apikey abc124", "abc123")).toBe(false);
    expect(verifyApiKey("Bearer abc123", "abc123")).toBe(false);
    expect(verifyApiKey(null, "abc123")).toBe(false);
    expect(verifyApiKey("Apikey abc123", undefined)).toBe(false);
    expect(verifyApiKey("Apikey abc123", "")).toBe(false);
  });
});

describe("signPayload khớp công thức của SePay", () => {
  it("sha256=<hex thường> của `${timestamp}.${thân thô}`", async () => {
    const ts = String(NOW);
    expect(await signPayload(SECRET, ts, BODY)).toBe(reference(ts));
    expect(await signPayload(SECRET, ts, BODY)).toMatch(/^sha256=[0-9a-f]{64}$/);
  });
});

describe("verifyHmacSignature", () => {
  const ts = String(NOW);
  const base = { signature: reference(ts), timestamp: ts, rawBody: BODY, secret: SECRET, nowSeconds: NOW };

  it("chữ ký đúng thì hợp lệ (kể cả chữ hoa trong phần hex và khoảng trắng thừa)", async () => {
    expect(await verifyHmacSignature(base)).toBe(true);
    expect(await verifyHmacSignature({ ...base, signature: `  ${base.signature.replace("sha256=", "sha256=").toUpperCase().replace("SHA256=", "sha256=")}  ` })).toBe(true);
  });

  it("sửa một ký tự trong thân, sai secret, sai tiền tố, thiếu chữ ký/timestamp/secret thì từ chối", async () => {
    expect(await verifyHmacSignature({ ...base, rawBody: BODY.replace("160000", "160001") })).toBe(false);
    expect(await verifyHmacSignature({ ...base, rawBody: `${BODY} ` })).toBe(false);
    expect(await verifyHmacSignature({ ...base, secret: "khac" })).toBe(false);
    expect(await verifyHmacSignature({ ...base, signature: base.signature.replace("sha256=", "") })).toBe(false);
    expect(await verifyHmacSignature({ ...base, signature: null })).toBe(false);
    expect(await verifyHmacSignature({ ...base, timestamp: null })).toBe(false);
    expect(await verifyHmacSignature({ ...base, secret: undefined })).toBe(false);
  });

  it("chống phát lại: timestamp lệch quá 5 phút bị từ chối, trong dung sai thì chấp nhận", async () => {
    const old = String(NOW - HMAC_TOLERANCE_SECONDS - 1);
    expect(await verifyHmacSignature({ ...base, timestamp: old, signature: reference(old) })).toBe(false);
    const edge = String(NOW - HMAC_TOLERANCE_SECONDS);
    expect(await verifyHmacSignature({ ...base, timestamp: edge, signature: reference(edge) })).toBe(true);
    const future = String(NOW + HMAC_TOLERANCE_SECONDS + 1);
    expect(await verifyHmacSignature({ ...base, timestamp: future, signature: reference(future) })).toBe(false);
  });

  it("timestamp không phải số thì từ chối; chữ ký của timestamp khác không dùng lại được", async () => {
    expect(await verifyHmacSignature({ ...base, timestamp: "abc" })).toBe(false);
    expect(await verifyHmacSignature({ ...base, timestamp: "1.5e9" })).toBe(false);
    expect(await verifyHmacSignature({ ...base, timestamp: String(NOW + 1) })).toBe(false); // chữ ký ứng với NOW
  });
});
