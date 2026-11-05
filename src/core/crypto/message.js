/**
 * BONG BEAUTY SALON — CRYPTO MESSAGE (mã hóa đầu cuối: mã hóa và giải mã một tin nhắn)
 * Phạm vi: Tầng lõi, thuần hàm (Web Crypto), không gọi mạng.
 * Luồng: khóa riêng của mình + khóa công khai của người kia --ECDH--> bí mật chung --HKDF-SHA256 (gắn mã cuộc trò chuyện)-->
 * khóa AES-256-GCM. Mỗi tin dùng IV ngẫu nhiên 96 bit mới. AAD (người gửi, cuộc trò chuyện…) được xác thực nhưng không mã hóa:
 * đổi AAD hoặc sửa bất kỳ bit nào của bản mã thì giải mã thất bại. Hai bên tính ra CÙNG một khóa (đối xứng).
 * Giới hạn đã biết: chưa có forward secrecy (lộ khóa riêng thì đọc được tin cũ); metadata (ai, khi nào) không được mã hóa.
 */

import { E2eeError, fromB64u, fromUtf8, randomBytes, subtle, toB64u, utf8 } from "./bytes.js";
import { importPublicKey } from "./keys.js";

export const MESSAGE_VERSION = 1;
export const MESSAGE_MAX_CHARS = 4000;
export const MESSAGE_IV_BYTES = 12;
const HKDF_SALT = utf8("bb-e2ee-v1");
const MAX_CIPHERTEXT_BYTES = MESSAGE_MAX_CHARS * 4 + 16; // UTF-8 tối đa 4 byte/ký tự + thẻ xác thực

/** Khóa AES-GCM (không xuất được) dùng chung cho hai người trong một cuộc trò chuyện. */
export async function deriveConversationKey(myPrivateKey, theirPublicKeyB64, conversationId) {
  const context = String(conversationId ?? "");
  if (!context) throw new E2eeError("BAD_CONTEXT", "Thiếu mã cuộc trò chuyện.");
  const theirPublicKey = await importPublicKey(theirPublicKeyB64);
  const bits = await subtle().deriveBits({ name: "ECDH", public: theirPublicKey }, myPrivateKey, 256);
  const base = await subtle().importKey("raw", bits, "HKDF", false, ["deriveKey"]);
  return subtle().deriveKey(
    { name: "HKDF", hash: "SHA-256", salt: HKDF_SALT, info: utf8(`msg|${context}`) },
    base,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"]
  );
}

/** Mã hóa văn bản (1..4000 ký tự). `aad` ràng buộc bản mã với ngữ cảnh (ví dụ `${conversationId}|${senderId}`). */
export async function encryptMessage(key, plaintext, aad = "") {
  const text = String(plaintext ?? "");
  if (text.length < 1 || text.length > MESSAGE_MAX_CHARS) {
    throw new E2eeError("BAD_MESSAGE", `Tin nhắn cần từ 1 đến ${MESSAGE_MAX_CHARS} ký tự.`);
  }
  const iv = randomBytes(MESSAGE_IV_BYTES);
  const ct = new Uint8Array(await subtle().encrypt({ name: "AES-GCM", iv, additionalData: utf8(aad) }, key, utf8(text)));
  return { v: MESSAGE_VERSION, iv: toB64u(iv), ct: toB64u(ct) };
}

/** Giải mã; sai khóa, sai AAD hoặc bản mã bị sửa đều ném DECRYPT_FAILED (không tiết lộ lý do cụ thể). */
export async function decryptMessage(key, payload, aad = "") {
  try {
    if (!payload || payload.v !== MESSAGE_VERSION) throw new Error("version");
    const iv = fromB64u(payload.iv);
    const ct = fromB64u(payload.ct);
    if (iv.length !== MESSAGE_IV_BYTES || ct.length < 17 || ct.length > MAX_CIPHERTEXT_BYTES) throw new Error("shape");
    const plain = new Uint8Array(await subtle().decrypt({ name: "AES-GCM", iv, additionalData: utf8(aad) }, key, ct));
    return fromUtf8(plain);
  } catch {
    throw new E2eeError("DECRYPT_FAILED", "Không giải mã được tin nhắn này.");
  }
}
