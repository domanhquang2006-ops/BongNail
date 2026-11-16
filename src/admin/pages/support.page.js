/**
 * BONG BEAUTY SALON — SPA SUPPORT PAGE MODULE (Admin: Hộp thư hỗ trợ và gửi thư)
 * Phạm vi: Khu vực Quản trị Admin, chỉ chế độ Supabase.
 * Mục đích:
 *   - Hộp thư: xem yêu cầu của khách (hủy/dời lịch, hỏi đáp), trả lời, đóng hoặc mở lại. Khách nhận thông báo trong chuông.
 *   - Gửi thư: gửi thông báo tới tất cả tài khoản, mọi khách, mọi thợ hoặc một email; có nhật ký các thư đã gửi.
 * Quyền do server kiểm tra (is_admin); trang này kiểm tra đầu vào để báo lỗi sớm.
 */

import { toast } from "../../components/toast.js";
import { escapeHtml } from "../../utils/helpers.js";
import { supportAdminService, ADMIN_AUDIENCES, SUPPORT_LIMITS } from "../../services/support.service.js";

const fmtTime = (iso) => {
  const d = new Date(iso);
  return Number.isFinite(d.getTime())
    ? new Intl.DateTimeFormat("vi-VN", { dateStyle: "short", timeStyle: "short", timeZone: "Asia/Ho_Chi_Minh" }).format(d)
    : "";
};
const ROLE_LABELS = { customer: "Khách", staff: "Thợ", admin: "Admin" };

export class SupportPageModule {
  constructor() {
    this.state = { tab: "inbox", filter: "", threads: [], selectedId: null, thread: null, sent: [] };
    this.dom = {};
    this.container = null;
    this.abortController = null;
    this.busy = false;
  }

  getTitle() {
    return "Hộp thư hỗ trợ — BongBeauty Admin";
  }

  async mount(outletElement) {
    this.container = outletElement;
    this.abortController = new AbortController();
    this.container.innerHTML = this._template();
    const q = (s) => this.container.querySelector(s);
    this.dom = {
      notice: q("#support-notice"),
      tabs: this.container.querySelectorAll("[data-tab]"),
      inbox: q("#support-inbox"),
      compose: q("#support-compose"),
      filter: q("#support-filter"),
      list: q("#support-list"),
      detail: q("#support-detail"),
      audience: q("#msg-audience"),
      emailRow: q("#msg-email-row"),
      email: q("#msg-email"),
      title: q("#msg-title"),
      body: q("#msg-body"),
      count: q("#msg-count"),
      send: q("#msg-send"),
      sent: q("#msg-sent")
    };
    const signal = this.abortController.signal;
    this.dom.tabs.forEach((b) => b.addEventListener("click", () => this.setTab(b.dataset.tab), { signal }));
    this.dom.filter.addEventListener("change", () => { this.state.filter = this.dom.filter.value; this.loadThreads(); }, { signal });
    this.dom.list.addEventListener("click", (e) => {
      const item = e.target.closest("[data-thread]");
      if (item) this.openThread(item.dataset.thread);
    }, { signal });
    this.dom.detail.addEventListener("click", (e) => this._onDetailClick(e), { signal });
    this.dom.audience.addEventListener("change", () => this._syncAudience(), { signal });
    this.dom.body.addEventListener("input", () => this._syncCount(), { signal });
    this.dom.send.addEventListener("click", () => this.sendMessage(), { signal });

    if (!supportAdminService.isSupported()) {
      this._notice("Hộp thư chỉ có khi hệ thống đã kết nối Supabase (chế độ demo không có tài khoản).");
      return;
    }
    this._syncAudience();
    this._syncCount();
    await this.loadThreads();
  }

  unmount() {
    this.abortController?.abort();
    this.abortController = null;
    this.dom = {};
    this.container = null;
  }

  _template() {
    const audiences = Object.entries(ADMIN_AUDIENCES).map(([k, v]) => `<option value="${k}">${escapeHtml(v)}</option>`).join("");
    return `
      <div class="admin-header-block">
        <div>
          <div style="font-size: var(--font-size-xs); color: var(--color-gray-500); margin-bottom: var(--space-1);">
            <a href="/admin" style="color: var(--color-gray-500); text-decoration: none;">Tổng quan</a> &sol; Hộp thư
          </div>
          <h1 style="font-size: var(--font-size-2xl); font-weight: var(--font-weight-bold); color: var(--color-charcoal-dark); margin: 0;">Hộp thư hỗ trợ</h1>
        </div>
      </div>

      <div id="support-notice" class="d-none" role="status" style="padding: var(--space-3) var(--space-4); border-radius: var(--radius-md); background: #FEF3C7; color: #92400E; font-size: var(--font-size-sm); margin-bottom: var(--space-4);"></div>

      <div role="tablist" style="display: flex; gap: var(--space-2); margin-bottom: var(--space-4);">
        <button type="button" class="btn btn-primary" data-tab="inbox" role="tab">Yêu cầu của khách</button>
        <button type="button" class="btn btn-outline" data-tab="compose" role="tab">Gửi thư</button>
      </div>

      <section id="support-inbox">
        <div class="admin-toolbar">
          <div class="toolbar-group">
            <label for="support-filter" style="font-size: var(--font-size-sm);">Hiển thị</label>
            <select id="support-filter" class="form-control" style="max-width: 200px;">
              <option value="">Tất cả</option>
              <option value="open">Đang mở</option>
              <option value="closed">Đã đóng</option>
            </select>
          </div>
        </div>
        <div style="display: grid; grid-template-columns: minmax(260px, 340px) minmax(0, 1fr); gap: var(--space-4); align-items: start;">
          <div class="admin-card" style="padding: 0; overflow: hidden;"><div id="support-list" style="max-height: 70vh; overflow: auto;"></div></div>
          <div class="admin-card" id="support-detail" style="padding: var(--space-4); min-height: 240px;"><p class="text-muted">Chọn một yêu cầu để xem.</p></div>
        </div>
      </section>

      <section id="support-compose" class="d-none">
        <div class="admin-card" style="padding: var(--space-4); max-width: 640px;">
          <h2 style="font-size: var(--font-size-lg); margin: 0 0 var(--space-3);">Gửi thư tới tài khoản</h2>
          <p class="text-muted" style="font-size: var(--font-size-xs); margin: 0 0 var(--space-3);">Thư hiện trong chuông thông báo của người nhận. Không dùng để gửi thông tin nhạy cảm.</p>
          <div class="form-group">
            <label class="form-label" for="msg-audience">Gửi tới</label>
            <select id="msg-audience" class="form-control">${audiences}</select>
          </div>
          <div class="form-group d-none" id="msg-email-row">
            <label class="form-label" for="msg-email">Email của tài khoản</label>
            <input type="email" id="msg-email" class="form-control" placeholder="khach@example.com" autocomplete="off">
          </div>
          <div class="form-group">
            <label class="form-label" for="msg-title">Tiêu đề</label>
            <input type="text" id="msg-title" class="form-control" maxlength="${SUPPORT_LIMITS.adminTitle}">
          </div>
          <div class="form-group">
            <label class="form-label" for="msg-body">Nội dung <span id="msg-count" class="text-muted"></span></label>
            <textarea id="msg-body" class="form-control" rows="4" maxlength="${SUPPORT_LIMITS.adminBody}"></textarea>
          </div>
          <button type="button" class="btn btn-primary" id="msg-send">Gửi thư</button>
        </div>
        <div class="admin-card" style="padding: 0; overflow: hidden; margin-top: var(--space-4);">
          <div class="admin-table-wrap">
            <table class="admin-table">
              <thead><tr><th style="width: 150px;">Thời gian</th><th style="width: 180px;">Gửi tới</th><th>Thư</th><th style="width: 90px;">Người nhận</th></tr></thead>
              <tbody id="msg-sent"></tbody>
            </table>
          </div>
        </div>
      </section>`;
  }

  _notice(text) {
    if (!this.dom.notice) return;
    this.dom.notice.textContent = text || "";
    this.dom.notice.classList.toggle("d-none", !text);
  }

  setTab(tab) {
    this.state.tab = tab;
    this.dom.inbox.classList.toggle("d-none", tab !== "inbox");
    this.dom.compose.classList.toggle("d-none", tab !== "compose");
    this.dom.tabs.forEach((b) => {
      const on = b.dataset.tab === tab;
      b.classList.toggle("btn-primary", on);
      b.classList.toggle("btn-outline", !on);
      b.setAttribute("aria-selected", String(on));
    });
    if (tab === "compose") this.loadSent();
  }

  /* ---------------- Hộp thư ---------------- */

  async loadThreads() {
    const res = await supportAdminService.threads(this.state.filter || null);
    if (!this.dom.list) return;
    if (!res.success) {
      this._notice(res.message || "Không tải được hộp thư.");
      return;
    }
    this._notice("");
    this.state.threads = res.threads;
    this.renderList();
  }

  renderList() {
    const rows = this.state.threads;
    this.dom.list.innerHTML = rows.length
      ? rows.map((t) => `
          <button type="button" data-thread="${escapeHtml(t.id)}" style="display: block; width: 100%; text-align: left; padding: var(--space-3) var(--space-4); border: 0; border-bottom: 1px solid var(--color-gray-200); background: ${t.id === this.state.selectedId ? "var(--color-gray-100)" : "transparent"}; cursor: pointer; font: inherit; color: inherit;">
            <div style="display: flex; justify-content: space-between; gap: 8px; font-size: var(--font-size-xs); color: var(--color-gray-500);">
              <span>${escapeHtml(t.userName || "—")} · ${escapeHtml(ROLE_LABELS[t.userRole] || "")}</span>
              <span>${escapeHtml(fmtTime(t.lastMessageAt))}</span>
            </div>
            <div style="font-weight: ${t.unread ? "700" : "500"};">${t.unread ? '<span aria-label="Chưa đọc" style="color: #D97706;">● </span>' : ""}${escapeHtml(t.subject)}${t.status === "closed" ? ' <span class="text-muted" style="font-weight: 400;">(đã đóng)</span>' : ""}</div>
            <div class="text-muted" style="font-size: var(--font-size-xs); overflow: hidden; text-overflow: ellipsis; white-space: nowrap;">${escapeHtml(t.lastBody || "")}</div>
          </button>`).join("")
      : '<p class="text-muted" style="padding: var(--space-4);">Chưa có yêu cầu nào.</p>';
  }

  async openThread(id) {
    this.state.selectedId = id;
    const res = await supportAdminService.open(id);
    if (!this.dom.detail) return;
    if (!res.success) {
      toast.error(res.message || "Không mở được yêu cầu này.");
      return;
    }
    this.state.thread = res.thread;
    this.renderDetail();
    const row = this.state.threads.find((t) => t.id === id);
    if (row) row.unread = false;
    this.renderList();
  }

  renderDetail() {
    const t = this.state.thread;
    if (!t) return;
    const messages = (t.messages || []).map((m) => {
      const admin = m.sender === "admin";
      return `
        <div style="display: flex; justify-content: ${admin ? "flex-end" : "flex-start"}; margin: 6px 0;">
          <div style="max-width: 80%; padding: 8px 12px; border-radius: 10px; background: ${admin ? "#FEF3C7" : "var(--color-gray-100)"};">
            <div style="font-size: 11px; color: var(--color-gray-500); margin-bottom: 2px;">${admin ? "Salon" : escapeHtml(t.userName || "Khách")} · ${escapeHtml(fmtTime(m.createdAt))}</div>
            <div style="white-space: pre-wrap; word-break: break-word;">${escapeHtml(m.body)}</div>
          </div>
        </div>`;
    }).join("");
    this.dom.detail.innerHTML = `
      <div style="display: flex; justify-content: space-between; gap: var(--space-3); flex-wrap: wrap; margin-bottom: var(--space-3);">
        <div>
          <h2 style="margin: 0; font-size: var(--font-size-lg);">${escapeHtml(t.subject)}</h2>
          <div class="text-muted" style="font-size: var(--font-size-xs);">
            ${escapeHtml(t.userName || "")} · ${escapeHtml(t.userEmail || "")}${t.userPhone ? ` · ${escapeHtml(t.userPhone)}` : ""}
            ${t.appointmentCode ? ` · Lịch hẹn <strong>${escapeHtml(t.appointmentCode)}</strong>` : ""}
          </div>
        </div>
        <button type="button" class="btn btn-sm btn-outline" data-toggle-status="${t.status === "open" ? "closed" : "open"}">${t.status === "open" ? "Đóng yêu cầu" : "Mở lại"}</button>
      </div>
      <div>${messages}</div>
      <div style="margin-top: var(--space-3);">
        <textarea id="support-reply" class="form-control" rows="3" maxlength="${SUPPORT_LIMITS.body}" placeholder="Nhập câu trả lời cho khách…" aria-label="Câu trả lời"></textarea>
        <div style="text-align: right; margin-top: var(--space-2);"><button type="button" class="btn btn-primary" data-reply>Gửi trả lời</button></div>
      </div>`;
  }

  async _onDetailClick(e) {
    const t = this.state.thread;
    if (!t || this.busy) return;
    if (e.target.closest("[data-reply]")) {
      const box = this.dom.detail.querySelector("#support-reply");
      this.busy = true;
      const res = await supportAdminService.reply(t.id, box.value);
      this.busy = false;
      if (!res.success) return toast.error(res.message || "Không gửi được câu trả lời.");
      toast.success("Đã gửi trả lời. Khách sẽ nhận thông báo.");
      await this.openThread(t.id);
      await this.loadThreads();
      return;
    }
    const toggle = e.target.closest("[data-toggle-status]");
    if (toggle) {
      this.busy = true;
      const res = await supportAdminService.setStatus(t.id, toggle.dataset.toggleStatus);
      this.busy = false;
      if (!res.success) return toast.error(res.message || "Không đổi được trạng thái.");
      await this.openThread(t.id);
      await this.loadThreads();
    }
  }

  /* ---------------- Gửi thư ---------------- */

  _syncAudience() {
    this.dom.emailRow.classList.toggle("d-none", this.dom.audience.value !== "email");
  }

  _syncCount() {
    this.dom.count.textContent = `(${this.dom.body.value.length}/${SUPPORT_LIMITS.adminBody})`;
  }

  async sendMessage() {
    if (this.busy) return;
    const audience = this.dom.audience.value;
    const label = ADMIN_AUDIENCES[audience];
    const recipients = audience === "email" ? `tài khoản ${this.dom.email.value.trim()}` : label.toLowerCase();
    // Gửi hàng loạt không thu hồi được: hỏi lại trước khi gửi cho nhiều người
    if (audience !== "email" && !window.confirm(`Gửi thư này tới ${recipients}? Thư đã gửi không thu hồi được.`)) return;
    this.busy = true;
    this.dom.send.disabled = true;
    const res = await supportAdminService.sendMessage({ audience, email: this.dom.email.value, title: this.dom.title.value, body: this.dom.body.value });
    this.busy = false;
    if (!this.dom.send) return;
    this.dom.send.disabled = false;
    if (!res.success) return toast.error(res.message || "Không gửi được thư.");
    toast.success(`Đã gửi thư tới ${res.recipients} tài khoản.`);
    this.dom.title.value = "";
    this.dom.body.value = "";
    this._syncCount();
    await this.loadSent();
  }

  async loadSent() {
    const res = await supportAdminService.sentMessages();
    if (!this.dom.sent) return;
    if (!res.success) return this._notice(res.message || "Không tải được nhật ký thư.");
    this.dom.sent.innerHTML = res.items.length
      ? res.items.map((m) => `
          <tr>
            <td>${escapeHtml(fmtTime(m.createdAt))}</td>
            <td>${escapeHtml(m.audience === "email" ? m.targetEmail || "" : ADMIN_AUDIENCES[m.audience] || m.audience)}</td>
            <td><strong>${escapeHtml(m.title)}</strong><div class="text-muted" style="font-size: var(--font-size-xs);">${escapeHtml(m.body)}</div></td>
            <td>${Number(m.recipients) || 0}</td>
          </tr>`).join("")
      : '<tr><td colspan="4" class="text-muted">Chưa gửi thư nào.</td></tr>';
  }
}

export const supportPageModule = new SupportPageModule();
