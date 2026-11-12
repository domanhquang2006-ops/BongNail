/**
 * BONG BEAUTY SALON — NOTIFICATION BELL (chuông thông báo: số chưa đọc + danh sách thả xuống)
 * Phạm vi: Tầng Giao diện (UI Component), dùng chung cho khách, cổng nhân viên và Admin.
 * Dựng bằng DOM API (textContent) nên không có nguy cơ XSS. Dữ liệu và polling nằm ở services/notification.service.js.
 */

import { t } from "../locales/i18n.js";
import { notificationService, notificationTarget, timeAgo } from "../services/notification.service.js";
import { createReminderBanner } from "./reminder-banner.js";

const BELL_SVG =
  '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M18 8a6 6 0 1 0-12 0c0 7-3 8-3 8h18s-3-1-3-8"/><path d="M13.7 20a2 2 0 0 1-3.4 0"/></svg>';

function node(tag, className, props = {}) {
  const n = document.createElement(tag);
  if (className) n.className = className;
  Object.entries(props).forEach(([k, v]) => (k === "text" ? (n.textContent = v) : n.setAttribute(k, v)));
  return n;
}

/**
 * @returns {{ root: HTMLElement, destroy: () => void }}
 */
export function createNotificationBell() {
  const root = node("div", "nb");
  const button = node("button", "nb-btn", { type: "button", "aria-haspopup": "true", "aria-expanded": "false", "aria-label": t("notify.bell") });
  button.innerHTML = BELL_SVG;
  const badge = node("span", "nb-badge");
  badge.hidden = true;
  button.appendChild(badge);

  const panel = node("div", "nb-panel", { role: "region", "aria-label": t("notify.title") });
  panel.hidden = true;
  const head = node("div", "nb-head");
  const markAll = node("button", "nb-markall", { type: "button", text: t("notify.markAll") });
  head.append(node("h2", "nb-title", { text: t("notify.title") }), markAll);
  const list = node("div", "nb-list");
  panel.append(head, list);
  root.append(button, panel);

  let open = false;
  let last = { items: [], unread: 0, loaded: false, error: false };

  function setOpen(next) {
    open = next;
    panel.hidden = !open;
    button.setAttribute("aria-expanded", String(open));
    if (open) notificationService.refresh();
  }

  function render(state) {
    last = state;
    badge.hidden = state.unread === 0;
    badge.textContent = state.unread > 99 ? "99+" : String(state.unread);
    button.setAttribute("aria-label", state.unread > 0 ? `${t("notify.bell")}, ${state.unread} ${t("notify.unread")}` : t("notify.bell"));
    markAll.hidden = state.unread === 0;

    list.innerHTML = "";
    if (!state.loaded) {
      list.appendChild(node("p", "nb-empty", { text: t("notify.loading") }));
      return;
    }
    if (state.error && state.items.length === 0) {
      list.appendChild(node("p", "nb-empty", { text: t("notify.loadFailed") }));
      const retry = node("button", "nb-retry", { type: "button", text: t("notify.retry") });
      retry.addEventListener("click", () => notificationService.refresh());
      list.appendChild(retry);
      return;
    }
    if (state.items.length === 0) {
      list.appendChild(node("p", "nb-empty", { text: t("notify.empty") }));
      return;
    }
    state.items.forEach((item) => {
      const href = notificationTarget(item);
      const row = node(href ? "a" : "div", `nb-item${item.read ? "" : " is-unread"}`, href ? { href } : {});
      row.appendChild(node("span", "nb-dot", { "aria-hidden": "true" }));
      const body = node("span", "nb-body");
      body.appendChild(node("span", "nb-item-title", { text: item.title }));
      if (item.body) body.appendChild(node("span", "nb-item-text", { text: item.body }));
      body.appendChild(node("span", "nb-time", { text: timeAgo(item.createdAt) }));
      row.appendChild(body);
      row.addEventListener("click", (e) => {
        if (!item.read) notificationService.markRead([item.id]);
        // Đang ở đúng trang thợ đó: không tải lại trang, chỉ báo cho trang mở đúng bài/bình luận
        if (!href) return;
        const target = new URL(href, window.location.origin);
        if (target.pathname !== window.location.pathname || target.searchParams.get("s") !== new URLSearchParams(window.location.search).get("s") || !target.searchParams.get("post")) return;
        e.preventDefault();
        window.history.pushState(null, "", href);
        window.dispatchEvent(new CustomEvent("bb:notify-open", { detail: { postId: target.searchParams.get("post"), commentId: target.searchParams.get("comment") } }));
        setOpen(false);
      });
      list.appendChild(row);
    });
  }

  button.addEventListener("click", (e) => {
    e.stopPropagation();
    setOpen(!open);
  });
  markAll.addEventListener("click", () => notificationService.markAllRead());

  const onDocClick = (e) => {
    if (open && !root.contains(e.target)) setOpen(false);
  };
  const onKey = (e) => {
    if (e.key === "Escape" && open) {
      setOpen(false);
      button.focus();
    }
  };
  document.addEventListener("click", onDocClick);
  document.addEventListener("keydown", onKey);

  const unsubscribe = notificationService.subscribe(render);
  // Khung nổi "sắp đến giờ hẹn" (khách, thợ) dùng chung bộ thông báo; mọi nơi có chuông đều có khung này
  const banner = createReminderBanner();

  return {
    root,
    destroy() {
      unsubscribe();
      banner.destroy();
      document.removeEventListener("click", onDocClick);
      document.removeEventListener("keydown", onKey);
      root.remove();
    },
    /** Dùng cho test: trạng thái vẽ gần nhất */
    get state() {
      return last;
    }
  };
}
