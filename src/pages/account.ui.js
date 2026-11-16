/**
 * BONG BEAUTY SALON — GIAO DIỆN TÀI KHOẢN KHÁCH (trang đặt lịch)
 * Phạm vi: Tầng Giao diện, chỉ chế độ Supabase.
 * Mục đích: nút tài khoản ở header; hộp thoại Đăng nhập / Đăng ký; hộp thoại Hồ sơ (sửa tên, SĐT, đăng xuất).
 * Dựng bằng DOM API (textContent) nên không có nguy cơ XSS. Logic tài khoản nằm ở services/account.service.js.
 */

import { modal } from "../components/modal.js";
import { toast } from "../components/toast.js";
import { createNotificationBell } from "../components/notification-bell.js";
import { toggleTheme, THEME_ICONS } from "../components/app-header.js";
import { getAccount, getAccountStatus, refreshAccount, loginWithPassword, registerCustomer, saveProfile, logout } from "../services/account.service.js";
import { ROLES, MIN_PASSWORD_LENGTH, homePathForRole } from "../lib/auth.js";
import { t } from "../locales/i18n.js";

const ROLE_LABELS = {
  [ROLES.ADMIN]: "Quản trị viên",
  [ROLES.STAFF]: "Nhân viên",
  [ROLES.CUSTOMER]: "Khách hàng"
};

function el(tag, props = {}, children = []) {
  const node = document.createElement(tag);
  Object.entries(props).forEach(([key, value]) => {
    if (key === "style") node.setAttribute("style", value);
    else if (key === "class") node.className = value;
    else if (key === "text") node.textContent = value;
    else node.setAttribute(key, value);
  });
  children.forEach((child) => node.appendChild(child));
  return node;
}

function field(labelText, id, inputProps) {
  const input = el("input", { id, class: "form-input", ...inputProps });
  return {
    input,
    group: el("div", { class: "form-group", style: "margin-bottom: var(--space-3);" }, [
      el("label", { class: "form-label", for: id, text: labelText }),
      input
    ])
  };
}

function messageBox() {
  return el("p", { role: "alert", class: "d-none", style: "font-size: var(--font-size-sm); margin: 0 0 var(--space-3);" });
}

function showMessage(box, text, kind = "error") {
  box.textContent = text;
  box.style.color = kind === "error" ? "var(--color-error)" : "var(--color-success, #15803D)";
  box.classList.toggle("d-none", !text);
}

/** Chữ cái viết tắt trong ảnh tròn của nút tài khoản */
function initials(profile) {
  const base = (profile?.fullName || "").trim() || (profile?.email || "?");
  return base.split(/\s+/).map((w) => w[0]).join("").slice(-2).toUpperCase() || "?";
}

/** Tên ngắn hiển thị trên nút header */
export function shortName(profile) {
  const base = (profile?.fullName || "").trim() || (profile?.email || "").split("@")[0] || "Tài khoản";
  return base.length > 14 ? `${base.slice(0, 13)}…` : base;
}

export class AccountUI {
  /**
   * @param {{ mountEl: HTMLElement|null, onOpenMyBookings?: () => void, onLoggedOut?: () => void, navigate?: (url: string) => void }} options
   *   navigate: chuyển trang sau khi admin/nhân viên đăng nhập (mặc định window.location.assign; test truyền hàm giả)
   */
  constructor({ mountEl, onOpenMyBookings, onOpenVouchers, onOpenSupport, onLoggedOut, navigate } = {}) {
    this.navigate = navigate || ((url) => window.location.assign(url));
    this.onOpenVouchers = onOpenVouchers || (() => {});
    this.onOpenSupport = onOpenSupport || null; // không truyền thì không hiện nút Liên hệ admin
    this.mountEl = mountEl;
    this.onOpenMyBookings = onOpenMyBookings || (() => {});
    this.onLoggedOut = onLoggedOut || (() => {});
  }

  /** Vẽ nút ở header theo trạng thái đăng nhập */
  renderHeader(profile = getAccount()) {
    if (!this.mountEl) return;
    this.mountEl.closest(".app-header")?.classList.toggle("is-signed-in", Boolean(profile)); // CSS ẩn nút sáng/tối ở header khi đã có menu tài khoản
    this.bell?.destroy(); // dừng hỏi lại thông báo của tài khoản cũ trước khi vẽ lại
    this.bell = null;
    this.mountEl.innerHTML = "";
    if (!profile) {
      const state = getAccountStatus();
      if (state === "loading") {
        // Máy còn phiên đã lưu, đang xác nhận: giữ chỗ, KHÔNG nháy nút Đăng nhập
        this.mountEl.appendChild(el("span", { class: "sh-skeleton ah-account-wait", "aria-busy": "true", role: "status", "aria-label": t("shell.account.loading") }));
        return;
      }
      if (state === "error") {
        // Đọc tài khoản lỗi nhưng phiên có thể vẫn còn: cho thử lại thay vì bắt đăng nhập
        const retry = el("button", { type: "button", class: "sh-pill", id: "btn-account-retry", text: t("shell.account.retry") });
        retry.addEventListener("click", async () => {
          retry.disabled = true;
          await refreshAccount();
          if (!getAccount() && getAccountStatus() === "error") retry.disabled = false;
        });
        this.mountEl.appendChild(retry);
        return;
      }
      const login = el("button", { type: "button", class: "sh-pill", id: "btn-account-login", text: t("shell.account.login") });
      login.addEventListener("click", () => this.openAuthModal());
      this.mountEl.appendChild(login);
      return;
    }
    this.bell = createNotificationBell();
    this.mountEl.appendChild(this.bell.root);
    if (profile.role !== ROLES.CUSTOMER) {
      const isAdmin = profile.role === ROLES.ADMIN;
      this.mountEl.appendChild(
        el("a", { href: isAdmin ? "/admin" : "/staff/", class: "sh-pill role-pill", id: "btn-role-entry", text: t(isAdmin ? "shell.account.roleAdmin" : "shell.account.roleStaff") })
      );
    }
    const btn = el(
      "button",
      { type: "button", class: "ah-avatar-btn", id: "btn-account-menu", title: profile.email, "aria-haspopup": "menu", "aria-expanded": "false" },
      [el("span", { class: "ah-avatar", "aria-hidden": "true", text: initials(profile) }), el("span", { class: "ah-avatar-name", text: shortName(profile) })]
    );
    const menu = this.buildMenu(profile);
    const setOpen = (open) => {
      menu.hidden = !open;
      btn.setAttribute("aria-expanded", String(open));
    };
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      setOpen(menu.hidden);
    });
    menu.addEventListener("click", (e) => {
      if (e.target.closest("a, button")) setOpen(false);
    });
    this.closeMenu = () => setOpen(false);
    this.mountEl.appendChild(btn);
    this.mountEl.appendChild(menu);
    this.bindDismiss();
  }

  /** Đóng menu thả xuống khi bấm ra ngoài hoặc nhấn Escape (đăng ký một lần cho mỗi AccountUI) */
  bindDismiss() {
    if (this.dismissBound) return;
    this.dismissBound = true;
    document.addEventListener("click", (e) => {
      if (this.mountEl && !this.mountEl.contains(e.target)) this.closeMenu?.();
    });
    document.addEventListener("keydown", (e) => e.key === "Escape" && this.closeMenu?.());
  }

  /** Menu tài khoản: nút to theo vai trò (vào quản trị/cổng nhân viên), trang của tôi, đăng xuất */
  buildMenu(profile) {
    const roleKey = profile.role === ROLES.ADMIN ? "roleAdmin" : profile.role === ROLES.STAFF ? "roleStaff" : "roleCustomer";
    const menu = el("div", { class: "ah-menu", id: "account-menu", role: "menu", hidden: "hidden" }, [
      el("div", { class: "ah-menu-head" }, [
        el("div", { class: "ah-menu-name", text: profile.fullName || profile.email }),
        el("div", { class: "ah-menu-role", text: t(`shell.account.${roleKey}`) })
      ])
    ]);
    const link = (href, id, text, variant = "") => menu.appendChild(el("a", { href, id, class: `sh-pill ${variant}`.trim(), role: "menuitem", text }));
    const action = (id, text, onClick, variant = "sh-pill--quiet") => {
      const b = el("button", { type: "button", id, class: `sh-pill ${variant}`, role: "menuitem", text });
      b.addEventListener("click", onClick);
      menu.appendChild(b);
    };

    if (profile.role === ROLES.ADMIN) link("/admin", "menu-open-admin", t("shell.account.openAdmin"));
    if (profile.role === ROLES.STAFF) {
      link("/staff/", "menu-open-staff", t("shell.account.openStaff"));
      if (profile.staffId) link(`/team?s=${encodeURIComponent(profile.staffId)}`, "menu-public-profile", t("shell.account.publicProfile"), "sh-pill--ghost");
      link("/chat", "menu-chat", t("shell.account.chat"), "sh-pill--ghost");
    }
    if (profile.role === ROLES.CUSTOMER) {
      link("/me", "menu-my-page", t("shell.account.myPage"));
      link("/chat", "menu-chat", t("shell.account.chat"), "sh-pill--ghost");
      action("menu-my-bookings", t("shell.nav.myBookings"), () => this.onOpenMyBookings(), "sh-pill--ghost");
    }
    menu.appendChild(el("hr"));
    // Đổi sáng/tối nằm trong menu để thanh đầu gọn; icon mặt trời/trăng do CSS chọn theo data-theme
    const themeItem = el("button", { type: "button", id: "menu-theme", class: "sh-pill sh-pill--quiet ah-theme", role: "menuitem" }, [el("span", { text: t("shell.account.theme") })]);
    themeItem.insertAdjacentHTML("beforeend", THEME_ICONS);
    themeItem.addEventListener("click", () => toggleTheme());
    menu.appendChild(themeItem);
    action("menu-logout", t("shell.account.logout"), async () => {
      await logout();
      toast.info("Đã đăng xuất.");
      this.onLoggedOut();
    });
    return menu;
  }

  /**
   * Hộp thoại Đăng nhập / Đăng ký.
   * @param {{ tab?: "login"|"register", notice?: string }} [options] notice: dòng giải thích (ví dụ "Đăng nhập để hoàn tất đặt lịch")
   * @returns {Promise<object|null>} hồ sơ nếu đăng nhập/đăng ký xong, null nếu khách đóng hộp thoại
   */
  openAuthModal({ tab = "login", notice = "" } = {}) {
    return new Promise((resolve) => {
      let settled = false;
      const finish = (value) => {
        if (settled) return;
        settled = true;
        resolve(value);
      };

      const root = el("div", { class: "auth-dialog" });
      if (notice) {
        root.appendChild(
          el("p", {
            text: notice,
            style: "margin: 0 0 var(--space-3); padding: var(--space-2) var(--space-3); background: rgba(197, 168, 128, 0.12); border: 1px solid var(--color-gold, #C5A880); border-radius: var(--radius-md); font-size: var(--font-size-sm);"
          })
        );
      }

      const tabLogin = el("button", { type: "button", class: "auth-tab", id: "auth-tab-login", text: "Đăng nhập" });
      const tabRegister = el("button", { type: "button", class: "auth-tab", id: "auth-tab-register", text: "Tạo tài khoản" });
      root.appendChild(el("div", { class: "auth-tabs" }, [tabLogin, tabRegister]));

      /* ---- Form đăng nhập ---- */
      const loginEmail = field("Email", "auth-login-email", { type: "email", autocomplete: "username", required: "required" });
      const loginPass = field("Mật khẩu", "auth-login-password", { type: "password", autocomplete: "current-password", required: "required" });
      const loginMsg = messageBox();
      const loginSubmit = el("button", { type: "submit", class: "btn btn-luxury-gold btn-block", text: "Đăng nhập" });
      const loginForm = el("form", { id: "auth-login-form", novalidate: "novalidate" }, [loginEmail.group, loginPass.group, loginMsg, loginSubmit]);

      /* ---- Form đăng ký ---- */
      const regName = field("Họ và tên", "auth-reg-name", { type: "text", autocomplete: "name", required: "required" });
      const regPhone = field("Số điện thoại", "auth-reg-phone", { type: "tel", autocomplete: "tel", placeholder: "0901234567", required: "required" });
      const regEmail = field("Email", "auth-reg-email", { type: "email", autocomplete: "email", required: "required" });
      const regPass = field(`Mật khẩu (tối thiểu ${MIN_PASSWORD_LENGTH} ký tự)`, "auth-reg-password", { type: "password", autocomplete: "new-password", required: "required" });
      const regMsg = messageBox();
      const regSubmit = el("button", { type: "submit", class: "btn btn-luxury-gold btn-block", text: "Tạo tài khoản" });
      const regForm = el("form", { id: "auth-register-form", novalidate: "novalidate" }, [
        regName.group, regPhone.group, regEmail.group, regPass.group, regMsg, regSubmit
      ]);

      root.appendChild(loginForm);
      root.appendChild(regForm);

      const showTab = (name) => {
        const isLogin = name === "login";
        loginForm.classList.toggle("d-none", !isLogin);
        regForm.classList.toggle("d-none", isLogin);
        tabLogin.classList.toggle("is-active", isLogin);
        tabRegister.classList.toggle("is-active", !isLogin);
        setTimeout(() => (isLogin ? loginEmail.input : regName.input).focus(), 0);
      };
      tabLogin.addEventListener("click", () => showTab("login"));
      tabRegister.addEventListener("click", () => showTab("register"));

      const backdrop = modal.open({
        title: "Tài khoản BongBeauty",
        content: root,
        actions: [],
        onClose: () => finish(null)
      });
      const close = (value) => {
        finish(value);
        modal.close(backdrop);
      };

      loginForm.addEventListener("submit", async (e) => {
        e.preventDefault();
        showMessage(loginMsg, "");
        if (!loginEmail.input.value.trim() || !loginPass.input.value) {
          showMessage(loginMsg, "Vui lòng nhập email và mật khẩu.");
          return;
        }
        loginSubmit.disabled = true;
        loginSubmit.textContent = "Đang đăng nhập...";
        const res = await loginWithPassword(loginEmail.input.value, loginPass.input.value);
        loginSubmit.disabled = false;
        loginSubmit.textContent = "Đăng nhập";
        if (res.success) {
          toast.success(`Xin chào ${res.profile.fullName || res.profile.email}!`);
          close(res.profile);
          // Admin / nhân viên đăng nhập => đưa thẳng tới giao diện của họ (khách ở lại trang đặt lịch)
          if (res.profile.role !== ROLES.CUSTOMER) this.navigate(homePathForRole(res.profile.role));
          return;
        }
        showMessage(loginMsg, res.message || "Không thể đăng nhập lúc này. Vui lòng thử lại.");
        loginPass.input.value = "";
        loginPass.input.focus();
      });

      regForm.addEventListener("submit", async (e) => {
        e.preventDefault();
        showMessage(regMsg, "");
        regSubmit.disabled = true;
        regSubmit.textContent = "Đang tạo tài khoản...";
        const res = await registerCustomer({
          fullName: regName.input.value,
          phone: regPhone.input.value,
          email: regEmail.input.value,
          password: regPass.input.value
        });
        regSubmit.disabled = false;
        regSubmit.textContent = "Tạo tài khoản";

        if (!res.success) {
          showMessage(regMsg, res.message || "Không thể tạo tài khoản lúc này. Vui lòng thử lại.");
          return;
        }
        if (res.needsConfirm) {
          // Chưa có phiên: chuyển sang tab đăng nhập, điền sẵn email và nhắc bấm liên kết xác nhận
          loginEmail.input.value = regEmail.input.value.trim();
          showTab("login");
          showMessage(loginMsg, res.message, "info");
          return;
        }
        if (res.profileWarning) toast.info(`Tài khoản đã tạo nhưng chưa lưu được hồ sơ: ${res.profileWarning}`);
        toast.success("Đã tạo tài khoản và đăng nhập.");
        close(res.profile || getAccount());
      });

      showTab(tab === "register" ? "register" : "login");
    });
  }

  /** Hộp thoại Hồ sơ: xem email/vai trò, sửa họ tên + SĐT, mở "Lịch của tôi", đăng xuất */
  openAccountModal() {
    const profile = getAccount();
    if (!profile) return this.openAuthModal();

    const root = el("div", { class: "auth-dialog" });
    root.appendChild(
      el("div", { style: "margin-bottom: var(--space-3); font-size: var(--font-size-sm);" }, [
        el("div", { text: profile.email, id: "account-email", style: "font-weight: 600; word-break: break-all;" }),
        el("div", { text: ROLE_LABELS[profile.role] || profile.role, style: "color: var(--color-gray-500);" })
      ])
    );

    const name = field("Họ và tên", "profile-name", { type: "text", autocomplete: "name" });
    const phone = field("Số điện thoại", "profile-phone", { type: "tel", autocomplete: "tel", placeholder: "0901234567" });
    name.input.value = profile.fullName;
    phone.input.value = profile.phone;
    const msg = messageBox();
    const save = el("button", { type: "submit", class: "btn btn-luxury-gold btn-block", text: "Lưu thay đổi" });
    const form = el("form", { id: "profile-form", novalidate: "novalidate" }, [name.group, phone.group, msg, save]);
    root.appendChild(form);

    const links = el("div", { style: "display: flex; gap: var(--space-2); flex-wrap: wrap; margin-top: var(--space-4);" });
    if (profile.role === ROLES.CUSTOMER) {
      const mine = el("button", { type: "button", class: "btn btn-sm btn-outline", id: "profile-open-bookings", text: "📅 Lịch của tôi" });
      links.appendChild(mine);
      mine.addEventListener("click", () => {
        modal.close(backdrop);
        this.onOpenMyBookings();
      });
      const vouchers = el("button", { type: "button", class: "btn btn-sm btn-outline", id: "profile-open-vouchers", text: "🎟 Voucher của tôi" });
      links.appendChild(vouchers);
      vouchers.addEventListener("click", () => {
        modal.close(backdrop);
        this.onOpenVouchers();
      });
      if (this.onOpenSupport) {
        const support = el("button", { type: "button", class: "btn btn-sm btn-outline", id: "profile-open-support", text: "✉ Liên hệ admin" });
        links.appendChild(support);
        support.addEventListener("click", () => {
          modal.close(backdrop);
          this.onOpenSupport();
        });
      }
    }
    if (profile.role === ROLES.ADMIN) {
      links.appendChild(el("a", { href: "/admin", class: "btn btn-luxury-gold btn-block", text: "Vào trang quản trị" }));
    }
    if (profile.role === ROLES.STAFF) {
      links.appendChild(el("a", { href: "/staff/", class: "btn btn-luxury-gold btn-block", id: "profile-open-staff", text: "Vào cổng nhân viên" }));
    }
    root.appendChild(links);

    const backdrop = modal.open({
      title: "Tài khoản của tôi",
      content: root,
      actions: [
        {
          label: "Đăng xuất",
          className: "btn btn-outline",
          onClick: async () => {
            await logout();
            toast.info("Đã đăng xuất.");
            this.onLoggedOut();
          }
        },
        { label: "Đóng", className: "btn btn-luxury-gold" }
      ]
    });

    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      showMessage(msg, "");
      save.disabled = true;
      save.textContent = "Đang lưu...";
      const res = await saveProfile({ fullName: name.input.value, phone: phone.input.value });
      save.disabled = false;
      save.textContent = "Lưu thay đổi";
      if (res.success) showMessage(msg, "Đã lưu hồ sơ.", "info");
      else showMessage(msg, res.message || "Không thể lưu hồ sơ lúc này. Vui lòng thử lại.");
    });
    return backdrop;
  }
}
