/**
 * BONG BEAUTY SALON — SPA ACCOUNTS PAGE MODULE (Admin: Tài khoản & Vai trò)
 * Phạm vi: Khu vực Quản trị Admin, chỉ chế độ Supabase.
 * Mục đích: xem mọi tài khoản đăng nhập và đổi vai trò từng tài khoản (Khách / Nhân viên / Quản trị viên) bằng giao diện,
 *           thay cho việc chạy SQL thủ công. Vòng đời Page Module (mount / unmount) + AbortController như các trang khác.
 * Quyền thật nằm ở server (admin_set_role): không tự đổi vai trò của mình, mỗi hồ sơ thợ chỉ gắn một tài khoản;
 * cấp vai trò Nhân viên không kèm hồ sơ thì server tự tạo hồ sơ thợ ẩn.
 */

import { store } from "../../core/store.js";
import { toast } from "../../components/toast.js";
import { modal } from "../../components/modal.js";
import { escapeHtml } from "../../utils/helpers.js";
import { getSession } from "../../lib/auth.js";
import { accountsAdminService, ROLE_LABELS } from "../../services/accounts-admin.service.js";

const ROLE_BADGES = { admin: "badge-checked_in", staff: "badge-confirmed", customer: "badge-pending" };

function formatDateTime(iso) {
  if (!iso) return "—";
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "—" : d.toLocaleDateString("vi-VN");
}

export class AccountsPageModule {
  constructor() {
    this.state = { accounts: [], search: "", role: "all", currentUserId: null, loaded: false, error: "" };
    this.dom = {};
    this.container = null;
    this.abortController = null;
    this.searchTimer = null;
  }

  getTitle() {
    return "Tài khoản — BongBeauty Admin";
  }

  async mount(outletElement) {
    this.container = outletElement;
    this.abortController = new AbortController();
    this.container.innerHTML = this._template();
    this.dom = {
      body: this.container.querySelector("#accounts-table-body"),
      count: this.container.querySelector("#accounts-count"),
      search: this.container.querySelector("#accounts-search"),
      role: this.container.querySelector("#accounts-role-filter"),
      notice: this.container.querySelector("#accounts-notice")
    };
    this._bind(this.abortController.signal);

    if (!accountsAdminService.isSupported()) {
      this._notice("Quản lý tài khoản chỉ có khi hệ thống đã kết nối Supabase (chế độ demo không có tài khoản đăng nhập).");
      return;
    }
    this.state.currentUserId = (await getSession())?.user?.id || null;
    await this.load();
  }

  unmount() {
    clearTimeout(this.searchTimer);
    this.abortController?.abort();
    this.abortController = null;
    modal.closeAll();
    this.dom = {};
    this.container = null;
  }

  _template() {
    return `
      <div class="admin-header-block">
        <div>
          <div style="font-size: var(--font-size-xs); color: var(--color-gray-500); margin-bottom: var(--space-1);">
            <a href="/admin" style="color: var(--color-gray-500); text-decoration: none;">Tổng quan</a> &sol; Tài khoản
          </div>
          <h1 style="font-size: var(--font-size-2xl); font-weight: var(--font-weight-bold); color: var(--color-charcoal-dark); margin: 0;">
            Tài khoản &amp; Vai trò
          </h1>
        </div>
      </div>

      <div style="padding: var(--space-3) var(--space-4); background-color: #EFF6FF; border-left: 4px solid var(--color-info); border-radius: var(--radius-md); font-size: var(--font-size-xs); color: #1E40AF; margin-bottom: var(--space-4);">
        ℹ️ Mọi người tự đăng ký tài khoản (mặc định là <strong>Khách hàng</strong>). Ở đây bạn nâng tài khoản lên <strong>Nhân viên</strong> (hệ thống tự tạo hồ sơ thợ ẩn để thợ tự thiết lập) hoặc <strong>Quản trị viên</strong>, hoặc hạ về Khách hàng. Có hiệu lực ngay lần tải trang tiếp theo của người đó.
      </div>

      <div id="accounts-notice" class="d-none" role="status" style="padding: var(--space-3) var(--space-4); border-radius: var(--radius-md); background: #FEF3C7; color: #92400E; font-size: var(--font-size-sm); margin-bottom: var(--space-4);"></div>

      <div class="admin-toolbar">
        <div class="toolbar-group">
          <div class="search-input-wrap">
            <span class="search-icon" aria-hidden="true">🔍</span>
            <input type="text" id="accounts-search" placeholder="Tìm theo email, họ tên hoặc SĐT..." aria-label="Tìm tài khoản">
          </div>
          <select id="accounts-role-filter" class="filter-select" aria-label="Lọc theo vai trò">
            <option value="all">Tất cả vai trò</option>
            <option value="customer">Khách hàng</option>
            <option value="staff">Nhân viên</option>
            <option value="admin">Quản trị viên</option>
          </select>
        </div>
      </div>

      <div class="admin-card" style="padding: 0; overflow: hidden;">
        <div class="admin-table-wrap">
          <table class="admin-table">
            <thead>
              <tr>
                <th>Email</th>
                <th>Họ và tên</th>
                <th style="width: 130px;">SĐT</th>
                <th style="width: 140px;">Vai trò</th>
                <th style="width: 180px;">Hồ sơ thợ</th>
                <th style="width: 110px;">Ngày tạo</th>
                <th style="width: 130px; text-align: center;">Thao tác</th>
              </tr>
            </thead>
            <tbody id="accounts-table-body"></tbody>
          </table>
        </div>
        <div style="padding: var(--space-4) var(--space-6); border-top: 1px solid var(--color-gray-200); font-size: var(--font-size-xs); color: var(--color-gray-500);" id="accounts-count">Đang tải...</div>
      </div>`;
  }

  _bind(signal) {
    this.dom.search?.addEventListener(
      "input",
      (e) => {
        clearTimeout(this.searchTimer);
        this.searchTimer = setTimeout(() => {
          this.state.search = e.target.value.trim().toLowerCase();
          this.render();
        }, 250);
      },
      { signal }
    );
    this.dom.role?.addEventListener(
      "change",
      (e) => {
        this.state.role = e.target.value;
        this.render();
      },
      { signal }
    );
    this.dom.body?.addEventListener(
      "click",
      (e) => {
        const btn = e.target.closest("[data-edit-role]");
        if (!btn) return;
        const account = this.state.accounts.find((a) => a.userId === btn.dataset.editRole);
        if (account) this.openRoleModal(account);
      },
      { signal }
    );
  }

  _notice(text) {
    if (!this.dom.notice) return;
    this.dom.notice.textContent = text || "";
    this.dom.notice.classList.toggle("d-none", !text);
    if (this.dom.count && text) this.dom.count.textContent = "";
  }

  async load() {
    const res = await accountsAdminService.list();
    if (!this.dom.body) return; // đã rời trang
    if (!res.success) {
      this._notice(res.message || "Không tải được danh sách tài khoản.");
      return;
    }
    this._notice("");
    this.state.accounts = res.accounts;
    this.state.loaded = true;
    this.render();
  }

  /** Tên hồ sơ thợ đang gắn với tài khoản */
  _staffName(staffId) {
    if (!staffId) return "—";
    const staff = store.staff.getById(staffId);
    return staff ? staff.fullName || staff.name || staffId : staffId;
  }

  render() {
    if (!this.dom.body) return;
    const { accounts, search, role } = this.state;
    const rows = accounts.filter((a) => {
      if (role !== "all" && a.role !== role) return false;
      if (!search) return true;
      return [a.email, a.fullName, a.phone].some((v) => String(v || "").toLowerCase().includes(search));
    });

    this.dom.body.innerHTML = rows.length
      ? rows
          .map((a) => {
            const isSelf = a.userId === this.state.currentUserId;
            return `
          <tr data-user-id="${escapeHtml(a.userId)}">
            <td><div style="font-weight: var(--font-weight-semibold); word-break: break-all;">${escapeHtml(a.email)}</div>${isSelf ? '<div style="font-size: var(--font-size-xs); color: var(--color-gray-500);">(tài khoản của bạn)</div>' : ""}</td>
            <td>${escapeHtml(a.fullName || "—")}</td>
            <td>${escapeHtml(a.phone || "—")}</td>
            <td><span class="badge ${ROLE_BADGES[a.role] || "badge-pending"}">${escapeHtml(ROLE_LABELS[a.role] || a.role)}</span></td>
            <td>${escapeHtml(this._staffName(a.staffId))}</td>
            <td>${escapeHtml(formatDateTime(a.createdAt))}</td>
            <td style="text-align: center;">
              <button type="button" class="btn btn-sm btn-outline" data-edit-role="${escapeHtml(a.userId)}" ${isSelf ? 'disabled title="Không thể tự đổi vai trò của chính mình"' : ""}>Đổi vai trò</button>
            </td>
          </tr>`;
          })
          .join("")
      : `<tr><td colspan="7" style="text-align: center; padding: var(--space-8, 48px); color: var(--color-gray-500);">${this.state.loaded ? "Không có tài khoản phù hợp." : ""}</td></tr>`;

    if (this.dom.count) this.dom.count.textContent = `Hiển thị ${rows.length} / ${accounts.length} tài khoản`;
  }

  /** Hộp thoại đổi vai trò. Chọn "Nhân viên": mặc định tự tạo hồ sơ thợ mới, hoặc gắn một hồ sơ thợ chưa có tài khoản. */
  openRoleModal(account) {
    const taken = new Set(this.state.accounts.filter((a) => a.staffId && a.userId !== account.userId).map((a) => a.staffId));
    const staffOptions = store.staff
      .getAll()
      .filter((s) => !s.isDeleted && (!taken.has(s.id) || s.id === account.staffId))
      .map((s) => `<option value="${escapeHtml(s.id)}" ${s.id === account.staffId ? "selected" : ""}>${escapeHtml(s.fullName || s.name || s.id)}</option>`)
      .join("");

    const root = document.createElement("div");
    root.innerHTML = `
      <p style="margin: 0 0 var(--space-3); font-size: var(--font-size-sm); word-break: break-all;">Tài khoản: <strong>${escapeHtml(account.email)}</strong></p>
      <div class="form-group">
        <label class="form-label" for="role-select">Vai trò</label>
        <select id="role-select" class="form-control">
          ${Object.entries(ROLE_LABELS).map(([value, label]) => `<option value="${value}" ${value === account.role ? "selected" : ""}>${label}</option>`).join("")}
        </select>
      </div>
      <div class="form-group d-none" id="role-staff-group">
        <label class="form-label" for="role-staff-select">Hồ sơ thợ (tùy chọn)</label>
        <select id="role-staff-select" class="form-control">
          <option value="">➕ Tạo hồ sơ thợ mới (thợ tự thiết lập)</option>
          ${staffOptions}
        </select>
        <div style="font-size: 11px; color: var(--color-gray-500); margin-top: 4px;">Mặc định tạo hồ sơ trống, đang ẩn với khách. Thợ đăng nhập /staff/ để chọn dịch vụ; bạn đặt giờ làm và bật hoạt động ở trang Nhân viên. Hoặc gắn vào một hồ sơ có sẵn trong danh sách (chỉ hiện hồ sơ chưa gắn tài khoản khác).</div>
      </div>
      <div id="role-admin-warning" class="d-none" style="font-size: var(--font-size-xs); color: #991B1B; background: #FEF2F2; border-left: 3px solid var(--color-error); padding: var(--space-2) var(--space-3);">
        ⚠️ Quản trị viên có toàn quyền: xem mọi lịch, khách hàng, tiền, và đổi vai trò của người khác.
      </div>
      <p id="role-message" role="alert" class="d-none" style="font-size: var(--font-size-sm); color: var(--color-error); margin: var(--space-3) 0 0;"></p>`;

    const select = root.querySelector("#role-select");
    const staffGroup = root.querySelector("#role-staff-group");
    const adminWarning = root.querySelector("#role-admin-warning");
    const message = root.querySelector("#role-message");
    const sync = () => {
      staffGroup.classList.toggle("d-none", select.value !== "staff");
      adminWarning.classList.toggle("d-none", select.value !== "admin");
    };
    select.addEventListener("change", sync);
    sync();

    modal.open({
      title: "Đổi vai trò tài khoản",
      content: root,
      actions: [
        { label: "Hủy", className: "btn btn-outline" },
        {
          label: "Lưu vai trò",
          className: "btn btn-primary",
          closeOnClick: false,
          onClick: async () => {
            message.classList.add("d-none");
            const res = await accountsAdminService.setRole(account.email, select.value, root.querySelector("#role-staff-select").value || null);
            if (!res.success) {
              message.textContent = res.message || "Không thể đổi vai trò. Vui lòng thử lại.";
              message.classList.remove("d-none");
              return;
            }
            modal.closeAll();
            toast.success(
              res.staffCreated
                ? `Đã đổi ${account.email} thành Nhân viên và tạo hồ sơ thợ (đang ẩn). Vào Nhân viên để đặt giờ làm và bật hoạt động.`
                : `Đã đổi vai trò của ${account.email} thành ${ROLE_LABELS[select.value]}.`
            );
            await this.load();
          }
        }
      ]
    });
  }
}

export const accountsPageModule = new AccountsPageModule();
