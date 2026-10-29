/**
 * BONG BEAUTY SALON — SPA VOUCHERS PAGE MODULE (Admin: Voucher / mã ưu đãi)
 * Phạm vi: Khu vực Quản trị Admin, chỉ chế độ Supabase.
 * Mục đích: tạo/sửa voucher (giảm % hoặc số tiền, hạn dùng, đơn tối thiểu, tổng lượt), bật/tắt, xóa (khi chưa tặng),
 *           tặng cho một khách hoặc tất cả khách, theo dõi số phiếu đã tặng / đã dùng.
 * Quyền và ràng buộc thật do DB (RLS + CHECK + RPC tặng phiếu); trang này kiểm tra đầu vào để báo lỗi sớm.
 */

import { store } from "../../core/store.js";
import { toast } from "../../components/toast.js";
import { modal } from "../../components/modal.js";
import { escapeHtml, getSalonNow } from "../../utils/helpers.js";
import { formatCurrency } from "../../utils/formatters.js";
import { voucherAdminService } from "../../services/voucher-admin.service.js";
import { describeVoucher } from "../../services/voucher.service.js";

/** Trạng thái hiển thị của chiến dịch theo ngày salon hôm nay */
function campaignState(v, today = getSalonNow().date) {
  if (v.status !== "active") return { label: "Tạm ngưng", badge: "badge-cancelled" };
  if (v.validFrom && today < v.validFrom) return { label: "Chưa bắt đầu", badge: "badge-pending" };
  if (v.validTo && today > v.validTo) return { label: "Hết hạn", badge: "badge-cancelled" };
  if (v.usageLimit != null && v.usedCount >= v.usageLimit) return { label: "Hết lượt", badge: "badge-cancelled" };
  return { label: "Đang hoạt động", badge: "badge-confirmed" };
}

const FIELD_IDS = ["code", "name", "description", "discountType", "discountValue", "maxDiscount", "minOrder", "validFrom", "validTo", "usageLimit", "autoGrant", "status"];

export class VouchersPageModule {
  constructor() {
    this.state = { vouchers: [], loaded: false };
    this.dom = {};
    this.container = null;
    this.abortController = null;
  }

  getTitle() {
    return "Voucher — BongBeauty Admin";
  }

  async mount(outletElement) {
    this.container = outletElement;
    this.abortController = new AbortController();
    this.container.innerHTML = this._template();
    this.dom = {
      body: this.container.querySelector("#vouchers-table-body"),
      count: this.container.querySelector("#vouchers-count"),
      notice: this.container.querySelector("#vouchers-notice"),
      btnAdd: this.container.querySelector("#btn-add-voucher")
    };
    const signal = this.abortController.signal;
    this.dom.btnAdd.addEventListener("click", () => this.openForm(null), { signal });
    this.dom.body.addEventListener("click", (e) => this._onRowAction(e), { signal });

    if (!voucherAdminService.isSupported()) {
      this._notice("Voucher chỉ có khi hệ thống đã kết nối Supabase (chế độ demo không có tài khoản khách).");
      this.dom.btnAdd.disabled = true;
      return;
    }
    await this.load();
  }

  unmount() {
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
            <a href="/admin" style="color: var(--color-gray-500); text-decoration: none;">Tổng quan</a> &sol; Voucher
          </div>
          <h1 style="font-size: var(--font-size-2xl); font-weight: var(--font-weight-bold); color: var(--color-charcoal-dark); margin: 0;">Voucher &amp; Ưu đãi</h1>
        </div>
      </div>

      <div style="padding: var(--space-3) var(--space-4); background-color: #EFF6FF; border-left: 4px solid var(--color-info); border-radius: var(--radius-md); font-size: var(--font-size-xs); color: #1E40AF; margin-bottom: var(--space-4);">
        ℹ️ Mỗi voucher được <strong>tặng vào ví</strong> của khách (mỗi khách một phiếu, dùng một lần). Khách chọn tối đa 1 voucher khi đặt lịch; tiền cọc tính trên giá đã giảm. Hủy lịch chưa trả tiền thì phiếu được trả lại ví.
        Voucher bật <strong>"Tự tặng khi đăng ký"</strong> sẽ vào ví khách mới ngay khi tài khoản có hồ sơ khách hàng; khách cũ cần bấm <strong>Tặng</strong> → "Tất cả khách".
      </div>

      <div id="vouchers-notice" class="d-none" role="status" style="padding: var(--space-3) var(--space-4); border-radius: var(--radius-md); background: #FEF3C7; color: #92400E; font-size: var(--font-size-sm); margin-bottom: var(--space-4);"></div>

      <div class="admin-toolbar">
        <div class="toolbar-group"></div>
        <button type="button" class="btn btn-primary" id="btn-add-voucher"><span>+</span> Tạo voucher</button>
      </div>

      <div class="admin-card" style="padding: 0; overflow: hidden;">
        <div class="admin-table-wrap">
          <table class="admin-table">
            <thead>
              <tr>
                <th style="width: 150px;">Mã</th>
                <th>Voucher</th>
                <th>Điều kiện</th>
                <th style="width: 150px;">Lượt dùng</th>
                <th style="width: 130px;">Trạng thái</th>
                <th style="width: 260px; text-align: center;">Thao tác</th>
              </tr>
            </thead>
            <tbody id="vouchers-table-body"></tbody>
          </table>
        </div>
        <div style="padding: var(--space-4) var(--space-6); border-top: 1px solid var(--color-gray-200); font-size: var(--font-size-xs); color: var(--color-gray-500);" id="vouchers-count">Đang tải...</div>
      </div>`;
  }

  _notice(text) {
    if (!this.dom.notice) return;
    this.dom.notice.textContent = text || "";
    this.dom.notice.classList.toggle("d-none", !text);
    if (text && this.dom.count) this.dom.count.textContent = "";
  }

  async load() {
    const res = await voucherAdminService.list();
    if (!this.dom.body) return;
    if (!res.success) {
      this._notice(res.message || "Không tải được danh sách voucher.");
      return;
    }
    this._notice("");
    this.state.vouchers = res.vouchers;
    this.state.loaded = true;
    this.render();
  }

  render() {
    if (!this.dom.body) return;
    const rows = this.state.vouchers;
    this.dom.body.innerHTML = rows.length
      ? rows
          .map((v) => {
            const st = campaignState(v);
            const usage = `${v.usedCount}${v.usageLimit != null ? ` / ${v.usageLimit}` : ""} đã dùng`;
            const id = escapeHtml(v.id);
            return `
            <tr data-voucher-id="${id}">
              <td><div style="font-family: monospace; font-weight: 600; letter-spacing: 0.04em;">${escapeHtml(v.code)}</div>
                  ${v.autoGrant ? '<span class="badge badge-confirmed" style="font-size: 10px;">Tự tặng khi đăng ký</span>' : ""}</td>
              <td><div style="font-weight: var(--font-weight-semibold);">${escapeHtml(v.name)}</div>
                  <div style="font-size: var(--font-size-xs); color: var(--color-gray-500);">${escapeHtml(v.description || "")}</div></td>
              <td style="font-size: var(--font-size-xs);">${escapeHtml(describeVoucher(v))}${v.validFrom ? `<br>Từ ${escapeHtml(v.validFrom)}` : ""}</td>
              <td style="font-size: var(--font-size-xs);">${escapeHtml(usage)}<br>${v.grantedCount} phiếu đã tặng</td>
              <td><span class="badge ${st.badge}">${st.label}</span></td>
              <td>
                <div class="action-buttons justify-center">
                  <button type="button" class="btn btn-sm btn-outline" data-action="edit" data-id="${id}">✏️ Sửa</button>
                  <button type="button" class="btn btn-sm btn-outline" data-action="grant" data-id="${id}">🎁 Tặng</button>
                  <button type="button" class="btn btn-sm btn-outline" data-action="toggle" data-id="${id}">${v.status === "active" ? "⏸ Tắt" : "▶ Bật"}</button>
                  <button type="button" class="btn btn-sm btn-danger" data-action="delete" data-id="${id}" title="Chỉ xóa được voucher chưa tặng">🗑</button>
                </div>
              </td>
            </tr>`;
          })
          .join("")
      : `<tr><td colspan="6" style="text-align: center; padding: var(--space-8, 48px); color: var(--color-gray-500);">${this.state.loaded ? "Chưa có voucher nào. Bấm “Tạo voucher” để bắt đầu." : ""}</td></tr>`;
    if (this.dom.count) this.dom.count.textContent = `${rows.length} voucher`;
  }

  async _onRowAction(e) {
    const btn = e.target.closest("[data-action]");
    if (!btn) return;
    const voucher = this.state.vouchers.find((v) => v.id === btn.dataset.id);
    if (!voucher) return;
    switch (btn.dataset.action) {
      case "edit": return this.openForm(voucher);
      case "grant": return this.openGrant(voucher);
      case "delete": return this.openDelete(voucher);
      case "toggle": {
        const next = voucher.status === "active" ? "inactive" : "active";
        const res = await voucherAdminService.setStatus(voucher.id, next);
        if (!res.success) return toast.error(res.message);
        toast.success(next === "active" ? `Đã bật voucher ${voucher.code}.` : `Đã tắt voucher ${voucher.code}.`);
        return this.load();
      }
      default:
    }
  }

  /** Hộp thoại tạo / sửa voucher */
  openForm(voucher) {
    const v = voucher || { discountType: "percent", status: "active", autoGrant: false, minOrder: 0 };
    const editing = Boolean(voucher);
    const locked = editing && voucher.grantedCount > 0; // đã tặng thì không đổi mã (khách đang giữ phiếu theo mã)
    const val = (x) => (x === null || x === undefined ? "" : escapeHtml(String(x)));

    const root = document.createElement("div");
    root.innerHTML = `
      <div style="display: grid; grid-template-columns: 1fr 1fr; gap: var(--space-3);">
        <div class="form-group"><label class="form-label required" for="vf-code">Mã voucher</label>
          <input id="vf-code" class="form-control" maxlength="20" placeholder="VD: SINHNHAT20" value="${val(v.code)}" ${locked ? "disabled" : ""} style="text-transform: uppercase;">
          <div class="form-error-msg d-none" data-err="code"></div></div>
        <div class="form-group"><label class="form-label required" for="vf-name">Tên hiển thị</label>
          <input id="vf-name" class="form-control" placeholder="VD: Quà sinh nhật" value="${val(v.name)}">
          <div class="form-error-msg d-none" data-err="name"></div></div>
      </div>
      <div class="form-group"><label class="form-label" for="vf-description">Mô tả (khách thấy trong ví)</label>
        <input id="vf-description" class="form-control" value="${val(v.description)}"></div>
      <div style="display: grid; grid-template-columns: 1fr 1fr 1fr; gap: var(--space-3);">
        <div class="form-group"><label class="form-label" for="vf-discountType">Loại giảm</label>
          <select id="vf-discountType" class="form-control">
            <option value="percent" ${v.discountType === "percent" ? "selected" : ""}>Theo %</option>
            <option value="fixed" ${v.discountType === "fixed" ? "selected" : ""}>Số tiền cố định</option>
          </select></div>
        <div class="form-group"><label class="form-label required" for="vf-discountValue" id="vf-value-label">Mức giảm</label>
          <input id="vf-discountValue" type="number" min="1" class="form-control" value="${val(v.discountValue)}">
          <div class="form-error-msg d-none" data-err="discountValue"></div></div>
        <div class="form-group" id="vf-max-group"><label class="form-label" for="vf-maxDiscount">Giảm tối đa (đ)</label>
          <input id="vf-maxDiscount" type="number" min="1" class="form-control" placeholder="Không giới hạn" value="${val(v.maxDiscount)}">
          <div class="form-error-msg d-none" data-err="maxDiscount"></div></div>
      </div>
      <div style="display: grid; grid-template-columns: 1fr 1fr 1fr 1fr; gap: var(--space-3);">
        <div class="form-group"><label class="form-label" for="vf-minOrder">Đơn tối thiểu (đ)</label>
          <input id="vf-minOrder" type="number" min="0" class="form-control" value="${val(v.minOrder ?? 0)}">
          <div class="form-error-msg d-none" data-err="minOrder"></div></div>
        <div class="form-group"><label class="form-label" for="vf-validFrom">Từ ngày</label>
          <input id="vf-validFrom" type="date" class="form-control" value="${val(v.validFrom)}"></div>
        <div class="form-group"><label class="form-label" for="vf-validTo">Đến hết ngày</label>
          <input id="vf-validTo" type="date" class="form-control" value="${val(v.validTo)}">
          <div class="form-error-msg d-none" data-err="validTo"></div></div>
        <div class="form-group"><label class="form-label" for="vf-usageLimit">Tổng lượt dùng</label>
          <input id="vf-usageLimit" type="number" min="1" class="form-control" placeholder="Không giới hạn" value="${val(v.usageLimit)}">
          <div class="form-error-msg d-none" data-err="usageLimit"></div></div>
      </div>
      <label style="display: flex; gap: var(--space-2); align-items: center; margin-bottom: var(--space-2); font-size: var(--font-size-sm);">
        <input type="checkbox" id="vf-autoGrant" ${v.autoGrant ? "checked" : ""}> Tự tặng cho khách mới khi đăng ký (voucher chào mừng)
      </label>
      <div class="form-group" style="max-width: 220px;"><label class="form-label" for="vf-status">Trạng thái</label>
        <select id="vf-status" class="form-control">
          <option value="active" ${v.status === "active" ? "selected" : ""}>Hoạt động</option>
          <option value="inactive" ${v.status === "inactive" ? "selected" : ""}>Tạm ngưng</option>
        </select></div>
      <p id="vf-message" role="alert" class="d-none" style="color: var(--color-error); font-size: var(--font-size-sm); margin: 0;"></p>`;

    const q = (id) => root.querySelector(`#vf-${id}`);
    const syncType = () => {
      const percent = q("discountType").value === "percent";
      q("max-group").classList.toggle("d-none", !percent);
      q("value-label").textContent = percent ? "Mức giảm (%)" : "Mức giảm (đ)";
    };
    q("discountType").addEventListener("change", syncType);
    syncType();

    modal.open({
      title: editing ? `Sửa voucher ${voucher.code}` : "Tạo voucher mới",
      content: root,
      actions: [
        { label: "Hủy", className: "btn btn-outline" },
        {
          label: editing ? "Lưu thay đổi" : "Tạo voucher",
          className: "btn btn-primary",
          closeOnClick: false,
          onClick: async () => {
            root.querySelectorAll("[data-err]").forEach((n) => { n.classList.add("d-none"); n.textContent = ""; });
            const message = root.querySelector("#vf-message");
            message.classList.add("d-none");

            const form = {};
            FIELD_IDS.forEach((id) => {
              const input = q(id);
              if (input) form[id] = input.type === "checkbox" ? input.checked : input.value;
            });
            if (locked) form.code = voucher.code;

            const res = await voucherAdminService.save(form, editing ? voucher.id : null);
            if (!res.success) {
              const entries = Object.entries(res.errors || {});
              entries.forEach(([field, text]) => {
                const slot = root.querySelector(`[data-err="${field}"]`);
                if (slot) { slot.textContent = text; slot.classList.remove("d-none"); }
              });
              if (!entries.length) { message.textContent = res.message || "Không thể lưu voucher."; message.classList.remove("d-none"); }
              return;
            }
            modal.closeAll();
            toast.success(editing ? "Đã lưu voucher." : "Đã tạo voucher. Bấm 🎁 Tặng để đưa vào ví khách.");
            await this.load();
          }
        }
      ]
    });
  }

  /** Hộp thoại tặng: tất cả khách hoặc một khách theo SĐT */
  openGrant(voucher) {
    const root = document.createElement("div");
    const activeCustomers = store.customers.getAll().filter((c) => !c.isDeleted && c.status !== "inactive").length;
    root.innerHTML = `
      <p style="margin: 0 0 var(--space-3); font-size: var(--font-size-sm);">Voucher <strong>${escapeHtml(voucher.code)}</strong> — ${escapeHtml(describeVoucher(voucher))}</p>
      <div style="border: 1px solid var(--color-gray-200); border-radius: var(--radius-md); padding: var(--space-3); margin-bottom: var(--space-3);">
        <div style="font-weight: 600; margin-bottom: 4px;">Tặng cho một khách</div>
        <div style="display: flex; gap: var(--space-2);">
          <input id="gf-phone" type="tel" class="form-control" placeholder="Số điện thoại của khách" style="flex: 1;">
          <button type="button" class="btn btn-sm btn-primary" id="gf-one">Tặng</button>
        </div>
      </div>
      <div style="border: 1px solid var(--color-gray-200); border-radius: var(--radius-md); padding: var(--space-3);">
        <div style="font-weight: 600; margin-bottom: 4px;">Tặng cho tất cả khách (${activeCustomers} khách đang hoạt động)</div>
        <div style="font-size: var(--font-size-xs); color: var(--color-gray-500); margin-bottom: var(--space-2);">Khách đã có phiếu này sẽ được bỏ qua. Khách chưa có tài khoản sẽ thấy phiếu khi đăng ký bằng đúng SĐT đã lưu.</div>
        <button type="button" class="btn btn-sm btn-outline" id="gf-all">🎁 Tặng tất cả</button>
      </div>
      <p id="gf-message" role="status" class="d-none" style="font-size: var(--font-size-sm); margin: var(--space-3) 0 0;"></p>`;
    const message = root.querySelector("#gf-message");
    const say = (text, ok) => {
      message.textContent = text;
      message.style.color = ok ? "var(--color-success)" : "var(--color-error)";
      message.classList.remove("d-none");
    };

    root.querySelector("#gf-one").addEventListener("click", async () => {
      const phone = root.querySelector("#gf-phone").value;
      const customer = store.customers.getByPhone(phone);
      if (!customer) return say("Không tìm thấy khách hàng với số điện thoại này.", false);
      const res = await voucherAdminService.grantTo(voucher.id, customer.id);
      if (!res.success) return say(res.message, false);
      say(res.granted ? `Đã tặng cho ${customer.fullName}.` : `${customer.fullName} đã có voucher này.`, true);
      this.load();
    });
    root.querySelector("#gf-all").addEventListener("click", async (e) => {
      const btn = e.currentTarget; // currentTarget chỉ hợp lệ trong lúc xử lý sự kiện, không dùng được sau await
      btn.disabled = true;
      const res = await voucherAdminService.grantAll(voucher.id);
      btn.disabled = false;
      if (!res.success) return say(res.message, false);
      say(`Đã tặng mới ${res.granted} phiếu.`, true);
      this.load();
    });

    modal.open({ title: "Tặng voucher", content: root, actions: [{ label: "Đóng", className: "btn btn-outline" }] });
  }

  openDelete(voucher) {
    const root = document.createElement("div");
    root.innerHTML = `<p style="margin: 0; line-height: 1.6;">Xóa vĩnh viễn voucher <strong>${escapeHtml(voucher.code)}</strong>?${voucher.grantedCount > 0 ? `<br><span style="color: var(--color-error);">Voucher đã tặng ${voucher.grantedCount} phiếu nên không xóa được — hãy dùng nút Tắt.</span>` : ""}</p>`;
    modal.open({
      title: "Xóa voucher",
      content: root,
      actions: [
        { label: "Hủy", className: "btn btn-outline" },
        {
          label: "Xóa",
          className: "btn btn-danger",
          closeOnClick: false,
          onClick: async () => {
            const res = await voucherAdminService.remove(voucher.id);
            if (!res.success) {
              root.insertAdjacentHTML("beforeend", `<p style="color: var(--color-error); font-size: var(--font-size-sm);">${escapeHtml(res.message)}</p>`);
              return;
            }
            modal.closeAll();
            toast.success(`Đã xóa voucher ${voucher.code}.`);
            await this.load();
          }
        }
      ]
    });
  }
}

export const vouchersPageModule = new VouchersPageModule();
