/**
 * BONG BEAUTY SALON — PERSISTENT ADMIN HEADER COMPONENT
 * Phạm vi: App Shell Quản trị (Admin App Shell)
 * Mục đích:
 *   - Mount một lần duy nhất vào DOM khi khởi động ứng dụng.
 *   - Bền vững (Persistent DOM node): Không bị hủy khi chuyển route.
 *   - Cung cấp hàm setTitle(text, i18nKey) để cập nhật tiêu đề trang động.
 *   - Quản lý các nút tương tác toàn cục: Đổi ngôn ngữ VI/EN, Đặt lại dữ liệu mẫu (Reset Demo), Nút mở Drawer Mobile.
 */

import { setLocale, getLocale, translatePage, t } from "../../locales/i18n.js";
import { store } from "../../core/store.js";
import { toast } from "../../components/toast.js";
import { createNotificationBell } from "../../components/notification-bell.js";
import { createModalA11y, escapeHtml } from "../../utils/helpers.js";
import { scrollLockManager } from "../../utils/scroll-lock.js";
import { isRemote } from "../../core/config.js";
import { clearSensitiveCache, stopSync } from "../../core/sync.service.js";
import { signOut, changePassword, changeEmail, getCurrentEmail, MIN_PASSWORD_LENGTH } from "../../lib/auth.js";
import seedData from "../../data/seed.json";

export class AdminHeaderComponent {
  constructor() {
    this.container = null;
    this.titleEl = null;
    this.abortController = null;
    this.settingsModalA11y = null;
    this.settingsModalEl = null;
  }

  mount(headerElement) {
    if (!headerElement) return;
    this.container = headerElement;
    this.abortController = new AbortController();
    const signal = this.abortController.signal;

    const currentLang = getLocale();

    this.container.innerHTML = `
      <div class="d-flex align-center" style="gap: var(--space-3);">
        <button type="button" class="admin-mobile-toggle" id="btn-sidebar-toggle" aria-controls="admin-sidebar" aria-expanded="false" aria-label="Mở thanh điều hướng">
          <span aria-hidden="true">☰</span>
        </button>
        <h1 id="admin-page-title" style="font-size: var(--font-size-xl); margin: 0;" data-i18n="dashboard.title">
          Bảng Điều khiển Salon
        </h1>
      </div>

      <div class="admin-topbar-actions d-flex align-center" style="gap: var(--space-3); flex-wrap: wrap;">
        <button type="button" class="btn btn-sm btn-outline" data-action="salon-settings" id="btn-header-settings" title="Cấu hình thông số salon">
          ⚙️ <span data-i18n="settings.title">${t("settings.title") || "Cấu hình Salon"}</span>
        </button>

        ${isRemote()
          ? `<button type="button" class="btn btn-sm btn-outline" data-action="admin-account" id="btn-header-account">👤 Tài khoản</button>
        <button type="button" class="btn btn-sm btn-outline" data-action="admin-logout">Đăng xuất</button>`
          : `<button type="button" class="btn btn-sm btn-outline" data-action="reset-demo" data-i18n="common.resetDemo">
          Đặt lại dữ liệu mẫu
        </button>`}

        <span id="admin-bell-slot" class="d-flex align-center"></span>

        <div class="d-flex align-center" style="gap: var(--space-1); border-left: 1px solid var(--color-gray-200); padding-left: var(--space-3);">
          <button type="button" class="btn btn-sm ${currentLang === "vi" ? "btn-primary" : "btn-outline"}" data-action="change-lang" data-lang="vi">VI</button>
          <button type="button" class="btn btn-sm ${currentLang === "en" ? "btn-primary" : "btn-outline"}" data-action="change-lang" data-lang="en">EN</button>
        </div>

        <div style="width: 36px; height: 36px; border-radius: var(--radius-full); background: var(--color-gold); color: #fff; display: flex; align-items: center; justify-content: center; font-weight: bold; font-size: var(--font-size-xs);" title="Admin User">
          AD
        </div>
      </div>
    `;

    this.titleEl = this.container.querySelector("#admin-page-title");

    // Chuông thông báo (chỉ khi kết nối Supabase); dựng lại header thì bỏ chuông cũ để dừng hỏi lại
    this.bell?.destroy();
    this.bell = null;
    const bellSlot = this.container.querySelector("#admin-bell-slot");
    if (isRemote() && bellSlot) {
      this.bell = createNotificationBell();
      bellSlot.appendChild(this.bell.root);
    } else {
      bellSlot?.remove();
    }

    // Dịch các nhãn đa ngôn ngữ trong Header
    translatePage(this.container);

    // Gắn sự kiện đổi ngôn ngữ
    this.container.querySelectorAll('[data-action="change-lang"]').forEach((btn) => {
      btn.addEventListener("click", (e) => {
        const lang = e.currentTarget.getAttribute("data-lang");
        if (lang) {
          setLocale(lang);
          this._updateLangButtons(lang);
        }
      }, { signal });
    });

    // Lắng nghe sự kiện languageChanged từ nơi khác
    window.addEventListener("languageChanged", (e) => {
      this._updateLangButtons(e.detail.language);
      translatePage(this.container);
    }, { signal });

    // Gắn sự kiện Reset Demo Data
    const btnReset = this.container.querySelector('[data-action="reset-demo"]');
    if (btnReset) {
      btnReset.addEventListener("click", () => {
        if (confirm("Bạn có chắc chắn muốn đặt lại toàn bộ dữ liệu mẫu (Demo Seed) không? Mọi dữ liệu đã chỉnh sửa sẽ bị khôi phục về ban đầu.")) {
          store.resetDemoData(seedData);
          toast.success("Dữ liệu mẫu đã được khôi phục thành công!");
          setTimeout(() => {
            window.location.reload();
          }, 600);
        }
      }, { signal });
    }

    // Đăng xuất (chỉ chế độ Supabase): xóa cache nhạy cảm khỏi trình duyệt rồi tải lại để về màn đăng nhập
    this.container.querySelector('[data-action="admin-logout"]')?.addEventListener("click", async () => {
      await signOut();
      stopSync();
      clearSensitiveCache();
      window.location.reload();
    }, { signal });

    // Quản lý tài khoản (đổi mật khẩu / đổi email) — chỉ chế độ Supabase
    if (isRemote()) this._setupAccountModal(signal);

    // Thiết lập Modal Cấu hình Salon
    this._setupSettingsModal(signal);
  }

  /** Hộp thoại "Tài khoản": đổi mật khẩu và đổi email của quản trị viên đang đăng nhập */
  _setupAccountModal(signal) {
    let modalEl = document.getElementById("modal-admin-account");
    if (!modalEl) {
      modalEl = document.createElement("div");
      modalEl.className = "modal-overlay d-none";
      modalEl.id = "modal-admin-account";
      modalEl.setAttribute("role", "dialog");
      modalEl.setAttribute("aria-modal", "true");
      modalEl.setAttribute("aria-labelledby", "modal-account-title");

      modalEl.innerHTML = `
        <div class="modal-container" style="max-width: 460px;">
          <div class="modal-header">
            <h3 class="modal-title" id="modal-account-title">👤 Tài khoản quản trị</h3>
            <button type="button" class="modal-close-btn" id="btn-close-account-modal" aria-label="Đóng">&times;</button>
          </div>
          <div class="modal-body">
            <p style="font-size: var(--font-size-sm); margin: 0 0 var(--space-4);">
              Đang đăng nhập: <strong id="account-current-email">...</strong>
            </p>

            <form id="form-change-password" novalidate style="margin-bottom: var(--space-5);">
              <h4 style="font-size: var(--font-size-sm); margin: 0 0 var(--space-2);">Đổi mật khẩu</h4>
              <div class="form-group" style="margin-bottom: var(--space-2);">
                <label class="form-label" for="account-new-password">Mật khẩu mới (tối thiểu ${MIN_PASSWORD_LENGTH} ký tự):</label>
                <input type="password" id="account-new-password" class="form-control" autocomplete="new-password">
              </div>
              <div class="form-group" style="margin-bottom: var(--space-2);">
                <label class="form-label" for="account-confirm-password">Nhập lại mật khẩu mới:</label>
                <input type="password" id="account-confirm-password" class="form-control" autocomplete="new-password">
              </div>
              <p id="msg-account-password" role="status" style="font-size: var(--font-size-xs); margin: 0 0 var(--space-2); min-height: 1.2em;"></p>
              <button type="submit" class="btn btn-primary btn-sm" id="btn-submit-password">Đổi mật khẩu</button>
            </form>

            <form id="form-change-email" novalidate>
              <h4 style="font-size: var(--font-size-sm); margin: 0 0 var(--space-2);">Đổi email đăng nhập</h4>
              <div class="form-group" style="margin-bottom: var(--space-2);">
                <label class="form-label" for="account-new-email">Email mới:</label>
                <input type="email" id="account-new-email" class="form-control" autocomplete="email">
              </div>
              <p id="msg-account-email" role="status" style="font-size: var(--font-size-xs); margin: 0 0 var(--space-2); min-height: 1.2em;"></p>
              <button type="submit" class="btn btn-outline btn-sm" id="btn-submit-email">Gửi thư xác nhận đổi email</button>
            </form>
          </div>
          <div class="modal-footer">
            <button type="button" class="btn btn-outline" id="btn-dismiss-account">Đóng</button>
          </div>
        </div>
      `;

      const modalRoot = document.getElementById("admin-modal-root") || document.body;
      modalRoot.appendChild(modalEl);
    }

    this.accountModalEl = modalEl;
    this.accountModalA11y = createModalA11y(modalEl, () => this.closeAccountModal());

    this.container.querySelector('[data-action="admin-account"]')?.addEventListener("click", (e) => this.openAccountModal(e.currentTarget), { signal });
    modalEl.querySelector("#btn-close-account-modal")?.addEventListener("click", () => this.closeAccountModal(), { signal });
    modalEl.querySelector("#btn-dismiss-account")?.addEventListener("click", () => this.closeAccountModal(), { signal });
    modalEl.addEventListener("click", (e) => {
      if (e.target === modalEl) this.closeAccountModal();
    }, { signal });

    modalEl.querySelector("#form-change-password")?.addEventListener("submit", (e) => {
      e.preventDefault();
      this.handleChangePassword();
    }, { signal });
    modalEl.querySelector("#form-change-email")?.addEventListener("submit", (e) => {
      e.preventDefault();
      this.handleChangeEmail();
    }, { signal });
  }

  _setAccountMessage(id, text, ok = false) {
    const el = this.accountModalEl?.querySelector(`#${id}`);
    if (!el) return;
    el.textContent = text;
    el.style.color = ok ? "var(--color-success)" : "var(--color-error)";
  }

  async openAccountModal(opener) {
    if (!this.accountModalEl) return;
    ["account-new-password", "account-confirm-password", "account-new-email"].forEach((id) => {
      this.accountModalEl.querySelector(`#${id}`).value = "";
    });
    this._setAccountMessage("msg-account-password", "");
    this._setAccountMessage("msg-account-email", "");

    this.accountModalEl.classList.remove("d-none");
    scrollLockManager.acquire("admin-account");
    this.accountModalA11y?.open(opener);

    const email = await getCurrentEmail();
    this.accountModalEl.querySelector("#account-current-email").textContent = email || "(chưa xác định)";
  }

  closeAccountModal() {
    this.accountModalA11y?.close();
    this.accountModalEl?.classList.add("d-none");
    scrollLockManager.release("admin-account");
  }

  async handleChangePassword() {
    const newPwd = this.accountModalEl.querySelector("#account-new-password");
    const confirmPwd = this.accountModalEl.querySelector("#account-confirm-password");
    const submit = this.accountModalEl.querySelector("#btn-submit-password");
    this._setAccountMessage("msg-account-password", "");

    if (newPwd.value.length < MIN_PASSWORD_LENGTH) {
      this._setAccountMessage("msg-account-password", `Mật khẩu mới phải có ít nhất ${MIN_PASSWORD_LENGTH} ký tự.`);
      return;
    }
    if (newPwd.value !== confirmPwd.value) {
      this._setAccountMessage("msg-account-password", "Hai lần nhập mật khẩu không khớp.");
      return;
    }

    submit.disabled = true;
    const result = await changePassword(newPwd.value);
    submit.disabled = false;

    this._setAccountMessage("msg-account-password", result.message, result.success);
    if (result.success) {
      newPwd.value = "";
      confirmPwd.value = "";
      toast.success(result.message);
    }
  }

  async handleChangeEmail() {
    const emailInput = this.accountModalEl.querySelector("#account-new-email");
    const submit = this.accountModalEl.querySelector("#btn-submit-email");
    this._setAccountMessage("msg-account-email", "");

    submit.disabled = true;
    const result = await changeEmail(emailInput.value);
    submit.disabled = false;

    this._setAccountMessage("msg-account-email", result.message, result.success);
    if (result.success) emailInput.value = "";
  }

  _setupSettingsModal(signal) {
    let modalEl = document.getElementById("modal-salon-settings");
    if (!modalEl) {
      modalEl = document.createElement("div");
      modalEl.className = "modal-overlay d-none";
      modalEl.id = "modal-salon-settings";
      modalEl.setAttribute("role", "dialog");
      modalEl.setAttribute("aria-modal", "true");
      modalEl.setAttribute("aria-labelledby", "modal-settings-title");

      modalEl.innerHTML = `
        <div class="modal-container" style="max-width: 480px;">
          <div class="modal-header">
            <h3 class="modal-title" id="modal-settings-title" data-i18n="settings.modalTitle">⚙️ Cấu Hình Thông Số Salon</h3>
            <button type="button" class="modal-close-btn" id="btn-close-settings-modal" aria-label="Đóng">&times;</button>
          </div>
          <form id="form-salon-settings" novalidate>
            <div class="modal-body">
              <div class="form-group" style="margin-bottom: var(--space-3);">
                <label class="form-label required" for="setting-salon-name" data-i18n="settings.salonName">Tên Salon:</label>
                <input type="text" id="setting-salon-name" class="form-control" autocomplete="organization">
                <span class="form-error-msg" id="err-setting-name" style="color: var(--color-error); font-size: var(--font-size-xs);"></span>
              </div>
              <div class="form-group" style="margin-bottom: var(--space-3);">
                <label class="form-label" for="setting-hotline" data-i18n="settings.hotline">Hotline liên hệ:</label>
                <input type="text" id="setting-hotline" class="form-control" autocomplete="tel">
                <span class="form-error-msg" id="err-setting-hotline" style="color: var(--color-error); font-size: var(--font-size-xs);"></span>
              </div>
              <div style="display: grid; grid-template-columns: 1fr 1fr; gap: var(--space-3); margin-bottom: var(--space-3);">
                <div class="form-group">
                  <label class="form-label required" for="setting-open-time" data-i18n="settings.openTime">Giờ mở cửa:</label>
                  <input type="time" id="setting-open-time" class="form-control">
                </div>
                <div class="form-group">
                  <label class="form-label required" for="setting-close-time" data-i18n="settings.closeTime">Giờ đóng cửa:</label>
                  <input type="time" id="setting-close-time" class="form-control">
                </div>
              </div>
              <span class="form-error-msg" id="err-setting-time" style="color: var(--color-error); font-size: var(--font-size-xs); display: block; margin-bottom: var(--space-3);"></span>
              <div style="display: grid; grid-template-columns: 1fr 1fr; gap: var(--space-3); margin-bottom: var(--space-3);">
                <div class="form-group">
                  <label class="form-label required" for="setting-slot-interval" data-i18n="settings.slotInterval">Khung giờ (phút):</label>
                  <select id="setting-slot-interval" class="form-control">
                    <option value="15">15 phút</option>
                    <option value="30">30 phút</option>
                    <option value="45">45 phút</option>
                    <option value="60">60 phút</option>
                  </select>
                </div>
                <div class="form-group">
                  <label class="form-label required" for="setting-buffer-time" data-i18n="settings.bufferTime">Đệm dọn dẹp (phút):</label>
                  <select id="setting-buffer-time" class="form-control">
                    <option value="0">0 phút</option>
                    <option value="5">5 phút</option>
                    <option value="10">10 phút</option>
                    <option value="15">15 phút</option>
                    <option value="20">20 phút</option>
                  </select>
                </div>
                <div class="form-group">
                  <label class="form-label required" for="setting-min-lead" data-i18n="settings.minLead">Đặt trước tối thiểu (phút):</label>
                  <select id="setting-min-lead" class="form-control">
                    <option value="0">0 phút</option>
                    <option value="30">30 phút</option>
                    <option value="60">60 phút</option>
                    <option value="90">90 phút</option>
                    <option value="120">120 phút</option>
                  </select>
                </div>
              </div>

              <h4 style="font-size: var(--font-size-sm); margin: var(--space-4) 0 var(--space-2);">💳 Đặt cọc & chính sách hủy</h4>
              <div style="display: grid; grid-template-columns: 1fr 1fr 1fr; gap: var(--space-3); margin-bottom: var(--space-3);">
                <div class="form-group">
                  <label class="form-label" for="setting-deposit-percent">Cọc (% tổng tiền):</label>
                  <input type="number" id="setting-deposit-percent" class="form-control" min="0" max="100" step="5">
                </div>
                <div class="form-group">
                  <label class="form-label" for="setting-hold-minutes">Giữ chỗ (phút):</label>
                  <input type="number" id="setting-hold-minutes" class="form-control" min="5" max="1440" step="5">
                </div>
                <div class="form-group">
                  <label class="form-label" for="setting-cancel-cutoff">Hủy trước (giờ):</label>
                  <input type="number" id="setting-cancel-cutoff" class="form-control" min="0" max="72" step="1">
                </div>
              </div>
              <span class="form-error-msg" id="err-setting-policy" style="color: var(--color-error); font-size: var(--font-size-xs); display: block; margin-bottom: var(--space-3);"></span>

              <h4 style="font-size: var(--font-size-sm); margin: var(--space-4) 0 var(--space-2);">🏦 Tài khoản nhận tiền (SePay)</h4>
              <p class="text-muted" style="font-size: var(--font-size-xs); margin: 0 0 var(--space-2);">Để trống để tắt thanh toán online (khách trả tại quầy). Tên ngân hàng phải khớp danh sách ngân hàng SePay hỗ trợ (ví dụ: MBBank, Vietcombank, ACB).</p>
              <div style="display: grid; grid-template-columns: 1fr 1fr; gap: var(--space-3); margin-bottom: var(--space-3);">
                <div class="form-group">
                  <label class="form-label" for="setting-bank-name">Ngân hàng:</label>
                  <input type="text" id="setting-bank-name" class="form-control" autocomplete="off">
                </div>
                <div class="form-group">
                  <label class="form-label" for="setting-bank-account">Số tài khoản:</label>
                  <input type="text" id="setting-bank-account" class="form-control" inputmode="numeric" autocomplete="off">
                </div>
              </div>
              <div class="form-group" style="margin-bottom: var(--space-3);">
                <label class="form-label" for="setting-bank-account-name">Tên chủ tài khoản:</label>
                <input type="text" id="setting-bank-account-name" class="form-control" autocomplete="off">
              </div>
              <span class="form-error-msg" id="err-setting-bank" style="color: var(--color-error); font-size: var(--font-size-xs); display: block;"></span>
            </div>
            <div class="modal-footer">
              <button type="button" class="btn btn-outline" id="btn-cancel-settings">Đóng</button>
              <button type="submit" class="btn btn-primary" id="btn-save-settings" data-i18n="settings.saveBtn">Lưu Cấu Hình</button>
            </div>
          </form>
        </div>
      `;

      const modalRoot = document.getElementById("admin-modal-root") || document.body;
      modalRoot.appendChild(modalEl);
      translatePage(modalEl);
    }

    this.settingsModalEl = modalEl;
    this.settingsModalA11y = createModalA11y(modalEl, () => this.closeSettingsModal());

    const btnOpen = this.container.querySelector('[data-action="salon-settings"]');
    btnOpen?.addEventListener("click", (e) => this.openSettingsModal(e.currentTarget), { signal });

    const btnClose = modalEl.querySelector("#btn-close-settings-modal");
    const btnCancel = modalEl.querySelector("#btn-cancel-settings");
    btnClose?.addEventListener("click", () => this.closeSettingsModal(), { signal });
    btnCancel?.addEventListener("click", () => this.closeSettingsModal(), { signal });

    modalEl.addEventListener(
      "click",
      (e) => {
        if (e.target === modalEl) this.closeSettingsModal();
      },
      { signal }
    );

    const form = modalEl.querySelector("#form-salon-settings");
    form?.addEventListener(
      "submit",
      (e) => {
        e.preventDefault();
        this.handleSaveSettings();
      },
      { signal }
    );

    window.addEventListener(
      "keydown",
      (e) => {
        if (e.key === "Escape" && this.settingsModalEl && !this.settingsModalEl.classList.contains("d-none")) {
          this.closeSettingsModal();
        }
      },
      { signal }
    );
  }

  openSettingsModal(opener) {
    if (!this.settingsModalEl) return;
    const settings = store.getSettings();

    const nameInput = this.settingsModalEl.querySelector("#setting-salon-name");
    const hotlineInput = this.settingsModalEl.querySelector("#setting-hotline");
    const openTimeInput = this.settingsModalEl.querySelector("#setting-open-time");
    const closeTimeInput = this.settingsModalEl.querySelector("#setting-close-time");
    const intervalSelect = this.settingsModalEl.querySelector("#setting-slot-interval");
    const bufferSelect = this.settingsModalEl.querySelector("#setting-buffer-time");

    const errName = this.settingsModalEl.querySelector("#err-setting-name");
    const errHotline = this.settingsModalEl.querySelector("#err-setting-hotline");
    const errTime = this.settingsModalEl.querySelector("#err-setting-time");

    if (errName) errName.textContent = "";
    if (errHotline) errHotline.textContent = "";
    if (errTime) errTime.textContent = "";
    this.settingsModalEl.querySelector("#err-setting-policy").textContent = "";
    this.settingsModalEl.querySelector("#err-setting-bank").textContent = "";

    this.settingsModalEl.querySelector("#setting-deposit-percent").value = String(settings.depositPercent ?? 30);
    this.settingsModalEl.querySelector("#setting-hold-minutes").value = String(settings.holdMinutes ?? 15);
    this.settingsModalEl.querySelector("#setting-cancel-cutoff").value = String(settings.cancelCutoffHours ?? 2);
    this.settingsModalEl.querySelector("#setting-bank-name").value = settings.bankName || "";
    this.settingsModalEl.querySelector("#setting-bank-account").value = settings.bankAccount || "";
    this.settingsModalEl.querySelector("#setting-bank-account-name").value = settings.bankAccountName || "";

    if (nameInput) nameInput.value = settings.name || "BongBeauty Spa & Salon";
    if (hotlineInput) hotlineInput.value = settings.hotline || "";
    if (openTimeInput) openTimeInput.value = settings.openTime || "09:00";
    if (closeTimeInput) closeTimeInput.value = settings.closeTime || "20:00";
    if (intervalSelect) intervalSelect.value = String(settings.slotInterval || 30);
    if (bufferSelect) bufferSelect.value = String(settings.bufferTime !== undefined ? settings.bufferTime : 10);
    const minLeadSelect = this.settingsModalEl.querySelector("#setting-min-lead");
    if (minLeadSelect) minLeadSelect.value = String(settings.minLeadMinutes !== undefined ? settings.minLeadMinutes : 60);

    this.settingsModalEl.classList.remove("d-none");
    scrollLockManager.acquire("admin-salon-settings");
    this.settingsModalA11y?.open(opener);
  }

  closeSettingsModal() {
    this.settingsModalA11y?.close();
    this.settingsModalEl?.classList.add("d-none");
    scrollLockManager.release("admin-salon-settings");
  }

  async handleSaveSettings() {
    if (!this.settingsModalEl) return;

    const nameInput = this.settingsModalEl.querySelector("#setting-salon-name");
    const hotlineInput = this.settingsModalEl.querySelector("#setting-hotline");
    const openTimeInput = this.settingsModalEl.querySelector("#setting-open-time");
    const closeTimeInput = this.settingsModalEl.querySelector("#setting-close-time");
    const intervalSelect = this.settingsModalEl.querySelector("#setting-slot-interval");
    const bufferSelect = this.settingsModalEl.querySelector("#setting-buffer-time");

    const errName = this.settingsModalEl.querySelector("#err-setting-name");
    const errHotline = this.settingsModalEl.querySelector("#err-setting-hotline");
    const errTime = this.settingsModalEl.querySelector("#err-setting-time");

    if (errName) errName.textContent = "";
    if (errHotline) errHotline.textContent = "";
    if (errTime) errTime.textContent = "";

    const name = (nameInput?.value || "").trim();
    const hotline = (hotlineInput?.value || "").trim();
    const openTime = openTimeInput?.value || "09:00";
    const closeTime = closeTimeInput?.value || "20:00";
    const slotInterval = Number(intervalSelect?.value) || 30;
    const bufferTime = Number(bufferSelect?.value) || 0;
    const minLeadMinutes = Number(this.settingsModalEl.querySelector("#setting-min-lead")?.value ?? 60);

    // 1. Validation Tên
    if (!name) {
      if (errName) errName.textContent = t("settings.errNameRequired") || "Tên salon không được để trống.";
      return;
    }

    // 2. Validation Giờ mở/đóng cửa
    const toMins = (tStr) => {
      const [h, m] = (tStr || "00:00").split(":").map(Number);
      return h * 60 + (m || 0);
    };

    if (toMins(closeTime) <= toMins(openTime)) {
      if (errTime) errTime.textContent = t("settings.errInvalidTime") || "Giờ đóng cửa phải sau giờ mở cửa trong cùng ngày.";
      return;
    }

    // 3. Validation Slot Interval & Buffer Time
    const allowedIntervals = [15, 30, 45, 60];
    const allowedBuffers = [0, 5, 10, 15, 20];
    const allowedLeads = [0, 30, 60, 90, 120];
    if (!allowedIntervals.includes(slotInterval) || !allowedBuffers.includes(bufferTime) || !allowedLeads.includes(minLeadMinutes)) {
      toast.error("Thông số khung giờ hoặc thời gian đệm không nằm trong danh mục hỗ trợ.");
      return;
    }

    // 4. Đặt cọc, giữ chỗ, chính sách hủy, tài khoản nhận tiền
    const errPolicy = this.settingsModalEl.querySelector("#err-setting-policy");
    const errBank = this.settingsModalEl.querySelector("#err-setting-bank");
    errPolicy.textContent = "";
    errBank.textContent = "";

    const depositPercent = Number(this.settingsModalEl.querySelector("#setting-deposit-percent").value);
    const holdMinutes = Number(this.settingsModalEl.querySelector("#setting-hold-minutes").value);
    const cancelCutoffHours = Number(this.settingsModalEl.querySelector("#setting-cancel-cutoff").value);
    if (!Number.isInteger(depositPercent) || depositPercent < 0 || depositPercent > 100) {
      errPolicy.textContent = "Tỷ lệ cọc phải là số nguyên từ 0 đến 100.";
      return;
    }
    if (!Number.isInteger(holdMinutes) || holdMinutes < 5 || holdMinutes > 1440) {
      errPolicy.textContent = "Thời gian giữ chỗ phải từ 5 đến 1440 phút.";
      return;
    }
    if (!Number.isInteger(cancelCutoffHours) || cancelCutoffHours < 0 || cancelCutoffHours > 72) {
      errPolicy.textContent = "Số giờ được hủy trước giờ hẹn phải từ 0 đến 72.";
      return;
    }

    const bankName = this.settingsModalEl.querySelector("#setting-bank-name").value.trim();
    const bankAccount = this.settingsModalEl.querySelector("#setting-bank-account").value.replace(/\s/g, "");
    const bankAccountName = this.settingsModalEl.querySelector("#setting-bank-account-name").value.trim();
    if ((bankName && !bankAccount) || (!bankName && bankAccount)) {
      errBank.textContent = "Cần nhập đủ cả Ngân hàng và Số tài khoản (hoặc để trống cả hai để tắt thanh toán online).";
      return;
    }
    if (bankAccount && !/^\d{6,20}$/.test(bankAccount)) {
      errBank.textContent = "Số tài khoản chỉ gồm 6–20 chữ số.";
      return;
    }

    // 5. Cập nhật qua store
    const saveBtn = this.settingsModalEl.querySelector("#btn-save-settings");
    if (saveBtn) saveBtn.disabled = true;
    const saved = await store.updateSettings({
      name,
      hotline,
      openTime,
      closeTime,
      slotInterval,
      bufferTime,
      minLeadMinutes,
      depositPercent,
      holdMinutes,
      cancelCutoffHours,
      bankName,
      bankAccount,
      bankAccountName
    });
    if (saveBtn) saveBtn.disabled = false;

    if (!saved) {
      toast.error(store.lastError?.message || "Không thể lưu cấu hình. Vui lòng thử lại.");
      return;
    }

    toast.success(t("settings.saveSuccess") || "Cập nhật cấu hình salon thành công!");
    this.closeSettingsModal();
  }

  /**
   * Cập nhật tiêu đề trang động
   * @param {string} titleText Tiêu đề hiển thị mặc định
   * @param {string} i18nKey Khóa dịch đa ngôn ngữ nếu có
   */
  setTitle(titleText, i18nKey = null) {
    if (!this.titleEl) return;
    if (i18nKey) {
      this.titleEl.setAttribute("data-i18n", i18nKey);
      this.titleEl.textContent = t(i18nKey) || titleText;
    } else {
      this.titleEl.removeAttribute("data-i18n");
      this.titleEl.textContent = titleText;
    }
  }

  _updateLangButtons(lang) {
    const viBtn = this.container.querySelector('[data-lang="vi"]');
    const enBtn = this.container.querySelector('[data-lang="en"]');
    if (viBtn && enBtn) {
      if (lang === "vi") {
        viBtn.className = "btn btn-sm btn-primary";
        enBtn.className = "btn btn-sm btn-outline";
      } else {
        viBtn.className = "btn btn-sm btn-outline";
        enBtn.className = "btn btn-sm btn-primary";
      }
    }
  }
}
