/**
 * BONG BEAUTY SALON — CRYPTO KEYS (mã hóa đầu cuối: cặp khóa nhận dạng của mỗi người dùng)
 * Phạm vi: Tầng lõi, thuần hàm (Web Crypto), không gọi mạng.
 * Luồng: mỗi người dùng có một cặp khóa ECDH P-256. Khóa CÔNG KHAI (65 byte, 87 ký tự base64url) được gửi lên máy chủ để người
 * khác mã hóa cho mình; khóa RIÊNG không bao giờ rời trình duyệt ở dạng rõ (chỉ gửi bản đã bọc bằng mật khẩu chat, xem wrap.js).
 * Khóa riêng mở ra từ bản bọc là KHÔNG xuất được (non-extractable): mã độc không đọc được bytes của nó qua exportKey.
 */

import { E2eeError, fromB64u, subtle, toB64u } from "./bytes.js";

export const CURVE = "P-256";
export const PUBLIC_KEY_BYTES = 65; // điểm chưa nén: 0x04 || X(32) || Y(32)
export const PUBLIC_KEY_CHARS = 87; // độ dài base64url của 65 byte

const ALGORITHM = { name: "ECDH", namedCurve: CURVE };

/** Khóa riêng tạm thời xuất được (extractable) để bọc ngay; sau khi bọc xong hãy bỏ tham chiếu. */
export async function generateIdentityKeyPair() {
  return subtle().generateKey(ALGORITHM, true, ["deriveBits"]);
}

export async function exportPublicKey(publicKey) {
  return toB64u(new Uint8Array(await subtle().exportKey("raw", publicKey)));
}

/** Kiểm đúng độ dài, tiền tố 0x04 và điểm nằm trên đường cong; sai thì ném INVALID_PUBLIC_KEY. */
export async function importPublicKey(text) {
  try {
    const value = String(text ?? "");
    if (value.length !== PUBLIC_KEY_CHARS) throw new Error("length");
    const bytes = fromB64u(value);
    if (bytes.length !== PUBLIC_KEY_BYTES || bytes[0] !== 0x04) throw new Error("format");
    return await subtle().importKey("raw", bytes, ALGORITHM, true, []);
  } catch {
    throw new E2eeError("INVALID_PUBLIC_KEY", "Khóa công khai không hợp lệ.");
  }
}

export async function exportPrivateKey(privateKey) {
  return new Uint8Array(await subtle().exportKey("pkcs8", privateKey));
}

/** Mặc định KHÔNG xuất được; chỉ dùng cho phép ECDH (deriveBits). */
export async function importPrivateKey(pkcs8, { extractable = false } = {}) {
  try {
    return await subtle().importKey("pkcs8", pkcs8, ALGORITHM, extractable, ["deriveBits"]);
  } catch {
    throw new E2eeError("CORRUPT_KEY", "Khóa riêng bị hỏng.");
  }
}
