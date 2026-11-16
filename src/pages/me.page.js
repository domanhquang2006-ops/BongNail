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
import { ratingService } from "../services/rating.service.js";
import { createStarInput } from "../components/star-rating.js";
import { getAccount, onAccountChange, startAccount } from "../services/account.service.js";
import { ROLES } from "../lib/auth.js";
import { AccountUI } from "./account.ui.js";
import { mountAppHeader } from "../components/app-header.js";
import { openSupportModal } from "../components/support-modal.js";
import { openPostComposer } from "../components/customer-post-composer.js";

const TABS = ["bookings", "vouchers", "posts", "following", "info"];
/** Mục -> khóa trong this.data (mục Đang theo dõi lưu ở "follows") */
const DATA_KEY = { bookings: "bookings", vouchers: "vouchers", posts: "posts", following: "follows" };

export class MePage {
  constructor(root, hash = window.location.hash) {
    this.root = root;
    const wanted = String(hash || "").replace("#", "");
    this.tab = TABS.includes(wanted) ? wanted : "bookings";
    this.data = { bookings: null, vouchers: null, posts: null, follows: null };
    this.ratings = {}; // đánh giá sao của chính mình: { [lịch hẹn]: { [dịch vụ]: { halfStars, locked } } }
    this.ratingNotes = {}; // lời báo từng dòng đánh giá: { "<lịch>|<dịch vụ>": { text, error } }
    this.ratingBusy = new Set(); // các dòng đang lưu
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
    this.data = { bookings: null, vouchers: null, posts: null, follows: null };
    this.ratings = {};
    this.ratingNotes = {};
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
      if (key === "bookings") {
        this.data.bookings = profile.customerId ? await fetchMyAppointments(profile.customerId) : [];
        // Đánh giá sao đã gửi cho các lịch đã hoàn thành (lỗi tải thì coi như chưa đánh giá, vẫn đánh giá được)
        const done = this.data.bookings.filter((a) => a.status === "completed").map((a) => a.id);
        const mine = await ratingService.loadMine(done);
        this.ratings = mine.success ? mine.ratings : {};
      }
      if (key === "vouchers") {
        const res = await voucherService.loadWallet();
        if (!res.success) throw new Error(res.message);
        this.data.vouchers = res.vouchers;
      }
      if (key === "posts") {
        // Dịch vụ đăng bài được và bài đã đăng của tôi
        const [todo, mine] = await Promise.all([socialService.postableServices(), socialService.myCustomerPosts()]);
        if (!todo.success || !mine.success) throw new Error(todo.message || mine.message);
        this.data.posts = { items: todo.items, mine: mine.posts };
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
    this.mountRatings();
  }

  /** Dịch vụ của một lịch hẹn để đánh giá: [{ id, name }] (ưu tiên ảnh chụp lúc đặt, sau đó tên trong danh mục hiện tại) */
  ratableServices(apt) {
    const snap = Array.isArray(apt.servicesSnapshot) ? apt.servicesSnapshot.filter((s) => s?.id && s?.name) : [];
    if (snap.length) return snap.map((s) => ({ id: s.id, name: s.name }));
    const byId = new Map(store.services.getAll().map((s) => [s.id, s.name]));
    return (apt.serviceIds || []).filter((id) => byId.has(id)).map((id) => ({ id, name: byId.get(id) }));
  }

  /**
   * Gắn khối đánh giá sao vào từng lịch đã hoàn thành. Mỗi ô sao tự lưu và tự cập nhật dòng của mình,
   * không vẽ lại cả danh sách (không nháy, không mất vị trí cuộn).
   */
  mountRatings() {
    if (this.tab !== "bookings" || !Array.isArray(this.data.bookings)) return;
    this.root.querySelectorAll("[data-rating-for]").forEach((block) => {
      const apt = this.data.bookings.find((a) => a.id === block.getAttribute("data-rating-for"));
      const services = apt ? this.ratableServices(apt) : [];
      if (services.length === 0) return block.remove();
      const title = document.createElement("p");
      title.className = "sr-block-title";
      title.textContent = t("rating.blockTitle");
      block.replaceChildren(title, ...services.map((srv) => this.ratingRow(apt, srv)));
    });
  }

  ratingRow(apt, srv) {
    const saved = this.ratings[apt.id]?.[srv.id];
    const row = document.createElement("div");
    row.className = "sr-row";
    const name = document.createElement("span");
    name.className = "sr-name";
    name.textContent = srv.name;
    const status = document.createElement("span");
    status.setAttribute("role", "status");
    // Lời báo của dòng nhớ theo (lịch, dịch vụ): nếu trang vẽ lại giữa chừng (đổi ngôn ngữ, đồng bộ dữ liệu) thì dòng mới vẫn hiện đúng
    const key = `${apt.id}|${srv.id}`;
    const note = this.ratingNotes[key] || (saved?.locked ? { text: t("rating.locked"), error: false } : null);
    status.className = `sr-status${note?.error ? " is-error" : ""}`;
    status.textContent = note?.text || "";
    const say = (text, error = false) => {
      this.ratingNotes[key] = { text, error };
      status.className = `sr-status${error ? " is-error" : ""}`;
      status.textContent = text;
    };
    const input = createStarInput({
      value: saved?.halfStars || 0,
      label: t("rating.inputLabel", { name: srv.name }),
      disabled: Boolean(saved?.locked) || this.ratingBusy.has(key),
      onChange: async (halfStars) => {
        const before = this.ratings[apt.id]?.[srv.id]?.halfStars || 0;
        this.ratingBusy.add(key);
        input.setDisabled(true);
        say(t("rating.saving"));
        const res = await ratingService.rate(apt.id, srv.id, halfStars);
        this.ratingBusy.delete(key);
        if (res.success) {
          (this.ratings[apt.id] ||= {})[srv.id] = { halfStars: res.halfStars, locked: false };
          input.setDisabled(false);
          say(t("rating.saved"));
          return;
        }
        // Lỗi: trả ô sao về mức đã lưu trước đó và báo lý do (quá 30 ngày thì khóa luôn)
        input.setValue(before);
        if (res.locked) {
          (this.ratings[apt.id] ||= {})[srv.id] = { halfStars: before, locked: true };
          say(t("rating.locked"), true);
          return;
        }
        input.setDisabled(false);
        say(res.message || t("rating.failed"), true);
        if (res.authRequired) this.accountUI?.openAuthModal({});
      }
    });
    row.append(name, input.root, status);
    return row;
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
    if (key === "posts") return this.postsHtml();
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
            ${apt.status === "completed" ? `<div class="sr-block" data-rating-for="${escapeHtml(apt.id)}"></div>` : ""}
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

  /** Tab Bài đăng: dịch vụ đã hoàn thành chưa đăng bài (mỗi dịch vụ một bài, kèm sao) và các bài của tôi */
  postsHtml() {
    const { items, mine } = this.data.posts;
    const stars = (h) => `${"★".repeat(Math.floor(h / 2))}${h % 2 ? "½" : ""}`;
    const todo = items.length
      ? `<div class="me-list">${items
          .map(
            (it, i) => `
          <article class="sh-card me-item">
            <div class="me-item-top"><strong>${escapeHtml(it.serviceName)}</strong><span class="sh-chip">${escapeHtml(formatDate(it.date))}</span></div>
            <div class="me-meta">Lịch ${escapeHtml(it.bookingCode)}${it.staffName ? ` · Thợ ${escapeHtml(it.staffName)}` : ""}${it.halfStars ? ` · Bạn đã đánh giá ${escapeHtml(stars(it.halfStars))}` : ""}</div>
            <button type="button" class="sh-pill" data-compose="${i}">Đăng bài</button>
          </article>`
          )
          .join("")}</div>`
      : `<div class="sh-empty">Chưa có dịch vụ nào để đăng bài. Bạn đăng được sau khi lịch hẹn hoàn thành, mỗi dịch vụ một bài kèm đánh giá.</div>`;
    const posted = mine.length
      ? `<p class="me-meta" style="margin:18px 0 8px"><strong>Bài của tôi</strong></p><div class="me-list">${mine
          .map((p) => {
            const url = resolveImageUrl(p.imagePath);
            return `
          <article class="sh-card me-item">
            <div class="me-item-top"><strong>${escapeHtml(p.serviceName || "")}</strong><span class="sh-chip sh-chip--accent">${escapeHtml(stars(p.halfStars || 0))}</span></div>
            ${url ? `<img src="${escapeHtml(url)}" alt="" loading="lazy" style="max-width:100%;max-height:200px;border-radius:10px;object-fit:cover">` : ""}
            ${p.caption ? `<div class="me-meta">${escapeHtml(p.caption)}</div>` : ""}
            <div class="me-meta">${p.staffName ? `Trên hồ sơ của ${escapeHtml(p.staffName)} · ` : ""}${escapeHtml(formatDate(String(p.createdAt).slice(0, 10)))}</div>
            <button type="button" class="sh-pill sh-pill--quiet" data-delete-post="${escapeHtml(p.id)}">Xóa bài</button>
          </article>`;
          })
          .join("")}</div>`
      : "";
    return `<p class="me-meta" style="margin:0 0 8px"><strong>Dịch vụ có thể đăng bài</strong></p>${todo}${posted}`;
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
    const compose = e.target.closest("[data-compose]");
    if (compose) {
      const item = this.data.posts?.items?.[Number(compose.getAttribute("data-compose"))];
      const profile = getAccount();
      if (!item || !profile) return;
      openPostComposer({
        item,
        userId: profile.userId || profile.id,
        onPosted: () => {
          this.data.posts = null;
          this.render();
          this.ensureTabData();
        }
      });
      return;
    }
    const delPost = e.target.closest("[data-delete-post]");
    if (delPost) {
      delPost.disabled = true;
      const res = await socialService.deleteMyPost(delPost.getAttribute("data-delete-post"));
      if (res.success) {
        this.data.posts = null;
        this.render();
        this.ensureTabData();
      } else {
        delPost.disabled = false;
      }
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
      onOpenSupport: () => openSupportModal(),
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
