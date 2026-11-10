/**
 * BONG BEAUTY SALON — TRANG KHÁM PHÁ (/explore): bảng tin bài đăng của thợ, kiểu mạng xã hội một cột
 * Phạm vi: Tầng Giao diện (Page Controller). Ai cũng xem được (không cần đăng nhập); thả tim và bình luận cần đăng nhập.
 * Luồng: hàng thợ -> các bài mới nhất của mọi thợ đang hoạt động (12 bài mỗi trang, "Xem thêm" nạp trang cũ hơn theo mốc thời gian)
 * -> thả tim ngay trên thẻ -> "Xem bình luận" mở KHUNG BÌNH LUẬN ngay tại chỗ (comment-sheet), người dùng không rời bảng tin.
 * Tên thợ dẫn tới hồ sơ công khai; từ thông báo vẫn dùng deep link /team?s=&post=&comment= như cũ.
 * Tên và ảnh thợ lấy từ store (dữ liệu công khai đã đồng bộ); bài đăng từ social.service; tim/bình luận từ interaction.service;
 * cột phải (máy tính) có nút đặt lịch và các dịch vụ được đánh giá cao nhất (dữ liệu thật từ rating.service, ẩn khi chưa có đánh giá).
 * Số tim/bình luận về sau bài đăng nên hiện "–" rồi được vá tại chỗ (không vẽ lại cả trang: ảnh không bị tạo lại, không nháy).
 */

import { store } from "../core/store.js";
import { isRemote } from "../core/config.js";
import { t, translatePage } from "../locales/i18n.js";
import { SALON_EVENTS } from "../core/events.js";
import { escapeHtml } from "../utils/helpers.js";
import { resolveImageUrl } from "../services/media.service.js";
import { socialService, initialsOf, postImageUrl } from "../services/social.service.js";
import { interactionService } from "../services/interaction.service.js";
import { ratingService, formatAverage } from "../services/rating.service.js";
import { timeAgo } from "../services/notification.service.js";
import { getAccount, onAccountChange, startAccount } from "../services/account.service.js";
import { openCommentSheet } from "../components/comment-sheet.js";
import { AccountUI } from "./account.ui.js";
import { mountAppHeader } from "../components/app-header.js";

const HEART_SVG =
  '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1-1.1a5.5 5.5 0 0 0-7.8 7.8l1 1.1L12 21l7.8-7.5 1-1.1a5.5 5.5 0 0 0 0-7.8z"/></svg>';
const BUBBLE_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>';
const STAR_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.5l2.9 6.1 6.6.8-4.9 4.6 1.3 6.6L12 17.3 6.1 20.6l1.3-6.6L2.5 9.4l6.6-.8z"/></svg>';

const CAPTION_LONG = 90; // chú thích dài hơn mức này thì gập lại và có nút "xem thêm"
const STORY_MAX = 12;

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
    this.topServices = []; // dịch vụ được đánh giá cao nhất: [{ id, name, count, average }]
    this.topRequested = false;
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
    window.addEventListener("salonAppReady", () => {
      this.queueRender();
      this.maybeLoadTopServices();
    });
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
    this.maybeLoadTopServices();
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
      // Chỉ thêm các thẻ mới vào cuối bảng tin: các ảnh đã hiện không bị tạo lại
      document.getElementById("ex-feed")?.insertAdjacentHTML("beforeend", fresh.map((p) => this.postHtml(p, staff.get(p.staffId))).join(""));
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

  /** Dịch vụ được đánh giá cao nhất cho cột phải: tải MỘT lần khi đã có danh mục dịch vụ; lỗi thì bỏ qua (cột phải ẩn mục này) */
  async maybeLoadTopServices() {
    if (this.topRequested || !isRemote()) return;
    const services = store.services.getAll().filter((s) => !s.isDeleted && s.status !== "inactive");
    if (services.length === 0) return;
    this.topRequested = true;
    const res = await ratingService.loadStats(services.map((s) => s.id).slice(0, 100));
    if (!res.success) return;
    this.topServices = services
      .map((s) => ({ id: s.id, name: s.name, ...(res.stats[s.id] || { count: 0, average: 0 }) }))
      .filter((s) => s.count > 0)
      .sort((a, b) => b.average - a.average || b.count - a.count)
      .slice(0, 3);
    this.patchTop();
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
    return `<h1 class="ex-sr">${escapeHtml(t("explore.title"))}</h1>
      <div class="ex-layout">
        <div class="ex-col">${this.storiesHtml()}${this.feedHtml()}</div>
        <aside class="ex-rail" aria-label="${escapeHtml(t("explore.railLabel"))}">${this.railHtml()}</aside>
      </div>`;
  }

  /** Hàng thợ đang hoạt động (kiểu "stories"): bấm sang hồ sơ công khai của thợ */
  storiesHtml() {
    if (!isRemote()) return "";
    const staff = [...this.staffById().values()].sort((a, b) => String(a.fullName).localeCompare(String(b.fullName), "vi")).slice(0, STORY_MAX);
    if (staff.length === 0) return "";
    const items = staff
      .map((s) => {
        const url = resolveImageUrl(s.avatarUrl);
        const style = url ? ` style="background-image:url(${escapeHtml(JSON.stringify(url))})"` : "";
        const first = String(s.fullName).trim().split(/\s+/).slice(-1)[0] || s.fullName;
        return `<a class="ex-story" href="/team?s=${encodeURIComponent(s.id)}" aria-label="${escapeHtml(s.fullName)}">
          <span class="ex-ring"><span class="ex-avatar ex-avatar--lg"${style}>${url ? "" : escapeHtml(initialsOf(s.fullName))}</span></span>
          <span class="ex-story-name">${escapeHtml(first)}</span>
        </a>`;
      })
      .join("");
    return `<nav class="ex-stories" aria-label="${escapeHtml(t("explore.staffRow"))}">${items}</nav>`;
  }

  feedHtml() {
    if (!isRemote()) return `<div class="sh-empty">${escapeHtml(t("explore.demo"))}</div>`;
    if (!this.loaded || store.staff.getAll().length === 0) return `<div class="ex-feed" id="ex-feed">${this.skeletonPosts(2)}</div>`;
    if (this.error) {
      return `<div class="sh-empty">${escapeHtml(t("explore.loadFailed"))}<br><button type="button" class="sh-pill sh-pill--ghost" data-retry>${escapeHtml(t("explore.retry"))}</button></div>`;
    }
    const staff = this.staffById();
    const visible = this.posts.filter((p) => staff.has(p.staffId));
    if (visible.length === 0 && !this.hasMore) return `<div class="sh-empty">${escapeHtml(t("explore.empty"))}</div>`;
    return `<div class="ex-feed" id="ex-feed">${visible.map((p) => this.postHtml(p, staff.get(p.staffId))).join("")}</div><div class="ex-more" id="ex-more">${this.moreHtml()}</div>`;
  }

  skeletonPosts(n) {
    const post =
      '<div class="ex-post"><div class="ex-post-head"><div class="sh-skeleton ex-avatar"></div><div class="sh-skeleton" style="height:14px;width:120px"></div></div><div class="sh-skeleton" style="aspect-ratio:4/5"></div></div>';
    return post.repeat(n);
  }

  moreHtml() {
    if (!this.hasMore) return "";
    const label = t(this.loadingMore ? "explore.loading" : "explore.more");
    const note = this.moreError ? `<p class="ex-note" role="alert">${escapeHtml(t("explore.loadFailed"))}</p>` : "";
    return `${note}<button type="button" class="sh-pill sh-pill--ghost" data-more${this.loadingMore ? " disabled" : ""}>${escapeHtml(label)}</button>`;
  }

  /** Cột phải (chỉ hiện từ 1100px): nút đặt lịch và các dịch vụ được yêu thích */
  railHtml() {
    return `<section class="ex-card ex-cta">
        <h2 class="ex-card-title">${escapeHtml(t("explore.bookTitle"))}</h2>
        <p class="ex-card-text">${escapeHtml(t("explore.bookText"))}</p>
        <a class="sh-pill sh-pill--block" href="/booking.html">${escapeHtml(t("explore.bookCta"))}</a>
      </section><div id="ex-top">${this.topHtml()}</div>`;
  }

  topHtml() {
    if (this.topServices.length === 0) return "";
    const rows = this.topServices
      .map(
        (s) =>
          `<li class="ex-top-row"><span class="ex-top-name">${escapeHtml(s.name)}</span><span class="ex-top-score" aria-label="${escapeHtml(t("rating.summaryLabel", { avg: formatAverage(s.average), n: s.count }))}">${STAR_SVG}<strong>${escapeHtml(formatAverage(s.average))}</strong><span>(${s.count})</span></span></li>`
      )
      .join("");
    return `<section class="ex-card"><h2 class="ex-card-title">${escapeHtml(t("explore.topServices"))}</h2><ul class="ex-top">${rows}</ul></section>`;
  }

  statsOf(postId) {
    return this.postStats[postId] || { likeCount: 0, commentCount: 0, likedByMe: false, pending: true };
  }

  likesText(st) {
    if (st.pending) return "–";
    return st.likeCount > 0 ? t("social.likeCount", { n: st.likeCount }) : t("explore.firstLike");
  }

  commentsText(st) {
    if (st.pending) return t("explore.viewCommentsPending");
    return st.commentCount > 0 ? t("explore.viewComments", { n: st.commentCount }) : t("explore.addComment");
  }

  postHtml(post, staff) {
    const id = escapeHtml(post.id);
    const avatarUrl = resolveImageUrl(staff.avatarUrl);
    const avatarStyle = avatarUrl ? ` style="background-image:url(${escapeHtml(JSON.stringify(avatarUrl))})"` : "";
    const when = timeAgo(post.createdAt);
    const st = this.statsOf(post.id);
    const long = post.caption.length > CAPTION_LONG;
    const actions = isRemote()
      ? `<div class="ex-bar">
          <button type="button" class="ex-ico ex-like${st.likedByMe ? " is-on" : ""}" data-like="${id}" aria-pressed="${st.likedByMe}" aria-label="${escapeHtml(t(st.likedByMe ? "social.unlike" : "social.like"))}">${HEART_SVG}</button>
          <button type="button" class="ex-ico" data-open-comments="${id}" aria-label="${escapeHtml(t("social.openComments"))}">${BUBBLE_SVG}</button>
        </div>
        <p class="ex-likes" data-likes="${id}">${escapeHtml(this.likesText(st))}</p>`
      : "";
    const comments = isRemote()
      ? `<button type="button" class="ex-viewcm" data-open-comments="${id}" data-cm-label="${id}">${escapeHtml(this.commentsText(st))}</button>`
      : "";
    return `<article class="ex-post" data-post-id="${id}">
      <header class="ex-post-head">
        <a class="ex-author" href="/team?s=${encodeURIComponent(staff.id)}">
          <span class="ex-avatar"${avatarStyle}>${avatarUrl ? "" : escapeHtml(initialsOf(staff.fullName))}</span>
          <span class="ex-author-text"><strong class="ex-name">${escapeHtml(staff.fullName)}</strong><span class="ex-pos">${escapeHtml(staff.position || "")}</span></span>
        </a>
        ${when ? `<time class="ex-date" datetime="${escapeHtml(post.createdAt)}">${escapeHtml(when)}</time>` : ""}
      </header>
      <div class="ex-photo"><img src="${escapeHtml(postImageUrl(post))}" alt="${escapeHtml(post.caption)}" loading="lazy"></div>
      ${actions}
      ${post.caption ? `<p class="ex-cap${long ? " is-clamped" : ""}"><strong>${escapeHtml(staff.fullName)}</strong> ${escapeHtml(post.caption)}</p>${long ? `<button type="button" class="ex-expand" data-expand>${escapeHtml(t("explore.expand"))}</button>` : ""}` : ""}
      ${comments}
    </article>`;
  }

  /* ---------------------------------------------------------------- cập nhật từng khối (không vẽ lại cả trang) */

  patchMore() {
    const el = document.getElementById("ex-more");
    if (!el) return;
    el.innerHTML = this.moreHtml();
    translatePage(el);
  }

  patchTop() {
    const el = document.getElementById("ex-top");
    if (!el) return;
    el.innerHTML = this.topHtml();
    translatePage(el);
  }

  /** Đổi số tim, dòng bình luận và màu nút tim ngay tại chỗ: ảnh và phần còn lại giữ nguyên */
  patchStats() {
    this.root.querySelectorAll("[data-like]").forEach((btn) => {
      const st = this.statsOf(btn.getAttribute("data-like"));
      btn.classList.toggle("is-on", st.likedByMe);
      btn.setAttribute("aria-pressed", String(st.likedByMe));
      btn.setAttribute("aria-label", t(st.likedByMe ? "social.unlike" : "social.like"));
    });
    this.root.querySelectorAll("[data-likes]").forEach((el) => {
      el.textContent = this.likesText(this.statsOf(el.getAttribute("data-likes")));
    });
    this.root.querySelectorAll("[data-cm-label]").forEach((el) => {
      el.textContent = this.commentsText(this.statsOf(el.getAttribute("data-cm-label")));
    });
  }

  /* ---------------------------------------------------------------- tương tác */

  onClick(e) {
    const likeBtn = e.target.closest("[data-like]");
    if (likeBtn) return this.toggleLike(likeBtn.getAttribute("data-like"));
    const cm = e.target.closest("[data-open-comments]");
    if (cm) return this.openComments(cm.getAttribute("data-open-comments"), cm);
    const expand = e.target.closest("[data-expand]");
    if (expand) {
      expand.previousElementSibling?.classList.remove("is-clamped"); // đoạn chú thích đứng ngay trước nút
      expand.remove();
      return;
    }
    if (e.target.closest("[data-more]")) return this.loadMore();
    if (e.target.closest("[data-retry]")) return this.loadFirst();
  }

  /** Mở hộp thoại đăng nhập; trả về true nếu đã đăng nhập xong (và nạp lại trạng thái tim của tài khoản) */
  async requireLogin(noticeKey = "explore.loginToLike") {
    if (getAccount()) return true;
    const result = await this.accountUI?.openAuthModal({ notice: t(noticeKey) });
    if (!result) return false;
    await this.ensureStats();
    return true;
  }

  /** Mở khung bình luận ngay trên bảng tin (không chuyển trang); số bình luận trên thẻ đổi theo khi gửi hoặc xóa */
  openComments(postId, opener) {
    if (!isRemote()) return;
    const post = this.posts.find((p) => p.id === postId);
    const staff = post ? this.staffById().get(post.staffId) : null;
    openCommentSheet({
      postId,
      title: staff ? t("explore.sheetTitleOf", { name: staff.fullName }) : undefined,
      opener,
      isSignedIn: () => Boolean(getAccount()),
      onRequireLogin: () => this.requireLogin("explore.loginToComment"),
      onCountChange: (delta) => {
        const st = this.postStats[postId] || { likeCount: 0, commentCount: 0, likedByMe: false };
        this.postStats = { ...this.postStats, [postId]: { ...st, commentCount: Math.max(0, st.commentCount + delta) } };
        this.patchStats();
      }
    });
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
