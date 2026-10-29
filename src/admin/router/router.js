/**
 * BONG BEAUTY SALON — CLIENT-SIDE SPA ROUTER
 * Phạm vi: Khu vực Quản trị Admin
 * Mục đích:
 *   - Điều hướng nội bộ bằng History API (pushState / popstate).
 *   - Đánh chặn liên kết nội bộ hợp lệ (không chặn Ctrl/Cmd+click, target="_blank", external links).
 *   - Quản lý phiên điều hướng chống xung đột bất đồng bộ (Navigation Token chống race conditions).
 *   - Tự động chuẩn hóa đường dẫn cũ (.html legacy redirects) không reload trang.
 *   - Quản lý vòng đời Page Module (unmount trang cũ trước khi mount trang mới).
 *   - Quản lý tiêu điểm (Focus Management), tiêu đề trang (document.title) và cuộn trang.
 */

import { escapeHtml } from "../../utils/helpers.js";

export class AdminRouter {
  constructor(options = {}) {
    this.routes = new Map(); // path/regex -> handler
    this.currentRoute = null;
    this.currentPageInstance = null;
    this.outletElement = options.outletElement || null;
    this.onRouteChanged = options.onRouteChanged || null; // callback báo cho Sidebar/Header cập nhật
    this.basePath = (import.meta.env.BASE_URL || "/").replace(/\/$/, ""); // chuẩn hóa không có dấu gạch chéo cuối
    this.navigationToken = 0;
    this.isNavigating = false;
    this.isInitialized = false;
  }

  setOutlet(element) {
    this.outletElement = element;
  }

  /**
   * Đăng ký một hoặc nhiều tuyến đường với handler tương ứng
   * @param {string|string[]} paths Tuyến đường (ví dụ: '/admin/' hoặc ['/admin/services', '/admin/services.html'])
   * @param {Object} pageModule Đối tượng trang có { mount, unmount, getTitle }
   */
  register(paths, pageModule) {
    const pathList = Array.isArray(paths) ? paths : [paths];
    for (const p of pathList) {
      const normalized = this._normalizePath(p);
      this.routes.set(normalized, pageModule);
    }
  }

  /**
   * Chuẩn hóa đường dẫn: loại bỏ basePath nếu có, loại bỏ trailing slash (trừ root)
   */
  _normalizePath(pathname) {
    let clean = pathname || "/";
    if (this.basePath && clean.startsWith(this.basePath)) {
      clean = clean.slice(this.basePath.length);
    }
    if (!clean.startsWith("/")) clean = "/" + clean;
    if (clean.length > 1 && clean.endsWith("/")) {
      clean = clean.slice(0, -1);
    }
    return clean.toLowerCase();
  }

  /**
   * Khởi động Router: lắng nghe popstate và đánh chặn link click
   */
  init() {
    if (this.isInitialized) {
      return this._handleNavigation(window.location.pathname, { isInitial: true });
    }
    this.isInitialized = true;

    window.addEventListener("popstate", () => {
      this._handleNavigation(window.location.pathname, { isPopState: true });
    });

    window.addEventListener("languageChanged", () => {
      if (this.currentPageInstance && typeof this.currentPageInstance.getTitle === "function") {
        document.title = this.currentPageInstance.getTitle();
      }
      if (typeof this.onRouteChanged === "function" && this.currentRoute) {
        this.onRouteChanged(this.currentRoute);
      }
    });

    this._setupLinkInterception();

    // Điều hướng lần đầu tiên theo URL hiện tại
    return this._handleNavigation(window.location.pathname, { isInitial: true });
  }

  /**
   * Thiết lập đánh chặn lượt nhấp chuột vào liên kết (Link Interception)
   */
  _setupLinkInterception() {
    document.addEventListener("click", (e) => {
      // 1. Chỉ xử lý chuột trái (button === 0)
      if (e.button !== 0) return;

      // 2. Không chặn các phím bổ trợ (Ctrl, Cmd, Shift, Alt)
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;

      // 3. Nếu sự kiện đã bị chặn trước đó thì bỏ qua
      if (e.defaultPrevented) return;

      // 4. Tìm thẻ <a> gần nhất
      const anchor = e.target.closest("a");
      if (!anchor) return;

      // 5. Kiểm tra các thuộc tính đặc biệt (target khác _self, download, rel="external")
      const target = anchor.getAttribute("target");
      if (target && target !== "_self") return;
      if (anchor.hasAttribute("download")) return;
      if (anchor.getAttribute("rel") === "external") return;

      const href = anchor.getAttribute("href");
      if (!href || href.startsWith("#") || href.startsWith("javascript:")) return;

      // 6. Kiểm tra xem có cùng Origin không
      const url = new URL(anchor.href, window.location.origin);
      if (url.origin !== window.location.origin) return;

      // 7. Chỉ đánh chặn nếu đường dẫn thuộc phạm vi Admin
      const pathname = url.pathname;
      const normalized = this._normalizePath(pathname);
      const isAdminRoute = normalized.startsWith("/admin") || normalized === "/";

      // Nếu là link về trang chủ bên ngoài admin (ví dụ: /index.html hoặc /booking.html), không đánh chặn
      if (normalized === "/index.html" || normalized === "/booking.html" || !isAdminRoute) {
        return;
      }

      // Đủ điều kiện: Chặn tải lại trang và điều hướng mềm
      e.preventDefault();
      this.navigate(pathname + url.search + url.hash);
    });
  }

  /**
   * Điều hướng theo chương trình (Programmatic Navigation)
   * @param {string} toPath Đường dẫn đích
   * @param {Object} options { replace: boolean }
   */
  async navigate(toPath, options = {}) {
    const url = new URL(toPath, window.location.origin);
    const fullTarget = url.pathname + url.search + url.hash;

    if (options.replace) {
      window.history.replaceState({ path: fullTarget }, "", fullTarget);
    } else {
      window.history.pushState({ path: fullTarget }, "", fullTarget);
    }

    return this._handleNavigation(url.pathname, { search: url.search, hash: url.hash });
  }

  /**
   * Xử lý luồng nạp trang an toàn chống race condition
   */
  async _handleNavigation(rawPath, navOptions = {}) {
    const currentToken = ++this.navigationToken;
    this.isNavigating = true;

    const normalizedPath = this._normalizePath(rawPath);

    // Xử lý chuẩn hóa URL cũ có đuôi .html bằng replaceState (không reload)
    if (normalizedPath.endsWith(".html")) {
      const cleanPath = normalizedPath.replace(/\.html$/, "") || "/admin";
      const fullClean = (this.basePath ? this.basePath : "") + (cleanPath === "/admin/index" ? "/admin" : cleanPath);
      window.history.replaceState(null, "", fullClean + window.location.search + window.location.hash);
    }

    // Tìm page module tương ứng
    let matchedModule = this.routes.get(normalizedPath);

    // Fallback cho /admin/index hoặc /admin
    if (!matchedModule) {
      if (normalizedPath === "/admin" || normalizedPath === "/admin/index" || normalizedPath === "/") {
        matchedModule = this.routes.get("/admin") || this.routes.get("/admin/index.html");
      }
    }

    // Nếu không tìm thấy route nào: hiển thị Not Found
    if (!matchedModule) {
      matchedModule = this.routes.get("*") || this._createDefaultNotFoundModule();
    }

    // 1. Unmount trang cũ an toàn nếu có
    if (this.currentPageInstance && typeof this.currentPageInstance.unmount === "function") {
      try {
        await this.currentPageInstance.unmount();
      } catch (err) {
        console.warn("[AdminRouter] Lỗi khi unmount trang cũ:", err);
      }
      this.currentPageInstance = null;
    }

    // Kiểm tra race condition: nếu người dùng đã click route khác trong lúc unmount
    if (currentToken !== this.navigationToken) {
      return;
    }

    // 2. Dọn sạch và chuẩn bị Outlet
    if (this.outletElement) {
      this.outletElement.innerHTML = `
        <div class="admin-loading-state" style="padding: var(--space-8); text-align: center; color: var(--color-gray-500);">
          <div class="spinner" style="margin-bottom: var(--space-3);" aria-hidden="true">⏳</div>
          <p>Đang tải nội dung...</p>
        </div>
      `;
    }

    // 3. Mount trang mới
    try {
      this.currentPageInstance = matchedModule;
      if (this.outletElement && typeof matchedModule.mount === "function") {
        await matchedModule.mount(this.outletElement, {
          pathname: normalizedPath,
          search: window.location.search,
          hash: window.location.hash,
          router: this
        });
      }

      // Kiểm tra race condition lần cuối sau khi trang mới mount xong
      if (currentToken !== this.navigationToken) {
        return;
      }

      this.currentRoute = normalizedPath;

      // 4. Cập nhật Title trang
      if (typeof matchedModule.getTitle === "function") {
        document.title = matchedModule.getTitle();
      }

      // 5. Quản lý tiêu điểm (Focus Management): chuyển focus về tiêu đề hoặc outlet
      if (this.outletElement) {
        const titleEl = this.outletElement.querySelector("h1, h2");
        if (titleEl) {
          titleEl.setAttribute("tabindex", "-1");
          titleEl.focus({ preventScroll: true });
        } else {
          this.outletElement.setAttribute("tabindex", "-1");
          this.outletElement.focus({ preventScroll: true });
        }
      }

      // 6. Cuộn trang về đầu
      if (!navOptions.isPopState) {
        window.scrollTo(0, 0);
      }

      // 7. Thông báo cho Sidebar/Header cập nhật trạng thái .is-active
      if (typeof this.onRouteChanged === "function") {
        this.onRouteChanged(normalizedPath);
      }

    } catch (err) {
      console.error("[AdminRouter] Lỗi khi mount trang mới:", err);
      if (this.outletElement && currentToken === this.navigationToken) {
        this.outletElement.innerHTML = `
          <div class="admin-error-state" style="padding: var(--space-8); text-align: center; color: var(--color-error);">
            <h3>Đã xảy ra lỗi khi tải trang</h3>
            <p style="margin: var(--space-3) 0; color: var(--color-gray-600);">${escapeHtml(err.message || "Không thể tải nội dung.")}</p>
            <button type="button" class="btn btn-sm btn-primary" onclick="window.location.reload()">Tải lại trang</button>
          </div>
        `;
      }
    } finally {
      if (currentToken === this.navigationToken) {
        this.isNavigating = false;
      }
    }
  }

  _createDefaultNotFoundModule() {
    return {
      getTitle: () => "Không tìm thấy trang — BongBeauty Admin",
      mount: (outlet) => {
        outlet.innerHTML = `
          <div style="padding: var(--space-12) var(--space-6); text-align: center;">
            <div style="font-size: 3rem; margin-bottom: var(--space-2);">🔍</div>
            <h2 style="font-size: var(--font-size-2xl); margin-bottom: var(--space-2);">Không tìm thấy trang</h2>
            <p style="color: var(--color-gray-600); margin-bottom: var(--space-6);">Đường dẫn quản trị không tồn tại hoặc đã được chuyển dời.</p>
            <a href="/admin" class="btn btn-primary">&larr; Quay lại Bảng điều khiển</a>
          </div>
        `;
      },
      unmount: () => {}
    };
  }
}
