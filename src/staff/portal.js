/**
 * BONG BEAUTY SALON — CỔNG NHÂN VIÊN (STAFF PORTAL)
 * Phạm vi: trang /staff/, chỉ chế độ Supabase, thiết kế cho điện thoại của thợ.
 * Luồng: chưa đăng nhập -> form đăng nhập; đăng nhập nhưng không phải vai trò staff -> báo sai tài khoản;
 *        đúng staff -> danh sách lịch ĐƯỢC GIAO (Hôm nay / Sắp tới / Lịch sử) với nút "Khách đã đến" -> "Hoàn thành".
 * Dựng bằng DOM API (textContent) nên không có nguy cơ XSS. Quyền thật do server (RLS + RPC) kiểm tra.
 */

import { isRemote } from "../core/config.js";
import { startAccount, getAccount, onAccountChange, loginWithPassword, logout } from "../services/account.service.js";
import { ROLES, homePathForRole } from "../lib/auth.js";
import { staffPortalService, groupAppointments, nextActionFor } from "../services/staff-portal.service.js";
import { formatDate, formatCurrency } from "../utils/formatters.js";
import { getSalonNow } from "../utils/helpers.js";
import { toast } from "../components/toast.js";

const STATUS_LABELS = {
  pending: "Chờ xác nhận",
  confirmed: "Đã xác nhận",
  checked_in: "Khách đã đến",
  completed: "Hoàn thành",
  cancelled: "Đã hủy",
  no_show: "Khách không đến"
};

const TABS = [
  { id: "today", label: "Hôm nay", empty: "Hôm nay chưa có lịch nào được giao cho bạn." },
  { id: "upcoming", label: "Sắp tới", empty: "Chưa có lịch sắp tới." },
  { id: "history", label: "Lịch sử", empty: "Chưa có lịch đã qua hoặc đã kết thúc." }
];

const CONFIRM_WINDOW_MS = 4000;

function el(tag, props = {}, children = []) {
  const node = document.createElement(tag);
  Object.entries(props).forEach(([key, value]) => {
    if (key === "class") node.className = value;
    else if (key === "text") node.textContent = value;
    else node.setAttribute(key, value);
  });
  children.forEach((child) => child && node.appendChild(child));
  return node;
}

/** Nhãn thanh toán ngắn cho thợ biết có cần thu tiền tại quầy không */
export function paymentLabel(apt) {
  if (apt.paymentStatus === "paid") return "Đã thanh toán đủ";
  if (apt.paymentStatus === "partially_paid") return `Đã cọc ${formatCurrency(apt.paidAmount)}`;
  if (Number(apt.depositAmount) > 0 && apt.status !== "cancelled") return "Chờ khách đặt cọc";
  return "Thanh toán tại quầy";
}

export class StaffPortal {
  /** @param {{ root: HTMLElement, pollMs?: number, navigate?: (url: string) => void }} options */
  constructor({ root, pollMs = 20000, navigate }) {
    this.navigate = navigate || ((url) => window.location.assign(url));
    this.root = root;
    this.pollMs = pollMs;
    this.tab = "today";
    this.appointments = [];
    this.pollTimer = null;
    this.confirmId = null;
    this.confirmTimer = null;
    this.updatedAt = null;
    this.lastError = "";
    this.dom = {};
  }

  async start() {
    if (!isRemote()) {
      this.renderMessage("Cổng nhân viên chỉ hoạt động khi hệ thống đã kết nối Supabase.");
      return;
    }
    this.renderMessage("Đang tải...");
    await startAccount();
    this.route();
    onAccountChange(() => this.route());
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible" && this.dom.list) this.refresh();
    });
  }

  stopPolling() {
    clearInterval(this.pollTimer);
    this.pollTimer = null;
  }

  route() {
    this.stopPolling();
    const profile = getAccount();
    if (!profile) return this.renderLogin();
    if (profile.role !== ROLES.STAFF || !profile.staffId) return this.renderWrongRole(profile);

    this.renderShell(profile);
    this.refresh();
    this.pollTimer = setInterval(() => {
      if (document.visibilityState === "visible") this.refresh();
    }, this.pollMs);
  }

  /* ---------------- Màn hình phụ ---------------- */

  mountCard(children) {
    this.dom = {};
    this.root.innerHTML = "";
    this.root.appendChild(el("div", { class: "sp-center" }, [el("div", { class: "sp-card" }, children)]));
  }

  renderMessage(text) {
    this.mountCard([el("h1", { class: "sp-title", text: "BongBeauty · Nhân viên" }), el("p", { class: "sp-muted", text: text })]);
  }

  renderLogin() {
    const email = el("input", { id: "sp-email", type: "email", class: "sp-input", autocomplete: "username", required: "required" });
    const pass = el("input", { id: "sp-password", type: "password", class: "sp-input", autocomplete: "current-password", required: "required" });
    const error = el("p", { class: "sp-error sp-hidden", role: "alert" });
    const submit = el("button", { type: "submit", class: "sp-btn sp-btn-primary", text: "Đăng nhập" });
    const group = (label, id, input) => el("div", { class: "sp-field" }, [el("label", { for: id, text: label }), input]);
    const form = el("form", { id: "sp-login-form", novalidate: "novalidate" }, [group("Email", "sp-email", email), group("Mật khẩu", "sp-password", pass), error, submit]);

    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      error.classList.add("sp-hidden");
      if (!email.value.trim() || !pass.value) {
        error.textContent = "Vui lòng nhập email và mật khẩu.";
        error.classList.remove("sp-hidden");
        return;
      }
      submit.disabled = true;
      submit.textContent = "Đang đăng nhập...";
      const res = await loginWithPassword(email.value, pass.value);
      // Đăng nhập đúng nhưng không phải thợ (admin / khách): đưa tới giao diện của họ thay vì màn "sai tài khoản"
      if (res.success && res.profile?.role !== ROLES.STAFF) {
        this.navigate(homePathForRole(res.profile?.role));
        return;
      }
      if (!res.success) {
        submit.disabled = false;
        submit.textContent = "Đăng nhập";
        pass.value = "";
        error.textContent = res.message || "Không thể đăng nhập lúc này. Vui lòng thử lại.";
        error.classList.remove("sp-hidden");
      }
      // Thành công: onAccountChange -> route() tự vẽ cổng
    });

    this.mountCard([
      el("h1", { class: "sp-title", text: "BongBeauty · Nhân viên" }),
      el("p", { class: "sp-muted", text: "Đăng nhập bằng tài khoản được salon cấp quyền nhân viên." }),
      form
    ]);
    setTimeout(() => email.focus(), 0);
  }

  renderWrongRole(profile) {
    const where =
      profile.role === ROLES.ADMIN
        ? el("a", { class: "sp-btn", href: "/admin", text: "Vào trang quản trị" })
        : el("a", { class: "sp-btn", href: "/booking.html", text: "Về trang đặt lịch" });
    const out = el("button", { type: "button", class: "sp-btn sp-btn-primary", id: "sp-logout", text: "Đăng xuất" });
    out.addEventListener("click", () => logout());
    this.mountCard([
      el("h1", { class: "sp-title", text: "BongBeauty · Nhân viên" }),
      el("p", { class: "sp-muted", text: `Tài khoản ${profile.email} chưa được cấp quyền nhân viên. Hãy liên hệ chủ salon, hoặc đăng xuất và dùng tài khoản khác.` }),
      el("div", { class: "sp-actions" }, [where, out])
    ]);
  }

  /* ---------------- Cổng chính ---------------- */

  renderShell(profile) {
    this.root.innerHTML = "";
    this.dom = {
      status: el("p", { class: "sp-status", role: "status" }),
      list: el("div", { class: "sp-list", id: "sp-list" }),
      tabs: el("div", { class: "sp-tabs", role: "tablist" })
    };

    const out = el("button", { type: "button", class: "sp-btn sp-btn-small", id: "sp-logout", text: "Đăng xuất" });
    out.addEventListener("click", () => logout());

    this.root.appendChild(
      el("div", { class: "sp-page" }, [
        el("header", { class: "sp-header" }, [
          el("div", {}, [
            el("div", { class: "sp-brand", text: "BongBeauty · Nhân viên" }),
            el("div", { class: "sp-user", text: profile.fullName || profile.email })
          ]),
          out
        ]),
        this.dom.tabs,
        this.dom.status,
        this.dom.list
      ])
    );
    this.renderAll();
  }

  async refresh() {
    const profile = getAccount();
    if (!profile?.staffId || !this.dom.list) return;
    const res = await staffPortalService.loadAssignments(profile.staffId);
    if (!this.dom.list) return; // đã chuyển màn hình trong lúc chờ
    if (res.success) {
      this.appointments = res.appointments;
      this.updatedAt = new Date();
      this.lastError = "";
    } else {
      this.lastError = res.isNetwork ? "Mất kết nối mạng — đang hiển thị dữ liệu lần trước." : res.message || "Không tải được lịch.";
    }
    this.renderAll();
  }

  renderAll() {
    if (!this.dom.list) return;
    const today = getSalonNow().date;
    const groups = groupAppointments(this.appointments, today);

    this.dom.tabs.innerHTML = "";
    TABS.forEach((tab) => {
      const count = groups[tab.id].length;
      const btn = el("button", {
        type: "button",
        class: `sp-tab${this.tab === tab.id ? " is-active" : ""}`,
        role: "tab",
        "data-tab": tab.id,
        text: count > 0 && tab.id !== "history" ? `${tab.label} (${count})` : tab.label
      });
      btn.addEventListener("click", () => {
        this.tab = tab.id;
        this.renderAll();
      });
      this.dom.tabs.appendChild(btn);
    });

    const time = this.updatedAt ? this.updatedAt.toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" }) : "";
    this.dom.status.textContent = this.lastError || (time ? `Cập nhật lúc ${time}` : "Đang tải lịch...");
    this.dom.status.classList.toggle("sp-error", Boolean(this.lastError));

    this.dom.list.innerHTML = "";
    const current = TABS.find((t) => t.id === this.tab);
    const items = groups[this.tab];
    if (items.length === 0) {
      this.dom.list.appendChild(el("p", { class: "sp-empty", text: this.updatedAt ? current.empty : "Đang tải lịch..." }));
      return;
    }
    items.forEach((apt) => this.dom.list.appendChild(this.buildCard(apt, today)));
  }

  buildCard(apt, today) {
    const services = Array.isArray(apt.servicesSnapshot) ? apt.servicesSnapshot.map((s) => s.name).join(", ") : "";
    const phoneDigits = String(apt.phone || "").replace(/[^\d+]/g, "");

    const head = el("div", { class: "sp-card-head" }, [
      el("div", {}, [
        el("div", { class: "sp-time", text: `${apt.startTime} – ${apt.endTime}` }),
        this.tab === "today" ? null : el("div", { class: "sp-date", text: formatDate(apt.appointmentDate) })
      ]),
      el("span", { class: `badge badge-${apt.status}`, text: STATUS_LABELS[apt.status] || apt.status })
    ]);

    const rows = [
      el("div", { class: "sp-customer", text: apt.customerName }),
      phoneDigits ? el("a", { class: "sp-phone", href: `tel:${phoneDigits}`, text: `📞 ${apt.phone}` }) : null,
      services ? el("div", { class: "sp-row", text: `💅 ${services}` }) : null,
      apt.notes ? el("div", { class: "sp-note", text: `📝 ${apt.notes}` }) : null,
      el("div", { class: "sp-row sp-muted", text: `💳 ${paymentLabel(apt)}` })
    ];

    const action = nextActionFor(apt, today);
    let footer = null;
    if (action) {
      const confirming = this.confirmId === apt.id;
      const btn = el("button", {
        type: "button",
        class: `sp-btn sp-btn-primary sp-btn-block${confirming ? " is-confirming" : ""}`,
        "data-action": action.next,
        "data-apt-id": apt.id,
        text: confirming ? `Bấm lại để xác nhận: ${action.label}` : action.label
      });
      if (action.disabled) btn.disabled = true;
      btn.addEventListener("click", () => this.onAction(apt, action, btn));
      footer = el("div", { class: "sp-card-foot" }, [btn, action.disabled ? el("div", { class: "sp-muted sp-hint", text: action.hint }) : null]);
    } else if (apt.status === "pending") {
      footer = el("div", { class: "sp-card-foot sp-muted sp-hint", text: "Chờ salon xác nhận lịch này." });
    }

    return el("article", { class: `sp-appointment status-${apt.status}`, "data-apt-id": apt.id }, [head, ...rows, footer]);
  }

  /** Bấm lần 1: hỏi lại trong 4 giây (tránh bấm nhầm vì Hoàn thành không hoàn tác được). Bấm lần 2: gửi lên server. */
  async onAction(apt, action, btn) {
    if (this.confirmId !== apt.id) {
      this.confirmId = apt.id;
      clearTimeout(this.confirmTimer);
      this.confirmTimer = setTimeout(() => {
        this.confirmId = null;
        this.renderAll();
      }, CONFIRM_WINDOW_MS);
      this.renderAll();
      return;
    }

    clearTimeout(this.confirmTimer);
    this.confirmId = null;
    btn.disabled = true;
    const res = await staffPortalService.setStatus(apt.id, action.next);
    if (res.success) {
      toast.success(`${apt.customerName}: ${STATUS_LABELS[action.next]}`);
      this.appointments = this.appointments.map((a) => (a.id === apt.id ? { ...a, ...res.appointment } : a));
      this.renderAll();
    } else {
      toast.error(res.message || "Không thể cập nhật lịch này.");
      this.refresh();
    }
  }
}
