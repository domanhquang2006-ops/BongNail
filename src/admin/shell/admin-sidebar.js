/**
 * BONG BEAUTY SALON — PERSISTENT ADMIN SIDEBAR COMPONENT
 * Phạm vi: App Shell Quản trị (Admin App Shell)
 * Mục đích:
 *   - Mount một lần duy nhất vào DOM khi khởi động ứng dụng.
 *   - Bền vững (Persistent DOM node): Không bao giờ bị hủy hoặc thay thế khi chuyển route.
 *   - Cung cấp hàm updateActiveRoute(pathname) để chỉ cập nhật class .is-active và aria-current.
 *   - Quản lý Drawer trên Mobile bằng ScrollLockManager tập trung, bẫy tiêu điểm (Focus Trap) và Escape.
 */

import { translatePage } from "../../locales/i18n.js";
import { scrollLockManager } from "../../utils/scroll-lock.js";

const NAV_ITEMS = [
  { href: "/admin", aliases: ["/admin/", "/admin/index", "/admin/index.html"], icon: "📊", key: "nav.dashboard", defaultText: "Tổng quan" },
  { href: "/admin/appointments", aliases: ["/admin/appointments.html"], icon: "📅", key: "nav.appointments", defaultText: "Lịch hẹn" },
  { href: "/admin/categories", aliases: ["/admin/categories.html"], icon: "🏷️", key: "nav.categories", defaultText: "Danh mục" },
  { href: "/admin/services", aliases: ["/admin/services.html"], icon: "💆‍♀️", key: "nav.services", defaultText: "Dịch vụ" },
  { href: "/admin/staff", aliases: ["/admin/staff.html"], icon: "👩‍💼", key: "nav.staff", defaultText: "Nhân viên" },
  { href: "/admin/customers", aliases: ["/admin/customers.html"], icon: "👥", key: "nav.customers", defaultText: "Khách hàng" },
  { href: "/admin/vouchers", aliases: ["/admin/vouchers.html"], icon: "🎟️", key: "nav.vouchers", defaultText: "Voucher" },
  { href: "/admin/accounts", aliases: ["/admin/accounts.html"], icon: "🔑", key: "nav.accounts", defaultText: "Tài khoản" },
  { href: "/admin/support", aliases: [], icon: "✉️", key: "nav.support", defaultText: "Hộp thư" }
];

export class AdminSidebarComponent {
  constructor() {
    this.container = null;
    this.toggleBtn = null;
    this.closeBtn = null;
    this.backdrop = null;
    this.abortController = null;
    this.isDrawerOpen = false;
    this.lastFocusedTrigger = null;
  }

  /**
   * Mount Sidebar một lần duy nhất vào phần tử aside
   * @param {HTMLElement} asideElement
   */
  mount(asideElement) {
    if (!asideElement) return;
    this.container = asideElement;
    this.abortController = new AbortController();
    const signal = this.abortController.signal;

    // 1. Dựng cấu trúc HTML tĩnh một lần duy nhất
    const navHtml = NAV_ITEMS.map((item) => `
      <a href="${item.href}" class="admin-nav-item" data-route="${item.href}">
        <span class="nav-icon" aria-hidden="true">${item.icon}</span>
        <span data-i18n="${item.key}">${item.defaultText}</span>
      </a>
    `).join("");

    this.container.innerHTML = `
      <div class="admin-sidebar-inner">
        <div class="admin-sidebar-header">
          <a href="/admin" class="admin-brand" aria-label="BongBeauty Admin Dashboard">
            ✨ BongBeauty
          </a>
          <button type="button" class="admin-sidebar-close-btn" id="btn-sidebar-close" aria-label="Đóng thanh điều hướng">
            <span aria-hidden="true">&times;</span>
          </button>
        </div>

        <nav class="admin-nav" aria-label="Điều hướng quản trị chính">
          ${navHtml}
        </nav>

        <div class="admin-sidebar-footer">
          <a href="/index.html" class="btn btn-sm btn-outline admin-btn-back" data-i18n="common.backToHome">
            &larr; Về trang chủ
          </a>
        </div>
      </div>
    `;

    // 2. Gán các thuộc tính trợ năng ngữ nghĩa
    this.container.setAttribute("role", "navigation");
    this.container.setAttribute("aria-label", "Thanh điều hướng quản trị");

    // 3. Dịch các nhãn đa ngôn ngữ ban đầu
    translatePage(this.container);

    // 4. Lắng nghe sự kiện chuyển đổi ngôn ngữ để dịch lại mà không vẽ lại DOM
    window.addEventListener("languageChanged", () => {
      translatePage(this.container);
    }, { signal });

    // 5. Khởi tạo Drawer tương tác cho Mobile
    this._setupMobileDrawer(signal);
  }

  /**
   * Cập nhật trạng thái active của menu item dựa trên route mới
   * TUYỆT ĐỐI không gọi innerHTML hay vẽ lại DOM
   * @param {string} currentPath Đường dẫn chuẩn hóa hiện tại
   */
  updateActiveRoute(currentPath) {
    if (!this.container) return;

    const navLinks = this.container.querySelectorAll(".admin-nav-item");
    navLinks.forEach((link) => {
      const targetRoute = link.getAttribute("data-route");
      const itemConfig = NAV_ITEMS.find((it) => it.href === targetRoute);

      let isActive = false;
      if (itemConfig) {
        if (itemConfig.href === "/admin") {
          isActive = currentPath === "/admin" || currentPath === "/admin/" || currentPath === "/admin/index" || currentPath === "/";
        } else {
          isActive = currentPath === itemConfig.href || (itemConfig.aliases && itemConfig.aliases.includes(currentPath));
        }
      }

      if (isActive) {
        link.classList.add("is-active");
        link.setAttribute("aria-current", "page");
      } else {
        link.classList.remove("is-active");
        link.removeAttribute("aria-current");
      }
    });

    // Nếu đang mở drawer trên mobile và người dùng vừa chuyển trang: tự động đóng drawer
    if (this.isDrawerOpen) {
      this.closeDrawer();
    }
  }

  /**
   * Thiết lập cơ chế Drawer và trợ năng trên Mobile
   */
  _setupMobileDrawer(signal) {
    this.closeBtn = this.container.querySelector("#btn-sidebar-close");
    this.toggleBtn = document.getElementById("btn-sidebar-toggle");

    // Đảm bảo có backdrop dùng chung
    this.backdrop = document.getElementById("admin-sidebar-backdrop");
    if (!this.backdrop) {
      this.backdrop = document.createElement("div");
      this.backdrop.id = "admin-sidebar-backdrop";
      this.backdrop.className = "admin-sidebar-backdrop";
      this.backdrop.setAttribute("aria-hidden", "true");
      document.body.appendChild(this.backdrop);
    }

    if (this.toggleBtn) {
      this.toggleBtn.setAttribute("aria-controls", this.container.id);
      this.toggleBtn.setAttribute("aria-expanded", "false");
      this.toggleBtn.addEventListener("click", () => {
        if (this.isDrawerOpen) this.closeDrawer();
        else this.openDrawer();
      }, { signal });
    }

    if (this.closeBtn) {
      this.closeBtn.addEventListener("click", () => this.closeDrawer(), { signal });
    }

    this.backdrop.addEventListener("click", () => this.closeDrawer(), { signal });

    // Xử lý bẫy tiêu điểm và phím Escape
    window.addEventListener("keydown", (e) => this._handleKeydown(e), { signal });

    // Dọn dẹp trạng thái drawer khi resize qua 992px
    window.addEventListener("resize", () => {
      if (window.innerWidth > 992 && this.isDrawerOpen) {
        this.closeDrawer();
      }
    }, { signal });
  }

  openDrawer() {
    this.isDrawerOpen = true;
    this.lastFocusedTrigger = document.activeElement || this.toggleBtn;
    this.container.classList.add("is-drawer-open");
    this.backdrop.classList.add("is-visible");

    // Khóa cuộn bằng ScrollLockManager tập trung
    scrollLockManager.acquire("admin-sidebar-drawer");

    if (this.toggleBtn) {
      this.toggleBtn.setAttribute("aria-expanded", "true");
    }

    const mainContent = document.querySelector(".admin-main");
    if (mainContent && "inert" in mainContent) {
      mainContent.inert = true;
    }

    setTimeout(() => {
      if (this.closeBtn && window.getComputedStyle(this.closeBtn).display !== "none") {
        this.closeBtn.focus();
      }
    }, 50);
  }

  closeDrawer() {
    if (!this.isDrawerOpen) return;
    this.isDrawerOpen = false;
    this.container.classList.remove("is-drawer-open");
    this.backdrop.classList.remove("is-visible");

    // Giải phóng khóa cuộn an toàn
    scrollLockManager.release("admin-sidebar-drawer");

    if (this.toggleBtn) {
      this.toggleBtn.setAttribute("aria-expanded", "false");
    }

    const mainContent = document.querySelector(".admin-main");
    if (mainContent && "inert" in mainContent) {
      mainContent.inert = false;
    }

    if (this.lastFocusedTrigger && typeof this.lastFocusedTrigger.focus === "function" && this.lastFocusedTrigger !== document.body) {
      this.lastFocusedTrigger.focus();
    } else if (this.toggleBtn && typeof this.toggleBtn.focus === "function") {
      this.toggleBtn.focus();
    }
  }

  _handleKeydown(e) {
    if (!this.isDrawerOpen) return;

    if (e.key === "Escape") {
      e.preventDefault();
      this.closeDrawer();
      return;
    }

    if (e.key === "Tab") {
      const focusables = Array.from(
        this.container.querySelectorAll(
          'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
        )
      ).filter((el) => el.offsetWidth > 0 || el.offsetHeight > 0);

      if (focusables.length === 0) {
        e.preventDefault();
        return;
      }

      const first = focusables[0];
      const last = focusables[focusables.length - 1];

      if (e.shiftKey && (document.activeElement === first || !this.container.contains(document.activeElement))) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && (document.activeElement === last || !this.container.contains(document.activeElement))) {
        e.preventDefault();
        first.focus();
      }
    }
  }
}
