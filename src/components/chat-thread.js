/**
 * BONG BEAUTY SALON — CHAT THREAD (khung một cuộc trò chuyện: tin nhắn + ô soạn)
 * Phạm vi: Tầng Giao diện (UI Component), dùng cho trang /chat. Không gọi mạng: trang truyền vào onSend / onLoadOlder.
 * Dựng bằng DOM API (textContent) nên nội dung tin nhắn — dù là HTML hay script — luôn hiện như chữ thường, không có nguy cơ XSS.
 * Cuộn: tin mới tự cuộn xuống nếu người đọc đang ở gần đáy; nạp tin cũ giữ nguyên vị trí đang đọc.
 */

import { t, getLocale } from "../locales/i18n.js";
import { CHAT_MAX, validateMessage } from "../services/chat.service.js";

const NEAR_BOTTOM_PX = 96;

function node(tag, className, props = {}) {
  const n = document.createElement(tag);
  if (className) n.className = className;
  Object.entries(props).forEach(([k, v]) => (k === "text" ? (n.textContent = v) : n.setAttribute(k, v)));
  return n;
}

const locale = () => (getLocale() === "en" ? "en-US" : "vi-VN");
const dayKey = (iso) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
};
const timeText = (iso) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : new Intl.DateTimeFormat(locale(), { hour: "2-digit", minute: "2-digit" }).format(d);
};
const dayText = (iso) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : new Intl.DateTimeFormat(locale(), { weekday: "short", day: "numeric", month: "numeric", year: "numeric" }).format(d);
};

/**
 * @param {{ onSend: (text: string) => Promise<{success: boolean, message?: object, error?: string}>,
 *           onLoadOlder: () => Promise<void>, onBack?: () => void, initials?: (name: string) => string }} options
 */
export function createChatThread({ onSend, onLoadOlder, onBack, initials = (n) => String(n || "?").slice(0, 2).toUpperCase() }) {
  const root = node("section", "ct", { "aria-label": t("chat.title") });
  const back = node("button", "ct-back", { type: "button", "aria-label": t("chat.thread.back"), text: "←" });
  const avatar = node("div", "ct-avatar", { "aria-hidden": "true" });
  const name = node("div", "ct-name");
  const sub = node("div", "ct-sub");
  const head = node("header", "ct-head");
  head.append(back, avatar, (() => { const w = node("div", "ct-who"); w.append(name, sub); return w; })());

  const scroller = node("div", "ct-scroll", { tabindex: "0" });
  const older = node("button", "ct-older", { type: "button", text: t("chat.thread.older") });
  older.hidden = true;
  const status = node("p", "ct-status", { role: "status" });
  const list = node("ol", "ct-list");
  scroller.append(older, status, list);

  const form = node("form", "ct-form", { novalidate: "" });
  const input = node("textarea", "ct-input", { rows: "1", maxlength: String(CHAT_MAX), placeholder: t("chat.thread.placeholder"), "aria-label": t("chat.thread.placeholder") });
  const send = node("button", "ct-send sh-pill", { type: "submit", text: t("chat.thread.send") });
  const count = node("span", "ct-count", { "aria-hidden": "true" });
  const error = node("p", "ct-error", { role: "alert" });
  error.hidden = true;
  const note = node("p", "ct-note");
  note.hidden = true;
  const row = node("div", "ct-row");
  row.append(input, send);
  form.append(row, count, error, note);
  root.append(head, scroller, form);

  let lastDay = "";
  let firstId = null;
  let lastId = null;
  let canSend = true;
  let busy = false;
  let destroyed = false;

  const nearBottom = () => scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight < NEAR_BOTTOM_PX;
  const toBottom = () => {
    scroller.scrollTop = scroller.scrollHeight;
  };

  function messageNode(msg) {
    const li = node("li", `ct-msg ${msg.mine ? "is-mine" : "is-theirs"}${msg.failed ? " is-failed" : ""}`, { "data-id": String(msg.id) });
    const bubble = node("div", "ct-bubble", { text: msg.failed ? t("chat.thread.cannotDecrypt") : msg.text });
    const time = node("time", "ct-time", { datetime: String(msg.createdAt || ""), text: timeText(msg.createdAt) });
    li.append(bubble, time);
    return li;
  }

  function dayNode(iso) {
    return node("li", "ct-day", { "aria-hidden": "true", text: dayText(iso) });
  }

  /** Dựng lại toàn bộ danh sách (dùng khi mở cuộc trò chuyện hoặc nạp thêm tin cũ) */
  function paint(messages) {
    list.textContent = "";
    lastDay = "";
    messages.forEach((msg) => {
      const key = dayKey(msg.createdAt);
      if (key && key !== lastDay) {
        list.appendChild(dayNode(msg.createdAt));
        lastDay = key;
      }
      list.appendChild(messageNode(msg));
    });
    firstId = messages.length ? messages[0].id : null;
    lastId = messages.length ? messages.at(-1).id : null;
  }

  let shown = []; // các tin đang hiển thị (để dựng lại khi nạp tin cũ)

  function updateCount() {
    const n = input.value.length;
    count.textContent = n >= CHAT_MAX * 0.8 ? t("chat.thread.count", { n, max: CHAT_MAX }) : "";
  }

  function autoGrow() {
    input.style.height = "auto";
    input.style.height = `${Math.min(input.scrollHeight, 140)}px`;
  }

  function setError(message) {
    error.textContent = message || "";
    error.hidden = !message;
  }

  function applyEnabled() {
    const off = !canSend || busy;
    input.disabled = !canSend;
    send.disabled = off;
    send.textContent = busy ? t("chat.thread.sending") : t("chat.thread.send");
  }

  const api = {
    root,

    /** Hiện thông tin người kia và đưa khung về trạng thái "đang tải" */
    show(conv) {
      name.textContent = conv.peerName || "";
      sub.textContent = conv.peerRole === "staff" ? t("chat.thread.staffRole") : t("chat.thread.customerRole");
      avatar.textContent = initials(conv.peerName);
      shown = [];
      list.textContent = "";
      lastDay = "";
      firstId = null;
      lastId = null;
      older.hidden = true;
      status.textContent = t("chat.thread.loading");
      status.hidden = false;
      setError("");
      input.value = "";
      autoGrow();
      updateCount();
    },

    setLoadFailed(retry) {
      status.textContent = t("chat.thread.loadFailed");
      status.hidden = false;
      const btn = node("button", "ct-retry", { type: "button", text: t("chat.thread.retry") });
      btn.addEventListener("click", retry, { once: true });
      status.append(" ", btn);
    },

    /** Nạp lần đầu: danh sách tăng dần; hasMore = còn tin cũ hơn */
    setMessages(messages, hasMore) {
      shown = messages.slice();
      paint(shown);
      status.textContent = shown.length ? "" : t("chat.thread.empty");
      status.hidden = shown.length > 0;
      older.hidden = !hasMore;
      toBottom();
    },

    /** Thêm tin mới ở cuối (gửi xong, hoặc hỏi lại định kỳ). Bỏ qua tin đã có. */
    append(messages) {
      const fresh = messages.filter((m) => lastId === null || m.id > lastId);
      if (!fresh.length) return;
      const stick = nearBottom() || fresh.some((m) => m.mine);
      shown = shown.concat(fresh);
      status.hidden = true;
      fresh.forEach((msg) => {
        const key = dayKey(msg.createdAt);
        if (key && key !== lastDay) {
          list.appendChild(dayNode(msg.createdAt));
          lastDay = key;
        }
        list.appendChild(messageNode(msg));
      });
      lastId = shown.at(-1).id;
      if (stick) toBottom();
    },

    /** Chèn tin cũ hơn ở đầu mà vẫn giữ nguyên vị trí đang đọc */
    prepend(messages, hasMore) {
      const before = scroller.scrollHeight - scroller.scrollTop;
      shown = messages.concat(shown);
      paint(shown);
      older.hidden = !hasMore;
      scroller.scrollTop = scroller.scrollHeight - before;
    },

    firstId: () => firstId,
    lastId: () => lastId,

    /** note: lời giải thích khi chưa gửi được (ví dụ đang chờ thợ bật chat) */
    setCanSend(value, message = "") {
      canSend = Boolean(value);
      note.textContent = message;
      note.hidden = !message;
      applyEnabled();
    },

    focus() {
      if (canSend) input.focus();
    },

    destroy() {
      destroyed = true;
      root.remove();
    }
  };

  async function submit() {
    if (busy || !canSend) return;
    const problem = validateMessage(input.value);
    if (problem) return setError(problem);
    setError("");
    busy = true;
    applyEnabled();
    try {
      const res = await onSend(input.value);
      if (destroyed) return;
      if (res.success) {
        input.value = "";
        autoGrow();
        updateCount();
        if (res.message) api.append([res.message]);
      } else setError(res.message || t("chat.thread.sendFailed"));
    } finally {
      busy = false;
      if (!destroyed) {
        applyEnabled();
        input.focus();
      }
    }
  }

  form.addEventListener("submit", (e) => {
    e.preventDefault();
    submit();
  });
  input.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.shiftKey && !e.isComposing) {
      e.preventDefault();
      submit();
    }
  });
  input.addEventListener("input", () => {
    autoGrow();
    updateCount();
    if (error.hidden === false) setError("");
  });
  older.addEventListener("click", async () => {
    older.disabled = true;
    try {
      await onLoadOlder();
    } finally {
      older.disabled = false;
    }
  });
  back.addEventListener("click", () => onBack?.());
  back.hidden = !onBack;

  applyEnabled();
  return api;
}
