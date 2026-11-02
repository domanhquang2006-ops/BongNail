/**
 * BONG BEAUTY SALON — TRANG ĐỘI NGŨ & HỒ SƠ CÔNG KHAI CỦA THỢ (/team, /team?s=<mã thợ>)
 * Phạm vi: Tầng Giao diện (Page Controller). Khách xem không cần đăng nhập; theo dõi cần đăng nhập.
 * Luồng: danh sách thợ đang hoạt động -> hồ sơ (giới thiệu, dịch vụ, giờ trống 7 ngày, tác phẩm) -> "Đặt với …"
 * mở trang đặt lịch với thợ đã chọn sẵn (/booking.html?staff=<mã thợ>).
 * Dữ liệu thợ/dịch vụ lấy từ store (đã đồng bộ công khai); bài đăng và số liệu lấy từ social.service.
 */

import { store } from "../core/store.js";
import { isRemote } from "../core/config.js";
import { t, translatePage, getLocale } from "../locales/i18n.js";
import { SALON_EVENTS } from "../core/events.js";
import { escapeHtml, getSalonNow, dayOfWeekOf } from "../utils/helpers.js";
import { formatCurrency } from "../utils/formatters.js";
import { resolveImageUrl } from "../services/media.service.js";
import { availabilityEngine } from "../services/availability.service.js";
import { socialService, initialsOf, postImageUrl } from "../services/social.service.js";
import { getAccount, onAccountChange, startAccount } from "../services/account.service.js";
import { AccountUI } from "./account.ui.js";
import { mountAppHeader } from "../components/app-header.js";

const WEEK_DAYS = 7;

const addDays = (dateStr, n) => {
  const [y, m, d] = dateStr.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
};

/** Ngày đăng bài dạng ngắn theo ngôn ngữ đang chọn; chuỗi rỗng nếu thiếu hoặc sai định dạng. */
const postDate = (iso) => {
  const d = new Date(iso);
  if (!iso || Number.isNaN(d.getTime())) return "";
  return new Intl.DateTimeFormat(getLocale() === "en" ? "en-US" : "vi-VN", { day: "numeric", month: "numeric", year: "numeric" }).format(d);
};

export class TeamPage {
  constructor(root, search = window.location.search) {
    this.root = root;
    this.staffId = new URLSearchParams(search).get("s");
    this.directory = { stats: {}, previews: new Map() };
    this.profile = { loaded: false, posts: [], stats: { postCount: 0, followerCount: 0 }, error: false };
    this.follows = new Set();
    this.pendingFollow = false;
    this.renderQueued = false;
  }

  activeStaff() {
    return store.staff
      .getAll()
      .filter((s) => !s.isDeleted && s.status === "active")
      .sort((a, b) => String(a.fullName).localeCompare(String(b.fullName), "vi"));
  }

  servicesOf(staff) {
    const ids = new Set(staff.assignedServiceIds || []);
    return store.services.getAll().filter((s) => ids.has(s.id) && s.status !== "inactive" && !s.isDeleted);
  }

  /* ---------------------------------------------------------------- vòng đời */

  start() {
    this.render();
    window.addEventListener("salonAppReady", () => this.queueRender());
    window.addEventListener(SALON_EVENTS.STORAGE_UPDATED, () => this.queueRender());
    window.addEventListener(SALON_EVENTS.LANGUAGE_CHANGED, () => this.queueRender());
    this.root.addEventListener("click", (e) => this.onClick(e));
    document.addEventListener("keydown", (e) => e.key === "Escape" && this.closeLightbox());
    this.loadSocial();
  }

  queueRender() {
    if (this.renderQueued) return;
    this.renderQueued = true;
    requestAnimationFrame(() => {
      this.renderQueued = false;
      this.render();
    });
  }

  async loadSocial() {
    if (!isRemote()) return;
    this.follows = new Set(await socialService.myFollows());
    if (this.staffId) {
      const res = await socialService.loadProfile(this.staffId);
      this.profile = res.success
        ? { loaded: true, posts: res.posts, stats: res.stats, error: false }
        : { loaded: true, posts: [], stats: this.profile.stats, error: true };
    } else {
      this.directory = await socialService.loadDirectory(this.activeStaff().map((s) => s.id));
    }
    this.queueRender();
  }

  /** Gọi lại khi đăng nhập/đăng xuất: nạp lại danh sách theo dõi của tài khoản hiện tại */
  async refreshFollows() {
    this.follows = isRemote() ? new Set(await socialService.myFollows()) : new Set();
    this.queueRender();
  }

  /* ---------------------------------------------------------------- vẽ giao diện */

  render() {
    const prevScroll = window.scrollY;
    this.root.innerHTML = this.staffId ? this.profileHtml() : this.directoryHtml();
    translatePage(this.root);
    if (prevScroll > 0) window.scrollTo(0, prevScroll); // giữ vị trí cuộn khi vẽ lại (đổi theo dõi, dữ liệu về)
  }

  avatarStyle(staff) {
    const url = resolveImageUrl(staff.avatarUrl);
    return url ? ` style="background-image:url(${escapeHtml(JSON.stringify(url))})"` : "";
  }

  directoryHtml() {
    document.title = `${t("team.title")} — BongBeauty`;
    const list = this.activeStaff();
    const head = `<header class="tm-head"><h1 class="sh-title">${escapeHtml(t("team.title"))}</h1><p class="tm-sub">${escapeHtml(t("team.subtitle"))}</p></header>`;
    if (!this.dataReady() ) return `${head}<div class="tm-grid">${this.skeletonCards(3)}</div>`;
    if (list.length === 0) return `${head}<div class="sh-empty">${escapeHtml(t("team.empty"))}</div>`;
    return `${head}<div class="tm-grid">${list.map((s) => this.cardHtml(s)).join("")}</div>`;
  }

  dataReady() {
    return store.categories.getAll().length > 0 || store.staff.getAll().length > 0;
  }

  skeletonCards(n) {
    return Array.from({ length: n }, () => '<div class="tm-card"><div class="sh-skeleton" style="height:230px;border-radius:14px"></div></div>').join("");
  }

  cardHtml(staff) {
    const stats = this.directory.stats[staff.id];
    const preview = this.directory.previews.get(staff.id);
    const cover = preview ? ` style="background-image:url(${escapeHtml(JSON.stringify(postImageUrl(preview)))})"` : "";
    const tags = this.servicesOf(staff)
      .slice(0, 3)
      .map((s) => `<span class="sh-chip">${escapeHtml(s.name)}</span>`)
      .join("");
    const counts = stats
      ? `<div class="tm-stats"><span>${escapeHtml(t("team.posts", { n: stats.postCount }))}</span><span>${escapeHtml(t("team.followers", { n: stats.followerCount }))}</span></div>`
      : "";
    return `
      <a class="tm-card" href="/team?s=${encodeURIComponent(staff.id)}" aria-label="${escapeHtml(staff.fullName)}">
        <div class="tm-cover"${cover}></div>
        <div class="tm-card-body">
          <div class="tm-avatar"${this.avatarStyle(staff)}>${resolveImageUrl(staff.avatarUrl) ? "" : escapeHtml(initialsOf(staff.fullName))}</div>
          <h2 class="tm-name">${escapeHtml(staff.fullName)}</h2>
          <p class="tm-pos">${escapeHtml(staff.position || "")}</p>
          ${counts}
          <div class="tm-tags">${tags}</div>
          <span class="tm-more">${escapeHtml(t("team.viewProfile"))} →</span>
        </div>
      </a>`;
  }

  /** Số giờ trống mỗi ngày trong 7 ngày tới (theo dịch vụ ngắn nhất thợ làm) */
  weekHtml(staff) {
    const durations = this.servicesOf(staff).map((s) => Number(s.duration) || 0).filter(Boolean);
    const minDuration = durations.length ? Math.min(...durations) : 60;
    const today = getSalonNow().date;
    const locale = document.documentElement.lang === "en" ? "en-US" : "vi-VN";
    const cells = Array.from({ length: WEEK_DAYS }, (_, i) => {
      const date = addDays(today, i);
      const label = new Intl.DateTimeFormat(locale, { weekday: "short", timeZone: "UTC" }).format(new Date(`${date}T00:00:00Z`));
      const dayNum = date.slice(8, 10);
      if ((staff.daysOff || []).includes(dayOfWeekOf(date))) {
        return `<div class="tm-day is-off"><b>${escapeHtml(label)} ${dayNum}</b><small>${escapeHtml(t("team.dayOff"))}</small></div>`;
      }
      const free = availabilityEngine
        .generateSlots({ date, totalDuration: minDuration, staffId: staff.id, serviceIds: [] })
        .filter((s) => s.available).length;
      return free > 0
        ? `<div class="tm-day is-free"><b>${escapeHtml(label)} ${dayNum}</b><small>${escapeHtml(t("team.slotsFree", { n: free }))}</small></div>`
        : `<div class="tm-day"><b>${escapeHtml(label)} ${dayNum}</b><small>${escapeHtml(t("team.full"))}</small></div>`;
    });
    return cells.join("");
  }

  profileHtml() {
    const staff = this.activeStaff().find((s) => s.id === this.staffId);
    const back = `<a class="tm-back" href="/team">← ${escapeHtml(t("team.back"))}</a>`;
    if (!staff) {
      if (!this.dataReady()) return `${back}<div class="sh-skeleton" style="height:320px"></div>`;
      document.title = `${t("team.title")} — BongBeauty`;
      return `${back}<div class="sh-empty">${escapeHtml(t("team.notFound"))}</div>`;
    }
    document.title = `${staff.fullName} — BongBeauty`;

    const account = getAccount();
    const isMe = account?.staffId === staff.id;
    const following = this.follows.has(staff.id);
    const firstName = String(staff.fullName).trim().split(/\s+/).slice(-1)[0] || staff.fullName;
    const stats = this.profile.stats;

    const followBtn =
      !isRemote() || isMe
        ? ""
        : `<button type="button" class="sh-pill sh-pill--ghost" data-follow="${escapeHtml(staff.id)}" aria-pressed="${following}"${this.pendingFollow ? " disabled" : ""}>${escapeHtml(t(following ? "team.following" : "team.follow"))}</button>`;

    const counts =
      isRemote() && this.profile.loaded && !this.profile.error
        ? `<div class="tm-stats"><span>${escapeHtml(t("team.posts", { n: stats.postCount }))}</span><span>${escapeHtml(t("team.followers", { n: stats.followerCount }))}</span></div>`
        : "";

    const hours = staff.workingHours
      ? `<div class="tm-hours"><span>${escapeHtml(t("team.hours"))}: ${escapeHtml(staff.workingHours.start)} - ${escapeHtml(staff.workingHours.end)}</span>${
          staff.breakTime?.start ? `<span>${escapeHtml(t("team.breakTime", { from: staff.breakTime.start, to: staff.breakTime.end }))}</span>` : ""
        }</div>`
      : "";

    const services = this.servicesOf(staff);
    const servicesHtml = services.length
      ? `<div class="tm-services">${services
          .map(
            (s) => `<div class="sh-card tm-service"><strong>${escapeHtml(s.name)}</strong><span>${escapeHtml(t("team.minutes", { n: s.duration }))} · ${escapeHtml(formatCurrency(s.price))}</span></div>`
          )
          .join("")}</div>`
      : `<div class="sh-empty">${escapeHtml(t("team.noServices"))}</div>`;

    let postsHtml;
    if (!isRemote()) postsHtml = "";
    else if (!this.profile.loaded) postsHtml = `<div class="tm-posts">${'<div class="sh-skeleton" style="aspect-ratio:1/1"></div>'.repeat(3)}</div>`;
    else if (this.profile.error) postsHtml = `<div class="sh-empty">${escapeHtml(t("me.loadFailed"))}</div>`;
    else if (this.profile.posts.length === 0) postsHtml = `<div class="sh-empty">${escapeHtml(t("team.noPosts"))}</div>`;
    else {
      postsHtml = `<div class="tm-posts">${this.profile.posts
        .map(
          (p, i) =>
            `<article class="tm-post-card">
              <button type="button" class="tm-post" data-post="${i}" aria-label="${escapeHtml(p.caption || staff.fullName)}"><img src="${escapeHtml(postImageUrl(p))}" alt="${escapeHtml(p.caption)}" loading="lazy"></button>
              ${p.caption ? `<p class="tm-post-cap">${escapeHtml(p.caption)}</p>` : ""}
              ${postDate(p.createdAt) ? `<time class="tm-post-date" datetime="${escapeHtml(p.createdAt)}">${escapeHtml(postDate(p.createdAt))}</time>` : ""}
            </article>`
        )
        .join("")}</div>`;
    }

    return `
      ${back}
      <div class="tm-profile">
        <aside class="sh-card tm-hero">
          <div class="tm-cover"></div>
          <div class="tm-hero-body">
            <div class="tm-avatar"${this.avatarStyle(staff)}>${resolveImageUrl(staff.avatarUrl) ? "" : escapeHtml(initialsOf(staff.fullName))}</div>
            <div class="tm-hero-info">
              <h1 class="tm-name">${escapeHtml(staff.fullName)}</h1>
              <p class="tm-pos">${escapeHtml(staff.position || "")}</p>
              ${counts}
            </div>
            <div class="tm-hero-actions">
              <a class="sh-pill" href="/booking.html?staff=${encodeURIComponent(staff.id)}">${escapeHtml(t("team.bookWith", { name: firstName }))}</a>
              ${followBtn}
              <p class="tm-follow-note" id="tm-follow-note" role="status"></p>
            </div>
            ${hours}
          </div>
        </aside>
        <div class="tm-sections">
          <section class="tm-section"><h2 class="sh-h2">${escapeHtml(t("team.about"))}</h2><p class="tm-bio">${escapeHtml(staff.bio || t("team.noBio"))}</p></section>
          <section class="tm-section"><h2 class="sh-h2">${escapeHtml(t("team.services"))}</h2>${servicesHtml}</section>
          <section class="tm-section"><h2 class="sh-h2">${escapeHtml(t("team.availability"))}</h2><div class="tm-week">${this.weekHtml(staff)}</div></section>
          ${isRemote() ? `<section class="tm-section"><h2 class="sh-h2">${escapeHtml(t("team.portfolio"))}</h2>${postsHtml}</section>` : ""}
        </div>
      </div>
      <div class="tm-lightbox" id="tm-lightbox" hidden role="dialog" aria-modal="true" aria-label="${escapeHtml(t("team.portfolio"))}">
        <img id="tm-lightbox-img" alt="">
        <p id="tm-lightbox-caption"></p>
        <button type="button" class="sh-pill sh-pill--quiet" data-close-lightbox>${escapeHtml(t("team.closePhoto"))}</button>
      </div>`;
  }

  /* ---------------------------------------------------------------- tương tác */

  onClick(e) {
    const followBtn = e.target.closest("[data-follow]");
    if (followBtn) return this.toggleFollow(followBtn.getAttribute("data-follow"));
    const post = e.target.closest("[data-post]");
    if (post) return this.openLightbox(Number(post.getAttribute("data-post")));
    if (e.target.closest("[data-close-lightbox]") || e.target.id === "tm-lightbox") this.closeLightbox();
  }

  note(text) {
    const el = document.getElementById("tm-follow-note");
    if (el) el.textContent = text || "";
  }

  async toggleFollow(staffId) {
    if (this.pendingFollow) return;
    const staff = this.activeStaff().find((s) => s.id === staffId);
    if (!getAccount()) {
      const name = staff?.fullName || "";
      const result = await this.accountUI.openAuthModal({ notice: t("team.loginToFollow", { name }) });
      if (!result) return;
      await this.refreshFollows();
      if (this.follows.has(staffId)) return;
    }
    const wasFollowing = this.follows.has(staffId);
    this.pendingFollow = true;
    this.render();
    const res = wasFollowing ? await socialService.unfollow(staffId) : await socialService.follow(staffId);
    this.pendingFollow = false;
    if (res.success) {
      if (wasFollowing) this.follows.delete(staffId);
      else this.follows.add(staffId);
      const delta = wasFollowing ? -1 : 1;
      this.profile.stats = { ...this.profile.stats, followerCount: Math.max(0, (this.profile.stats.followerCount || 0) + delta) };
      this.render();
    } else {
      this.render();
      this.note(res.message || t("team.followFailed"));
    }
  }

  openLightbox(index) {
    const post = this.profile.posts[index];
    const box = document.getElementById("tm-lightbox");
    if (!post || !box) return;
    document.getElementById("tm-lightbox-img").src = postImageUrl(post);
    document.getElementById("tm-lightbox-caption").textContent = post.caption || "";
    box.hidden = false;
  }

  closeLightbox() {
    const box = document.getElementById("tm-lightbox");
    if (box) box.hidden = true;
  }
}

/* ---------------------------------------------------------------- khởi chạy */

function boot() {
  mountAppHeader({ active: "team" });
  const root = document.getElementById("team-root");
  if (!root) return;
  const page = new TeamPage(root);

  const area = document.getElementById("account-area");
  if (!isRemote()) {
    area?.remove(); // chế độ demo không có tài khoản
  } else {
    page.accountUI = new AccountUI({
      mountEl: area,
      onOpenMyBookings: () => window.location.assign("/me"),
      onOpenVouchers: () => window.location.assign("/me#vouchers"),
      onLoggedOut: () => page.refreshFollows()
    });
    page.accountUI.renderHeader();
    onAccountChange((profile) => {
      page.accountUI.renderHeader(profile);
      page.refreshFollows();
    });
    startAccount().then(() => page.refreshFollows());
  }
  page.start();
}

if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
else boot();
