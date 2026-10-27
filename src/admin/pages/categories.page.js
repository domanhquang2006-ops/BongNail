/**
 * BONG BEAUTY SALON — SPA CATEGORIES PAGE MODULE (VANILLA JS ES6)
 * Phạm vi: Khu vực Quản trị Admin — Quản lý Danh mục Dịch vụ
 * Mục đích:
 *   - Triển khai chuẩn vòng đời Page Module (mount / unmount).
 *   - Quản lý hủy sự kiện sạch sẽ bằng AbortController.
 *   - Quản lý khóa cuộn tập trung bằng ScrollLockManager.
 *   - Bảo tồn 100% nghiệp vụ CRUD: Thêm, sửa, sắp xếp, bật/tắt, chặn xóa khi có dịch vụ trực thuộc.
 *   - Trợ năng Modal A11y (Tab/Shift+Tab trap, Escape, Focus restoration).
 */

import { store } from "../../core/store.js";
import { toast } from "../../components/toast.js";
import { t, translatePage } from "../../locales/i18n.js";
import { escapeHtml, createModalA11y } from "../../utils/helpers.js";
import { scrollLockManager } from "../../utils/scroll-lock.js";

function slugify(text) {
  if (!text) return "";
  return text
    .toString()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "") // Xóa dấu tiếng Việt
    .replace(/đ/g, "d")
    .replace(/[^a-z0-9\s-]/g, "")
    .trim()
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-");
}

export class CategoriesPageModule {
  constructor() {
    this.state = {
      categories: [],
      searchKeyword: "",
      statusFilter: "all",
      selectedCategoryId: null,
      targetDeleteId: null
    };

    this.dom = {};
    this.abortController = null;
    this.searchDebounce = null;
    this.container = null;
    this.categoryModalA11y = null;
    this.deleteModalA11y = null;
  }

  getTitle() {
    return t("nav.categories") || "Quản lý Danh mục Dịch vụ — BongBeauty Admin";
  }

  async mount(outletElement, context) {
    this.container = outletElement;
    this.abortController = new AbortController();
    const signal = this.abortController.signal;

    // 1. Dựng template vào Outlet
    this.container.innerHTML = this._getTemplateHtml();

    // 2. Dịch các chuỗi đa ngôn ngữ
    translatePage(this.container);

    // 3. Cache các phần tử DOM
    this._cacheDom();

    // 4. Thiết lập A11y cho các modal
    this._setupA11y();

    // 5. Gắn sự kiện có quản lý tín hiệu hủy (AbortSignal)
    this._bindEvents(signal);

    // 6. Nạp dữ liệu và hiển thị
    this.loadData();
    this.renderStats();
    this.render();
  }

  unmount() {
    // 1. Đóng và dọn dẹp các modal nếu đang mở
    if (this.categoryModalA11y) {
      this.categoryModalA11y.close();
      this.categoryModalA11y = null;
    }
    if (this.deleteModalA11y) {
      this.deleteModalA11y.close();
      this.deleteModalA11y = null;
    }

    // 2. Mở khóa cuộn an toàn
    scrollLockManager.releaseByPrefix("admin-category");

    // 3. Dọn sạch debounce tìm kiếm
    if (this.searchDebounce) {
      clearTimeout(this.searchDebounce);
      this.searchDebounce = null;
    }

    // 4. Hủy toàn bộ event listeners
    if (this.abortController) {
      this.abortController.abort();
      this.abortController = null;
    }

    // 5. Dọn sạch tham chiếu DOM
    this.dom = {};
    this.container = null;
  }

  _getTemplateHtml() {
    return `
      <!-- Disclaimer Alert -->
      <div style="padding: var(--space-3) var(--space-4); background-color: #EFF6FF; border-left: 4px solid var(--color-info); border-radius: var(--radius-md); font-size: var(--font-size-xs); color: #1E40AF; margin-bottom: var(--space-4);">
        ℹ️ <strong>Cấu hình Danh mục Động (Customizable Salon Categories):</strong> Chủ tiệm toàn quyền thêm, sửa, đổi tên, sắp xếp thứ tự và ẩn/hiện danh mục cho phù hợp với loại hình salon (Nail, Spa, Hair, Barber). Toàn bộ danh mục hiển thị trên trang Đặt lịch của khách hàng đều được nạp động từ đây.
      </div>

      <!-- Summary Statistics Cards -->
      <div class="cat-stat-grid">
        <div class="cat-stat-card">
          <div class="cat-stat-label">Tổng Danh Mục</div>
          <div class="cat-stat-value" id="stat-total-categories">0</div>
        </div>

        <div class="cat-stat-card">
          <div class="cat-stat-label">Đang Hoạt Động</div>
          <div class="cat-stat-value" id="stat-active-categories" style="color: var(--color-success);">0</div>
        </div>

        <div class="cat-stat-card">
          <div class="cat-stat-label">Tổng Dịch Vụ Phân Bổ</div>
          <div class="cat-stat-value" id="stat-total-services" style="color: var(--color-gold);">0</div>
        </div>
      </div>

      <!-- Toolbar: Search, Filters & Add Button -->
      <div class="admin-toolbar">
        <div class="toolbar-group" style="flex: 1 1 100%; justify-content: space-between; display: flex; flex-wrap: wrap; gap: var(--space-3);">
          <div style="display: flex; gap: var(--space-3); flex-wrap: wrap; flex-grow: 1;">
            <div class="search-input-wrap" style="min-width: 280px; position: relative;">
              <span class="search-icon" aria-hidden="true" style="position: absolute; left: 12px; top: 50%; transform: translateY(-50%);">🔍</span>
              <input type="text" id="category-search-input" class="form-control" style="padding-left: 36px;" placeholder="Tìm theo tên danh mục hoặc mã slug..." aria-label="Tìm kiếm danh mục">
            </div>

            <select id="category-status-filter" class="filter-select" aria-label="Lọc theo trạng thái">
              <option value="all">Tất cả trạng thái</option>
              <option value="active">Đang hoạt động</option>
              <option value="inactive">Tạm ngưng</option>
            </select>

            <button type="button" id="btn-clear-category-filters" class="btn btn-sm btn-outline" data-i18n="common.resetFiltersTitle" data-i18n-attr="title" aria-label="Đặt lại bộ lọc">
              <span>🔄</span> <span data-i18n="common.clearFilters">${t("common.clearFilters")}</span>
            </button>
          </div>

          <div>
            <button type="button" id="btn-add-category" class="btn btn-primary">
              <span aria-hidden="true">➕</span>
              <span>Thêm Danh mục Mới</span>
            </button>
          </div>
        </div>
      </div>

      <!-- Category Data Table Card -->
      <div class="admin-card">
        <div class="admin-table-wrap">
          <table class="data-table admin-table">
            <thead>
              <tr>
                <th style="width: 70px; text-align: center;">Thứ Tự</th>
                <th>Tên Danh Mục & Mã Slug</th>
                <th>Mô Tả Danh Mục</th>
                <th style="width: 150px; text-align: center;">Số Dịch Vụ</th>
                <th style="width: 140px;">Trạng Thái</th>
                <th style="width: 200px; text-align: center;">Thao Tác</th>
              </tr>
            </thead>
            <tbody id="category-table-body">
              <!-- Render động -->
            </tbody>
          </table>
        </div>
        
        <div style="padding: var(--space-4) var(--space-6); background: #FFFFFF; border-top: 1px solid var(--color-gray-200); display: flex; justify-content: space-between; align-items: center; font-size: var(--font-size-xs); color: var(--color-gray-500);">
          <div id="category-count-text">Hiển thị 0 danh mục</div>
          <div>Hệ thống Quản lý Salon BongBeauty &copy; 2026</div>
        </div>
      </div>

      <!-- Modal Thêm / Chỉnh Sửa Danh Mục -->
      <div class="modal-overlay d-none" id="modal-category" role="dialog" aria-modal="true" aria-labelledby="modal-category-title">
        <div class="modal-container" style="max-width: 540px;">
          <div class="modal-header">
            <h3 class="modal-title" id="modal-category-title">Thêm Danh Mục Dịch Vụ</h3>
            <button type="button" class="modal-close-btn" id="btn-close-category-modal" aria-label="Đóng">&times;</button>
          </div>

          <form id="category-form" novalidate>
            <input type="hidden" id="category-id-input" value="">

            <div class="modal-body">
              <div class="form-group">
                <label class="form-label required" for="category-name-input">Tên Danh Mục</label>
                <input type="text" id="category-name-input" class="form-control" placeholder="Ví dụ: Đắp Bột & Nối Móng" required>
                <div class="form-error-msg d-none" id="error-category-name">Tên danh mục bắt buộc (ít nhất 2 ký tự).</div>
              </div>

              <div style="display: grid; grid-template-columns: 1fr 1fr; gap: var(--space-4);">
                <div class="form-group">
                  <label class="form-label required" for="category-slug-input">Mã Slug (Định danh)</label>
                  <input type="text" id="category-slug-input" class="form-control" placeholder="dap-bot-noi-mong" required>
                  <div class="form-error-msg d-none" id="error-category-slug">Mã slug bắt buộc (chỉ gồm chữ thường, số, dấu gạch nối).</div>
                  <div class="form-error-msg d-none" id="error-category-slug-duplicate">Mã slug này đã tồn tại trong salon!</div>
                </div>

                <div class="form-group">
                  <label class="form-label required" for="category-order-input">Thứ Tự Hiển Thị</label>
                  <input type="number" id="category-order-input" class="form-control" value="1" min="1" required>
                  <div class="form-error-msg d-none" id="error-category-order">Thứ tự phải là số nguyên dương.</div>
                </div>
              </div>

              <div class="form-group">
                <label class="form-label required" for="category-status-input">Trạng Thái Hoạt Động</label>
                <select id="category-status-input" class="form-control" required>
                  <option value="active">Đang hoạt động (Hiển thị cho khách đặt)</option>
                  <option value="inactive">Tạm ngưng (Ẩn khỏi đặt lịch)</option>
                </select>
              </div>

              <div class="form-group">
                <label class="form-label" for="category-desc-input">Mô Tả Ngắn</label>
                <textarea id="category-desc-input" class="form-control" rows="2" placeholder="Mô tả tóm tắt dịch vụ thuộc danh mục này..."></textarea>
              </div>
            </div>

            <div class="modal-footer">
              <button type="button" class="btn btn-outline" id="btn-cancel-category-modal">Hủy bỏ</button>
              <button type="submit" class="btn btn-primary" id="btn-submit-category">Lưu Danh Mục</button>
            </div>
          </form>
        </div>
      </div>

      <!-- Modal Xác Nhận Xóa Danh Mục -->
      <div class="modal-overlay d-none" id="modal-delete-category" role="dialog" aria-modal="true" aria-labelledby="modal-delete-category-title">
        <div class="modal-container" style="max-width: 480px;">
          <div class="modal-header">
            <h3 class="modal-title" id="modal-delete-category-title" style="color: var(--color-error);">Xác nhận Xóa Danh Mục</h3>
            <button type="button" class="modal-close-btn" id="btn-close-delete-category" aria-label="Đóng">&times;</button>
          </div>
          <div class="modal-body">
            <p id="delete-category-msg" style="line-height: var(--line-height-relaxed); color: var(--color-charcoal);">
              Bạn có chắc chắn muốn xóa danh mục này không?
            </p>
            <div id="delete-category-services-alert" class="d-none" style="margin-top: var(--space-3); padding: var(--space-3); background-color: #FEF2F2; border-left: 4px solid var(--color-error); font-size: var(--font-size-xs); color: #991B1B;">
              🚨 <strong>Chặn thao tác (Toàn vẹn dữ liệu):</strong> Danh mục này hiện đang có <strong id="delete-services-count">0</strong> dịch vụ trực thuộc! Bạn phải chuyển toàn bộ các dịch vụ này sang danh mục khác trước khi thực hiện xóa.
            </div>
          </div>
          <div class="modal-footer">
            <button type="button" class="btn btn-outline" id="btn-cancel-delete-category">Hủy bỏ</button>
            <button type="button" class="btn btn-danger" id="btn-confirm-delete-category">Xác nhận Xóa</button>
          </div>
        </div>
      </div>
    `;
  }

  _cacheDom() {
    this.dom = {
      tableBody: this.container.querySelector("#category-table-body"),
      countText: this.container.querySelector("#category-count-text"),
      searchInput: this.container.querySelector("#category-search-input"),
      statusFilter: this.container.querySelector("#category-status-filter"),
      btnClearFilters: this.container.querySelector("#btn-clear-category-filters"),
      btnAddCategory: this.container.querySelector("#btn-add-category"),

      // Thẻ thống kê
      statTotalCategories: this.container.querySelector("#stat-total-categories"),
      statActiveCategories: this.container.querySelector("#stat-active-categories"),
      statTotalServices: this.container.querySelector("#stat-total-services"),

      // Modal Category
      modalCategory: this.container.querySelector("#modal-category"),
      modalCategoryTitle: this.container.querySelector("#modal-category-title"),
      categoryForm: this.container.querySelector("#category-form"),
      categoryIdInput: this.container.querySelector("#category-id-input"),
      categoryNameInput: this.container.querySelector("#category-name-input"),
      categorySlugInput: this.container.querySelector("#category-slug-input"),
      categoryOrderInput: this.container.querySelector("#category-order-input"),
      categoryStatusInput: this.container.querySelector("#category-status-input"),
      categoryDescInput: this.container.querySelector("#category-desc-input"),
      btnCloseCategoryModal: this.container.querySelector("#btn-close-category-modal"),
      btnCancelCategoryModal: this.container.querySelector("#btn-cancel-category-modal"),
      btnSubmitCategory: this.container.querySelector("#btn-submit-category"),

      // Báo lỗi form
      errorName: this.container.querySelector("#error-category-name"),
      errorSlug: this.container.querySelector("#error-category-slug"),
      errorSlugDuplicate: this.container.querySelector("#error-category-slug-duplicate"),
      errorOrder: this.container.querySelector("#error-category-order"),

      // Modal Delete
      modalDeleteCategory: this.container.querySelector("#modal-delete-category"),
      deleteCategoryMsg: this.container.querySelector("#delete-category-msg"),
      deleteServicesAlert: this.container.querySelector("#delete-category-services-alert"),
      deleteServicesCount: this.container.querySelector("#delete-services-count"),
      btnCloseDeleteCategory: this.container.querySelector("#btn-close-delete-category"),
      btnCancelDeleteCategory: this.container.querySelector("#btn-cancel-delete-category"),
      btnConfirmDeleteCategory: this.container.querySelector("#btn-confirm-delete-category")
    };
  }

  _setupA11y() {
    this.categoryModalA11y = createModalA11y(this.dom.modalCategory, () => this.closeCategoryModal());
    this.deleteModalA11y = createModalA11y(this.dom.modalDeleteCategory, () => this.closeDeleteModal());
  }

  _bindEvents(signal) {
    // 1. Tìm kiếm có debounce (250ms)
    this.dom.searchInput?.addEventListener("input", (e) => {
      clearTimeout(this.searchDebounce);
      this.searchDebounce = setTimeout(() => {
        this.state.searchKeyword = e.target.value.trim().toLowerCase();
        this.render();
      }, 250);
    }, { signal });

    // 2. Bộ lọc trạng thái
    this.dom.statusFilter?.addEventListener("change", (e) => {
      this.state.statusFilter = e.target.value;
      this.render();
    }, { signal });

    // 2b. Xóa bộ lọc danh mục
    this.dom.btnClearFilters?.addEventListener("click", () => {
      if (this.dom.searchInput) this.dom.searchInput.value = "";
      if (this.dom.statusFilter) this.dom.statusFilter.value = "all";
      this.state.searchKeyword = "";
      this.state.statusFilter = "all";
      this.render();
    }, { signal });

    // 3. Nút Thêm mới
    this.dom.btnAddCategory?.addEventListener("click", (e) => {
      this.openCreateModal(e.currentTarget);
    }, { signal });

    // 4. Tự động sinh slug khi gõ tên
    this.dom.categoryNameInput?.addEventListener("input", (e) => {
      if (!this.state.selectedCategoryId && this.dom.categorySlugInput) {
        this.dom.categorySlugInput.value = slugify(e.target.value);
      }
    }, { signal });

    // 5. Đóng Modal Category
    this.dom.btnCloseCategoryModal?.addEventListener("click", () => this.closeCategoryModal(), { signal });
    this.dom.btnCancelCategoryModal?.addEventListener("click", () => this.closeCategoryModal(), { signal });
    this.dom.modalCategory?.addEventListener("click", (e) => {
      if (e.target === this.dom.modalCategory) this.closeCategoryModal();
    }, { signal });

    // 6. Submit Form Category
    this.dom.categoryForm?.addEventListener("submit", async (e) => {
      e.preventDefault();
      if (this.isSaving) return; // chống bấm đúp khi đang ghi lên server
      this.isSaving = true;
      try {
        await this.handleSubmitCategory();
      } finally {
        this.isSaving = false;
      }
    }, { signal });

    // 7. Đóng Modal Delete
    this.dom.btnCloseDeleteCategory?.addEventListener("click", () => this.closeDeleteModal(), { signal });
    this.dom.btnCancelDeleteCategory?.addEventListener("click", () => this.closeDeleteModal(), { signal });
    this.dom.modalDeleteCategory?.addEventListener("click", (e) => {
      if (e.target === this.dom.modalDeleteCategory) this.closeDeleteModal();
    }, { signal });

    // 8. Xác nhận xóa
    this.dom.btnConfirmDeleteCategory?.addEventListener("click", async () => {
      if (this.isSaving) return;
      this.isSaving = true;
      try {
        await this.handleConfirmDelete();
      } finally {
        this.isSaving = false;
      }
    }, { signal });

    // 9. Lắng nghe Escape đóng modal
    window.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        if (this.dom.modalCategory && !this.dom.modalCategory.classList.contains("d-none")) {
          this.closeCategoryModal();
        }
        if (this.dom.modalDeleteCategory && !this.dom.modalDeleteCategory.classList.contains("d-none")) {
          this.closeDeleteModal();
        }
      }
    }, { signal });

    // 10. Lắng nghe cập nhật kho lưu trữ
    window.addEventListener("salonStorageUpdated", (e) => {
      if (
        e.detail?.key === store.categories.storageKey ||
        e.detail?.key === store.services.storageKey ||
        e.detail?.key === "ALL"
      ) {
        this.loadData();
        this.renderStats();
        this.render();
      }
    }, { signal });

    // 11. Đồng bộ đa tab
    window.addEventListener("storage", (e) => {
      if (!e.key || e.key.startsWith("salon_") || e.key === "ALL") {
        this.loadData();
        this.renderStats();
        this.render();
      }
    }, { signal });

    // 12. Đổi ngôn ngữ
    window.addEventListener("languageChanged", () => {
      translatePage(this.container);
      this.render();
    }, { signal });
  }

  loadData() {
    this.state.categories = store.categories.getAllSorted(false) || [];
  }

  getFilteredCategories() {
    let list = [...this.state.categories];

    if (this.state.searchKeyword) {
      const kw = this.state.searchKeyword;
      list = list.filter((cat) => {
        const nameMatch = (cat.name || "").toLowerCase().includes(kw);
        const slugMatch = (cat.slug || "").toLowerCase().includes(kw);
        const descMatch = (cat.description || "").toLowerCase().includes(kw);
        return nameMatch || slugMatch || descMatch;
      });
    }

    if (this.state.statusFilter !== "all") {
      list = list.filter((cat) => cat.status === this.state.statusFilter);
    }

    return list;
  }

  renderStats() {
    const all = this.state.categories.filter((c) => !c.isDeleted);
    const activeCount = all.filter((c) => c.status === "active").length;
    let totalServices = 0;

    all.forEach((cat) => {
      totalServices += store.categories.getServicesCount(cat.id, false);
    });

    if (this.dom.statTotalCategories) this.dom.statTotalCategories.textContent = all.length;
    if (this.dom.statActiveCategories) this.dom.statActiveCategories.textContent = activeCount;
    if (this.dom.statTotalServices) this.dom.statTotalServices.textContent = totalServices;
  }

  render() {
    if (!this.dom.tableBody) return;
    const filtered = this.getFilteredCategories();

    if (this.dom.countText) {
      this.dom.countText.textContent = `Hiển thị ${filtered.length} / ${this.state.categories.length} danh mục`;
    }

    const hasActiveFilters = Boolean(this.state.searchKeyword || this.state.statusFilter !== "all");
    if (this.dom.btnClearFilters) {
      if (hasActiveFilters) {
        this.dom.btnClearFilters.classList.add("btn-accent");
        this.dom.btnClearFilters.classList.remove("btn-outline");
      } else {
        this.dom.btnClearFilters.classList.remove("btn-accent");
        this.dom.btnClearFilters.classList.add("btn-outline");
      }
    }

    if (filtered.length === 0) {
      if (hasActiveFilters && this.state.categories.length > 0) {
        this.dom.tableBody.innerHTML = `
          <tr>
            <td colspan="6">
              <div class="empty-state">
                <div class="empty-state-icon">🔍</div>
                <h3 style="font-size: var(--font-size-base); color: var(--color-charcoal-dark); margin-bottom: var(--space-2);" data-i18n="categories.noMatchTitle">${t("categories.noMatchTitle")}</h3>
                <p style="font-size: var(--font-size-sm); color: var(--color-gray-500); margin-bottom: var(--space-3);" data-i18n="categories.noMatchSub">${t("categories.noMatchSub")}</p>
                <button type="button" class="btn btn-sm btn-outline btn-reset-category-filters-empty" style="margin: 0 auto;">
                  <span>🔄</span> <span data-i18n="common.clearFiltersNow">${t("common.clearFiltersNow")}</span>
                </button>
              </div>
            </td>
          </tr>
        `;
        this.dom.tableBody.querySelector(".btn-reset-category-filters-empty")?.addEventListener("click", () => {
          this.dom.btnClearFilters?.click();
        });
      } else {
        this.dom.tableBody.innerHTML = `
          <tr>
            <td colspan="6">
              <div class="empty-state">
                <div class="empty-state-icon">🏷️</div>
                <h3 style="font-size: var(--font-size-base); color: var(--color-charcoal-dark); margin-bottom: var(--space-2);" data-i18n="categories.noCategoriesTitle">${t("categories.noCategoriesTitle")}</h3>
                <p style="font-size: var(--font-size-sm); color: var(--color-gray-500);" data-i18n="categories.noCategoriesSub">${t("categories.noCategoriesSub")}</p>
              </div>
            </td>
          </tr>
        `;
      }
      return;
    }

    this.dom.tableBody.innerHTML = filtered
      .map((cat) => {
        const safeName = escapeHtml(cat.name || "Danh mục");
        const safeSlug = escapeHtml(cat.slug || "");
        const safeDesc = escapeHtml(cat.description || "—");
        const servicesCount = store.categories.getServicesCount(cat.id, false);
        const activeServicesCount = store.categories.getServicesCount(cat.id, true);

        const isActive = cat.status === "active";
        const statusBadge = isActive
          ? `<span class="badge badge-confirmed">Đang hoạt động</span>`
          : `<span class="badge badge-cancelled">Tạm ngưng</span>`;

        return `
          <tr data-category-id="${escapeHtml(cat.id)}">
            <td style="text-align: center; font-weight: bold; color: var(--color-gold); font-size: var(--font-size-sm);">
              ${Number(cat.order) || 1}
            </td>
            <td>
              <div style="font-weight: var(--font-weight-semibold); color: var(--color-charcoal-dark);">${safeName}</div>
              <div style="font-family: monospace; font-size: var(--font-size-xs); color: var(--color-gray-500);">${safeSlug}</div>
            </td>
            <td>
              <div style="font-size: var(--font-size-xs); color: var(--color-gray-600); max-width: 320px;">${safeDesc}</div>
            </td>
            <td style="text-align: center;">
              <span class="badge ${servicesCount > 0 ? "badge-pending" : "badge-cancelled"}" style="font-size: 11px;">
                ${servicesCount} dịch vụ (${activeServicesCount} bật)
              </span>
            </td>
            <td>
              ${statusBadge}
            </td>
            <td>
              <div class="action-buttons justify-center">
                <button type="button" class="btn btn-sm btn-outline btn-edit-category" data-id="${escapeHtml(cat.id)}" title="Chỉnh sửa danh mục">
                  ✏️ Sửa
                </button>
                <button type="button" class="btn btn-sm btn-outline btn-toggle-category" data-id="${escapeHtml(cat.id)}" title="${isActive ? "Tạm ngưng danh mục" : "Kích hoạt danh mục"}">
                  ${isActive ? "⏸ Tắt" : "▶ Bật"}
                </button>
                <button type="button" class="btn btn-sm btn-danger btn-delete-category" data-id="${escapeHtml(cat.id)}" title="Xóa danh mục">
                  🗑
                </button>
              </div>
            </td>
          </tr>
        `;
      })
      .join("");

    this._bindRowActions();
  }

  _bindRowActions() {
    if (!this.dom.tableBody) return;

    // Sửa danh mục
    this.dom.tableBody.querySelectorAll(".btn-edit-category").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = btn.dataset.id;
        this.openEditModal(id, btn);
      });
    });

    // Bật / Tắt trạng thái
    this.dom.tableBody.querySelectorAll(".btn-toggle-category").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const id = btn.dataset.id;
        const result = await store.categories.toggleStatus(id);

        if (result.success) {
          const updated = result.category;
          const statusText = updated.status === "active" ? "Đã kích hoạt hoạt động" : "Đã chuyển sang tạm ngưng";
          toast.success(`Danh mục "${updated.name}": ${statusText}`);
          this.loadData();
          this.renderStats();
          this.render();
        } else {
          if (result.reason === "has_services") {
            toast.error(
              `Không thể tạm ngưng: Danh mục còn ${result.servicesCount} dịch vụ đang bật! Bạn phải chuyển hoặc tạm ngưng các dịch vụ này trước.`
            );
          } else {
            toast.error(store.categories.lastError?.message || "Không thể thay đổi trạng thái danh mục.");
          }
        }
      });
    });

    // Xóa danh mục
    this.dom.tableBody.querySelectorAll(".btn-delete-category").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = btn.dataset.id;
        this.openDeleteModal(id, btn);
      });
    });
  }

  openCreateModal(opener) {
    this.resetCategoryForm();
    this.state.selectedCategoryId = null;
    this.dom.modalCategoryTitle.textContent = "Thêm Danh Mục Dịch Vụ Mới";
    this.dom.categoryIdInput.value = "";
    this.dom.categoryStatusInput.value = "active";
    this.dom.categoryOrderInput.value = this.state.categories.length + 1;
    this.dom.modalCategory.classList.remove("d-none");
    scrollLockManager.acquire("admin-category-modal");
    this.categoryModalA11y?.open(opener || this.dom.btnAddCategory);
  }

  openEditModal(id, opener) {
    const cat = store.categories.getById(id);
    if (!cat) {
      toast.error("Không tìm thấy thông tin danh mục.");
      return;
    }

    this.resetCategoryForm();
    this.state.selectedCategoryId = id;
    this.dom.modalCategoryTitle.textContent = "Chỉnh sửa Danh Mục Dịch Vụ";
    this.dom.categoryIdInput.value = cat.id;
    this.dom.categoryNameInput.value = cat.name || "";
    this.dom.categorySlugInput.value = cat.slug || "";
    this.dom.categoryOrderInput.value = cat.order || 1;
    this.dom.categoryStatusInput.value = cat.status || "active";
    this.dom.categoryDescInput.value = cat.description || "";

    this.dom.modalCategory.classList.remove("d-none");
    scrollLockManager.acquire("admin-category-modal");
    this.categoryModalA11y?.open(opener);
  }

  closeCategoryModal() {
    this.categoryModalA11y?.close();
    this.dom.modalCategory.classList.add("d-none");
    scrollLockManager.release("admin-category-modal");
    this.resetCategoryForm();
  }

  resetCategoryForm() {
    this.dom.categoryForm?.reset();
    if (this.dom.categoryIdInput) this.dom.categoryIdInput.value = "";
    this.dom.errorName?.classList.add("d-none");
    this.dom.errorSlug?.classList.add("d-none");
    this.dom.errorSlugDuplicate?.classList.add("d-none");
    this.dom.errorOrder?.classList.add("d-none");
  }

  async handleSubmitCategory() {
    const id = this.dom.categoryIdInput.value.trim();
    const name = this.dom.categoryNameInput.value.trim();
    let slug = this.dom.categorySlugInput.value.trim().toLowerCase();
    const order = Number(this.dom.categoryOrderInput.value);
    const status = this.dom.categoryStatusInput.value;
    const description = this.dom.categoryDescInput.value.trim();

    // Validation
    let isValid = true;

    if (!name || name.length < 2) {
      this.dom.errorName.classList.remove("d-none");
      isValid = false;
    } else {
      this.dom.errorName.classList.add("d-none");
    }

    if (!slug) {
      slug = slugify(name);
      this.dom.categorySlugInput.value = slug;
    }

    const slugRegex = /^[a-z0-9-]+$/;
    if (!slug || !slugRegex.test(slug)) {
      this.dom.errorSlug.classList.remove("d-none");
      this.dom.errorSlugDuplicate.classList.add("d-none");
      isValid = false;
    } else {
      this.dom.errorSlug.classList.add("d-none");

      // Kiểm tra trùng slug
      const isTaken = store.categories.isSlugTaken(slug, id || null);
      if (isTaken) {
        this.dom.errorSlugDuplicate.classList.remove("d-none");
        isValid = false;
      } else {
        this.dom.errorSlugDuplicate.classList.add("d-none");
      }
    }

    if (isNaN(order) || order < 1) {
      this.dom.errorOrder.classList.remove("d-none");
      isValid = false;
    } else {
      this.dom.errorOrder.classList.add("d-none");
    }

    if (!isValid) return;

    if (id) {
      // Cập nhật danh mục
      const updated = await store.categories.update(id, {
        name,
        slug,
        order,
        status,
        description,
        updatedAt: new Date().toISOString()
      });

      if (updated) {
        toast.success(`Đã cập nhật danh mục "${name}".`);
      } else {
        toast.error(store.categories.lastError?.message || "Không thể cập nhật danh mục.");
        return; // giữ modal mở để thử lại
      }
    } else {
      // Thêm mới danh mục
      const newId = `cat_${Date.now()}`;
      const created = await store.categories.create({
        id: newId,
        salonId: "salon_default",
        name,
        slug,
        order,
        status,
        description,
        isDeleted: false,
        createdAt: new Date().toISOString()
      });

      if (created) {
        toast.success(`Đã thêm danh mục mới "${name}".`);
      } else {
        toast.error(store.categories.lastError?.message || "Không thể thêm danh mục.");
        return; // giữ modal mở để thử lại
      }
    }

    this.closeCategoryModal();
    this.loadData();
    this.renderStats();
    this.render();
  }

  openDeleteModal(id, opener) {
    const cat = store.categories.getById(id);
    if (!cat) return;

    this.state.targetDeleteId = id;
    const safeName = escapeHtml(cat.name || "Danh mục");
    const servicesCount = store.categories.getServicesCount(id, false);

    this.dom.deleteCategoryMsg.innerHTML = `Bạn có chắc chắn muốn xóa danh mục <strong>${safeName}</strong>?`;

    if (servicesCount > 0) {
      this.dom.deleteServicesCount.textContent = servicesCount;
      this.dom.deleteServicesAlert.classList.remove("d-none");
      this.dom.btnConfirmDeleteCategory.disabled = true;
      this.dom.btnConfirmDeleteCategory.style.opacity = "0.5";
      this.dom.btnConfirmDeleteCategory.style.cursor = "not-allowed";
      this.dom.btnConfirmDeleteCategory.title = "Không thể xóa: Danh mục còn dịch vụ trực thuộc!";
    } else {
      this.dom.deleteServicesAlert.classList.add("d-none");
      this.dom.btnConfirmDeleteCategory.disabled = false;
      this.dom.btnConfirmDeleteCategory.style.opacity = "1";
      this.dom.btnConfirmDeleteCategory.style.cursor = "pointer";
      this.dom.btnConfirmDeleteCategory.title = "";
    }

    this.dom.modalDeleteCategory.classList.remove("d-none");
    scrollLockManager.acquire("admin-category-delete-modal");
    this.deleteModalA11y?.open(opener);
  }

  closeDeleteModal() {
    this.deleteModalA11y?.close();
    this.dom.modalDeleteCategory.classList.add("d-none");
    scrollLockManager.release("admin-category-delete-modal");
    this.state.targetDeleteId = null;
  }

  async handleConfirmDelete() {
    if (!this.state.targetDeleteId) return;

    const cat = store.categories.getById(this.state.targetDeleteId);
    const safeName = cat ? cat.name : "Danh mục";
    const result = await store.categories.deleteCategory(this.state.targetDeleteId);

    if (result.success) {
      toast.success(`Đã xóa danh mục "${safeName}".`);
    } else {
      if (result.reason === "has_services") {
        toast.error(`Không thể xóa: Danh mục còn ${result.servicesCount} dịch vụ trực thuộc! Vui lòng chuyển các dịch vụ này trước.`);
      } else {
        toast.error(store.categories.lastError?.message || "Không thể xóa danh mục.");
      }
    }

    this.closeDeleteModal();
    this.loadData();
    this.renderStats();
    this.render();
  }
}

export const categoriesPageModule = new CategoriesPageModule();
