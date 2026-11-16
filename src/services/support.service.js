/**
 * BONG BEAUTY SALON — SUPPORT SERVICE (liên hệ admin, hộp thư hỗ trợ, thư của admin)
 * Phạm vi: Tầng Dịch vụ, chỉ chế độ Supabase.
 * Mục đích: khách không còn tự hủy/dời lịch; muốn đổi lịch thì gửi yêu cầu cho admin (supportService), admin trả lời và gửi thư tới
 *           tài khoản (supportAdminService). Quyền và giới hạn gửi do server kiểm tra; ở đây chỉ kiểm tra đầu vào để báo lỗi sớm.
 */

import { isRemote } from "../core/config.js";
import { remoteApi, toRemoteError } from "../repositories/remote.repository.js";

export const SUPPORT_LIMITS = { subject: 120, body: 2000, adminTitle: 120, adminBody: 300 };
export const ADMIN_AUDIENCES = {
  all: "Tất cả tài khoản",
  customer: "Chỉ khách hàng",
  staff: "Chỉ nhân viên (thợ)",
  email: "Một tài khoản theo email"
};

const fail = (err) => {
  const e = toRemoteError(err);
  return { success: false, message: e.message, isNetwork: e.isNetwork, code: e.detail };
};
const invalid = (message, code) => ({ success: false, message, code });

export const supportService = {
  isSupported: () => isRemote(),

  /** Cuộc trao đổi của tôi (mới nhất trước), mỗi cuộc kèm các tin theo thứ tự thời gian */
  async myThreads() {
    if (!isRemote()) return { success: true, threads: [] };
    try {
      const threads = await remoteApi.supportMyThreads();
      return { success: true, threads: Array.isArray(threads) ? threads : [] };
    } catch (err) {
      return { ...fail(err), threads: [] };
    }
  },

  /**
   * Gửi tin. Không có threadId thì mở cuộc mới (cần tiêu đề); có thì nối vào cuộc của mình.
   * @param {{ threadId?: string|null, subject?: string, body: string, appointmentCode?: string|null }} input
   */
  async send({ threadId = null, subject = "", body, appointmentCode = null }) {
    const text = String(body || "").trim();
    const title = String(subject || "").trim();
    if (!text) return invalid("Vui lòng nhập nội dung.", "INVALID_BODY");
    if (text.length > SUPPORT_LIMITS.body) return invalid(`Nội dung tối đa ${SUPPORT_LIMITS.body} ký tự.`, "INVALID_BODY");
    if (!threadId && !title) return invalid("Vui lòng nhập tiêu đề.", "INVALID_SUBJECT");
    try {
      const res = await remoteApi.supportSend({
        threadId,
        subject: title.slice(0, SUPPORT_LIMITS.subject),
        body: text,
        appointmentCode: appointmentCode ? String(appointmentCode).trim().toUpperCase() : null
      });
      return { success: true, threadId: res?.threadId || threadId };
    } catch (err) {
      return fail(err);
    }
  },

  async markRead(threadId = null) {
    try {
      await remoteApi.supportMarkRead(threadId);
      return { success: true };
    } catch (err) {
      return fail(err);
    }
  }
};

export const supportAdminService = {
  isSupported: () => isRemote(),

  async threads(status = null) {
    try {
      const threads = await remoteApi.supportAdminThreads(status);
      return { success: true, threads: Array.isArray(threads) ? threads : [] };
    } catch (err) {
      return { ...fail(err), threads: [] };
    }
  },

  /** Mở một cuộc: trả toàn bộ tin và đánh dấu admin đã đọc */
  async open(threadId) {
    try {
      return { success: true, thread: await remoteApi.supportAdminThread(threadId) };
    } catch (err) {
      return fail(err);
    }
  },

  async reply(threadId, body) {
    const text = String(body || "").trim();
    if (!text) return invalid("Vui lòng nhập nội dung trả lời.", "INVALID_BODY");
    if (text.length > SUPPORT_LIMITS.body) return invalid(`Nội dung tối đa ${SUPPORT_LIMITS.body} ký tự.`, "INVALID_BODY");
    try {
      await remoteApi.supportAdminReply(threadId, text);
      return { success: true };
    } catch (err) {
      return fail(err);
    }
  },

  async setStatus(threadId, status) {
    try {
      await remoteApi.supportAdminSetStatus(threadId, status);
      return { success: true };
    } catch (err) {
      return fail(err);
    }
  },

  /** Gửi thư tới tài khoản theo đối tượng ("all" | "customer" | "staff" | "email"); trả về số người nhận */
  async sendMessage({ audience, email = "", title, body }) {
    const t = String(title || "").trim();
    const b = String(body || "").trim();
    const mail = String(email || "").trim();
    if (!Object.hasOwn(ADMIN_AUDIENCES, audience)) return invalid("Đối tượng nhận không hợp lệ.", "INVALID_AUDIENCE");
    if (audience === "email" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(mail)) return invalid("Vui lòng nhập email người nhận hợp lệ.", "INVALID_EMAIL");
    if (!t || t.length > SUPPORT_LIMITS.adminTitle) return invalid(`Tiêu đề từ 1 đến ${SUPPORT_LIMITS.adminTitle} ký tự.`, "INVALID_TITLE");
    if (!b || b.length > SUPPORT_LIMITS.adminBody) return invalid(`Nội dung từ 1 đến ${SUPPORT_LIMITS.adminBody} ký tự.`, "INVALID_BODY");
    try {
      const recipients = await remoteApi.adminSendMessage({ audience, email: audience === "email" ? mail : null, title: t, body: b });
      return { success: true, recipients: Number(recipients) || 0 };
    } catch (err) {
      return fail(err);
    }
  },

  async sentMessages() {
    try {
      const items = await remoteApi.adminSentMessages();
      return { success: true, items: Array.isArray(items) ? items : [] };
    } catch (err) {
      return { ...fail(err), items: [] };
    }
  }
};
