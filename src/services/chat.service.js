/**
 * BONG BEAUTY SALON — CHAT SERVICE (chat riêng tư khách <-> thợ, mã hóa đầu cuối)
 * Phạm vi: Tầng Dịch vụ, chỉ chế độ Supabase. Không chạm DOM.
 * Luồng: gửi = mã hóa ở trình duyệt (e2ee.service) rồi gửi bản mã { v, iv, ct }; nhận = tải bản mã rồi giải mã ở trình duyệt.
 * Máy chủ không có khóa nên không đọc được. Khóa mã hóa của mỗi cuộc trò chuyện suy ra từ khóa riêng của mình + khóa công khai
 * của người kia (do danh sách cuộc trò chuyện trả về); AAD của mỗi tin là `${mã cuộc trò chuyện}|${người gửi}`, nên tráo người gửi
 * hay chuyển tin sang cuộc trò chuyện khác đều làm giải mã thất bại.
 * Bản rõ chỉ nằm trong bộ nhớ của tab (Map theo id tin) và bị xóa khi khóa chat hoặc đổi tài khoản.
 */

import { isRemote } from "../core/config.js";
import { MESSAGE_MAX_CHARS } from "../core/crypto/message.js";
import { getSession } from "../lib/auth.js";
import { remoteApi, toRemoteError } from "../repositories/remote.repository.js";
import { e2eeService } from "./e2ee.service.js";

export const CHAT_MAX = MESSAGE_MAX_CHARS;
export const PAGE_SIZE = 30;
export const POLL_THREAD_MS = 4000;
export const POLL_LIST_MS = 15000;

/** Bản rõ đã giải mã, theo id tin. Chỉ trong RAM; xóa khi khóa/đăng xuất. */
const plainCache = new Map();
let cacheOwner = null;

function failure(err) {
  const error = toRemoteError(err);
  return {
    success: false,
    message: error.isNetwork ? "Mất kết nối mạng. Vui lòng thử lại." : error.message,
    code: error.detail,
    authRequired: error.detail === "AUTH_REQUIRED",
    isNetwork: error.isNetwork
  };
}

async function myId() {
  const id = (await getSession())?.user?.id || null;
  if (id !== cacheOwner) {
    plainCache.clear();
    cacheOwner = id;
  }
  return id;
}

export const aadOf = (conversationId, senderId) => `${conversationId}|${senderId}`;

/** Tin hợp lệ? Trả thông báo lỗi hoặc "". */
export function validateMessage(text) {
  const value = String(text ?? "").trim();
  if (value.length < 1) return "Hãy nhập nội dung tin nhắn.";
  if (value.length > CHAT_MAX) return `Tin nhắn tối đa ${CHAT_MAX} ký tự.`;
  return "";
}

/** Giải mã một tin của server -> { id, mine, senderId, createdAt, text, failed }. Không bao giờ ném lỗi. */
async function readMessage(conv, raw) {
  const base = { id: raw.id, mine: Boolean(raw.mine), senderId: raw.senderId, createdAt: raw.createdAt };
  if (plainCache.has(raw.id)) return { ...base, text: plainCache.get(raw.id), failed: false };
  if (!conv.peerPublicKey) return { ...base, text: "", failed: true };
  const res = await e2eeService.decryptFrom({
    peerPublicKey: conv.peerPublicKey,
    conversationId: conv.id,
    aad: aadOf(conv.id, raw.senderId),
    payload: raw.payload
  });
  if (!res.success) return { ...base, text: "", failed: true };
  plainCache.set(raw.id, res.text);
  return { ...base, text: res.text, failed: false };
}

async function readAll(conv, rawList) {
  const out = [];
  for (const raw of rawList) out.push(await readMessage(conv, raw));
  return out;
}

export const chatService = {
  /** Khóa chat: xóa khóa và toàn bộ bản rõ trong bộ nhớ */
  lock() {
    e2eeService.lock();
    plainCache.clear();
  },

  /** Cuộc trò chuyện của mình, mới nhất trước. Mỗi dòng có preview (bản rõ của tin cuối nếu đã mở khóa). */
  async listConversations() {
    if (!isRemote()) return { success: true, conversations: [] };
    try {
      await myId();
      const rows = (await remoteApi.listMyConversations()) || [];
      const conversations = [];
      for (const row of rows) {
        const preview = row.lastMessage && e2eeService.isUnlocked() ? await readMessage(row, row.lastMessage) : null;
        conversations.push({
          id: row.id,
          peerUserId: row.peerUserId,
          peerName: row.peerName,
          peerRole: row.peerRole,
          peerStaffId: row.peerStaffId,
          peerAvatar: row.peerAvatar,
          peerPublicKey: row.peerPublicKey,
          unread: row.unread || 0,
          lastMessageAt: row.lastMessageAt,
          createdAt: row.createdAt,
          hasMessages: Boolean(row.lastMessage),
          preview: preview ? { text: preview.text, failed: preview.failed, mine: preview.mine } : null,
          canSend: Boolean(row.peerPublicKey)
        });
      }
      return { success: true, conversations };
    } catch (err) {
      return failure(err);
    }
  },

  /** Khách mở cuộc trò chuyện với thợ (cần lịch hẹn không bị hủy với thợ đó). */
  async start(staffId) {
    try {
      return { success: true, conversationId: (await remoteApi.startConversation(staffId)).id };
    } catch (err) {
      return failure(err);
    }
  },

  /** Trang tin nhắn (mặc định trang mới nhất). before = id tin cũ nhất đang hiển thị -> trang cũ hơn. Trả tăng dần. */
  async loadMessages(conv, { before = null } = {}) {
    try {
      const res = await remoteApi.listChatMessages(conv.id, { before, limit: PAGE_SIZE });
      return { success: true, messages: await readAll(conv, res.messages || []), hasMore: Boolean(res.hasMore) };
    } catch (err) {
      return failure(err);
    }
  },

  /** Tin MỚI hơn id đã có (dùng khi hỏi lại định kỳ). */
  async loadNewer(conv, afterId) {
    try {
      const res = await remoteApi.listChatMessages(conv.id, { after: afterId, limit: 100 });
      return { success: true, messages: await readAll(conv, res.messages || []) };
    } catch (err) {
      return failure(err);
    }
  },

  /** Mã hóa rồi gửi. Trả tin đã gửi (kèm bản rõ để hiện ngay). */
  async send(conv, text) {
    const problem = validateMessage(text);
    if (problem) return { success: false, code: "INVALID_MESSAGE", message: problem };
    if (!conv.peerPublicKey) return { success: false, code: "PEER_NO_KEYS", message: "Người kia chưa bật chat mã hóa. Hãy thử lại sau." };
    try {
      const me = await myId();
      const body = String(text).trim();
      const enc = await e2eeService.encryptFor({ peerPublicKey: conv.peerPublicKey, conversationId: conv.id, aad: aadOf(conv.id, me), text: body });
      if (!enc.success) return enc;
      const sent = await remoteApi.sendChatMessage(conv.id, enc.payload);
      plainCache.set(sent.id, body);
      return { success: true, message: { id: sent.id, mine: true, senderId: sent.senderId, createdAt: sent.createdAt, text: body, failed: false } };
    } catch (err) {
      return failure(err);
    }
  },

  async markRead(conversationId, upTo = null) {
    try {
      await remoteApi.markConversationRead(conversationId, upTo);
      return { success: true };
    } catch (err) {
      return failure(err);
    }
  }
};
