/**
 * BONG BEAUTY SALON — COMMENT PANEL (bình luận một bài đăng: danh sách, gửi, trả lời một cấp, xóa, báo cáo)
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
 * focusCommentId: bình luận cần cuộn tới và tô sáng sau khi tải xong (đến từ thông báo); chưa thấy thì nạp thêm trang cũ hơn vài lần.
 * @param {{ postId: string, focusCommentId?: string|null, isSignedIn: () => boolean, onRequireLogin: () => (Promise<boolean>|boolean|void), onCountChange?: (delta: number) => void }} options
 * @returns {{ root: HTMLElement, load: () => Promise<void>, destroy: () => void }}
 */
export function createCommentPanel({ postId, focusCommentId = null, isSignedIn, onRequireLogin, onCountChange = () => {} }) {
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
  // Thanh "Đang trả lời <tên>" hiện trên ô nhập khi bấm Trả lời một bình luận
  const replyBar = node("div", "cm-replying");
  const replyLabel = node("span", "cm-replying-label");
  const replyCancel = node("button", "cm-act cm-replying-cancel", { type: "button", text: t("social.cancelReply") });
  replyBar.append(replyLabel, replyCancel);
  replyBar.hidden = true;
  form.append(replyBar, input, node("div", "cm-form-row", {}), error);
  form.querySelector(".cm-form-row").append(counter, send);
  root.append(list, more, form);

  let comments = []; // bình luận gốc, mới nhất trước
  let replies = []; // phản hồi của các bình luận gốc đã tải, cũ trước (gom theo parentId khi vẽ)
  let replyTo = null; // { id, authorName } khi đang trả lời một bình luận
  let highlightId = null; // bình luận đang được tô sáng (đến từ thông báo)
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

  /** Bắt đầu hoặc hủy trả lời; chưa đăng nhập thì mở hộp thoại đăng nhập thay vì cho trả lời */
  function setReplyTo(target) {
    replyTo = target;
    replyBar.hidden = !target;
    replyLabel.textContent = target ? t("social.replyingTo", { name: target.authorName }) : "";
    input.placeholder = target ? t("social.replyPlaceholder") : t("social.commentPlaceholder");
    if (target) input.focus();
  }
  replyCancel.addEventListener("click", () => setReplyTo(null));

  function itemFor(c) {
    const isReply = Boolean(c.parentId);
    const li = node("li", `cm-item${isReply ? " cm-reply" : ""}${c.id === highlightId ? " is-target" : ""}`, { "data-comment-id": c.id });
    const head = node("div", "cm-head");
    head.append(node("strong", "cm-author", { text: c.authorName }), node("time", "cm-time", { datetime: c.createdAt, text: timeAgo(c.createdAt) }));
    const body = node("p", "cm-body");
    if (isReply && c.replyToName) body.append(node("span", "cm-mention", { text: `@${c.replyToName}` }), " ");
    body.append(c.body);
    li.append(head, body);
    const actions = node("div", "cm-actions");
    const reply = node("button", "cm-act cm-reply-btn", { type: "button", text: t("social.reply") });
    reply.addEventListener("click", async () => {
      if (!isSignedIn()) return void (await onRequireLogin());
      setReplyTo({ id: c.id, authorName: c.authorName });
    });
    actions.appendChild(reply);
    if (c.canDelete) {
      const del = node("button", "cm-act cm-del", { type: "button" });
      twoStep(del, t("social.delete"), t("social.confirmDelete"), async () => {
        const res = await interactionService.deleteComment(c.id);
        if (!res.success) return showError(res.message);
        showError("");
        // Xóa bình luận gốc thì máy chủ xóa luôn phản hồi: bỏ cả nhóm khỏi danh sách và trừ đúng số lượng đã xóa
        comments = comments.filter((x) => x.id !== c.id);
        replies = replies.filter((x) => x.id !== c.id && x.parentId !== c.id);
        if (replyTo && (replyTo.id === c.id || !replies.concat(comments).some((x) => x.id === replyTo.id))) setReplyTo(null);
        onCountChange(-(res.removed || 1));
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
    li.appendChild(actions);
    // Phản hồi của bình luận gốc: thụt vào bên dưới (một cấp)
    const children = isReply ? [] : replies.filter((r) => r.parentId === c.id);
    if (children.length) {
      const sub = node("ul", "cm-replies");
      children.forEach((r) => sub.appendChild(itemFor(r)));
      li.appendChild(sub);
    }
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
      replies = res.replies || [];
      hasMore = res.hasMore;
    }
    render();
    if (state === "ready") await focusTarget();
  }

  /** Cuộn tới và tô sáng bình luận được thông báo trỏ tới; chưa có trong danh sách thì nạp thêm trang cũ hơn (tối đa 3 lần) */
  async function focusTarget() {
    if (!focusCommentId) return;
    const wanted = focusCommentId;
    const target = () => [...list.querySelectorAll("[data-comment-id]")].find((el) => el.getAttribute("data-comment-id") === wanted);
    for (let i = 0; i < 3 && !target() && hasMore && !destroyed; i++) {
      const res = await interactionService.loadComments(postId, comments.at(-1)?.createdAt);
      if (destroyed || !res.success) return;
      comments = [...comments, ...res.comments];
      replies = [...replies, ...(res.replies || [])];
      hasMore = res.hasMore;
      render();
    }
    if (!target()) return;
    highlightId = focusCommentId; // giữ tô sáng khi danh sách vẽ lại (gửi/xóa bình luận khác)
    focusCommentId = null; // cuộn chỉ một lần
    render();
    target()?.scrollIntoView?.({ block: "center" });
  }

  more.addEventListener("click", async () => {
    more.disabled = true;
    const res = await interactionService.loadComments(postId, comments.at(-1)?.createdAt);
    more.disabled = false;
    if (destroyed) return;
    if (!res.success) return showError(res.message);
    comments = [...comments, ...res.comments];
    replies = [...replies, ...(res.replies || [])];
    hasMore = res.hasMore;
    render();
  });

  input.addEventListener("input", () => {
    counter.textContent = `${input.value.length}/${COMMENT_MAX}`;
  });
  input.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.shiftKey && !e.isComposing) {
      e.preventDefault();
      if (!input.value.trim()) return;
      if (typeof form.requestSubmit === "function") {
        form.requestSubmit();
      } else {
        form.dispatchEvent(new Event("submit", { cancelable: true, bubbles: true }));
      }
    }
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
    const res = await interactionService.addComment(postId, input.value, replyTo?.id || null);
    busy = false;
    send.disabled = false;
    send.textContent = t("social.send");
    if (destroyed) return;
    if (!res.success) {
      if (res.authRequired) await onRequireLogin();
      else showError(res.message);
      return;
    }
    // Phản hồi nối cuối nhóm của bình luận gốc (cũ trước); bình luận gốc mới lên đầu danh sách
    if (res.comment.parentId) replies = [...replies, res.comment];
    else comments = [res.comment, ...comments];
    setReplyTo(null);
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
