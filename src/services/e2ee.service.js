/**
 * BONG BEAUTY SALON — E2EE SERVICE (khóa mã hóa đầu cuối của người dùng; nền tảng cho chat riêng tư)
 * Phạm vi: Tầng Dịch vụ, chỉ chế độ Supabase. Chưa có giao diện hay bảng tin nhắn (Phase 4).
 * Luồng: setup(mật khẩu chat) tạo cặp khóa trong trình duyệt -> bọc khóa riêng bằng mật khẩu -> gửi lên máy chủ khóa công khai +
 * bản bọc. unlock(mật khẩu chat) tải bản bọc về và mở khóa NGAY TRONG TRÌNH DUYỆT. Khóa riêng đã mở chỉ nằm trong bộ nhớ của
 * tab này (không localStorage, không IndexedDB), gắn với đúng tài khoản đang đăng nhập; đổi tài khoản hoặc đăng xuất thì tự khóa.
 * Máy chủ không bao giờ nhận mật khẩu chat, khóa riêng dạng rõ hay nội dung tin nhắn.
 */

import { isRemote } from "../core/config.js";
import { E2eeError } from "../core/crypto/bytes.js";
import { exportPublicKey, generateIdentityKeyPair } from "../core/crypto/keys.js";
import { decryptMessage, deriveConversationKey, encryptMessage } from "../core/crypto/message.js";
import { unwrapPrivateKey, validatePassphrase, wrapPrivateKey } from "../core/crypto/wrap.js";
import { getSession } from "../lib/auth.js";
import { remoteApi, toRemoteError } from "../repositories/remote.repository.js";

/** Khóa đã mở của tài khoản hiện tại: { userId, privateKey, publicKey } hoặc null. Chỉ ở bộ nhớ, không lưu đâu cả. */
let unlocked = null;

const MESSAGES = {
  UNSUPPORTED: "Trình duyệt này không hỗ trợ mã hóa an toàn (cần HTTPS và trình duyệt đời mới).",
  WEAK_PASSPHRASE: "Mật khẩu chat chưa đủ mạnh.",
  WRONG_PASSPHRASE: "Sai mật khẩu chat.",
  DOWNGRADED_KEY: "Khóa được bảo vệ yếu hơn mức cho phép. Hãy dừng lại và báo quản trị.",
  CORRUPT_KEY: "Dữ liệu khóa bị hỏng hoặc bị thay đổi.",
  NO_KEYS: "Bạn chưa thiết lập khóa chat.",
  LOCKED: "Khóa chat đang khóa. Hãy nhập mật khẩu chat để mở.",
  INVALID_PUBLIC_KEY: "Khóa công khai của người kia không hợp lệ.",
  DECRYPT_FAILED: "Không giải mã được tin nhắn này.",
  BAD_MESSAGE: "Tin nhắn cần từ 1 đến 4000 ký tự."
};

function failure(err) {
  if (err instanceof E2eeError) {
    return { success: false, code: err.code, message: MESSAGES[err.code] || err.message, authRequired: false };
  }
  const error = toRemoteError(err);
  return {
    success: false,
    message: error.isNetwork ? "Mất kết nối mạng. Vui lòng thử lại." : error.message,
    code: error.detail,
    authRequired: error.detail === "AUTH_REQUIRED",
    isNetwork: error.isNetwork
  };
}

const AUTH_FAILURE = () => ({ success: false, code: "AUTH_REQUIRED", message: "Vui lòng đăng nhập.", authRequired: true });
const DEMO_FAILURE = () => ({ success: false, code: "UNSUPPORTED", message: "Chat riêng tư chỉ có khi kết nối máy chủ.", authRequired: false });

async function currentUserId() {
  return (await getSession())?.user?.id || null;
}

/** Trả khóa đã mở nếu đúng tài khoản đang đăng nhập; ngược lại tự khóa và ném LOCKED. */
async function requireUnlocked() {
  if (!unlocked) throw new E2eeError("LOCKED");
  if ((await currentUserId()) !== unlocked.userId) {
    lock();
    throw new E2eeError("LOCKED");
  }
  return unlocked;
}

export function lock() {
  unlocked = null;
}

export function isUnlocked() {
  return unlocked !== null;
}

export const e2eeService = {
  isUnlocked,
  lock,

  /** { hasKeys, unlocked }: đã có khóa trên máy chủ chưa, và đã mở trong tab này chưa. */
  async status() {
    if (!isRemote()) return { success: true, hasKeys: false, unlocked: false };
    try {
      const mine = await remoteApi.getMyKeys();
      const userId = await currentUserId();
      return { success: true, hasKeys: Boolean(mine), unlocked: Boolean(unlocked && unlocked.userId === userId) };
    } catch (err) {
      return failure(err);
    }
  },

  /** Lần đầu: tạo khóa, bọc bằng mật khẩu chat, gửi lên máy chủ (khóa công khai + bản bọc), rồi mở khóa luôn. */
  async setup(passphrase) {
    if (!isRemote()) return DEMO_FAILURE();
    try {
      const problem = validatePassphrase(passphrase);
      if (problem) return { success: false, code: "WEAK_PASSPHRASE", message: problem };
      const userId = await currentUserId();
      if (!userId) return AUTH_FAILURE();
      const pair = await generateIdentityKeyPair();
      const publicKey = await exportPublicKey(pair.publicKey);
      const wrapped = await wrapPrivateKey(pair.privateKey, passphrase, publicKey);
      await remoteApi.publishMyKeys(publicKey, wrapped);
      // Mở lại bản không xuất được từ chính bản bọc vừa gửi: bản trong bộ nhớ không bao giờ là bản xuất được.
      unlocked = { userId, privateKey: await unwrapPrivateKey(wrapped, passphrase, publicKey), publicKey };
      return { success: true, publicKey };
    } catch (err) {
      return failure(err);
    }
  },

  /** Thiết bị hoặc phiên mới: tải bản bọc về và mở bằng mật khẩu chat. Sai mật khẩu -> WRONG_PASSPHRASE. */
  async unlock(passphrase) {
    if (!isRemote()) return DEMO_FAILURE();
    try {
      const userId = await currentUserId();
      if (!userId) return AUTH_FAILURE();
      const mine = await remoteApi.getMyKeys();
      if (!mine) return { success: false, code: "NO_KEYS", message: MESSAGES.NO_KEYS };
      const privateKey = await unwrapPrivateKey(mine.wrapped, passphrase, mine.publicKey);
      unlocked = { userId, privateKey, publicKey: mine.publicKey };
      return { success: true, publicKey: mine.publicKey };
    } catch (err) {
      return failure(err);
    }
  },

  /** Khóa công khai của một người dùng khác (null nếu họ chưa thiết lập). */
  async getPeerPublicKey(userId) {
    try {
      return { success: true, publicKey: (await remoteApi.getPublicKey(userId)) || null };
    } catch (err) {
      return failure(err);
    }
  },

  /** Mã hóa cho một người. `aad` thường là `${conversationId}|${mình}`. Cần đã mở khóa. */
  async encryptFor({ peerPublicKey, conversationId, aad, text }) {
    try {
      const me = await requireUnlocked();
      const key = await deriveConversationKey(me.privateKey, peerPublicKey, conversationId);
      return { success: true, payload: await encryptMessage(key, text, aad) };
    } catch (err) {
      return failure(err);
    }
  },

  async decryptFrom({ peerPublicKey, conversationId, aad, payload }) {
    try {
      const me = await requireUnlocked();
      const key = await deriveConversationKey(me.privateKey, peerPublicKey, conversationId);
      return { success: true, text: await decryptMessage(key, payload, aad) };
    } catch (err) {
      return failure(err);
    }
  }
};
