/**
 * BONG BEAUTY SALON — TRANG CỦA TÔI (/me)
 * Phạm vi: Tầng Giao diện (Page Controller), chỉ chế độ Supabase (cần tài khoản).
 * Luồng: đăng nhập -> bốn mục: Lịch của tôi (danh sách + trạng thái thanh toán), Voucher, Đang theo dõi, Thông tin.
 * Xem chi tiết, thanh toán QR và hủy lịch vẫn dùng hộp thoại có sẵn ở trang đặt lịch (/booking.html?open=bookings).
 */

import { store } from "../core/store.js";
import { isRemote } from "../core/config.js";
import { t, translatePage } from "../locales/i18n.js";
import { SALON_EVENTS } from "../core/events.js";
import { escapeHtml } from "../utils/helpers.js";
import { formatCurrency, formatDate } from "../utils/formatters.js";
import { resolveImageUrl } from "../services/media.service.js";
import { describePayment } from "../services/payment.service.js";
import { voucherService, describeVoucher, VOUCHER_STATE_LABELS } from "../services/voucher.service.js";
import { socialService, initialsOf } from "../services/social.service.js";
import { fetchMyAppointments } from "../repositories/remote.repository.js";
import { getAccount, onAccountChange, startAccount } from "../services/account.service.js";
import { ROLES } from "../lib/auth.js";
import { AccountUI } from "./account.ui.js";
import { mountAppHeader } from "../components/app-header.js";

const TABS = ["bookings", "vouchers", "following", "info"];
/** Mục -> khóa trong this.data (mục Đang theo dõi lưu ở "follows") */
const DATA_KEY = { bookings: "bookings", vouchers: "vouchers", following: "follows" };

export class MePage {
  constructor(root, hash = window.location.hash) {
    this.root = root;
    const wanted = String(hash || "").replace("#", "");
    this.tab = TABS.includes(wanted) ? wanted : "bookings";
    this.data = { bookings: null, vouchers: null, follows: null };
    this.errors = {};
    this.renderQueued = false;
  }

  start() {
    this.render();
    this.root.addEventListener("click", (e) => this.onClick(e));
    window.addEventListener(SALON_EVENTS.LANGUAGE_CHANGED, () => this.queueRender());
    window.addEventListener(SALON_EVENTS.STORAGE_UPDATED, () => this.queueRender());
  }

  queueRender() {
    if (this.renderQueued) return;
    this.renderQueued = true;
    requestAnimationFrame(() => {
      this.renderQueued = false;
      this.render();
    });
  }

  /** Đổi tài khoản (đăng nhập/đăng xuất): xóa dữ liệu cũ rồi nạp lại mục đang mở */
  reset() {
    this.data = { bookings: null, vouchers: null, follows: null };
    this.errors = {};
    this.render();
    this.ensureTabData();
  }

  async ensureTabData() {
    const profile = getAccount();
    if (!profile || !isRemote()) return;
    const key = this.tab;
    if (key === "info" || this.data[DATA_KEY[key]] !== null) return;
    try {
      if (key === "bookings") this.data.bookings = profile.customerId ? await fetchMyAppointments(profile.customerId) : [];
      if (key === "vouchers") {
        const res = await voucherService.loadWallet();
        if (!res.success) throw new Error(res.message);
        this.data.vouchers = res.vouchers;
      }
      if (key === "following") this.data.follows = await socialService.myFollows();
      delete this.errors[key];
    } catch (err) {
      this.errors[key] = true;
      this.data[DATA_KEY[key]] = [];
    }
    this.queueRender();
  }

  /* ---------------------------------------------------------------- vẽ giao diện */

  render() {
    const profile = getAccount();
    document.title = `${t("me.title")} — BongBeauty`;
    if (!isRemote() || !profile) {
      this.root.innerHTML = `
        <h1 class="sh-title">${escapeHtml(t("me.title"))}</h1>
        <div class="sh-card me-card" style="margin-top:22px;position:static">
          <p class="sh-muted" style="margin:0 0 14px">${escapeHtml(t("me.loginNeeded"))}</p>
          ${isRemote() ? `<button type="button" class="sh-pill" data-login>${escapeHtml(t("me.login"))}</button>` : `<a class="sh-pill" href="/booking.html">${escapeHtml(t("me.bookNow"))}</a>`}
        </div>`;
      return;
    }
    const roleLabel = t(`shell.account.role${profile.role === ROLES.ADMIN ? "Admin" : profile.role === ROLES.STAFF ? "Staff" : "Customer"}`);
    const tabs = TABS.map(
      (k) => `<button type="button" class="me-tab" role="tab" aria-selected="${k === this.tab}" data-tab="${k}">${escapeHtml(t(`me.tabs.${k}`))}</button>`
    ).join("");
    this.root.innerHTML = `
      <div class="me-layout">
        <aside class="sh-card me-card">
          <div class="me-who">
            <div class="me-avatar" aria-hidden="true">${escapeHtml(initialsOf(profile.fullName || profile.email))}</div>
            <div><h1 class="me-name">${escapeHtml(profile.fullName || profile.email)}</h1><p class="me-email">${escapeHtml(roleLabel)}</p></div>
          </div>
          <a class="sh-pill sh-pill--block" href="/booking.html">${escapeHtml(t("me.bookNow"))}</a>
        </aside>
        <section>
          <div class="me-tabs" role="tablist">${tabs}</div>
          <div id="me-panel" role="tabpanel">${this.panelHtml(profile)}</div>
        </section>
      </div>`;
    translatePage(this.root);
  }

  loading() {
    return `<div class="me-list">${'<div class="sh-skeleton" style="height:96px"></div>'.repeat(2)}</div>`;
  }

  failed() {
    return `<div class="sh-empty">${escapeHtml(t("me.loadFailed"))}<br><button type="button" class="sh-pill sh-pill--ghost" style="margin-top:12px" data-retry>${escapeHtml(t("me.retry"))}</button></div>`;
  }

  panelHtml(profile) {
    const key = this.tab;
    if (key === "info") return this.infoHtml(profile);
    if (this.errors[key]) return this.failed();
    if (this.data[DATA_KEY[key]] === null) return this.loading();
    if (key === "bookings") return this.bookingsHtml();
    if (key === "vouchers") return this.vouchersHtml();
    return this.followingHtml();
  }

  bookingsHtml() {
    const list = this.data.bookings;
    if (!list.length) {
      return `<div class="sh-empty">${escapeHtml(t("me.noBookings"))}<br><a class="sh-pill" style="margin-top:12px" href="/booking.html">${escapeHtml(t("me.bookNow"))}</a></div>`;
    }
    const staffById = new Map(store.staff.getAll().map((s) => [s.id, s]));
    const serviceNames = (apt) => {
      const snap = Array.isArray(apt.servicesSnapshot) ? apt.servicesSnapshot.map((s) => s.name).filter(Boolean) : [];
      if (snap.length) return snap;
      const byId = new Map(store.services.getAll().map((s) => [s.id, s.name]));
      return (apt.serviceIds || []).map((id) => byId.get(id)).filter(Boolean);
    };
    return `<div class="me-list">${list
      .map((apt) => {
        const pay = describePayment(apt);
        const staff = staffById.get(apt.staffId);
        const payText = pay.state === "none" ? "" : `<span class="sh-chip sh-chip--accent">${escapeHtml(t(`me.pay.${pay.state}`, { amount: formatCurrency(pay.remaining) }))}</span>`;
        return `
          <article class="sh-card me-item" data-code="${escapeHtml(apt.bookingCode)}">
            <div class="me-item-top">
              <span class="me-code">${escapeHtml(apt.bookingCode)}</span>
              <span class="sh-chip">${escapeHtml(t(`status.${apt.status}`))}</span>
            </div>
            <div class="me-when">${escapeHtml(formatDate(apt.appointmentDate))} · ${escapeHtml(apt.startTime)} - ${escapeHtml(apt.endTime)}</div>
            <div class="me-meta">${escapeHtml(serviceNames(apt).join(", "))}${staff ? ` · ${escapeHtml(staff.fullName)}` : ""}</div>
            <div class="me-money"><span>${escapeHtml(t("me.total"))}: ${escapeHtml(formatCurrency(apt.totalPrice))}</span>${pay.deposit > 0 ? `<span>${escapeHtml(t("me.paid"))}: ${escapeHtml(formatCurrency(pay.paid))}</span>` : ""}${payText}</div>
            <a class="sh-pill sh-pill--ghost" href="/booking.html?open=bookings">${escapeHtml(t("me.openDetails"))}</a>
          </article>`;
      })
      .join("")}</div>`;
  }

  vouchersHtml() {
    const list = this.data.vouchers;
    if (!list.length) return `<div class="sh-empty">${escapeHtml(t("me.noVouchers"))}</div>`;
    return `<div class="me-list">${list
      .map((v) => {
        const usable = v.state === "usable";
        return `
          <article class="sh-card me-item" style="${usable ? "" : "opacity:.65"}">
            <div class="me-item-top"><strong>${escapeHtml(v.name)}</strong><span class="sh-chip${usable ? " sh-chip--accent" : ""}">${escapeHtml(VOUCHER_STATE_LABELS[v.state] || v.state)}</span></div>
            <div class="me-voucher-code">${escapeHtml(v.code)}</div>
            ${v.description ? `<div class="me-meta">${escapeHtml(v.description)}</div>` : ""}
            <div class="me-meta">${escapeHtml(describeVoucher(v))}</div>
          </article>`;
      })
      .join("")}</div>`;
  }

  followingHtml() {
    const ids = this.data.follows;
    const staff = ids.map((id) => store.staff.getAll().find((s) => s.id === id)).filter((s) => s && !s.isDeleted && s.status === "active");
    if (!staff.length) {
      return `<div class="sh-empty">${escapeHtml(t("me.noFollowing"))}<br><a class="sh-pill" style="margin-top:12px" href="/team">${escapeHtml(t("me.discoverTeam"))}</a></div>`;
    }
    return `<div class="me-list">${staff
      .map((s) => {
        const url = resolveImageUrl(s.avatarUrl);
        return `
          <article class="sh-card me-follow">
            <a class="me-follow-link" href="/team?s=${encodeURIComponent(s.id)}">
              <span class="me-avatar"${url ? ` style="background-image:url(${escapeHtml(JSON.stringify(url))})"` : ""}>${url ? "" : escapeHtml(initialsOf(s.fullName))}</span>
              <span><strong>${escapeHtml(s.fullName)}</strong><span>${escapeHtml(s.position || "")}</span></span>
            </a>
            <button type="button" class="sh-pill sh-pill--quiet" data-unfollow="${escapeHtml(s.id)}">${escapeHtml(t("me.unfollow"))}</button>
          </article>`;
      })
      .join("")}</div>`;
  }

  infoHtml(profile) {
    const links = [];
    if (profile.role === ROLES.ADMIN) links.push(`<a class="sh-pill" href="/admin">${escapeHtml(t("shell.account.openAdmin"))}</a>`);
    if (profile.role === ROLES.STAFF) links.push(`<a class="sh-pill" href="/staff/">${escapeHtml(t("shell.account.openStaff"))}</a>`);
    return `
      <div class="sh-card me-item me-info">
        <p class="me-meta" style="margin:0">${escapeHtml(t("me.infoHint"))}</p>
        <div class="me-when"><strong>${escapeHtml(profile.fullName || "—")}</strong></div>
        <div class="me-meta">${escapeHtml(profile.phone || "—")} · ${escapeHtml(profile.email)}</div>
        <button type="button" class="sh-pill sh-pill--ghost" data-edit>${escapeHtml(t("me.editInfo"))}</button>
        ${links.join("")}
      </div>`;
  }

  /* ---------------------------------------------------------------- tương tác */

  async onClick(e) {
    if (e.target.closest("[data-login]")) {
      const result = await this.accountUI.openAuthModal({});
      if (result) this.reset();
      return;
    }
    const tab = e.target.closest("[data-tab]");
    if (tab) {
      this.tab = tab.getAttribute("data-tab");
      history.replaceState(null, "", `#${this.tab}`);
      this.render();
      this.ensureTabData();
      return;
    }
    if (e.target.closest("[data-retry]")) {
      this.data[DATA_KEY[this.tab]] = null;
      delete this.errors[this.tab];
      this.render();
      this.ensureTabData();
      return;
    }
    if (e.target.closest("[data-edit]")) {
      this.accountUI.openAccountModal();
      return;
    }
    const un = e.target.closest("[data-unfollow]");
    if (un) {
      const id = un.getAttribute("data-unfollow");
      un.disabled = true;
      const res = await socialService.unfollow(id);
      if (res.success) this.data.follows = (this.data.follows || []).filter((x) => x !== id);
      else un.disabled = false;
      this.render();
    }
  }
}

function boot() {
  mountAppHeader({ active: "me" });
  const root = document.getElementById("me-root");
  if (!root) return;
  const page = new MePage(root);
  const area = document.getElementById("account-area");

  if (!isRemote()) {
    area?.remove();
  } else {
    page.accountUI = new AccountUI({
      mountEl: area,
      onOpenMyBookings: () => {
        page.tab = "bookings";
        page.reset();
      },
      onOpenVouchers: () => {
        page.tab = "vouchers";
        page.reset();
      },
      onLoggedOut: () => page.reset()
    });
    page.accountUI.renderHeader();
    onAccountChange((profile) => {
      page.accountUI.renderHeader(profile);
      page.reset();
    });
    startAccount().then(() => page.reset());
  }
  page.start();
}

if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
else boot();
