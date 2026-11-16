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
import { socialService, initialsOf, postImageUrl, postReviewLabel } from "../services/social.service.js";
import { interactionService } from "../services/interaction.service.js";
import { createCommentPanel } from "../components/comment-panel.js";
import { getAccount, onAccountChange, startAccount } from "../services/account.service.js";
import { AccountUI } from "./account.ui.js";
import { mountAppHeader } from "../components/app-header.js";

const WEEK_DAYS = 7;

const addDays = (dateStr, n) => {
  const [y, m, d] = dateStr.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
};

const HEART_SVG =
  '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1-1.1a5.5 5.5 0 0 0-7.8 7.8l1 1.1L12 21l7.8-7.5 1-1.1a5.5 5.5 0 0 0 0-7.8z"/></svg>';
const BUBBLE_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>';

/** Ngày đăng bài dạng ngắn theo ngôn ngữ đang chọn; chuỗi rỗng nếu thiếu hoặc sai định dạng. */
const postDate = (iso) => {
  const d = new Date(iso);
  if (!iso || Number.isNaN(d.getTime())) return "";
  return new Intl.DateTimeFormat(getLocale() === "en" ? "en-US" : "vi-VN", { day: "numeric", month: "numeric", year: "numeric" }).format(d);
};

export class TeamPage {
  constructor(root, search = window.location.search) {
    this.root = root;
    const params = new URLSearchParams(search);
    this.staffId = params.get("s");
    // Đích đến từ thông báo (?post=&comment=): mở khung ảnh đúng bài khi hồ sơ tải xong (openTarget)
    this.target = params.get("post") ? { postId: params.get("post"), commentId: params.get("comment") } : null;
    this.directory = { stats: {}, previews: new Map() };
    this.profile = { loaded: false, posts: [], stats: { postCount: 0, followerCount: 0 }, error: false };
    this.follows = new Set();
    this.chatReady = null; // Set mã thợ nhận được tin nhắn; null = chưa biết (giữ nút như cũ)
    this.pendingFollow = false;
    this.renderQueued = false;
    this.postStats = {}; // { [postId]: { likeCount, commentCount, likedByMe } }
    this.statsUser = undefined; // người dùng (userId hoặc null) mà postStats đã được tải cho; undefined = chưa tải lần nào
    this.statsInflight = null; // lần tải số tim đang chạy (dùng chung, khỏi gọi trùng)
    this.likePending = new Set();
    this.lightboxIndex = -1;
    this.commentPanel = null;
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
    document.addEventListener("keydown", (e) => e.key === "Escape" && this.onEscape());
    // Bấm thông báo của chính trang này: chuông báo qua sự kiện, không tải lại trang
    window.addEventListener("bb:notify-open", (e) => {
      this.target = e.detail?.postId ? e.detail : null;
      this.openTarget();
    });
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
    if (this.staffId) {
      // Danh sách theo dõi và hồ sơ công khai không phụ thuộc nhau: tải song song, rồi chỉ thay các khối liên quan (không vẽ lại cả trang)
      const [follows, res, chatReady] = await Promise.all([socialService.myFollows(), socialService.loadProfile(this.staffId), socialService.chatReadyStaff()]);
      this.follows = new Set(follows);
      this.chatReady = chatReady ? new Set(chatReady) : null;
      this.profile = res.success
        ? { loaded: true, posts: res.posts, stats: res.stats, error: false }
        : { loaded: true, posts: [], stats: this.profile.stats, error: true };
      this.patchStats();
      this.patchHeroActions();
      this.patchPosts();
      this.openTarget();
      await this.loadPostStats();
      return;
    }
    this.follows = new Set(await socialService.myFollows());
    this.directory = await socialService.loadDirectory(this.activeStaff().map((s) => s.id));
    this.queueRender();
  }

  /** Mở khung ảnh đúng bài (và bình luận) mà thông báo trỏ tới. Hồ sơ chưa tải xong thì đợi; bài không còn thì ở lại hồ sơ và báo ngắn. */
  openTarget() {
    const { postId, commentId } = this.target || {};
    if (!postId || !this.profile.loaded) return;
    this.target = null;
    const index = this.profile.posts.findIndex((p) => p.id === postId);
    if (index < 0) return this.note(t("team.postGone"));
    this.openLightbox(index, { focusCommentId: commentId });
  }

  /**
   * Số tim, số bình luận và "mình đã thích chưa" của các bài đang hiển thị.
   * Mỗi người dùng chỉ tải một lần (đăng nhập/đăng xuất làm người dùng đổi nên tải lại); đang tải thì dùng chung lần đó.
   */
  async loadPostStats() {
    if (!isRemote() || !this.staffId || !this.profile.loaded || this.profile.posts.length === 0) return;
    const user = getAccount()?.userId || null;
    if (this.statsUser === user) return;
    if (this.statsInflight) return this.statsInflight;
    this.statsInflight = (async () => {
      const res = await interactionService.loadStats(this.profile.posts.map((p) => p.id));
      this.statsInflight = null;
      if (!res.success) return;
      this.postStats = res.stats;
      this.statsUser = user;
      this.patchPostActions();
      this.syncLightboxLike();
      if ((getAccount()?.userId || null) !== user) await this.loadPostStats(); // đổi tài khoản trong lúc chờ
    })();
    return this.statsInflight;
  }

  /** Gọi lại khi đăng nhập/đăng xuất: nạp lại danh sách theo dõi và trạng thái tim của tài khoản hiện tại */
  async refreshFollows() {
    this.follows = isRemote() ? new Set(await socialService.myFollows()) : new Set();
    this.patchHeroActions();
    await this.loadPostStats();
  }

  /* ---------------------------------------------------------------- vẽ giao diện */

  render() {
    const prevScroll = window.scrollY;
    // Dựng vào <template> (không tải ảnh, không chạm trang) rồi so sánh: giống hệt trang đang hiển thị thì bỏ qua, ảnh và khối khác không bị tạo lại
    const next = document.createElement("template");
    next.innerHTML = this.staffId ? this.profileHtml() : this.directoryHtml();
    translatePage(next.content);
    if (next.innerHTML === this.root.innerHTML) return;
    this.root.replaceChildren(next.content);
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

  /** Thợ đang xem trong danh sách thợ đang hoạt động (undefined nếu chưa có dữ liệu hoặc không tồn tại) */
  currentStaff() {
    return this.activeStaff().find((s) => s.id === this.staffId);
  }

  /** Số bài + số người theo dõi (chỉ khi đã tải xong hồ sơ công khai) */
  statsHtml() {
    if (!(isRemote() && this.profile.loaded && !this.profile.error)) return "";
    const stats = this.profile.stats;
    return `<span>${escapeHtml(t("team.posts", { n: stats.postCount }))}</span><span>${escapeHtml(t("team.followers", { n: stats.followerCount }))}</span>`;
  }

  /** Nút Đặt lịch / Theo dõi / Nhắn tin + dòng ghi chú. Đổi theo tài khoản và theo dõi nên được vẽ riêng (patchHeroActions). */
  heroActionsHtml(staff) {
    const account = getAccount();
    const isMe = account?.staffId === staff.id;
    const following = this.follows.has(staff.id);
    const firstName = String(staff.fullName).trim().split(/\s+/).slice(-1)[0] || staff.fullName;

    const followBtn =
      !isRemote() || isMe
        ? ""
        : `<button type="button" class="sh-pill sh-pill--ghost" data-follow="${escapeHtml(staff.id)}" aria-pressed="${following}"${this.pendingFollow ? " disabled" : ""}>${escapeHtml(t(following ? "team.following" : "team.follow"))}</button>`;

    // "Nhắn tin": chỉ khách (hoặc người chưa đăng nhập) thấy; máy chủ kiểm tra thêm các điều kiện khác
    // Thợ chưa có tài khoản nhận tin thì nút mờ, không bấm được, kèm lý do (chưa biết thì giữ nút như cũ; máy chủ vẫn kiểm tra)
    const canMessage = !this.chatReady || this.chatReady.has(staff.id);
    const messageBtn =
      !isRemote() || isMe || (account && account.role !== "customer")
        ? ""
        : canMessage
          ? `<a class="sh-pill sh-pill--ghost" href="/chat?staff=${encodeURIComponent(staff.id)}" data-message>${escapeHtml(t("team.message"))}</a>`
          : `<span class="sh-pill sh-pill--ghost" aria-disabled="true" data-message-off title="${escapeHtml(t("team.messageUnavailableHint"))}">${escapeHtml(t("team.messageUnavailable"))}</span>`;

    return `<a class="sh-pill" href="/booking.html?staff=${encodeURIComponent(staff.id)}">${escapeHtml(t("team.bookWith", { name: firstName }))}</a>
              ${followBtn}
              ${messageBtn}
              <p class="tm-follow-note" id="tm-follow-note" role="status"></p>`;
  }

  /** Lưới bài đăng (hoặc khung chờ / báo lỗi / trống). Được vẽ riêng khi hồ sơ công khai tải xong (patchPosts). */
  postsHtml(staff) {
    if (!isRemote()) return "";
    if (!this.profile.loaded) return `<div class="tm-posts">${'<div class="sh-skeleton" style="aspect-ratio:1/1"></div>'.repeat(3)}</div>`;
    if (this.profile.error) return `<div class="sh-empty">${escapeHtml(t("me.loadFailed"))}</div>`;
    if (this.profile.posts.length === 0) return `<div class="sh-empty">${escapeHtml(t("team.noPosts"))}</div>`;
    return `<div class="tm-posts">${this.profile.posts
      .map(
        (p, i) =>
          `<article class="tm-post-card">
              <button type="button" class="tm-post" data-post="${i}" aria-label="${escapeHtml(p.caption || staff.fullName)}"><img src="${escapeHtml(postImageUrl(p))}" alt="${escapeHtml(p.caption)}" loading="lazy"></button>
              ${postReviewLabel(p) ? `<p class="tm-post-by">${escapeHtml(postReviewLabel(p))}</p>` : ""}
              ${p.caption ? `<p class="tm-post-cap">${escapeHtml(p.caption)}</p>` : ""}
              ${postDate(p.createdAt) ? `<time class="tm-post-date" datetime="${escapeHtml(p.createdAt)}">${escapeHtml(postDate(p.createdAt))}</time>` : ""}
              ${this.postActionsHtml(p, i)}
            </article>`
      )
      .join("")}</div>`;
  }

  profileHtml() {
    const staff = this.currentStaff();
    const back = `<a class="tm-back" href="/team">← ${escapeHtml(t("team.back"))}</a>`;
    if (!staff) {
      if (!this.dataReady()) return `${back}<div class="sh-skeleton" style="height:320px"></div>`;
      document.title = `${t("team.title")} — BongBeauty`;
      return `${back}<div class="sh-empty">${escapeHtml(t("team.notFound"))}</div>`;
    }
    document.title = `${staff.fullName} — BongBeauty`;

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

    // Ba chỗ cắm có id (tm-stats, tm-hero-actions, tm-posts-slot): dữ liệu về sau thì chỉ thay đúng khối đó, không vẽ lại cả trang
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
              <div class="tm-stats" id="tm-stats">${this.statsHtml()}</div>
            </div>
            <div class="tm-hero-actions" id="tm-hero-actions">${this.heroActionsHtml(staff)}</div>
            ${hours}
          </div>
        </aside>
        <div class="tm-sections">
          <section class="tm-section"><h2 class="sh-h2">${escapeHtml(t("team.about"))}</h2><p class="tm-bio">${escapeHtml(staff.bio || t("team.noBio"))}</p></section>
          <section class="tm-section"><h2 class="sh-h2">${escapeHtml(t("team.services"))}</h2>${servicesHtml}</section>
          <section class="tm-section"><h2 class="sh-h2">${escapeHtml(t("team.availability"))}</h2><div class="tm-week">${this.weekHtml(staff)}</div></section>
          ${isRemote() ? `<section class="tm-section"><h2 class="sh-h2">${escapeHtml(t("team.portfolio"))}</h2><div id="tm-posts-slot">${this.postsHtml(staff)}</div></section>` : ""}
        </div>
      </div>`;
  }

  /** Số liệu một bài; chưa tải xong thì pending = true (giao diện hiện "–" thay vì số 0 giả) */
  statsOf(postId) {
    return this.postStats[postId] || { likeCount: 0, commentCount: 0, likedByMe: false, pending: true };
  }

  countText(st, n) {
    return st.pending ? "–" : String(n);
  }

  /** Nút tim và số bình luận dưới mỗi bài (chỉ khi kết nối Supabase) */
  postActionsHtml(post, index) {
    if (!isRemote()) return "";
    const st = this.statsOf(post.id);
    return `<div class="tm-post-actions">
      <button type="button" class="tm-act tm-like${st.likedByMe ? " is-on" : ""}" data-like="${escapeHtml(post.id)}" aria-pressed="${st.likedByMe}" aria-label="${escapeHtml(t(st.likedByMe ? "social.unlike" : "social.like"))}">${HEART_SVG}<span>${this.countText(st, st.likeCount)}</span></button>
      <button type="button" class="tm-act" data-comments="${index}" aria-label="${escapeHtml(t("social.openComments"))}">${BUBBLE_SVG}<span>${this.countText(st, st.commentCount)}</span></button>
    </div>`;
  }

  /* ---------------------------------------------------------------- cập nhật từng khối (không vẽ lại cả trang) */

  /** Thay nội dung MỘT khối của trang. Chưa có khối đó (trang chưa vẽ xong) thì vẽ lại cả trang như trước. */
  patchSlot(id, html) {
    const el = document.getElementById(id);
    if (!el) return this.queueRender();
    el.innerHTML = html;
    translatePage(el);
  }

  patchStats() {
    if (this.staffId) this.patchSlot("tm-stats", this.statsHtml());
  }

  patchHeroActions() {
    const staff = this.staffId && this.currentStaff();
    if (staff) this.patchSlot("tm-hero-actions", this.heroActionsHtml(staff));
  }

  patchPosts() {
    const staff = this.staffId && this.currentStaff();
    if (staff) this.patchSlot("tm-posts-slot", this.postsHtml(staff));
  }

  /** Đổi số tim, số bình luận và màu nút tim ngay tại chỗ: ảnh và phần còn lại của trang giữ nguyên */
  patchPostActions() {
    this.root.querySelectorAll("[data-like]").forEach((btn) => {
      const st = this.statsOf(btn.getAttribute("data-like"));
      btn.classList.toggle("is-on", st.likedByMe);
      btn.setAttribute("aria-pressed", String(st.likedByMe));
      btn.setAttribute("aria-label", t(st.likedByMe ? "social.unlike" : "social.like"));
      const num = btn.querySelector("span");
      if (num) num.textContent = this.countText(st, st.likeCount);
    });
    this.root.querySelectorAll("[data-comments]").forEach((btn) => {
      const post = this.profile.posts[Number(btn.getAttribute("data-comments"))];
      const st = this.statsOf(post?.id);
      const num = btn.querySelector("span");
      if (num) num.textContent = this.countText(st, st.commentCount);
    });
  }

  /* ---------------------------------------------------------------- tương tác */

  onClick(e) {
    const followBtn = e.target.closest("[data-follow]");
    if (followBtn) return this.toggleFollow(followBtn.getAttribute("data-follow"));
    const likeBtn = e.target.closest("[data-like]");
    if (likeBtn) return this.toggleLike(likeBtn.getAttribute("data-like"));
    const commentsBtn = e.target.closest("[data-comments]");
    if (commentsBtn) return this.openLightbox(Number(commentsBtn.getAttribute("data-comments")));
    const post = e.target.closest("[data-post]");
    if (post) return this.openLightbox(Number(post.getAttribute("data-post")));
  }

  /** Tên thợ đang xem (dùng trong lời mời đăng nhập) */
  currentStaffName() {
    return this.activeStaff().find((s) => s.id === this.staffId)?.fullName || "";
  }

  /** Mở hộp thoại đăng nhập; trả về true nếu đã đăng nhập xong (và nạp lại trạng thái tim) */
  async requireLogin(noticeKey) {
    if (getAccount()) return true;
    const result = await this.accountUI?.openAuthModal({ notice: t(noticeKey, { name: this.currentStaffName() }) });
    if (!result) return false;
    await this.loadPostStats();
    return true;
  }

  /** Thả tim / bỏ tim: hiện ngay, server từ chối thì hoàn lại */
  async toggleLike(postId) {
    if (this.likePending.has(postId)) return;
    if (!(await this.requireLogin("social.loginToLike"))) return;
    const before = this.postStats[postId] || { likeCount: 0, commentCount: 0, likedByMe: false };
    const flipped = { ...before, likedByMe: !before.likedByMe, likeCount: Math.max(0, before.likeCount + (before.likedByMe ? -1 : 1)) };
    this.likePending.add(postId);
    this.postStats = { ...this.postStats, [postId]: flipped };
    this.patchPostActions();
    this.syncLightboxLike();
    const res = await interactionService.toggleLike(postId);
    this.likePending.delete(postId);
    if (res.success) {
      this.postStats = { ...this.postStats, [postId]: { ...flipped, likedByMe: res.liked, likeCount: res.likeCount } };
    } else {
      this.postStats = { ...this.postStats, [postId]: before };
      if (res.authRequired) await this.requireLogin("social.loginToLike");
    }
    this.patchPostActions();
    this.syncLightboxLike();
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
    this.patchHeroActions();
    const res = wasFollowing ? await socialService.unfollow(staffId) : await socialService.follow(staffId);
    this.pendingFollow = false;
    if (res.success) {
      if (wasFollowing) this.follows.delete(staffId);
      else this.follows.add(staffId);
      const delta = wasFollowing ? -1 : 1;
      this.profile.stats = { ...this.profile.stats, followerCount: Math.max(0, (this.profile.stats.followerCount || 0) + delta) };
      this.patchHeroActions();
      this.patchStats();
    } else {
      this.patchHeroActions();
      this.note(res.message || t("team.followFailed"));
    }
  }

  /** Khung xem ảnh lớn nằm ngoài vùng vẽ lại của trang (document.body) nên bình luận đang gõ không mất khi số tim đổi */
  ensureLightbox() {
    let box = document.getElementById("tm-lightbox");
    if (box) return box;
    box = document.createElement("div");
    box.className = "tm-lightbox";
    box.id = "tm-lightbox";
    box.hidden = true;
    box.setAttribute("role", "dialog");
    box.setAttribute("aria-modal", "true");
    box.setAttribute("aria-label", t("team.portfolio"));
    // Hai cột (máy tính): ảnh bên trái, chú thích + tim + bình luận bên phải; điện thoại xếp dọc (xem comments.css)
    box.innerHTML = `<div class="tm-lightbox-card">
      <div class="tm-lb-media"><img id="tm-lightbox-img" alt="" title="${escapeHtml(t("team.zoomPhoto"))}"></div>
      <div class="tm-lb-side">
        <div class="tm-lb-head">
          <p id="tm-lightbox-caption" class="tm-lb-caption"></p>
          <div class="tm-lightbox-bar">
            <button type="button" class="tm-act" id="tm-lightbox-like" data-lb-like></button>
            <button type="button" class="sh-pill sh-pill--quiet" data-close-lightbox>${escapeHtml(t("team.closePhoto"))}</button>
          </div>
        </div>
        <div id="tm-lightbox-comments" class="tm-lb-comments"></div>
      </div>
    </div>`;
    box.addEventListener("click", (e) => {
      if (e.target.closest("[data-close-lightbox]") || e.target === box) return this.closeLightbox();
      if (e.target.closest("#tm-lightbox-img")) return this.openZoom();
      if (e.target.closest("[data-lb-like]")) {
        const post = this.profile.posts[this.lightboxIndex];
        if (post) this.toggleLike(post.id);
      }
    });
    document.body.appendChild(box);
    return box;
  }

  /** Nút tim trong khung xem ảnh theo đúng trạng thái của bài đang mở */
  syncLightboxLike() {
    const btn = document.getElementById("tm-lightbox-like");
    const post = this.profile.posts[this.lightboxIndex];
    if (!btn || !post) return;
    const st = this.postStats[post.id] || { likeCount: 0, likedByMe: false };
    btn.classList.toggle("is-on", st.likedByMe);
    btn.setAttribute("aria-pressed", String(st.likedByMe));
    btn.setAttribute("aria-label", t(st.likedByMe ? "social.unlike" : "social.like"));
    btn.innerHTML = `${HEART_SVG}<span>${st.likeCount}</span>`;
  }

  openLightbox(index, { focusCommentId = null } = {}) {
    const post = this.profile.posts[index];
    if (!post) return;
    const box = this.ensureLightbox();
    this.lightboxIndex = index;
    document.getElementById("tm-lightbox-img").src = postImageUrl(post);
    document.getElementById("tm-lightbox-caption").textContent = [postReviewLabel(post), post.caption].filter(Boolean).join("\n");
    this.syncLightboxLike();

    // Bình luận chỉ có khi kết nối Supabase; mỗi lần mở dựng lại bảng cho đúng bài
    this.commentPanel?.destroy();
    this.commentPanel = null;
    const mount = document.getElementById("tm-lightbox-comments");
    mount.innerHTML = "";
    if (isRemote()) {
      this.commentPanel = createCommentPanel({
        postId: post.id,
        focusCommentId,
        isSignedIn: () => Boolean(getAccount()),
        onRequireLogin: async () => {
          const ok = await this.requireLogin("social.loginToComment");
          if (ok) this.commentPanel?.load();
        },
        onCountChange: (delta) => {
          const st = this.postStats[post.id] || { likeCount: 0, commentCount: 0, likedByMe: false };
          this.postStats = { ...this.postStats, [post.id]: { ...st, commentCount: Math.max(0, st.commentCount + delta) } };
          this.patchPostActions();
        }
      });
      mount.appendChild(this.commentPanel.root);
      this.commentPanel.load();
    }
    box.hidden = false;
  }

  /** Xem ảnh lớn toàn màn hình (bấm vào ảnh trong khung); bấm bất kỳ đâu hoặc Esc để đóng, khung bình luận phía sau giữ nguyên */
  openZoom() {
    const post = this.profile.posts[this.lightboxIndex];
    if (!post) return;
    let zoom = document.getElementById("tm-zoom");
    if (!zoom) {
      zoom = document.createElement("div");
      zoom.className = "tm-zoom";
      zoom.id = "tm-zoom";
      zoom.hidden = true;
      zoom.setAttribute("role", "dialog");
      zoom.setAttribute("aria-modal", "true");
      zoom.setAttribute("aria-label", t("team.portfolio"));
      zoom.innerHTML = '<img id="tm-zoom-img" alt="">';
      zoom.addEventListener("click", () => this.closeZoom());
      document.body.appendChild(zoom);
    }
    const img = document.getElementById("tm-zoom-img");
    img.src = postImageUrl(post);
    img.alt = post.caption || "";
    zoom.hidden = false;
  }

  closeZoom() {
    const zoom = document.getElementById("tm-zoom");
    if (zoom) zoom.hidden = true;
  }

  /** Esc: đang phóng to thì chỉ đóng phần phóng to; lần sau mới đóng khung ảnh */
  onEscape() {
    const zoom = document.getElementById("tm-zoom");
    if (zoom && !zoom.hidden) return this.closeZoom();
    this.closeLightbox();
  }

  closeLightbox() {
    this.closeZoom();
    const box = document.getElementById("tm-lightbox");
    if (box) box.hidden = true;
    this.commentPanel?.destroy();
    this.commentPanel = null;
    this.lightboxIndex = -1;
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
