/**
 * BONG BEAUTY SALON — SUPPORT MODAL (khách liên hệ admin)
 * Phạm vi: Tầng Giao diện (UI Component), chỉ chế độ Supabase.
 * Mục đích: khách không tự hủy/dời lịch; mở hộp thoại này để gửi yêu cầu cho admin và xem câu trả lời.
 *   - Gửi yêu cầu mới (tiêu đề có thể điền sẵn theo mã lịch hẹn) hoặc trả lời tiếp trong cuộc trao đổi cũ.
 *   - Admin trả lời thì khách nhận thông báo trong chuông (link /booking.html?open=support mở lại hộp thoại này).
 * Nội dung là văn bản thường (không mã hóa đầu cuối) để admin đọc và xử lý; đừng gửi mật khẩu hay thông tin thẻ.
 */

import { modal } from "./modal.js";
import { toast } from "./toast.js";
import { supportService, SUPPORT_LIMITS } from "../services/support.service.js";
import { escapeHtml } from "../utils/helpers.js";

const formatTime = (iso) => {
  const d = new Date(iso);
  return Number.isFinite(d.getTime())
    ? new Intl.DateTimeFormat("vi-VN", { dateStyle: "short", timeStyle: "short", timeZone: "Asia/Ho_Chi_Minh" }).format(d)
    : "";
};

const FIELD = "width: 100%; box-sizing: border-box; padding: 8px 10px; border: 1px solid rgba(128,128,128,.45); border-radius: 8px; background: transparent; color: inherit; font: inherit;";

function messageHtml(m) {
  const mine = m.sender === "user";
  return `
    <div style="display: flex; justify-content: ${mine ? "flex-end" : "flex-start"}; margin: 6px 0;">
      <div style="max-width: 85%; padding: 8px 10px; border-radius: 10px; background: ${mine ? "rgba(201,162,92,.18)" : "rgba(128,128,128,.16)"};">
        <div style="font-size: 11px; opacity: .7; margin-bottom: 2px;">${mine ? "Bạn" : "Salon"} · ${escapeHtml(formatTime(m.createdAt))}</div>
        <div style="white-space: pre-wrap; word-break: break-word;">${escapeHtml(m.body)}</div>
      </div>
    </div>`;
}

function threadHtml(t, open) {
  const state = t.status === "closed" ? "Đã đóng" : "Đang mở";
  return `
    <details data-thread="${escapeHtml(t.id)}" ${open ? "open" : ""} style="border: 1px solid rgba(128,128,128,.35); border-radius: 10px; padding: 8px 10px; margin-top: 8px;">
      <summary style="cursor: pointer; font-weight: 600;">
        ${t.unread ? '<span aria-label="Có tin mới" style="color: #D97706;">● </span>' : ""}${escapeHtml(t.subject)}
        <span style="font-weight: 400; font-size: 12px; opacity: .7;">· ${escapeHtml(state)} · ${escapeHtml(formatTime(t.lastMessageAt))}</span>
      </summary>
      <div>${(t.messages || []).map(messageHtml).join("")}</div>
      <textarea data-reply-body maxlength="${SUPPORT_LIMITS.body}" rows="2" placeholder="Nhập tin nhắn tiếp theo…" aria-label="Tin nhắn tiếp theo" style="${FIELD} margin-top: 6px;"></textarea>
      <div style="text-align: right; margin-top: 6px;"><button type="button" class="btn btn-sm btn-outline" data-reply-send>Gửi tiếp</button></div>
    </details>`;
}

/**
 * Mở hộp thoại liên hệ admin.
 * @param {{ appointmentCode?: string|null, subject?: string }} [opts] Mã lịch hẹn đang xem (gắn vào yêu cầu) và tiêu đề điền sẵn
 */
export async function openSupportModal({ appointmentCode = null, subject = "" } = {}) {
  const root = document.createElement("div");
  root.innerHTML = '<p class="text-muted">Đang tải…</p>';
  modal.open({ title: "Liên hệ admin", content: root, actions: [] });

  let threads = [];
  let openIds = new Set();
  let busy = false;
  const draft = { subject, body: "" };

  const render = () => {
    root.innerHTML = `
      <p class="text-muted" style="font-size: 13px; margin: 0 0 10px;">
        Muốn hủy hoặc dời lịch hẹn? Gửi yêu cầu cho salon, admin sẽ xử lý và trả lời tại đây (bạn cũng nhận thông báo ở chuông).
        Việc hoàn cọc do salon quyết định theo từng trường hợp. Đừng gửi mật khẩu hoặc thông tin thẻ.
      </p>
      <form data-new novalidate>
        ${appointmentCode ? `<p style="margin: 0 0 6px; font-size: 13px;">Lịch hẹn: <strong>${escapeHtml(appointmentCode)}</strong></p>` : ""}
        <input type="text" data-new-subject maxlength="${SUPPORT_LIMITS.subject}" value="${escapeHtml(draft.subject)}" placeholder="Tiêu đề (ví dụ: Xin dời lịch sang chiều)" aria-label="Tiêu đề" style="${FIELD}">
        <textarea data-new-body maxlength="${SUPPORT_LIMITS.body}" rows="3" placeholder="Nội dung yêu cầu" aria-label="Nội dung yêu cầu" style="${FIELD} margin-top: 6px;">${escapeHtml(draft.body)}</textarea>
        <div style="text-align: right; margin-top: 6px;"><button type="submit" class="btn btn-sm btn-luxury-gold">Gửi cho admin</button></div>
      </form>
      <h4 style="margin: 14px 0 0; font-size: 14px;">Các yêu cầu của bạn</h4>
      ${threads.length ? threads.map((t) => threadHtml(t, openIds.has(t.id))).join("") : '<p class="text-muted" style="font-size: 13px;">Bạn chưa gửi yêu cầu nào.</p>'}`;
  };

  const load = async () => {
    const res = await supportService.myThreads();
    if (!res.success) {
      root.innerHTML = `<p style="color: var(--color-error, #B91C1C);">${escapeHtml(res.message || "Không tải được hộp thư lúc này. Vui lòng thử lại.")}</p>`;
      return false;
    }
    threads = res.threads;
    openIds = new Set([...openIds, ...threads.filter((t) => t.unread).map((t) => t.id)]);
    render();
    if (threads.some((t) => t.unread)) supportService.markRead(); // đã hiện ra thì coi là đã đọc
    return true;
  };

  const submit = async (payload, afterOk) => {
    if (busy) return;
    busy = true;
    root.querySelectorAll("button").forEach((b) => (b.disabled = true));
    const res = await supportService.send(payload);
    busy = false;
    if (!res.success) {
      toast.error(res.message || "Không gửi được lúc này. Vui lòng thử lại.");
      root.querySelectorAll("button").forEach((b) => (b.disabled = false));
      return;
    }
    toast.success("Đã gửi cho admin. Salon sẽ trả lời tại đây.");
    afterOk(res);
    await load();
  };

  root.addEventListener("submit", (e) => {
    if (!e.target.matches("[data-new]")) return;
    e.preventDefault();
    draft.subject = root.querySelector("[data-new-subject]").value;
    draft.body = root.querySelector("[data-new-body]").value;
    submit({ subject: draft.subject, body: draft.body, appointmentCode }, (res) => {
      draft.body = "";
      openIds.add(res.threadId);
    });
  });

  root.addEventListener("click", (e) => {
    const send = e.target.closest("[data-reply-send]");
    if (!send) return;
    const box = send.closest("[data-thread]");
    const threadId = box.dataset.thread;
    submit({ threadId, body: box.querySelector("[data-reply-body]").value }, () => openIds.add(threadId));
  });

  root.addEventListener("toggle", (e) => {
    const id = e.target?.dataset?.thread;
    if (!id) return;
    if (e.target.open) openIds.add(id);
    else openIds.delete(id);
  }, true);

  await load();
}
