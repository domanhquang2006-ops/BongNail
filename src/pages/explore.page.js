/**
 * BONG BEAUTY SALON — TRANG KHÁM PHÁ (/explore): bảng tin bài đăng của thợ
 * Phạm vi: Tầng Giao diện (Page Controller). Ai cũng xem được (không cần đăng nhập); thả tim cần đăng nhập.
 * Luồng: 12 bài mới nhất của mọi thợ đang hoạt động -> "Xem thêm" nạp trang cũ hơn theo mốc thời gian -> bấm ảnh hoặc số bình luận
 * sang trang thợ đúng bài (/team?s=<thợ>&post=<bài>, deep link) để xem ảnh lớn và bình luận.
 * Tên và ảnh thợ lấy từ store (dữ liệu công khai đã đồng bộ); bài đăng lấy từ social.service; tim/bình luận từ interaction.service.
 * Số tim/bình luận về sau bài đăng nên hiện "–" rồi được vá tại chỗ (không vẽ lại cả trang: ảnh không bị tạo lại, không nháy).
 */

import { store } from "../core/store.js";
import { isRemote } from "../core/config.js";
import { t, translatePage, getLocale } from "../locales/i18n.js";
import { SALON_EVENTS } from "../core/events.js";
import { escapeHtml } from "../utils/helpers.js";
import { resolveImageUrl } from "../services/media.service.js";
import { socialService, initialsOf, postImageUrl } from "../services/social.service.js";
import { interactionService } from "../services/interaction.service.js";
import { getAccount, onAccountChange, startAccount } from "../services/account.service.js";
import { AccountUI } from "./account.ui.js";
import { mountAppHeader } from "../components/app-header.js";

const HEART_SVG =
  '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1-1.1a5.5 5.5 0 0 0-7.8 7.8l1 1.1L12 21l7.8-7.5 1-1.1a5.5 5.5 0 0 0 0-7.8z"/></svg>';
const BUBBLE_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>';

/** Ngày đăng bài dạng ngắn theo ngôn ngữ đang chọn; chuỗi rỗng nếu thiếu hoặc sai định dạng. */
const postDate = (iso) => {
  const d = new Date(iso);
  if (!iso || Number.isNaN(d.getTime())) return "";
  return new Intl.DateTimeFormat(getLocale() === "en" ? "en-US" : "vi-VN", { day: "numeric", month: "numeric", year: "numeric" }).format(d);
};

export class ExplorePage {
  constructor(root) {
    this.root = root;
    this.posts = []; // bài đã tải, mới nhất trước
    this.hasMore = false;
    this.loaded = false;
    this.error = false;
    this.loadingMore = false;
    this.moreError = false;
    this.renderQueued = false;
    this.postStats = {}; // { [postId]: { likeCount, commentCount, likedByMe } }
    this.statsUser = undefined; // người dùng (userId hoặc null) mà postStats được tải cho; undefined = chưa tải
    this.statsChain = Promise.resolve(); // các lần tải số liệu xếp hàng: lần sau chỉ tải phần còn thiếu
    this.likePending = new Set();
    this.accountUI = null;
  }

  /** Thợ đang hoạt động theo mã (bài của thợ đã ẩn hoặc xóa không hiện) */
  staffById() {
    return new Map(
      store.staff
        .getAll()
        .filter((s) => !s.isDeleted && s.status === "active")
        .map((s) => [s.id, s])
    );
  }

  start() {
    this.render();
    window.addEventListener("salonAppReady", () => this.queueRender());
    window.addEventListener(SALON_EVENTS.STORAGE_UPDATED, () => this.queueRender());
    window.addEventListener(SALON_EVENTS.LANGUAGE_CHANGED, () => this.queueRender());
    this.root.addEventListener("click", (e) => this.onClick(e));
    return this.loadFirst();
  }

  queueRender() {
    if (this.renderQueued) return;
    this.renderQueued = true;
    requestAnimationFrame(() => {
      this.renderQueued = false;
      this.render();
    });
  }

  /* ---------------------------------------------------------------- tải dữ liệu */

  async loadFirst() {
    this.loaded = false;
    this.error = false;
    this.render();
    const res = await socialService.loadFeed();
    this.loaded = true;
    if (res.success) {
      this.posts = res.posts;
      this.hasMore = res.hasMore;
    } else {
      this.error = true;
    }
    this.render();
    await this.ensureStats();
  }

  async loadMore() {
    if (this.loadingMore || !this.hasMore) return;
    this.loadingMore = true;
    this.moreError = false;
    this.patchMore();
    const res = await socialService.loadFeed(this.posts.at(-1)?.createdAt);
    this.loadingMore = false;
    if (res.success) {
      const staff = this.staffById();
      const fresh = res.posts.filter((p) => staff.has(p.staffId));
      this.posts = [...this.posts, ...res.posts];
      this.hasMore = res.hasMore;
      // Chỉ thêm các thẻ mới vào cuối lưới: các ảnh đã hiện không bị tạo lại
      document.getElementById("ex-grid")?.insertAdjacentHTML("beforeend", fresh.map((p) => this.cardHtml(p, staff.get(p.staffId))).join(""));
      translatePage(this.root);
    } else {
      this.moreError = true;
    }
    this.patchMore();
    await this.ensureStats();
  }

  /** Tải số tim/bình luận cho các bài còn thiếu (hoặc tất cả khi đổi người dùng). Xếp hàng để không gọi trùng. */
  ensureStats() {
    this.statsChain = this.statsChain.then(() => this.fetchStats()).catch(() => {});
    return this.statsChain;
  }

  async fetchStats() {
    if (!isRemote() || this.posts.length === 0) return;
    const user = getAccount()?.userId || null;
    const stale = this.statsUser !== user;
    const ids = (stale ? this.posts : this.posts.filter((p) => !this.postStats[p.id])).map((p) => p.id);
    if (ids.length === 0) return;
    const res = await interactionService.loadStats(ids);
    if (!res.success) return;
    this.postStats = stale ? res.stats : { ...this.postStats, ...res.stats };
    this.statsUser = user;
    this.patchStats();
  }

  /* ---------------------------------------------------------------- vẽ giao diện */

  render() {
    const next = document.createElement("template");
    next.innerHTML = this.pageHtml();
    translatePage(next.content);
    if (next.innerHTML === this.root.innerHTML) return; // giống hệt trang đang hiện: không đụng vào (ảnh không bị tạo lại)
    this.root.replaceChildren(next.content);
  }

  pageHtml() {
    const head = `<header class="ex-head"><h1 class="sh-title">${escapeHtml(t("explore.title"))}</h1><p class="ex-sub">${escapeHtml(t("explore.subtitle"))}</p></header>`;
    return `${head}${this.bodyHtml()}`;
  }

  bodyHtml() {
    if (!isRemote()) return `<div class="sh-empty">${escapeHtml(t("explore.demo"))}</div>`;
    if (!this.loaded || store.staff.getAll().length === 0) return `<div class="ex-grid" id="ex-grid">${this.skeletonCards(6)}</div>`;
    if (this.error) {
      return `<div class="sh-empty">${escapeHtml(t("explore.loadFailed"))}<br><button type="button" class="sh-pill sh-pill--ghost" data-retry>${escapeHtml(t("explore.retry"))}</button></div>`;
    }
    const staff = this.staffById();
    const visible = this.posts.filter((p) => staff.has(p.staffId));
    if (visible.length === 0 && !this.hasMore) return `<div class="sh-empty">${escapeHtml(t("explore.empty"))}</div>`;
    return `<div class="ex-grid" id="ex-grid">${visible.map((p) => this.cardHtml(p, staff.get(p.staffId))).join("")}</div><div class="ex-more" id="ex-more">${this.moreHtml()}</div>`;
  }

  skeletonCards(n) {
    const card = '<div class="ex-card"><div class="sh-skeleton" style="height:40px"></div><div class="sh-skeleton" style="aspect-ratio:4/5"></div></div>';
    return card.repeat(n);
  }

  moreHtml() {
    if (!this.hasMore) return "";
    const label = t(this.loadingMore ? "explore.loading" : "explore.more");
    const note = this.moreError ? `<p class="ex-note" role="alert">${escapeHtml(t("explore.loadFailed"))}</p>` : "";
    return `${note}<button type="button" class="sh-pill sh-pill--ghost" data-more${this.loadingMore ? " disabled" : ""}>${escapeHtml(label)}</button>`;
  }

  statsOf(postId) {
    return this.postStats[postId] || { likeCount: 0, commentCount: 0, likedByMe: false, pending: true };
  }

  countText(st, n) {
    return st.pending ? "–" : String(n);
  }

  cardHtml(post, staff) {
    const profile = `/team?s=${encodeURIComponent(staff.id)}`;
    const target = `${profile}&post=${encodeURIComponent(post.id)}`;
    const avatarUrl = resolveImageUrl(staff.avatarUrl);
    const avatarStyle = avatarUrl ? ` style="background-image:url(${escapeHtml(JSON.stringify(avatarUrl))})"` : "";
    const date = postDate(post.createdAt);
    const st = this.statsOf(post.id);
    const like = isRemote()
      ? `<button type="button" class="tm-act tm-like${st.likedByMe ? " is-on" : ""}" data-like="${escapeHtml(post.id)}" aria-pressed="${st.likedByMe}" aria-label="${escapeHtml(t(st.likedByMe ? "social.unlike" : "social.like"))}">${HEART_SVG}<span>${this.countText(st, st.likeCount)}</span></button>
      <a class="tm-act" href="${escapeHtml(target)}" data-comments="${escapeHtml(post.id)}" aria-label="${escapeHtml(t("social.openComments"))}">${BUBBLE_SVG}<span>${this.countText(st, st.commentCount)}</span></a>`
      : "";
    return `<article class="ex-card" data-post-id="${escapeHtml(post.id)}">
      <header class="ex-card-head">
        <a class="ex-author" href="${escapeHtml(profile)}">
          <span class="ex-avatar"${avatarStyle}>${avatarUrl ? "" : escapeHtml(initialsOf(staff.fullName))}</span>
          <span class="ex-author-text"><strong class="ex-name">${escapeHtml(staff.fullName)}</strong><span class="ex-pos">${escapeHtml(staff.position || "")}</span></span>
        </a>
        ${date ? `<time class="ex-date" datetime="${escapeHtml(post.createdAt)}">${escapeHtml(date)}</time>` : ""}
      </header>
      <a class="ex-media" href="${escapeHtml(target)}" aria-label="${escapeHtml(t("explore.openPost", { name: staff.fullName }))}"><img src="${escapeHtml(postImageUrl(post))}" alt="${escapeHtml(post.caption)}" loading="lazy"></a>
      ${post.caption ? `<p class="ex-cap">${escapeHtml(post.caption)}</p>` : ""}
      <div class="ex-actions tm-post-actions">${like}</div>
    </article>`;
  }

  /* ---------------------------------------------------------------- cập nhật từng khối (không vẽ lại cả trang) */

  patchMore() {
    const el = document.getElementById("ex-more");
    if (!el) return;
    el.innerHTML = this.moreHtml();
    translatePage(el);
  }

  /** Đổi số tim, số bình luận và màu nút tim ngay tại chỗ: ảnh và phần còn lại giữ nguyên */
  patchStats() {
    this.root.querySelectorAll("[data-like]").forEach((btn) => {
      const st = this.statsOf(btn.getAttribute("data-like"));
      btn.classList.toggle("is-on", st.likedByMe);
      btn.setAttribute("aria-pressed", String(st.likedByMe));
      btn.setAttribute("aria-label", t(st.likedByMe ? "social.unlike" : "social.like"));
      const num = btn.querySelector("span");
      if (num) num.textContent = this.countText(st, st.likeCount);
    });
    this.root.querySelectorAll("[data-comments]").forEach((link) => {
      const st = this.statsOf(link.getAttribute("data-comments"));
      const num = link.querySelector("span");
      if (num) num.textContent = this.countText(st, st.commentCount);
    });
  }

  /* ---------------------------------------------------------------- tương tác */

  onClick(e) {
    const likeBtn = e.target.closest("[data-like]");
    if (likeBtn) return this.toggleLike(likeBtn.getAttribute("data-like"));
    if (e.target.closest("[data-more]")) return this.loadMore();
    if (e.target.closest("[data-retry]")) return this.loadFirst();
  }

  /** Mở hộp thoại đăng nhập; trả về true nếu đã đăng nhập xong (và nạp lại trạng thái tim của tài khoản) */
  async requireLogin() {
    if (getAccount()) return true;
    const result = await this.accountUI?.openAuthModal({ notice: t("explore.loginToLike") });
    if (!result) return false;
    await this.ensureStats();
    return true;
  }

  /** Thả tim / bỏ tim: hiện ngay, máy chủ từ chối thì hoàn lại */
  async toggleLike(postId) {
    if (this.likePending.has(postId)) return;
    if (!(await this.requireLogin())) return;
    const before = this.postStats[postId] || { likeCount: 0, commentCount: 0, likedByMe: false };
    const flipped = { ...before, likedByMe: !before.likedByMe, likeCount: Math.max(0, before.likeCount + (before.likedByMe ? -1 : 1)) };
    this.likePending.add(postId);
    this.postStats = { ...this.postStats, [postId]: flipped };
    this.patchStats();
    const res = await interactionService.toggleLike(postId);
    this.likePending.delete(postId);
    if (res.success) {
      this.postStats = { ...this.postStats, [postId]: { ...flipped, likedByMe: res.liked, likeCount: res.likeCount } };
    } else {
      this.postStats = { ...this.postStats, [postId]: before };
      if (res.authRequired) await this.requireLogin();
    }
    this.patchStats();
  }
}

/* ---------------------------------------------------------------- khởi chạy */

function boot() {
  mountAppHeader({ active: "explore" });
  const root = document.getElementById("explore-root");
  if (!root) return;
  const page = new ExplorePage(root);

  const area = document.getElementById("account-area");
  if (!isRemote()) {
    area?.remove(); // chế độ demo không có tài khoản
  } else {
    page.accountUI = new AccountUI({
      mountEl: area,
      onOpenMyBookings: () => window.location.assign("/me"),
      onOpenVouchers: () => window.location.assign("/me#vouchers"),
      onLoggedOut: () => page.ensureStats()
    });
    page.accountUI.renderHeader();
    onAccountChange((profile) => {
      page.accountUI.renderHeader(profile);
      page.ensureStats();
    });
    startAccount().then(() => page.ensureStats());
  }
  page.start();
}

if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
else boot();
