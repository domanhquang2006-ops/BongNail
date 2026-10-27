/**
 * BONG BEAUTY SALON — ADMIN SIDEBAR COMPONENT
 * Phạm vi: Tái sử dụng (Reusable Shared Component)
 * Mục đích:
 *   - Nguồn dữ liệu điều hướng duy nhất (Single Source of Truth) cho toàn bộ 6 trang Admin.
 *   - Tự động nhận diện trang hiện tại (Active Route Detection) theo đường dẫn tương đối.
 *   - Hỗ trợ triển khai linh hoạt (Base path agnostic): Hoạt động trên root domain lẫn subpath.
 *   - Quản lý Drawer trên Mobile: Lớp phủ backdrop, khoá cuộn (Scroll Lock an toàn không phá Modal),
 *     bẫy tiêu điểm (Focus Trap), phím Escape, phục hồi tiêu điểm (Focus Restoration) và cô lập nền (inert).
 *   - Tích hợp vòng đời đa ngôn ngữ (i18n Lifecycle): Tự động dịch và phản ứng với sự kiện languageChanged.
 */

import { translatePage, t } from "../locales/i18n.js";

const NAV_ITEMS = [
  { href: "index.html", fallback: "./", icon: "📊", key: "nav.dashboard", defaultText: "Tổng quan" },
  { href: "appointments.html", icon: "📅", key: "nav.appointments", defaultText: "Lịch hẹn" },
  { href: "categories.html", icon: "🏷️", key: "nav.categories", defaultText: "Danh mục" },
  { href: "services.html", icon: "💆‍♀️", key: "nav.services", defaultText: "Dịch vụ" },
  { href: "staff.html", icon: "👩‍💼", key: "nav.staff", defaultText: "Nhân viên" },
  { href: "customers.html", icon: "👥", key: "nav.customers", defaultText: "Khách hàng" }
];

// Lưu trữ bộ dọn dẹp sự kiện để tránh duplicate listeners khi gọi nhiều lần
let activeCleanup = null;

/**
 * Khóa cuộn an toàn có gắn cờ (Safe Scroll Lock) không can thiệp đè lên Modal
 */
function lockBodyScroll() {
  document.body.dataset.sidebarScrollLocked = "true";
  document.body.style.overflow = "hidden";
}

function unlockBodyScroll() {
  delete document.body.dataset.sidebarScrollLocked;
  // Chỉ gỡ overflow = "" nếu không còn modal nào đang mở
  const hasOpenModals = !!document.querySelector(".modal-overlay:not(.d-none):not([hidden])");
  if (!hasOpenModals) {
    document.body.style.overflow = "";
  }
}

/**
 * Render thanh điều hướng quản trị dùng chung
 * @param {string} containerId - ID của phần tử chứa aside
 */
export function renderAdminSidebar(containerId = "admin-sidebar") {
  const container = document.getElementById(containerId);
  if (!container) return;

  // Dọn dẹp listeners cũ nếu đã từng khởi tạo
  if (typeof activeCleanup === "function") {
    activeCleanup();
    activeCleanup = null;
  }

  // Xác định file hiện tại để kích hoạt active route (hỗ trợ cả root lẫn subpath)
  const pathname = window.location.pathname.toLowerCase();
  const currentFile = pathname.split("/").pop() || "index.html";

  const navHtml = NAV_ITEMS.map((item) => {
    let isActive = false;
    if (item.href === "index.html") {
      isActive = currentFile === "" || currentFile === "index.html" || currentFile === "admin";
    } else {
      isActive = currentFile === item.href;
    }

    return `
      <a href="${item.href}" class="admin-nav-item ${isActive ? "is-active" : ""}" ${isActive ? 'aria-current="page"' : ""}>
        <span class="nav-icon" aria-hidden="true">${item.icon}</span>
        <span data-i18n="${item.key}">${item.defaultText}</span>
      </a>
    `;
  }).join("");

  container.innerHTML = `
    <div class="admin-sidebar-inner">
      <div class="admin-sidebar-header">
        <a href="index.html" class="admin-brand" aria-label="BongBeauty Admin Dashboard">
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
        <a href="../index.html" class="btn btn-sm btn-outline admin-btn-back" data-i18n="common.backToHome">
          &larr; Về trang chủ
        </a>
      </div>
    </div>
  `;

  // Thiết lập các thuộc tính Accessibility cơ bản
  container.setAttribute("role", "navigation");
  container.setAttribute("aria-label", "Thanh điều hướng quản trị");

  // Dịch các thẻ data-i18n vừa render bên trong container
  translatePage(container);

  // Lắng nghe sự kiện chuyển đổi ngôn ngữ để cập nhật Sidebar tức thì
  const handleLanguageChange = () => {
    translatePage(container);
  };
  window.addEventListener("languageChanged", handleLanguageChange);

  // Thiết lập cơ chế Mobile Drawer và Accessibility
  const drawerCleanup = setupMobileDrawer(container);

  // Lưu trữ cleanup
  activeCleanup = () => {
    window.removeEventListener("languageChanged", handleLanguageChange);
    if (typeof drawerCleanup === "function") drawerCleanup();
  };
}

/**
 * Thiết lập cơ chế Off-canvas Drawer với toàn bộ yêu cầu Accessibility
 */
function setupMobileDrawer(sidebarEl) {
  const toggleBtn = document.getElementById("btn-sidebar-toggle");
  const closeBtn = document.getElementById("btn-sidebar-close");
  const mainContent = document.querySelector(".admin-main");

  // Đảm bảo có backdrop dùng chung
  let backdrop = document.getElementById("admin-sidebar-backdrop");
  if (!backdrop) {
    backdrop = document.createElement("div");
    backdrop.id = "admin-sidebar-backdrop";
    backdrop.className = "admin-sidebar-backdrop";
    backdrop.setAttribute("aria-hidden", "true");
    document.body.appendChild(backdrop);
  }

  // Đồng bộ thuộc tính điều khiển trên nút toggle
  if (toggleBtn) {
    toggleBtn.setAttribute("aria-controls", sidebarEl.id);
    toggleBtn.setAttribute("aria-expanded", "false");
  }

  // Danh sách các phần tử có thể nhận tiêu điểm bên trong drawer
  const getFocusableElements = () => {
    return Array.from(
      sidebarEl.querySelectorAll(
        'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
      )
    ).filter((el) => el.offsetWidth > 0 || el.offsetHeight > 0 || el === document.activeElement);
  };

  let lastFocusedTrigger = null;

  function openDrawer() {
    lastFocusedTrigger = document.activeElement;
    sidebarEl.classList.add("is-drawer-open");
    backdrop.classList.add("is-visible");
    lockBodyScroll();

    if (toggleBtn) {
      toggleBtn.setAttribute("aria-expanded", "true");
    }

    // Không cho bàn phím tương tác với phần nội dung nền
    if (mainContent && "inert" in mainContent) {
      mainContent.inert = true;
    }

    // Chuyển focus vào nút đóng hoặc phần tử đầu tiên trong drawer
    setTimeout(() => {
      if (closeBtn && window.getComputedStyle(closeBtn).display !== "none") {
        closeBtn.focus();
      } else {
        const focusable = getFocusableElements();
        if (focusable.length > 0) focusable[0].focus();
      }
    }, 50);

    window.addEventListener("keydown", handleKeydown);
  }

  function closeDrawer() {
    sidebarEl.classList.remove("is-drawer-open");
    backdrop.classList.remove("is-visible");
    unlockBodyScroll();

    if (toggleBtn) {
      toggleBtn.setAttribute("aria-expanded", "false");
    }

    // Gỡ bỏ cô lập nền
    if (mainContent && "inert" in mainContent) {
      mainContent.inert = false;
    }

    window.removeEventListener("keydown", handleKeydown);

    // Phục hồi focus về nút mở menu nếu còn tồn tại
    if (lastFocusedTrigger && typeof lastFocusedTrigger.focus === "function" && lastFocusedTrigger !== document.body) {
      lastFocusedTrigger.focus();
    } else if (toggleBtn && typeof toggleBtn.focus === "function") {
      toggleBtn.focus();
    }
  }

  // Bẫy tiêu điểm (Focus Trap) & Phím Escape
  function handleKeydown(e) {
    if (!sidebarEl.classList.contains("is-drawer-open")) return;

    if (e.key === "Escape") {
      e.preventDefault();
      closeDrawer();
      return;
    }

    if (e.key === "Tab") {
      const focusable = getFocusableElements();
      if (focusable.length === 0) {
        e.preventDefault();
        return;
      }

      const first = focusable[0];
      const last = focusable[focusable.length - 1];

      if (e.shiftKey) {
        if (document.activeElement === first || !sidebarEl.contains(document.activeElement)) {
          e.preventDefault();
          last.focus();
        }
      } else {
        if (document.activeElement === last || !sidebarEl.contains(document.activeElement)) {
          e.preventDefault();
          first.focus();
        }
      }
    }
  }

  // Đóng khi click ngoài backdrop
  const handleBackdropClick = () => {
    if (sidebarEl.classList.contains("is-drawer-open")) {
      closeDrawer();
    }
  };
  backdrop.addEventListener("click", handleBackdropClick);

  // Đóng khi click nút close
  const handleCloseClick = () => {
    closeDrawer();
  };
  if (closeBtn) closeBtn.addEventListener("click", handleCloseClick);

  // Mở/Đóng khi click nút toggle
  const handleToggleClick = () => {
    if (sidebarEl.classList.contains("is-drawer-open")) {
      closeDrawer();
    } else {
      openDrawer();
    }
  };
  if (toggleBtn) toggleBtn.addEventListener("click", handleToggleClick);

  // Dọn dẹp trạng thái drawer khi thay đổi kích thước từ mobile sang desktop (> 992px)
  const handleResize = () => {
    if (window.innerWidth > 992 && sidebarEl.classList.contains("is-drawer-open")) {
      closeDrawer();
    }
  };
  window.addEventListener("resize", handleResize);

  return () => {
    backdrop.removeEventListener("click", handleBackdropClick);
    if (closeBtn) closeBtn.removeEventListener("click", handleCloseClick);
    if (toggleBtn) toggleBtn.removeEventListener("click", handleToggleClick);
    window.removeEventListener("resize", handleResize);
    window.removeEventListener("keydown", handleKeydown);
    if (mainContent && "inert" in mainContent) {
      mainContent.inert = false;
    }
    unlockBodyScroll();
  };
}
