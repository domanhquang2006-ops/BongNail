/**
 * BONG BEAUTY SALON — COMMENT PANEL (bình luận một bài đăng: danh sách, gửi, xóa, báo cáo)
 * Phạm vi: Tầng Giao diện (UI Component), dùng trong khung xem ảnh của hồ sơ công khai (/team).
 * Dựng bằng DOM API (textContent) nên nội dung bình luận không bao giờ được hiểu là HTML (không có nguy cơ XSS).
 * Quyền xóa/báo cáo do server quyết định (canDelete, isMine); giao diện chỉ hiển thị theo đó.
 */

import { t } from "../locales/i18n.js";
import { interactionService, COMMENT_MAX } from "../services/interaction.service.js";
import { timeAgo } from "../services/notification.service.js";

function node(tag, className, props = {}) {
  const n = document.createElement(tag);
  if (className) n.className = className;
  Object.entries(props).forEach(([k, v]) => (k === "text" ? (n.textContent = v) : n.setAttribute(k, v)));
  return n;
}

/**
 * @param {{ postId: string, isSignedIn: () => boolean, onRequireLogin: () => (Promise<boolean>|boolean|void), onCountChange?: (delta: number) => void }} options
 * @returns {{ root: HTMLElement, load: () => Promise<void>, destroy: () => void }}
 */
export function createCommentPanel({ postId, isSignedIn, onRequireLogin, onCountChange = () => {} }) {
  const root = node("section", "cm", { "aria-label": t("social.comments") });
  const list = node("ul", "cm-list");
  const more = node("button", "cm-more", { type: "button", text: t("social.loadMore") });
  more.hidden = true;
  const form = node("form", "cm-form", { novalidate: "novalidate" });
  const input = node("textarea", "cm-input", { rows: "2", maxlength: String(COMMENT_MAX), placeholder: t("social.commentPlaceholder"), "aria-label": t("social.commentPlaceholder") });
  const counter = node("span", "cm-count", { text: `0/${COMMENT_MAX}` });
  const send = node("button", "cm-send sh-pill", { type: "submit", text: t("social.send") });
  const error = node("p", "cm-error", { role: "alert" });
  error.hidden = true;
  form.append(input, node("div", "cm-form-row", {}), error);
  form.querySelector(".cm-form-row").append(counter, send);
  root.append(list, more, form);

  let comments = [];
  let hasMore = false;
  let state = "loading"; // loading | ready | error
  let busy = false;
  let destroyed = false;

  const showError = (message) => {
    error.textContent = message || "";
    error.hidden = !message;
  };

  /** Nút hai bước: bấm lần một đổi chữ, bấm lần hai trong 4 giây thì làm */
  function twoStep(button, firstLabel, confirmLabel, action) {
    let armed = null;
    button.textContent = firstLabel;
    button.addEventListener("click", async () => {
      if (!armed) {
        button.textContent = confirmLabel;
        armed = setTimeout(() => {
          armed = null;
          button.textContent = firstLabel;
        }, 4000);
        return;
      }
      clearTimeout(armed);
      armed = null;
      button.disabled = true;
      await action();
      if (!destroyed) button.disabled = false;
    });
  }

  function itemFor(c) {
    const li = node("li", "cm-item", { "data-comment-id": c.id });
    const head = node("div", "cm-head");
    head.append(node("strong", "cm-author", { text: c.authorName }), node("time", "cm-time", { datetime: c.createdAt, text: timeAgo(c.createdAt) }));
    li.append(head, node("p", "cm-body", { text: c.body }));
    const actions = node("div", "cm-actions");
    if (c.canDelete) {
      const del = node("button", "cm-act cm-del", { type: "button" });
      twoStep(del, t("social.delete"), t("social.confirmDelete"), async () => {
        const res = await interactionService.deleteComment(c.id);
        if (!res.success) return showError(res.message);
        showError("");
        comments = comments.filter((x) => x.id !== c.id);
        onCountChange(-1);
        render();
      });
      actions.appendChild(del);
    }
    if (!c.isMine && isSignedIn()) {
      const rep = node("button", "cm-act cm-report", { type: "button" });
      twoStep(rep, t("social.report"), t("social.confirmReport"), async () => {
        const res = await interactionService.reportComment(c.id);
        if (!res.success) return showError(res.message);
        showError("");
        rep.remove();
        actions.appendChild(node("span", "cm-reported", { text: t("social.reported") }));
      });
      actions.appendChild(rep);
    }
    if (actions.children.length) li.appendChild(actions);
    return li;
  }

  function render() {
    list.innerHTML = "";
    more.hidden = !hasMore;
    if (state === "loading") {
      list.appendChild(node("li", "cm-empty", { text: t("social.loading") }));
      return;
    }
    if (state === "error") {
      const li = node("li", "cm-empty", { text: t("social.loadFailed") });
      const retry = node("button", "cm-act", { type: "button", text: t("social.retry") });
      retry.addEventListener("click", () => load());
      li.appendChild(retry);
      list.appendChild(li);
      return;
    }
    if (comments.length === 0) {
      list.appendChild(node("li", "cm-empty", { text: t("social.empty") }));
      return;
    }
    comments.forEach((c) => list.appendChild(itemFor(c)));
  }

  async function load() {
    state = "loading";
    render();
    const res = await interactionService.loadComments(postId);
    if (destroyed) return;
    if (!res.success) {
      state = "error";
    } else {
      state = "ready";
      comments = res.comments;
      hasMore = res.hasMore;
    }
    render();
  }

  more.addEventListener("click", async () => {
    more.disabled = true;
    const res = await interactionService.loadComments(postId, comments.at(-1)?.createdAt);
    more.disabled = false;
    if (destroyed) return;
    if (!res.success) return showError(res.message);
    comments = [...comments, ...res.comments];
    hasMore = res.hasMore;
    render();
  });

  input.addEventListener("input", () => {
    counter.textContent = `${input.value.length}/${COMMENT_MAX}`;
  });
  // Chưa đăng nhập: chạm vào ô nhập mở hộp thoại đăng nhập thay vì cho gõ
  input.addEventListener("focus", async () => {
    if (isSignedIn()) return;
    input.blur();
    await onRequireLogin();
  });

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (busy) return;
    showError("");
    if (!isSignedIn()) {
      await onRequireLogin();
      return;
    }
    busy = true;
    send.disabled = true;
    send.textContent = t("social.sending");
    const res = await interactionService.addComment(postId, input.value);
    busy = false;
    send.disabled = false;
    send.textContent = t("social.send");
    if (destroyed) return;
    if (!res.success) {
      if (res.authRequired) await onRequireLogin();
      else showError(res.message);
      return;
    }
    comments = [res.comment, ...comments];
    input.value = "";
    counter.textContent = `0/${COMMENT_MAX}`;
    onCountChange(1);
    render();
  });

  render();
  return {
    root,
    load,
    destroy() {
      destroyed = true;
      root.remove();
    }
  };
}
