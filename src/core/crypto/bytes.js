/**
 * BONG BEAUTY SALON — CRYPTO BYTES (mã hóa đầu cuối: tiện ích byte và lỗi chung)
 * Phạm vi: Tầng lõi, thuần hàm, không gọi mạng, không chạm DOM, không lưu gì ở trình duyệt.
 * Luồng: mọi dữ liệu mật mã đi qua mạng đều là base64url (không dấu "+", "/", "="); lỗi mật mã luôn là E2eeError có `code`
 * để giao diện dịch ra tiếng Việt, tuyệt đối không đưa nội dung khóa hay nội dung tin nhắn vào thông báo lỗi.
 */

export class E2eeError extends Error {
  constructor(code, message) {
    super(message || code);
    this.name = "E2eeError";
    this.code = code;
  }
}

/** SubtleCrypto của trình duyệt (Web Crypto). Cần HTTPS hoặc localhost. */
export function subtle() {
  const api = globalThis.crypto?.subtle;
  if (!api) throw new E2eeError("UNSUPPORTED", "Trình duyệt này không hỗ trợ mã hóa an toàn (cần HTTPS và trình duyệt đời mới).");
  return api;
}

export function randomBytes(length) {
  return globalThis.crypto.getRandomValues(new Uint8Array(length));
}

const encoder = new TextEncoder();
const decoder = new TextDecoder("utf-8", { fatal: true });

export const utf8 = (text) => encoder.encode(String(text));
export const fromUtf8 = (bytes) => decoder.decode(bytes);

export function toB64u(bytes) {
  let binary = "";
  const view = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  for (let i = 0; i < view.length; i += 0x8000) binary += String.fromCharCode(...view.subarray(i, i + 0x8000));
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function fromB64u(text) {
  const value = String(text ?? "");
  if (!/^[A-Za-z0-9_-]*$/.test(value) || value.length % 4 === 1) throw new E2eeError("BAD_ENCODING", "Dữ liệu mã hóa không hợp lệ.");
  const padded = value.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (value.length % 4)) % 4);
  const binary = atob(padded);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i);
  return out;
}
