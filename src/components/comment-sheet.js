/**
 * BONG BEAUTY SALON — COMMENT SHEET (khung bình luận một bài, mở ngay trên trang)
 * Phạm vi: Tầng Giao diện (UI Component). Điện thoại: trượt từ dưới lên; máy tính (từ 900px): nằm bên phải. Người dùng KHÔNG rời trang.
 * Bên trong là createCommentPanel (xem, gửi, trả lời, xóa, báo cáo, tô sáng bình luận). Trợ năng dùng createModalA11y:
 * bẫy tiêu điểm, Esc đóng, khóa cuộn trang, trả tiêu điểm về nút đã mở. Mỗi lúc chỉ có một khung.
 */

import { t } from "../locales/i18n.js";
import { createModalA11y } from "../utils/helpers.js";
import { createCommentPanel } from "./comment-panel.js";

let current = null;

function node(tag, className, props = {}) {
  const n = document.createElement(tag);
  if (className) n.className = className;
  Object.entries(props).forEach(([k, v]) => (k === "text" ? (n.textContent = v) : n.setAttribute(k, v)));
  return n;
}

/**
 * @param {{ postId: string, title?: string, focusCommentId?: string|null, opener?: HTMLElement|null,
 *           isSignedIn: () => boolean, onRequireLogin: () => (Promise<boolean>|boolean|void),
 *           onCountChange?: (delta: number) => void, onClosed?: () => void }} options
 * @returns {{ root: HTMLElement, close: () => void, panel: ReturnType<typeof createCommentPanel> }}
 */
export function openCommentSheet({ postId, title, focusCommentId = null, opener = null, isSignedIn, onRequireLogin, onCountChange = () => {}, onClosed = () => {} }) {
  current?.close(); // chỉ một khung tại một thời điểm

  const root = node("div", "cs", { role: "dialog", "aria-modal": "true", "aria-label": title || t("explore.sheetTitle") });
  const backdrop = node("div", "cs-backdrop");
  const sheet = node("section", "cs-sheet");
  const head = node("header", "cs-head");
  const close = node("button", "cs-close", { type: "button", "aria-label": t("explore.close") });
  close.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>';
  head.append(node("h2", "cs-title", { text: title || t("explore.sheetTitle") }), close);
  const body = node("div", "cs-body");
  sheet.append(head, body);
  root.append(backdrop, sheet);

  let closed = false;
  const a11y = createModalA11y(root, () => api.close());

  const panel = createCommentPanel({
    postId,
    focusCommentId,
    isSignedIn,
    // Đăng nhập xong thì nạp lại bảng để thấy "của tôi", quyền xóa và nút báo cáo đúng với tài khoản mới
    onRequireLogin: async () => {
      const ok = await onRequireLogin();
      if (ok && !closed) panel.load();
      return ok;
    },
    onCountChange
  });
  body.appendChild(panel.root);

  const api = {
    root,
    panel,
    close() {
      if (closed) return;
      closed = true;
      panel.destroy();
      a11y.close();
      root.remove();
      if (current === api) current = null;
      onClosed();
    }
  };

  close.addEventListener("click", () => api.close());
  backdrop.addEventListener("click", () => api.close());

  document.body.appendChild(root);
  a11y.open(opener || document.activeElement);
  panel.load();
  current = api;
  return api;
}

/** Dùng cho test: đóng khung đang mở (nếu có) */
export function closeCommentSheet() {
  current?.close();
}
