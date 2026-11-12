/**
 * BONG BEAUTY SALON — REMINDER BANNER (khung nổi cố định "sắp đến giờ hẹn" cho khách và thợ)
 * Phạm vi: Tầng Giao diện (UI Component). Dữ liệu là các thông báo kind "reminder_1h" do server tạo (emit_due_reminders),
 * lấy qua notificationService (cùng bộ hỏi lại với chuông). Admin không nhận loại thông báo này nên không bao giờ thấy khung.
 * Không tự đóng; bấm "Đã biết" thì đánh dấu đã đọc nên không hiện lại. Server cũng tự đánh dấu đã đọc khi lịch bị hủy / khách đã đến.
 * Dựng bằng DOM API (textContent) nên không có nguy cơ XSS.
 */

import { t } from "../locales/i18n.js";
import { notificationService } from "../services/notification.service.js";

const KIND = "reminder_1h";
const SHOW_BEFORE_MS = 70 * 60 * 1000; // hiện từ 70 phút trước giờ hẹn
const HIDE_AFTER_MS = 15 * 60 * 1000; // ẩn sau giờ hẹn 15 phút (nhắc đã hết ý nghĩa)
const TICK_MS = 30 * 1000;
const ID = "bb-reminder-banner";

function node(tag, className, props = {}) {
  const n = document.createElement(tag);
  if (className) n.className = className;
  Object.entries(props).forEach(([k, v]) => (k === "text" ? (n.textContent = v) : n.setAttribute(k, v)));
  return n;
}

/** Thông báo nhắc cần hiện lúc này: chưa đọc, còn trong khoảng hiển thị; lấy cái sắp đến giờ nhất */
export function pickReminder(items, now = Date.now()) {
  return (items || [])
    .filter((item) => item.kind === KIND && !item.read && item.data?.startAt)
    .map((item) => ({ item, at: new Date(item.data.startAt).getTime() }))
    .filter(({ at }) => Number.isFinite(at) && at - now <= SHOW_BEFORE_MS && now - at <= HIDE_AFTER_MS)
    .sort((a, b) => a.at - b.at)[0]?.item || null;
}

/** Câu hiển thị theo người nhận (khách hay thợ) và số phút còn lại */
export function reminderText(item, now = Date.now()) {
  const minutes = Math.max(0, Math.round((new Date(item.data.startAt).getTime() - now) / 60000));
  const params = { time: item.data.startTime || "", minutes: String(minutes), name: item.data.customerName || "", code: item.data.bookingCode || "" };
  if (item.data.audience === "staff") return t(minutes > 0 ? "notify.reminder.staff" : "notify.reminder.staffNow", params);
  return t(minutes > 0 ? "notify.reminder.customer" : "notify.reminder.customerNow", params);
}

/** @returns {{ destroy: () => void }} */
export function createReminderBanner() {
  document.getElementById(ID)?.remove(); // chỉ một khung trên mỗi trang
  const root = node("div", "rb", { id: ID, role: "status", "aria-live": "polite" });
  root.hidden = true;
  const text = node("span", "rb-text");
  const ok = node("button", "rb-ok", { type: "button", text: t("notify.reminder.ok") });
  root.append(text, ok);
  document.body.appendChild(root);

  let items = [];
  let current = null;

  function render() {
    current = pickReminder(items);
    root.hidden = !current;
    if (current) text.textContent = reminderText(current);
  }

  ok.addEventListener("click", () => {
    if (!current) return;
    const id = current.id;
    items = items.map((item) => (item.id === id ? { ...item, read: true } : item)); // ẩn ngay, rồi báo server
    render();
    notificationService.markRead([id]);
  });

  const unsubscribe = notificationService.subscribe((state) => {
    items = state.items || [];
    render();
  });
  const timer = setInterval(render, TICK_MS); // số phút còn lại và việc ẩn khi quá hạn

  return {
    destroy() {
      unsubscribe();
      clearInterval(timer);
      root.remove();
    }
  };
}
