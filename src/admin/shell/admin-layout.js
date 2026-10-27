/**
 * BONG BEAUTY SALON — ADMIN PERSISTENT APP SHELL & LAYOUT
 * Phạm vi: App Shell Quản trị
 * Mục đích:
 *   - Mount khung giao diện một lần duy nhất vào #admin-app.
 *   - Quản lý Sidebar và Header bền vững.
 *   - Cung cấp #router-outlet cho Router hoán đổi nội dung các Page Modules.
 */

import { AdminSidebarComponent } from "./admin-sidebar.js";
import { AdminHeaderComponent } from "./admin-header.js";

export class AdminLayout {
  constructor() {
    this.sidebar = new AdminSidebarComponent();
    this.header = new AdminHeaderComponent();
    this.outletEl = null;
    this.isMounted = false;
  }

  mount(rootElement) {
    if (!rootElement || this.isMounted) return;

    rootElement.innerHTML = `
      <div class="admin-layout">
        <!-- Persistent Sidebar -->
        <aside id="admin-sidebar" class="admin-sidebar"></aside>

        <!-- Main Content Area -->
        <main class="admin-main">
          <!-- Persistent Topbar Header -->
          <header id="admin-header" class="admin-topbar"></header>

          <!-- Dynamic Router Outlet: Chỉ vùng này được thay đổi nội dung khi chuyển trang -->
          <div id="router-outlet" class="admin-content" role="region" aria-live="polite"></div>
        </main>
      </div>

      <!-- Root chuyên dụng chứa tất cả Modal của các trang, cô lập khỏi luồng cuộn -->
      <div id="admin-modal-root"></div>
    `;

    const sidebarEl = rootElement.querySelector("#admin-sidebar");
    const headerEl = rootElement.querySelector("#admin-header");
    this.outletEl = rootElement.querySelector("#router-outlet");

    // Mount Header trước để #btn-sidebar-toggle có sẵn trong DOM khi Sidebar thiết lập Mobile Drawer
    this.header.mount(headerEl);
    this.sidebar.mount(sidebarEl);

    this.isMounted = true;
  }

  getOutlet() {
    return this.outletEl;
  }

  updateRoute(path) {
    if (this.sidebar) {
      this.sidebar.updateActiveRoute(path);
    }
  }

  setTitle(titleText, i18nKey = null) {
    if (this.header) {
      this.header.setTitle(titleText, i18nKey);
    }
  }
}
