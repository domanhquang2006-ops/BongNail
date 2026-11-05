/**
 * BONG BEAUTY SALON — CRYPTO WRAP (mã hóa đầu cuối: bọc khóa riêng bằng mật khẩu chat)
 * Phạm vi: Tầng lõi, thuần hàm (Web Crypto), không gọi mạng.
 * Luồng: mật khẩu chat --PBKDF2-SHA256 (600.000 vòng, salt ngẫu nhiên)--> khóa AES-256 --AES-GCM--> khóa riêng đã bọc.
 * Máy chủ chỉ giữ bản bọc: không có mật khẩu chat thì không mở được. Quên mật khẩu chat = mất lịch sử chat (đánh đổi của E2EE).
 * Bản bọc gắn với khóa công khai qua AAD: máy chủ tráo khóa công khai của mình thì mở khóa sẽ thất bại thay vì im lặng.
 * Chống hạ cấp: khi mở khóa, số vòng PBKDF2 do máy chủ trả về phải >= MIN_ITERATIONS (máy chủ không ép giảm độ khó được).
 */

import { E2eeError, fromB64u, randomBytes, subtle, toB64u, utf8 } from "./bytes.js";
import { exportPrivateKey, importPrivateKey } from "./keys.js";

export const WRAP_VERSION = 1;
export const KDF_NAME = "PBKDF2-SHA256";
export const KDF_ITERATIONS = 600000;
export const MIN_ITERATIONS = 300000; // dưới mức này khi mở khóa bị coi là bị hạ cấp
export const MAX_ITERATIONS = 5000000; // trần để máy chủ không bắt trình duyệt tính vô hạn
export const SALT_BYTES = 16;
export const IV_BYTES = 12;
export const PASSPHRASE_MIN = 10;
export const PASSPHRASE_MAX = 200;
const MAX_CIPHERTEXT_BYTES = 300; // PKCS#8 P-256 ~138 byte + 16 byte thẻ xác thực

const AAD_PREFIX = "bb-e2ee-wrap-v1|";

/** Mật khẩu chat hợp lệ? Trả thông báo lỗi hoặc "". */
export function validatePassphrase(passphrase) {
  const value = String(passphrase ?? "");
  if (value.length < PASSPHRASE_MIN) return `Mật khẩu chat cần ít nhất ${PASSPHRASE_MIN} ký tự.`;
  if (value.length > PASSPHRASE_MAX) return `Mật khẩu chat tối đa ${PASSPHRASE_MAX} ký tự.`;
  return "";
}

async function deriveWrapKey(passphrase, salt, iterations) {
  const base = await subtle().importKey("raw", utf8(String(passphrase).normalize("NFKC")), "PBKDF2", false, ["deriveKey"]);
  return subtle().deriveKey(
    { name: "PBKDF2", hash: "SHA-256", salt, iterations },
    base,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"]
  );
}

/**
 * Bọc khóa riêng. `publicKeyB64` là khóa công khai tương ứng (đi vào AAD).
 * Trả { v, kdf, iterations, salt, iv, ct } (toàn base64url) để lưu ở máy chủ.
 */
export async function wrapPrivateKey(privateKey, passphrase, publicKeyB64, { iterations = KDF_ITERATIONS, checkStrength = true } = {}) {
  // checkStrength = false khi mật khẩu là MẬT KHẨU ĐĂNG NHẬP (do màn hình đăng nhập đã kiểm độ dài); chỉ chặn mật khẩu rỗng
  const problem = checkStrength ? validatePassphrase(passphrase) : String(passphrase ?? "") ? "" : "Mật khẩu rỗng.";
  if (problem) throw new E2eeError("WEAK_PASSPHRASE", problem);
  const salt = randomBytes(SALT_BYTES);
  const iv = randomBytes(IV_BYTES);
  const key = await deriveWrapKey(passphrase, salt, iterations);
  const pkcs8 = await exportPrivateKey(privateKey);
  const ct = new Uint8Array(
    await subtle().encrypt({ name: "AES-GCM", iv, additionalData: utf8(AAD_PREFIX + publicKeyB64) }, key, pkcs8)
  );
  pkcs8.fill(0);
  return { v: WRAP_VERSION, kdf: KDF_NAME, iterations, salt: toB64u(salt), iv: toB64u(iv), ct: toB64u(ct) };
}

function readBundle(bundle, minIterations) {
  if (!bundle || bundle.v !== WRAP_VERSION || bundle.kdf !== KDF_NAME) throw new E2eeError("CORRUPT_KEY", "Dữ liệu khóa không đúng định dạng.");
  const iterations = bundle.iterations;
  if (!Number.isInteger(iterations) || iterations > MAX_ITERATIONS) throw new E2eeError("CORRUPT_KEY", "Dữ liệu khóa không đúng định dạng.");
  if (iterations < minIterations) throw new E2eeError("DOWNGRADED_KEY", "Khóa được bảo vệ yếu hơn mức cho phép. Hãy dừng lại và báo quản trị.");
  const salt = fromB64u(bundle.salt);
  const iv = fromB64u(bundle.iv);
  const ct = fromB64u(bundle.ct);
  if (salt.length !== SALT_BYTES || iv.length !== IV_BYTES || ct.length < 17 || ct.length > MAX_CIPHERTEXT_BYTES) {
    throw new E2eeError("CORRUPT_KEY", "Dữ liệu khóa không đúng định dạng.");
  }
  return { iterations, salt, iv, ct };
}

/** Mở khóa riêng (non-extractable). Sai mật khẩu hoặc dữ liệu bị sửa đều ném WRONG_PASSPHRASE. */
export async function unwrapPrivateKey(bundle, passphrase, publicKeyB64, { minIterations = MIN_ITERATIONS } = {}) {
  const { iterations, salt, iv, ct } = readBundle(bundle, minIterations);
  const key = await deriveWrapKey(passphrase, salt, iterations);
  let pkcs8;
  try {
    pkcs8 = new Uint8Array(await subtle().decrypt({ name: "AES-GCM", iv, additionalData: utf8(AAD_PREFIX + publicKeyB64) }, key, ct));
  } catch {
    throw new E2eeError("WRONG_PASSPHRASE", "Sai mật khẩu chat, hoặc dữ liệu khóa đã bị thay đổi.");
  }
  try {
    return await importPrivateKey(pkcs8, { extractable: false });
  } finally {
    pkcs8.fill(0);
  }
}
