/**
 * BONG BEAUTY SALON — E2EE SERVICE (khóa mã hóa đầu cuối gắn với tài khoản; nền tảng cho chat riêng tư)
 * Phạm vi: Tầng Dịch vụ, chỉ chế độ Supabase.
 * Luồng: khi ĐĂNG NHẬP, trình duyệt dùng chính mật khẩu đăng nhập để mở khóa riêng (lấy bản bọc trong bảng user_keys). Tài khoản chưa
 * có khóa thì TỰ TẠO: sinh cặp khóa, bọc khóa riêng bằng mật khẩu đăng nhập rồi gửi lên (khóa công khai + bản bọc). Máy chủ không
 * bao giờ nhận mật khẩu, khóa riêng dạng rõ hay nội dung tin nhắn, nên cả máy chủ lẫn người đọc DB đều không đọc được chat.
 * Khóa đã mở nằm trong bộ nhớ của tab và được cất vào IndexedDB dạng KHÔNG XUẤT ĐƯỢC (keystore) để tải lại trang vẫn đọc được;
 * bị xóa khi đăng xuất (forget). Đổi tài khoản trong cùng tab thì tự khóa.
 * Mật khẩu bị đặt lại ngoài app => bản bọc cũ không mở được => needsReset; người dùng tạo khóa mới (tin cũ không còn đọc được).
 */

import { isRemote } from "../core/config.js";
import { E2eeError } from "../core/crypto/bytes.js";
import { exportPublicKey, generateIdentityKeyPair } from "../core/crypto/keys.js";
import { deleteKey, loadKey, saveKey } from "../core/crypto/keystore.js";
import { decryptMessage, deriveConversationKey, encryptMessage } from "../core/crypto/message.js";
import { unwrapPrivateKey, wrapPrivateKey } from "../core/crypto/wrap.js";
import { getSession } from "../lib/auth.js";
import { remoteApi, toRemoteError } from "../repositories/remote.repository.js";

/** Khóa đã mở của tài khoản hiện tại: { userId, privateKey, publicKey } hoặc null. */
let unlocked = null;
/** Lần tự mở/tạo khóa đang chạy nền sau khi đăng nhập (status() chờ nó xong). */
let pending = null;
/** Mật khẩu đăng nhập không mở được bản bọc (thường vì bị đặt lại ngoài app). */
let needsReset = false;

const MESSAGES = {
  UNSUPPORTED: "Trình duyệt này không hỗ trợ mã hóa an toàn (cần HTTPS và trình duyệt đời mới).",
  WEAK_PASSPHRASE: "Hãy nhập mật khẩu đăng nhập của bạn.",
  WRONG_PASSPHRASE: "Sai mật khẩu.",
  DOWNGRADED_KEY: "Khóa được bảo vệ yếu hơn mức cho phép. Hãy dừng lại và báo quản trị.",
  CORRUPT_KEY: "Dữ liệu khóa bị hỏng hoặc bị thay đổi.",
  LOCKED: "Chat đang khóa. Hãy nhập mật khẩu đăng nhập để mở.",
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

/** Mở khóa riêng từ bản bọc, giữ trong bộ nhớ và cất vào keystore (dạng không xuất được). */
async function open(userId, mine, password) {
  const privateKey = await unwrapPrivateKey(mine.wrapped, password, mine.publicKey);
  unlocked = { userId, privateKey, publicKey: mine.publicKey };
  needsReset = false;
  await saveKey(userId, { privateKey, publicKey: mine.publicKey });
  return unlocked;
}

/** Tạo cặp khóa mới, bọc bằng mật khẩu đăng nhập, gửi lên (publish lần đầu hoặc reset), rồi mở lại từ chính bản bọc vừa gửi. */
async function create(userId, password, { replace = false } = {}) {
  const pair = await generateIdentityKeyPair();
  const publicKey = await exportPublicKey(pair.publicKey);
  const wrapped = await wrapPrivateKey(pair.privateKey, password, publicKey, { checkStrength: false });
  try {
    await (replace ? remoteApi.resetMyKeys(publicKey, wrapped) : remoteApi.publishMyKeys(publicKey, wrapped));
  } catch (err) {
    // Một thiết bị khác vừa tạo khóa trước: dùng khóa đó thay vì tạo khóa thứ hai
    if (!replace && toRemoteError(err).detail === "KEYS_EXIST") return open(userId, await remoteApi.getMyKeys(), password);
    throw err;
  }
  return open(userId, { publicKey, wrapped }, password);
}

/** Mở khóa của tài khoản bằng mật khẩu; chưa có khóa thì tạo. */
async function ensure(userId, password) {
  const mine = await remoteApi.getMyKeys();
  return mine ? open(userId, mine, password) : create(userId, password);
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

  /**
   * Gọi ngay sau khi đăng nhập thành công (không cần chờ): mở khóa, hoặc tự tạo nếu tài khoản chưa có.
   * Mật khẩu không mở được bản bọc => needsReset (giao diện đề nghị tạo khóa mới). Lỗi khác bị nuốt: chat sẽ hỏi lại khi cần.
   */
  onSignedIn(password) {
    if (!isRemote()) return Promise.resolve();
    pending = (async () => {
      try {
        const userId = await currentUserId();
        if (!userId) return;
        const mine = await remoteApi.getMyKeys();
        if (!mine) await create(userId, password);
        else await open(userId, mine, password);
      } catch (err) {
        if (err instanceof E2eeError && (err.code === "WRONG_PASSPHRASE" || err.code === "CORRUPT_KEY")) needsReset = true;
      }
    })();
    return pending;
  },

  /**
   * { hasKeys, unlocked, needsReset }: đã có khóa trên máy chủ chưa, đã mở trong tab này chưa (kể cả khôi phục từ keystore),
   * và có phải mật khẩu hiện tại không mở được khóa cũ không.
   */
  async status() {
    if (!isRemote()) return { success: true, hasKeys: false, unlocked: false, needsReset: false };
    try {
      await pending;
      const userId = await currentUserId();
      const mine = await remoteApi.getMyKeys();
      if (unlocked && (unlocked.userId !== userId || !mine || mine.publicKey !== unlocked.publicKey)) unlocked = null; // khóa đã đổi ở nơi khác
      if (!unlocked && userId && mine) {
        const stored = await loadKey(userId);
        if (stored && stored.publicKey === mine.publicKey) unlocked = { userId, privateKey: stored.privateKey, publicKey: stored.publicKey };
        else if (stored) await deleteKey(userId); // khóa lưu cũ không còn khớp máy chủ
      }
      return { success: true, hasKeys: Boolean(mine), unlocked: unlocked !== null, needsReset };
    } catch (err) {
      return failure(err);
    }
  },

  /** Dự phòng (phiên đăng nhập có từ trước, hoặc máy chưa có khóa): nhập mật khẩu đăng nhập để mở, hoặc tạo nếu chưa có khóa. */
  async unlockWithPassword(password) {
    if (!isRemote()) return DEMO_FAILURE();
    try {
      const userId = await currentUserId();
      if (!userId) return AUTH_FAILURE();
      const state = await ensure(userId, password);
      return { success: true, publicKey: state.publicKey };
    } catch (err) {
      return failure(err);
    }
  },

  /** Khóa cũ không mở được: tạo khóa MỚI (tin cũ sẽ không đọc được nữa). Cần mật khẩu đăng nhập hiện tại để bọc khóa mới. */
  async resetKeys(password) {
    if (!isRemote()) return DEMO_FAILURE();
    try {
      const userId = await currentUserId();
      if (!userId) return AUTH_FAILURE();
      const state = await create(userId, password, { replace: true });
      return { success: true, publicKey: state.publicKey };
    } catch (err) {
      return failure(err);
    }
  },

  /** Đăng xuất: xóa khóa khỏi bộ nhớ và khỏi keystore của tài khoản hiện tại. Gọi TRƯỚC khi hủy phiên. */
  async forget() {
    const userId = unlocked?.userId || (await currentUserId());
    lock();
    needsReset = false;
    pending = null;
    if (userId) await deleteKey(userId);
  },

  /** Khóa công khai của một người dùng khác (null nếu họ chưa có hoặc chưa có cuộc trò chuyện với mình). */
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
