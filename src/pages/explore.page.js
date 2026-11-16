/**
 * BONG BEAUTY SALON — TRANG KHÁM PHÁ (/explore): bảng tin bài đăng của thợ, theo kiểu Facebook
 * Phạm vi: Tầng Giao diện (Page Controller). Ai cũng xem được (không cần đăng nhập); thả tim và bình luận cần đăng nhập.
 * Thẻ bài (từ trên xuống): đầu thẻ (avatar, tên, "x giờ trước · công khai", nút "···") -> NỘI DUNG CHỮ -> ảnh đúng tỉ lệ gốc trên nền xám
 * -> hàng số liệu (lượt thích, số bình luận) -> thanh Thích · Bình luận · Chia sẻ -> bình luận mở NGAY DƯỚI BÀI trong thẻ.
 * 12 bài mỗi trang, "Xem thêm" nạp trang cũ hơn theo mốc thời gian. Tên thợ dẫn tới hồ sơ công khai; từ thông báo vẫn dùng deep link
 * /team?s=&post=&comment= như cũ. Chia sẻ: trên thiết bị cảm ứng mở hộp chia sẻ của hệ điều hành, còn lại sao chép liên kết bài đăng.
 * Tên và ảnh thợ lấy từ store (dữ liệu công khai đã đồng bộ); bài đăng từ social.service; tim/bình luận từ interaction.service;
 * cột phải (máy tính): đội ngũ, nút đặt lịch và dịch vụ được đánh giá cao nhất (dữ liệu thật từ rating.service, ẩn khi chưa có đánh giá).
 * Số tim/bình luận về sau bài đăng nên được vá tại chỗ (không vẽ lại cả trang: ảnh không bị tạo lại, không nháy).
 */

import { store } from "../core/store.js";
import { isRemote } from "../core/config.js";
import { t, translatePage } from "../locales/i18n.js";
import { SALON_EVENTS } from "../core/events.js";
import { escapeHtml } from "../utils/helpers.js";
import { resolveImageUrl } from "../services/media.service.js";
import { socialService, initialsOf, postImageUrl, postReviewLabel } from "../services/social.service.js";
import { interactionService } from "../services/interaction.service.js";
import { ratingService, formatAverage } from "../services/rating.service.js";
import { timeAgo } from "../services/notification.service.js";
import { getAccount, onAccountChange, startAccount } from "../services/account.service.js";
import { createCommentPanel } from "../components/comment-panel.js";
import { toast } from "../components/toast.js";
import { AccountUI } from "./account.ui.js";
import { mountAppHeader } from "../components/app-header.js";

const HEART_SVG =
  '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1-1.1a5.5 5.5 0 0 0-7.8 7.8l1 1.1L12 21l7.8-7.5 1-1.1a5.5 5.5 0 0 0 0-7.8z"/></svg>';
const BUBBLE_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>';
const SHARE_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 4l6 6-6 6M21 10H9a6 6 0 0 0-6 6v3"/></svg>';
const GLOBE_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/></svg>';
const DOTS_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="5" cy="12" r="1.7"/><circle cx="12" cy="12" r="1.7"/><circle cx="19" cy="12" r="1.7"/></svg>';
const STAR_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.5l2.9 6.1 6.6.8-4.9 4.6 1.3 6.6L12 17.3 6.1 20.6l1.3-6.6L2.5 9.4l6.6-.8z"/></svg>';

const CAPTION_LONG = 140; // nội dung dài hơn mức này thì gập lại và có nút "Xem thêm"
const CONTACT_MAX = 10;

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
    this.panels = new Map(); // bình luận mở ngay dưới bài: postId -> { panel, open }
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
    // Menu "···": bấm ra ngoài hoặc Esc thì đóng
    document.addEventListener("click", (e) => {
      if (!e.target.closest?.(".ex-menu")) this.closeMenus();
    });
    document.addEventListener("keydown", (e) => e.key === "Escape" && this.closeMenus());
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
    this.closeMenus();
    // Bảng bình luận mở dưới bài là phần tử do trang gắn vào: gỡ ra trước khi so sánh để "giống hệt thì bỏ qua" vẫn đúng, rồi gắn lại
    this.detachPanels();
    const next = document.createElement("template");
    next.innerHTML = this.pageHtml();
    translatePage(next.content);
    if (next.innerHTML !== this.root.innerHTML) this.root.replaceChildren(next.content);
    this.attachPanels();
  }

  pageHtml() {
    return `<h1 class="ex-sr">${escapeHtml(t("explore.title"))}</h1>
      <div class="ex-layout">
        <div class="ex-col">${this.feedHtml()}</div>
        <aside class="ex-rail" aria-label="${escapeHtml(t("explore.railLabel"))}">${this.railHtml()}</aside>
      </div>`;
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
      '<div class="ex-post"><div class="ex-post-head"><div class="sh-skeleton ex-avatar"></div><div class="sh-skeleton" style="height:14px;width:140px"></div></div><div class="sh-skeleton" style="height:360px;border-radius:0"></div></div>';
    return post.repeat(n);
  }

  moreHtml() {
    if (!this.hasMore) return "";
    const label = t(this.loadingMore ? "explore.loading" : "explore.more");
    const note = this.moreError ? `<p class="ex-note" role="alert">${escapeHtml(t("explore.loadFailed"))}</p>` : "";
    return `${note}<button type="button" class="sh-pill sh-pill--ghost" data-more${this.loadingMore ? " disabled" : ""}>${escapeHtml(label)}</button>`;
  }

  /** Cột phải (chỉ hiện từ 1180px): đội ngũ (kiểu danh sách liên hệ), nút đặt lịch, dịch vụ được yêu thích */
  railHtml() {
    return `${this.contactsHtml()}<section class="ex-card ex-cta">
        <h2 class="ex-card-title">${escapeHtml(t("explore.bookTitle"))}</h2>
        <p class="ex-card-text">${escapeHtml(t("explore.bookText"))}</p>
        <a class="sh-pill sh-pill--block" href="/booking.html">${escapeHtml(t("explore.bookCta"))}</a>
      </section><div id="ex-top">${this.topHtml()}</div>`;
  }

  contactsHtml() {
    if (!isRemote()) return "";
    const staff = [...this.staffById().values()].sort((a, b) => String(a.fullName).localeCompare(String(b.fullName), "vi")).slice(0, CONTACT_MAX);
    if (staff.length === 0) return "";
    const rows = staff
      .map((s) => {
        const url = resolveImageUrl(s.avatarUrl);
        const style = url ? ` style="background-image:url(${escapeHtml(JSON.stringify(url))})"` : "";
        return `<li><a class="ex-contact" href="/team?s=${encodeURIComponent(s.id)}"><span class="ex-avatar ex-avatar--sm"${style}>${url ? "" : escapeHtml(initialsOf(s.fullName))}</span><span class="ex-contact-name">${escapeHtml(s.fullName)}</span></a></li>`;
      })
      .join("");
    return `<section class="ex-card"><h2 class="ex-card-title">${escapeHtml(t("explore.staffRow"))}</h2><ul class="ex-contacts">${rows}</ul></section>`;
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

  /** Dòng "♥ 12" chỉ hiện khi đã tải xong số liệu và có ít nhất một lượt thích */
  showLikes(st) {
    return isRemote() && !st.pending && st.likeCount > 0;
  }

  showCommentCount(st) {
    return isRemote() && !st.pending && st.commentCount > 0;
  }

  postUrl(post) {
    return `/team?s=${encodeURIComponent(post.staffId)}&post=${encodeURIComponent(post.id)}`;
  }

  postHtml(post, staff) {
    const id = escapeHtml(post.id);
    const profile = `/team?s=${encodeURIComponent(staff.id)}`;
    const avatarUrl = resolveImageUrl(staff.avatarUrl);
    const avatarStyle = avatarUrl ? ` style="background-image:url(${escapeHtml(JSON.stringify(avatarUrl))})"` : "";
    const when = timeAgo(post.createdAt);
    const st = this.statsOf(post.id);
    const remote = isRemote();
    const long = post.caption.length > CAPTION_LONG;
    const interact = remote
      ? `<button type="button" class="ex-act ex-like${st.likedByMe ? " is-on" : ""}" data-like="${id}" aria-pressed="${st.likedByMe}" aria-label="${escapeHtml(t(st.likedByMe ? "social.unlike" : "social.like"))}">${HEART_SVG}<span>${escapeHtml(t("explore.like"))}</span></button>
        <button type="button" class="ex-act" data-toggle-comments="${id}" aria-expanded="false">${BUBBLE_SVG}<span>${escapeHtml(t("social.comments"))}</span></button>`
      : "";
    const counts = remote
      ? `<div class="ex-counts">
          <span class="ex-count-likes" data-likes="${id}"${this.showLikes(st) ? "" : " hidden"}>${HEART_SVG}<span>${st.likeCount}</span></span>
          <button type="button" class="ex-count-cm" data-toggle-comments="${id}" data-cm-count="${id}" aria-expanded="false"${this.showCommentCount(st) ? "" : " hidden"}>${escapeHtml(t("social.commentCount", { n: st.commentCount }))}</button>
        </div>`
      : "";
    return `<article class="ex-post" data-post-id="${id}">
      <header class="ex-post-head">
        <a class="ex-author" href="${escapeHtml(profile)}">
          <span class="ex-avatar"${avatarStyle}>${avatarUrl ? "" : escapeHtml(initialsOf(staff.fullName))}</span>
          <span class="ex-author-text"><strong class="ex-name">${escapeHtml(staff.fullName)}</strong>
            <span class="ex-meta">${when ? `<time datetime="${escapeHtml(post.createdAt)}">${escapeHtml(when)}</time>` : ""}<span class="ex-dot" aria-hidden="true">·</span><span class="ex-public" role="img" aria-label="${escapeHtml(t("explore.public"))}">${GLOBE_SVG}</span></span>
          </span>
        </a>
        <div class="ex-menu">
          <button type="button" class="ex-dots" data-menu="${id}" aria-haspopup="menu" aria-expanded="false" aria-label="${escapeHtml(t("explore.moreOptions"))}">${DOTS_SVG}</button>
          <div class="ex-menu-list" role="menu" hidden>
            <a class="ex-menu-item" role="menuitem" href="${escapeHtml(profile)}">${escapeHtml(t("explore.viewProfile"))}</a>
            <button type="button" class="ex-menu-item" role="menuitem" data-copy-link="${id}">${escapeHtml(t("explore.copyLink"))}</button>
          </div>
        </div>
      </header>
      ${postReviewLabel(post) ? `<p class="ex-by">${escapeHtml(postReviewLabel(post))}</p>` : ""}
      ${post.caption ? `<div class="ex-text"><p class="ex-cap${long ? " is-clamped" : ""}">${escapeHtml(post.caption)}</p>${long ? `<button type="button" class="ex-expand" data-expand>${escapeHtml(t("explore.expand"))}</button>` : ""}</div>` : ""}
      <div class="ex-photo"><img src="${escapeHtml(postImageUrl(post))}" alt="${escapeHtml(post.caption)}" loading="lazy"></div>
      ${counts}
      <div class="ex-actions" role="group" aria-label="${escapeHtml(t("explore.actions"))}">
        ${interact}
        <button type="button" class="ex-act" data-share="${id}">${SHARE_SVG}<span>${escapeHtml(t("explore.share"))}</span></button>
      </div>
      <div class="ex-comments" data-comments-host="${id}" hidden></div>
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

  /** Đổi nút tim, dòng "♥ N" và "N bình luận" ngay tại chỗ: ảnh và phần còn lại giữ nguyên */
  patchStats() {
    this.root.querySelectorAll("[data-like]").forEach((btn) => {
      const st = this.statsOf(btn.getAttribute("data-like"));
      btn.classList.toggle("is-on", st.likedByMe);
      btn.setAttribute("aria-pressed", String(st.likedByMe));
      btn.setAttribute("aria-label", t(st.likedByMe ? "social.unlike" : "social.like"));
    });
    this.root.querySelectorAll("[data-likes]").forEach((el) => {
      const st = this.statsOf(el.getAttribute("data-likes"));
      el.hidden = !this.showLikes(st);
      const num = el.querySelector("span");
      if (num) num.textContent = String(st.likeCount);
    });
    this.root.querySelectorAll("[data-cm-count]").forEach((el) => {
      const st = this.statsOf(el.getAttribute("data-cm-count"));
      el.hidden = !this.showCommentCount(st);
      el.textContent = t("social.commentCount", { n: st.commentCount });
    });
  }

  /* ---------------------------------------------------------------- bình luận ngay dưới bài */

  findHost(postId) {
    return [...this.root.querySelectorAll("[data-comments-host]")].find((h) => h.getAttribute("data-comments-host") === postId) || null;
  }

  /** Nút "Bình luận" và "N bình luận" của một bài: báo trạng thái mở/đóng cho trình đọc màn hình */
  setToggleState(postId, open) {
    this.root.querySelectorAll("[data-toggle-comments]").forEach((el) => {
      if (el.getAttribute("data-toggle-comments") === postId) el.setAttribute("aria-expanded", String(open));
    });
  }

  detachPanels() {
    this.panels.forEach((entry, postId) => {
      entry.panel.root.remove();
      const host = this.findHost(postId);
      if (host) host.hidden = true;
      this.setToggleState(postId, false);
    });
  }

  attachPanels() {
    this.panels.forEach((entry, postId) => {
      const host = this.findHost(postId);
      if (!host) return;
      host.appendChild(entry.panel.root);
      host.hidden = !entry.open;
      this.setToggleState(postId, entry.open);
    });
  }

  /** Mở/đóng bình luận ngay dưới bài (không rời bảng tin); lần đầu mở thì dựng bảng và tải bình luận */
  toggleComments(postId) {
    if (!isRemote()) return;
    const host = this.findHost(postId);
    if (!host) return;
    let entry = this.panels.get(postId);
    if (!entry) {
      const panel = createCommentPanel({
        postId,
        isSignedIn: () => Boolean(getAccount()),
        // Đăng nhập xong thì nạp lại để thấy "của tôi", quyền xóa và nút báo cáo đúng với tài khoản mới
        onRequireLogin: async () => {
          const ok = await this.requireLogin("explore.loginToComment");
          if (ok) panel.load();
          return ok;
        },
        onCountChange: (delta) => {
          const st = this.postStats[postId] || { likeCount: 0, commentCount: 0, likedByMe: false };
          this.postStats = { ...this.postStats, [postId]: { ...st, commentCount: Math.max(0, st.commentCount + delta) } };
          this.patchStats();
        }
      });
      entry = { panel, open: false };
      this.panels.set(postId, entry);
      host.appendChild(panel.root);
      panel.load();
    }
    entry.open = !entry.open;
    host.hidden = !entry.open;
    this.setToggleState(postId, entry.open);
  }

  /* ---------------------------------------------------------------- menu "···" và chia sẻ */

  closeMenus() {
    this.root.querySelectorAll(".ex-menu-list:not([hidden])").forEach((list) => {
      list.hidden = true;
      list.parentElement?.querySelector(".ex-dots")?.setAttribute("aria-expanded", "false");
    });
  }

  toggleMenu(button) {
    const list = button.parentElement?.querySelector(".ex-menu-list");
    if (!list) return;
    const willOpen = list.hidden;
    this.closeMenus();
    list.hidden = !willOpen;
    button.setAttribute("aria-expanded", String(willOpen));
  }

  /** Địa chỉ đầy đủ của bài (mở đúng bài ở trang thợ) */
  absoluteUrl(post) {
    return `${window.location.origin}${this.postUrl(post)}`;
  }

  async copyLink(url) {
    try {
      await navigator.clipboard.writeText(url);
      toast.success(t("explore.copied"));
      return;
    } catch (err) {
      /* trình duyệt chặn clipboard: thử cách cũ */
    }
    const area = document.createElement("textarea");
    area.value = url;
    area.setAttribute("readonly", "");
    area.style.cssText = "position:fixed;opacity:0;pointer-events:none";
    document.body.appendChild(area);
    area.select();
    let ok = false;
    try {
      ok = document.execCommand("copy");
    } catch (err) {
      ok = false;
    }
    area.remove();
    if (ok) toast.success(t("explore.copied"));
    else toast.error(t("explore.copyFailed"));
  }

  /** Chia sẻ: thiết bị cảm ứng (điện thoại) mở hộp chia sẻ của hệ điều hành; còn lại sao chép liên kết */
  async sharePost(postId) {
    const post = this.posts.find((p) => p.id === postId);
    const staff = post ? this.staffById().get(post.staffId) : null;
    if (!post || !staff) return;
    const url = this.absoluteUrl(post);
    const touch = window.matchMedia?.("(pointer: coarse)")?.matches;
    if (touch && typeof navigator.share === "function") {
      try {
        await navigator.share({ title: t("explore.shareTitle", { name: staff.fullName }), url });
        return;
      } catch (err) {
        if (err?.name === "AbortError") return; // người dùng tự đóng hộp chia sẻ
      }
    }
    await this.copyLink(url);
  }

  /* ---------------------------------------------------------------- tương tác */

  onClick(e) {
    const likeBtn = e.target.closest("[data-like]");
    if (likeBtn) return this.toggleLike(likeBtn.getAttribute("data-like"));
    const cm = e.target.closest("[data-toggle-comments]");
    if (cm) return this.toggleComments(cm.getAttribute("data-toggle-comments"));
    const share = e.target.closest("[data-share]");
    if (share) return this.sharePost(share.getAttribute("data-share"));
    const menu = e.target.closest("[data-menu]");
    if (menu) return this.toggleMenu(menu);
    const copy = e.target.closest("[data-copy-link]");
    if (copy) {
      const post = this.posts.find((p) => p.id === copy.getAttribute("data-copy-link"));
      this.closeMenus();
      if (post) return this.copyLink(this.absoluteUrl(post));
      return;
    }
    const expand = e.target.closest("[data-expand]");
    if (expand) {
      expand.previousElementSibling?.classList.remove("is-clamped"); // đoạn nội dung đứng ngay trước nút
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
