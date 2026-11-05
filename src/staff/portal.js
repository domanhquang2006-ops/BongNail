/**
 * BONG BEAUTY SALON — CỔNG NHÂN VIÊN (STAFF PORTAL)
 * Phạm vi: trang /staff/, chỉ chế độ Supabase, thiết kế cho điện thoại của thợ.
 * Luồng: chưa đăng nhập -> form đăng nhập; đăng nhập nhưng không phải vai trò staff -> báo sai tài khoản;
 *        đúng staff -> danh sách lịch ĐƯỢC GIAO (Hôm nay / Sắp tới / Lịch sử) với nút "Khách đã đến" -> "Hoàn thành",
 *        và tab "Hồ sơ": thợ tự đặt tên hiển thị + chọn dịch vụ mình làm (không sửa được giá/danh mục/giờ làm).
 * Dựng bằng DOM API (textContent) nên không có nguy cơ XSS. Quyền thật do server (RLS + RPC) kiểm tra.
 */

import { isRemote } from "../core/config.js";
import { startAccount, getAccount, getAccountStatus, refreshAccount, onAccountChange, loginWithPassword, logout } from "../services/account.service.js";
import { ROLES, homePathForRole } from "../lib/auth.js";
import { staffPortalService, groupAppointments, nextActionFor } from "../services/staff-portal.service.js";
import { staffProfileService, NAME_MAX } from "../services/staff-profile.service.js";
import { resolveImageUrl } from "../services/media.service.js";
import { createMediaPicker } from "../components/media-picker.js";
import { createNotificationBell } from "../components/notification-bell.js";
import { socialService, postImageUrl, CAPTION_MAX } from "../services/social.service.js";
import { toggleTheme } from "../components/app-header.js";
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

const PROFILE_TAB = { id: "profile", label: "Hồ sơ" };

/** Thanh tab chính (dưới màn hình trên điện thoại, thanh bên trái từ 1024px). "Lịch" gộp Sắp tới và Lịch sử. */
const ICON = (paths) => `<svg viewBox="0 0 24 24" aria-hidden="true">${paths}</svg>`;
const MAIN_TABS = [
  { id: "today", label: "Hôm nay", icon: ICON('<rect x="3" y="4.5" width="18" height="16" rx="2"/><path d="M8 2.5v4M16 2.5v4M3 10h18"/>') },
  { id: "schedule", label: "Lịch", icon: ICON('<path d="M8 6h13M8 12h13M8 18h13M3.5 6h.01M3.5 12h.01M3.5 18h.01"/>') },
  { id: "posts", label: "Bài đăng", icon: ICON('<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="9" cy="9" r="1.6"/><path d="m21 15-4.5-4.5L5 21"/>') },
  { id: "profile", label: "Hồ sơ", icon: ICON('<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 3.6-6.5 8-6.5s8 2.5 8 6.5"/>') }
];
const SCHEDULE_TABS = ["upcoming", "history"];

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
    this.profileState = "idle"; // idle | loading | ready | error (tab Hồ sơ chỉ tải khi thợ mở tab)
    this.postsState = "idle";
    this.posts = [];
    this.postDeleteId = null;
    this.postDeleteTimer = null;
    this.lastSchedule = "upcoming";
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
      if (document.visibilityState !== "visible") return;
      refreshAccount(); // vai trò có thể vừa được admin đổi: nếu đổi thì onAccountChange -> route() tự vẽ lại
      if (this.dom.list) this.refresh();
    });
  }

  stopPolling() {
    clearInterval(this.pollTimer);
    this.pollTimer = null;
  }

  route() {
    this.stopPolling();
    this.bell?.destroy(); // chuông thông báo gắn theo tài khoản: bỏ khi đăng xuất hoặc đổi vai trò, renderShell dựng lại
    this.bell = null;
    const profile = getAccount();
    if (!profile) return getAccountStatus() === "error" ? this.renderRetry() : this.renderLogin();
    if (profile.role !== ROLES.STAFF) return this.redirectHome(profile); // admin -> /admin, khách -> /booking.html
    if (!profile.staffId) return this.renderWrongRole(profile); // role staff nhưng thiếu hồ sơ thợ (dữ liệu lỗi): giữ thông báo

    this.renderShell(profile);
    this.refresh();
    this.ensureProfile(); // nạp hồ sơ ngay để ảnh đại diện đầu trang hiện sau khi tải lại, không chờ mở tab Hồ sơ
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

  /** Đọc tài khoản lỗi (mạng chậm...) nhưng phiên có thể vẫn còn: cho thử lại, KHÔNG bắt đăng nhập lại */
  renderRetry() {
    const retry = el("button", { type: "button", class: "sp-btn sp-btn-primary", id: "sp-account-retry", text: "Thử lại" });
    retry.addEventListener("click", async () => {
      retry.disabled = true;
      retry.textContent = "Đang thử lại...";
      await refreshAccount();
      this.route();
    });
    this.mountCard([
      el("h1", { class: "sp-title", text: "BongBeauty · Nhân viên" }),
      el("p", { class: "sp-muted", text: "Chưa tải được tài khoản của bạn. Kiểm tra kết nối mạng rồi bấm Thử lại." }),
      el("div", { class: "sp-actions" }, [retry])
    ]);
  }

  /** Đã đăng nhập nhưng không phải thợ: tự đưa tới giao diện của vai trò đó, không bắt bấm nút */
  redirectHome(profile) {
    this.renderMessage("Đang chuyển tới trang của bạn...");
    this.navigate(homePathForRole(profile.role));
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
    this.profileState = "idle"; // DOM vừa dựng lại: hồ sơ phải được tải/vẽ lại
    this.postsState = "idle"; // idle | loading | ready | error (tab Bài đăng chỉ tải khi thợ mở tab)
    this.dom = {
      user: el("div", { class: "sp-user", text: profile.fullName || profile.email }),
      status: el("p", { class: "sp-status", role: "status" }),
      list: el("div", { class: "sp-list", id: "sp-list" }),
      seg: el("div", { class: "sp-seg sp-hidden", role: "tablist", "aria-label": "Lịch sắp tới hoặc lịch sử" }),
      posts: el("div", { class: "sp-posts sp-hidden", id: "sp-posts" }),
      profile: el("div", { class: "sp-profile sp-hidden", id: "sp-profile" }),
      tabs: el("nav", { class: "sh-tabbar", role: "tablist", "aria-label": "Các mục của cổng nhân viên" })
    };

    const initials = (profile.fullName || profile.email || "?").trim().split(/\s+/).map((w) => w[0]).join("").slice(-2).toUpperCase();
    this.dom.avatarBig = el("div", { class: "sp-avatar-big", "aria-hidden": "true", text: initials });
    const out = el("button", { type: "button", class: "sp-btn sp-btn-small", id: "sp-logout", text: "Đăng xuất" });
    out.addEventListener("click", () => logout());

    // Thanh đầu cùng khung với app khách: logo về trang khách, nhãn vai trò, hồ sơ công khai, đổi sáng/tối
    const theme = el("button", { type: "button", class: "sh-pill sh-pill--quiet", id: "sp-theme", text: "Sáng/Tối" });
    theme.addEventListener("click", () => toggleTheme());
    this.bell?.destroy();
    this.bell = createNotificationBell();
    const topbar = el("header", { class: "app-header" }, [
      el("div", { class: "ah-bar sp-bar" }, [
        el("a", { class: "ah-logo", href: "/booking.html", "aria-label": "BongBeauty, về trang khách", text: "B" }),
        el("div", { class: "ah-actions" }, [
          this.bell.root,
          el("span", { class: "sh-pill", id: "sp-role-pill", text: "Nhân viên" }),
          el("a", { class: "sh-pill sh-pill--ghost", id: "sp-chat-link", href: "/chat", text: "Tin nhắn" }),
          el("a", { class: "sh-pill sh-pill--ghost", id: "sp-public-link", href: `/team?s=${encodeURIComponent(profile.staffId)}`, text: "Hồ sơ công khai" }),
          theme
        ])
      ])
    ]);

    this.root.appendChild(topbar);
    this.root.appendChild(
      el("div", { class: "sp-page" }, [
        el("header", { class: "sp-header" }, [
          el("div", { class: "sp-cover", "aria-hidden": "true" }),
          el("div", { class: "sp-id" }, [
            this.dom.avatarBig,
            el("div", { class: "sp-who" }, [
              this.dom.user,
              el("div", { class: "sp-brand", text: "BongBeauty · Nhân viên" })
            ]),
            out
          ])
        ]),
        el("div", { class: "sp-layout" }, [
          this.dom.tabs,
          el("div", { class: "sp-main" }, [this.dom.status, this.dom.seg, this.dom.list, this.dom.posts, this.dom.profile])
        ])
      ])
    );
    this.renderAll();
  }

  /** Đổi ảnh tròn ở đầu trang từ chữ cái viết tắt sang ảnh đại diện thật (không có ảnh thì giữ chữ cái) */
  setHeaderAvatar(url) {
    const a = this.dom.avatarBig;
    if (!a || !url) return;
    a.style.backgroundImage = `url(${JSON.stringify(url)})`;
    a.textContent = "";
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

  /* ---------------- Tab Bài đăng (thợ đăng thành quả lên hồ sơ công khai) ---------------- */

  ensurePosts() {
    if (this.postsState === "idle") this.loadPosts();
  }

  async loadPosts() {
    const container = this.dom.posts;
    this.postsState = "loading";
    this.renderPostsMessage("Đang tải bài đăng...");
    const res = await socialService.loadProfile(getAccount()?.staffId);
    if (!container || container !== this.dom.posts) return; // đã chuyển màn hình trong lúc chờ
    if (!res.success) {
      this.postsState = "error";
      this.renderPostsMessage(res.isNetwork ? "Mất kết nối mạng. Vui lòng thử lại." : res.message || "Không tải được bài đăng.", true);
      return;
    }
    this.posts = res.posts;
    this.postsState = "ready";
    this.renderPosts();
  }

  renderPostsMessage(text, withRetry = false) {
    this.dom.posts.innerHTML = "";
    this.dom.posts.appendChild(el("p", { class: "sp-empty", text }));
    if (withRetry) {
      const retry = el("button", { type: "button", class: "sp-btn sp-btn-small", id: "sp-posts-retry", text: "Thử lại" });
      retry.addEventListener("click", () => {
        this.postsState = "idle";
        this.ensurePosts();
      });
      this.dom.posts.appendChild(retry);
    }
  }

  renderPosts() {
    const root = this.dom.posts;
    root.innerHTML = "";

    // Ảnh mới: xem trước ngay, nén và tải lên khi bấm Đăng bài
    let pending = null;
    const error = el("p", { class: "sp-error sp-hidden", role: "alert", id: "sp-post-error" });
    const picker = createMediaPicker({
      inputId: "sp-post-file",
      previewId: "sp-post-preview",
      hiddenClass: "sp-hidden",
      onSelect: (chosen) => {
        pending = chosen;
      },
      onRemove: () => {
        pending = null;
      },
      onError: (message) => {
        error.textContent = message;
        error.classList.toggle("sp-hidden", !message);
      }
    });
    const caption = el("textarea", {
      id: "sp-post-caption",
      class: "sp-input sp-textarea",
      rows: "3",
      maxlength: String(CAPTION_MAX),
      placeholder: "Vài dòng về tác phẩm: kiểu nail, dịch vụ, cảm hứng..."
    });
    const count = el("p", { class: "sp-hint sp-muted", id: "sp-post-count", text: `0/${CAPTION_MAX} ký tự` });
    const submit = el("button", { type: "submit", class: "sp-btn sp-btn-primary sp-btn-block", id: "sp-post-submit", text: "Đăng bài" });

    caption.addEventListener("input", () => {
      count.textContent = `${caption.value.length}/${CAPTION_MAX} ký tự`;
    });

    const form = el("form", { id: "sp-post-form", class: "sp-post-form", novalidate: "novalidate" }, [
      el("h2", { class: "sp-section-title", text: "Đăng thành quả mới" }),
      picker.root,
      el("div", { class: "sp-field" }, [el("label", { for: "sp-post-caption", text: "Chú thích" }), caption, count]),
      error,
      submit
    ]);
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      error.classList.add("sp-hidden");
      if (!pending) {
        error.textContent = "Hãy chọn một ảnh để đăng.";
        error.classList.remove("sp-hidden");
        return;
      }
      submit.disabled = true;
      submit.textContent = "Đang đăng...";
      picker.setBusy(true);
      const res = await socialService.createPost(getAccount()?.staffId, pending, caption.value);
      picker.setBusy(false);
      submit.disabled = false;
      submit.textContent = "Đăng bài";
      if (!res.success) {
        error.textContent = res.message || "Không đăng được bài lúc này.";
        error.classList.remove("sp-hidden");
        return;
      }
      this.posts = [res.post, ...this.posts];
      pending = null;
      picker.clear();
      caption.value = "";
      count.textContent = `0/${CAPTION_MAX} ký tự`;
      toast.success("Đã đăng bài. Khách thấy ngay trên hồ sơ công khai của bạn.");
      this.renderPostGrid();
    });

    root.appendChild(form);
    this.dom.postGrid = el("section", { class: "sp-post-section" });
    root.appendChild(this.dom.postGrid);
    this.renderPostGrid();
  }

  renderPostGrid() {
    const grid = this.dom.postGrid;
    if (!grid) return;
    grid.innerHTML = "";
    grid.appendChild(el("h2", { class: "sp-section-title", text: `Bài đã đăng (${this.posts.length})` }));
    if (this.posts.length === 0) {
      grid.appendChild(el("p", { class: "sp-empty", text: "Bạn chưa đăng bài nào. Ảnh đăng ở đây sẽ hiện trên hồ sơ công khai của bạn." }));
      return;
    }
    const tiles = el("div", { class: "sp-post-grid" });
    this.posts.forEach((post) => {
      const del = el("button", { type: "button", class: "sp-btn sp-btn-small sp-post-del", "data-post-id": post.id, text: "Xóa" });
      del.addEventListener("click", () => this.onDeletePost(post, del));
      tiles.appendChild(
        el("figure", { class: "sp-post", "data-post-id": post.id }, [
          el("img", { src: postImageUrl(post), alt: post.caption || "Tác phẩm", loading: "lazy" }),
          post.caption ? el("figcaption", { text: post.caption }) : null,
          del
        ])
      );
    });
    grid.appendChild(tiles);
  }

  /** Bấm lần 1: hỏi lại trong 4 giây (xóa không hoàn tác được). Bấm lần 2: xóa. Không dựng lại cả tab để khỏi mất chữ đang gõ. */
  async onDeletePost(post, btn) {
    if (this.postDeleteId !== post.id) {
      this.postDeleteId = post.id;
      btn.textContent = "Bấm lại để xóa";
      btn.classList.add("is-confirming");
      clearTimeout(this.postDeleteTimer);
      this.postDeleteTimer = setTimeout(() => {
        this.postDeleteId = null;
        btn.textContent = "Xóa";
        btn.classList.remove("is-confirming");
      }, CONFIRM_WINDOW_MS);
      return;
    }
    clearTimeout(this.postDeleteTimer);
    this.postDeleteId = null;
    btn.disabled = true;
    const res = await socialService.deletePost(post.id);
    if (res.success) {
      this.posts = this.posts.filter((p) => p.id !== post.id);
      toast.success("Đã xóa bài đăng.");
      this.renderPostGrid();
    } else {
      btn.disabled = false;
      btn.textContent = "Xóa";
      btn.classList.remove("is-confirming");
      toast.error(res.message || "Không xóa được bài này.");
    }
  }

  /* ---------------- Tab Hồ sơ ---------------- */

  ensureProfile() {
    if (this.profileState === "idle") this.loadProfile();
  }

  async loadProfile() {
    const container = this.dom.profile;
    this.profileState = "loading";
    this.renderProfileMessage("Đang tải hồ sơ...");
    const res = await staffProfileService.load(getAccount()?.staffId);
    if (!container || container !== this.dom.profile) return; // đã chuyển màn hình trong lúc chờ
    if (!res.success) {
      this.profileState = "error";
      this.renderProfileMessage(res.isNetwork ? "Mất kết nối mạng. Vui lòng thử lại." : res.message || "Không tải được hồ sơ.", true);
      return;
    }
    this.profileState = "ready";
    this.setHeaderAvatar(resolveImageUrl(res.staff.avatarUrl));
    this.renderProfileForm(res.staff, res.groups);
  }

  renderProfileMessage(text, withRetry = false) {
    this.dom.profile.innerHTML = "";
    this.dom.profile.appendChild(el("p", { class: "sp-empty", text }));
    if (withRetry) {
      const retry = el("button", { type: "button", class: "sp-btn sp-btn-small", id: "sp-profile-retry", text: "Thử lại" });
      retry.addEventListener("click", () => {
        this.profileState = "idle";
        this.ensureProfile();
      });
      this.dom.profile.appendChild(retry);
    }
  }

  renderProfileForm(staff, groups) {
    // Chỉ giữ dịch vụ còn hiển thị: dịch vụ đã tạm ngưng nằm sẵn trong hồ sơ sẽ bị server từ chối nếu gửi lên
    const visible = new Set(groups.flatMap((group) => group.services.map((service) => service.id)));
    const selected = new Set((staff.assignedServiceIds || []).filter((id) => visible.has(id)));
    const active = staff.status === "active";

    const banner = el("p", {
      class: `sp-banner ${active ? "is-ok" : "is-warn"}`,
      role: "status",
      text: active
        ? "Hồ sơ của bạn đang hiển thị với khách."
        : "Hồ sơ của bạn đang ẩn với khách. Sau khi chọn dịch vụ, chủ salon sẽ kiểm tra, đặt giờ làm và bật hoạt động."
    });
    const nameInput = el("input", { id: "sp-name", type: "text", class: "sp-input", maxlength: String(NAME_MAX), autocomplete: "name" });
    nameInput.value = staff.fullName || "";

    // Ảnh đại diện: xem trước ngay, tải lên khi bấm Lưu
    let pendingAvatar = null;
    const currentAvatar = resolveImageUrl(staff.avatarUrl);
    const avatarPicker = createMediaPicker({
      inputId: "sp-avatar",
      previewId: "sp-avatar-preview",
      shape: "circle",
      hiddenClass: "sp-hidden",
      title: "Đổi ảnh",
      hint: "",
      allowRemove: false,
      onSelect: (chosen) => {
        pendingAvatar = chosen;
      },
      onError: (message) => {
        error.textContent = message;
        error.classList.toggle("sp-hidden", !message);
      }
    });
    avatarPicker.setPreview(currentAvatar);

    // Giới thiệu: tối đa 300 ký tự, đếm ký tự ngay khi gõ
    const bioInput = el("textarea", { id: "sp-bio", class: "sp-input sp-textarea", rows: "4", maxlength: "300", placeholder: "Vài dòng giới thiệu về bạn: kinh nghiệm, thế mạnh..." });
    bioInput.value = staff.bio || "";
    bioInput.addEventListener("input", () => {
      const counter = this.dom.profile.querySelector("#sp-bio-count");
      if (counter) counter.textContent = `${bioInput.value.length}/300 ký tự`;
    });
    const count = el("p", { class: "sp-hint sp-muted", id: "sp-count", role: "status" });
    const updateCount = () => {
      count.textContent = `Đã chọn ${selected.size} dịch vụ`;
    };

    const sections = groups.map((group) =>
      el("fieldset", { class: "sp-group" }, [
        el("legend", { text: group.name }),
        ...group.services.map((service) => {
          const box = el("input", { type: "checkbox", id: `sp-srv-${service.id}`, "data-service-id": service.id });
          box.checked = selected.has(service.id);
          box.addEventListener("change", () => {
            if (box.checked) selected.add(service.id);
            else selected.delete(service.id);
            updateCount();
          });
          return el("label", { class: "sp-check", for: `sp-srv-${service.id}` }, [
            box,
            el("span", { class: "sp-check-name", text: service.name }),
            el("span", { class: "sp-check-meta", text: `${service.duration} phút · ${formatCurrency(service.price)}` })
          ]);
        })
      ])
    );
    updateCount();

    const error = el("p", { class: "sp-error sp-hidden", role: "alert" });
    const save = el("button", { type: "submit", class: "sp-btn sp-btn-primary sp-btn-block", id: "sp-save", text: "Lưu hồ sơ" });
    const form = el("form", { id: "sp-profile-form", novalidate: "novalidate" }, [
      banner,
      el("div", { class: "sp-field" }, [
        el("label", { for: "sp-avatar", text: "Ảnh đại diện" }),
        el("div", { class: "sp-avatar-row" }, [
          avatarPicker.root,
          el("p", { class: "sp-hint sp-muted", text: "Ảnh JPG, PNG hoặc WebP, sẽ được thu nhỏ trước khi tải lên." })
        ])
      ]),
      el("div", { class: "sp-field" }, [el("label", { for: "sp-name", text: "Tên hiển thị" }), nameInput]),
      el("div", { class: "sp-field" }, [
        el("label", { for: "sp-bio", text: "Giới thiệu" }),
        bioInput,
        el("p", { class: "sp-hint sp-muted", id: "sp-bio-count", text: `${bioInput.value.length}/300 ký tự` })
      ]),
      el("p", { class: "sp-hint sp-muted", text: "Chọn các dịch vụ bạn làm. Giá và danh mục do chủ salon quản lý, bạn không chỉnh được." }),
      count,
      ...(sections.length > 0 ? sections : [el("p", { class: "sp-empty", text: "Salon chưa có dịch vụ nào để chọn." })]),
      error,
      save
    ]);

    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      error.classList.add("sp-hidden");
      save.disabled = true;
      save.textContent = "Đang lưu...";
      // 1) ảnh mới (nếu có) tải lên trước, để lỗi ảnh không ghi dở phần tên/dịch vụ
      let avatarPath = staff.avatarUrl || null;
      if (pendingAvatar) {
        const up = await staffProfileService.uploadAvatar(staff.id, pendingAvatar);
        if (!up.success) {
          save.disabled = false;
          save.textContent = "Lưu hồ sơ";
          error.textContent = up.message || "Không tải được ảnh lên.";
          error.classList.remove("sp-hidden");
          return;
        }
        avatarPath = up.path;
      }
      // 2) tên và dịch vụ (như trước)
      const res = await staffProfileService.save(nameInput.value, [...selected]);
      if (res.success) {
        // 3) ảnh đại diện và giới thiệu
        const media = await staffProfileService.saveMedia(avatarPath, bioInput.value);
        if (!media.success) {
          save.disabled = false;
          save.textContent = "Lưu hồ sơ";
          error.textContent = media.message || "Không lưu được ảnh hoặc giới thiệu.";
          error.classList.remove("sp-hidden");
          return;
        }
        staff.avatarUrl = avatarPath;
        this.setHeaderAvatar(resolveImageUrl(avatarPath));
        staff.bio = bioInput.value.trim();
        pendingAvatar = null;
      }
      save.disabled = false;
      save.textContent = "Lưu hồ sơ";
      if (!res.success) {
        error.textContent = res.isNetwork
          ? "Mất kết nối mạng. Lựa chọn của bạn vẫn còn, hãy thử lưu lại."
          : res.message || "Không thể lưu hồ sơ lúc này.";
        error.classList.remove("sp-hidden");
        return;
      }
      const name = res.profile?.fullName || nameInput.value.trim();
      nameInput.value = name;
      if (this.dom.user) this.dom.user.textContent = name;
      toast.success("Đã lưu hồ sơ.");
    });

    this.dom.profile.innerHTML = "";
    this.dom.profile.appendChild(form);
  }

  renderAll() {
    if (!this.dom.list) return;
    const today = getSalonNow().date;
    const groups = groupAppointments(this.appointments, today);

    // Thanh tab chính: Hôm nay · Lịch · Bài đăng · Hồ sơ
    const activeMain = SCHEDULE_TABS.includes(this.tab) ? "schedule" : this.tab;
    this.dom.tabs.innerHTML = "";
    MAIN_TABS.forEach((tab) => {
      const count = tab.id === "today" ? groups.today?.length ?? 0 : tab.id === "schedule" ? groups.upcoming?.length ?? 0 : 0;
      const btn = el("button", {
        type: "button",
        class: "sh-tab",
        role: "tab",
        "aria-selected": String(activeMain === tab.id),
        "data-tab": tab.id === "schedule" ? "schedule" : tab.id
      });
      btn.innerHTML = `${tab.icon}<span>${tab.label}${count > 0 ? ` (${count})` : ""}</span>`;
      btn.addEventListener("click", () => {
        this.tab = tab.id === "schedule" ? this.lastSchedule : tab.id;
        this.renderAll();
      });
      this.dom.tabs.appendChild(btn);
    });

    // Tab phụ của "Lịch": Sắp tới / Lịch sử (luôn có trong DOM, chỉ hiện khi đang ở mục Lịch)
    this.dom.seg.innerHTML = "";
    SCHEDULE_TABS.forEach((id) => {
      const tab = TABS.find((t) => t.id === id);
      const count = groups[id]?.length ?? 0;
      const btn = el("button", {
        type: "button",
        class: `sp-seg-btn${this.tab === id ? " is-active" : ""}`,
        role: "tab",
        "aria-selected": String(this.tab === id),
        "data-tab": id,
        text: count > 0 && id !== "history" ? `${tab.label} (${count})` : tab.label
      });
      btn.addEventListener("click", () => {
        this.tab = id;
        this.lastSchedule = id;
        this.renderAll();
      });
      this.dom.seg.appendChild(btn);
    });
    if (SCHEDULE_TABS.includes(this.tab)) this.lastSchedule = this.tab;

    const time = this.updatedAt ? this.updatedAt.toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" }) : "";
    this.dom.status.textContent = this.lastError || (time ? `Cập nhật lúc ${time}` : "Đang tải lịch...");
    this.dom.status.classList.toggle("sp-error", Boolean(this.lastError));

    // Tab Hồ sơ và Bài đăng chỉ đổi ẩn/hiện: KHÔNG dựng lại form khi cổng tự làm mới lịch (tránh mất chữ thợ đang gõ)
    const onProfile = this.tab === PROFILE_TAB.id;
    const onPosts = this.tab === "posts";
    const onList = !onProfile && !onPosts;
    this.dom.list.classList.toggle("sp-hidden", !onList);
    this.dom.seg.classList.toggle("sp-hidden", !SCHEDULE_TABS.includes(this.tab));
    this.dom.profile.classList.toggle("sp-hidden", !onProfile);
    this.dom.posts.classList.toggle("sp-hidden", !onPosts);
    this.dom.status.classList.toggle("sp-hidden", !onList);
    if (onProfile) {
      this.ensureProfile();
      return;
    }
    if (onPosts) {
      this.ensurePosts();
      return;
    }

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
