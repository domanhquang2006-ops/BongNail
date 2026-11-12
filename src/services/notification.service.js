/**
 * BONG BEAUTY SALON — NOTIFICATION SERVICE (thông báo trong app cho khách, nhân viên, admin)
 * Phạm vi: Tầng Dịch vụ, chỉ chế độ Supabase.
 * Luồng: trigger trong DB ghi thông báo cho đúng người nhận -> trình duyệt hỏi lại theo chu kỳ (polling) và khi tab hiện lại
 * -> chuông hiển thị. Không dùng Realtime/push/email. Một bộ hỏi lại dùng chung cho mọi chuông trên trang.
 * Thông báo không chứa nội dung chat (chat được mã hóa đầu cuối ở phase sau).
 */

import { isRemote } from "../core/config.js";
import { getLocale } from "../locales/i18n.js";
import { fetchNotifications, fetchUnreadCount, remoteApi } from "../repositories/remote.repository.js";

export const POLL_MS = 45000;
export const LIST_LIMIT = 30;

const EMPTY = () => ({ items: [], unread: 0, loaded: false, error: false });

let state = EMPTY();
const subscribers = new Set();
let timer = null;
let inflight = null;
let generation = 0; // tăng mỗi khi xóa trạng thái: kết quả tải về muộn của người dùng cũ bị bỏ
let version = 0; // tăng mỗi lần đánh dấu đã đọc: kết quả tải về đã bắt đầu trước đó (còn dữ liệu cũ) bị bỏ

/** Chỉ nhận đường dẫn nội bộ ("/me", "/team?s=…"); chặn "//host", "javascript:" và link ngoài. */
export function safeLink(link) {
  const value = String(link || "").trim();
  return /^\/(?!\/)[^\s\\]*$/.test(value) ? value : "";
}

/**
 * Đích đến của một thông báo: nếu là thông báo về bài đăng (có postId trong data) thì trỏ thẳng tới bài và bình luận đó
 * (/team?s=<thợ>&post=<bài>&comment=<bình luận>); còn lại giữ link gốc. Thông báo cũ cũng dùng được vì data đã có sẵn từ trước.
 */
export function notificationTarget(item) {
  const base = safeLink(item?.link);
  const postId = item?.data?.postId;
  if (!base.startsWith("/team?") || !postId) return base;
  const staff = new URLSearchParams(base.split("?")[1]).get("s");
  if (!staff) return base;
  const query = new URLSearchParams({ s: staff, post: String(postId) });
  if (item.data.commentId) query.set("comment", String(item.data.commentId));
  return `/team?${query}`;
}

/** "5 phút trước", "2 giờ trước", "hôm qua"… theo ngôn ngữ đang chọn. */
export function timeAgo(iso, now = Date.now(), locale = getLocale()) {
  const at = new Date(iso).getTime();
  if (!Number.isFinite(at)) return "";
  const diff = Math.round((at - now) / 1000);
  const abs = Math.abs(diff);
  const en = locale === "en";
  if (abs < 45) return en ? "just now" : "vừa xong";
  const rtf = new Intl.RelativeTimeFormat(en ? "en" : "vi", { numeric: "auto" });
  if (abs < 3600) return rtf.format(Math.round(diff / 60), "minute");
  if (abs < 86400) return rtf.format(Math.round(diff / 3600), "hour");
  return rtf.format(Math.round(diff / 86400), "day");
}

function emit() {
  subscribers.forEach((callback) => callback(state));
}

/**
 * Nhờ server tạo các nhắc lịch đến hạn (hôm nay, còn 1 giờ) chạy song song với việc tải thông báo; server chặn gọi dồn và không tạo trùng.
 * Có nhắc mới thì tải lại ngay để hiện sớm. Lỗi ở bước này không làm hỏng việc tải thông báo.
 */
function emitReminders() {
  Promise.resolve()
    .then(() => remoteApi.emitDueReminders())
    .then(async (created) => {
      if (!(Number(created) > 0) || subscribers.size === 0) return;
      if (inflight) await inflight.catch(() => {});
      poll();
    })
    .catch(() => {});
}

async function poll() {
  if (!isRemote() || subscribers.size === 0) return;
  if (inflight) return inflight;
  emitReminders();
  const mine = generation;
  const startedAt = version;
  inflight = (async () => {
    let next;
    try {
      const [items, unread] = await Promise.all([fetchNotifications(LIST_LIMIT), fetchUnreadCount()]);
      next = { items, unread, loaded: true, error: false };
    } catch (err) {
      next = { ...state, loaded: true, error: true };
    } finally {
      inflight = null;
    }
    if (mine !== generation || startedAt !== version) return;
    state = next;
    emit();
  })();
  return inflight;
}

function onVisible() {
  if (document.visibilityState === "visible") poll();
}

function startTimer() {
  if (timer || subscribers.size === 0) return;
  timer = setInterval(() => {
    if (document.visibilityState === "visible") poll();
  }, POLL_MS);
  document.addEventListener("visibilitychange", onVisible);
}

function stopTimer() {
  clearInterval(timer);
  timer = null;
  document.removeEventListener("visibilitychange", onVisible);
}

export const notificationService = {
  /**
   * Đăng ký nhận trạng thái ({ items, unread, loaded, error }). Gọi ngay với trạng thái hiện có và tải mới.
   * Trả về hàm hủy đăng ký; khi không còn ai đăng ký thì dừng hỏi lại và xóa dữ liệu (tránh lộ sang tài khoản khác).
   */
  subscribe(callback) {
    subscribers.add(callback);
    callback(state);
    startTimer();
    poll();
    return () => {
      subscribers.delete(callback);
      if (subscribers.size === 0) {
        stopTimer();
        state = EMPTY();
        generation += 1;
        inflight = null;
      }
    };
  },

  refresh: poll,

  /** Đánh dấu đã đọc một số thông báo (hiện ngay, rồi báo server; lỗi thì tải lại để đúng thực tế). */
  async markRead(ids) {
    const wanted = new Set(ids);
    const touched = state.items.filter((item) => wanted.has(item.id) && !item.read).length;
    if (touched === 0) return;
    version += 1;
    state = { ...state, items: state.items.map((item) => (wanted.has(item.id) ? { ...item, read: true } : item)), unread: Math.max(0, state.unread - touched) };
    emit();
    try {
      await remoteApi.markNotificationsRead([...wanted]);
    } catch (err) {
      await poll();
    }
  },

  async markAllRead() {
    if (state.unread === 0) return;
    version += 1;
    state = { ...state, items: state.items.map((item) => ({ ...item, read: true })), unread: 0 };
    emit();
    try {
      await remoteApi.markNotificationsRead(null);
    } catch (err) {
      await poll();
    }
  },

  /** Dùng cho test: xóa mọi trạng thái và bộ hỏi lại. */
  _reset() {
    subscribers.clear();
    stopTimer();
    state = EMPTY();
    generation += 1;
    inflight = null;
  }
};
