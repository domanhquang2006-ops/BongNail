/**
 * BONG BEAUTY SALON — SPA CATEGORIES PAGE MODULE (VANILLA JS ES6)
 * Phạm vi: Khu vực Quản trị Admin — Quản lý Danh mục Dịch vụ
 * Mục đích:
 *   - Triển khai chuẩn vòng đời Page Module (mount / unmount).
 *   - Quản lý hủy sự kiện sạch sẽ bằng AbortController.
 *   - Quản lý khóa cuộn tập trung bằng ScrollLockManager.
 *   - Nghiệp vụ CRUD: Thêm, sửa, sắp xếp; tắt / bật lại / xóa danh mục qua hộp thoại chọn các dịch vụ đi kèm.
 *   - Trợ năng Modal A11y (Tab/Shift+Tab trap, Escape, Focus restoration).
 */

import { store } from "../../core/store.js";
import { toast } from "../../components/toast.js";
import { t, translatePage } from "../../locales/i18n.js";
import { escapeHtml, createModalA11y } from "../../utils/helpers.js";
import { scrollLockManager } from "../../utils/scroll-lock.js";
import { formatCurrency } from "../../utils/formatters.js";
import { getServiceCategoryIds } from "../../utils/service-categories.js";
import { isRemote } from "../../core/config.js";
import { syncNow } from "../../core/sync.service.js";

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
      action: null // { mode, categoryId, services, selected:Set, query, statusFilter } khi hộp thoại tắt/bật/xóa đang mở
    };

    this.dom = {};
    this.abortController = null;
    this.searchDebounce = null;
    this.container = null;
    this.categoryModalA11y = null;
    this.actionModalA11y = null;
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
    if (this.actionModalA11y) {
      this.actionModalA11y.close();
      this.actionModalA11y = null;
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

      <!-- Modal Tắt / Bật lại / Xóa Danh Mục (chọn các dịch vụ đi kèm) -->
      <div class="modal-overlay d-none" id="modal-category-action" role="dialog" aria-modal="true" aria-labelledby="modal-category-action-title">
        <div class="modal-container" style="max-width: 720px;">
          <div class="modal-header">
            <h3 class="modal-title" id="modal-category-action-title">Danh mục</h3>
            <button type="button" class="modal-close-btn" id="btn-close-category-action" aria-label="Đóng">&times;</button>
          </div>
          <div class="modal-body">
            <p id="category-action-intro" style="line-height: var(--line-height-relaxed); color: var(--color-charcoal); margin-bottom: var(--space-3);"></p>
            <div style="display: flex; flex-wrap: wrap; gap: var(--space-2); align-items: center; margin-bottom: var(--space-2);">
              <input type="text" id="category-action-search" class="form-control" style="flex: 1 1 180px; min-width: 0;" placeholder="Tìm dịch vụ..." aria-label="Tìm dịch vụ trong danh mục">
              <select id="category-action-filter" class="filter-select" aria-label="Lọc theo trạng thái dịch vụ">
                <option value="all">Tất cả</option>
                <option value="active">Đang bật</option>
                <option value="inactive">Đang tắt</option>
              </select>
              <button type="button" class="btn btn-sm btn-outline" id="btn-category-action-select-all">Chọn tất cả (đang lọc)</button>
              <button type="button" class="btn btn-sm btn-outline" id="btn-category-action-clear">Bỏ chọn</button>
            </div>
            <div id="category-action-counter" role="status" style="font-size: var(--font-size-xs); color: var(--color-gray-600); margin-bottom: var(--space-2);"></div>
            <div id="category-action-list" style="max-height: 320px; overflow-y: auto; border: 1px solid var(--color-gray-200); border-radius: 6px;"></div>
            <p id="category-action-summary" role="status" style="margin-top: var(--space-3); font-weight: var(--font-weight-semibold); color: var(--color-charcoal-dark);"></p>
            <div id="category-action-confirm-wrap" class="d-none" style="margin-top: var(--space-2);">
              <label style="display: flex; gap: 8px; align-items: flex-start; font-size: var(--font-size-xs); color: #991B1B; cursor: pointer;">
                <input type="checkbox" id="category-action-confirm-check">
                <span>Tôi hiểu việc xóa dịch vụ không thể hoàn tác.</span>
              </label>
            </div>
          </div>
          <div class="modal-footer">
            <button type="button" class="btn btn-outline" id="btn-cancel-category-action">Hủy bỏ</button>
            <button type="button" class="btn btn-primary" id="btn-confirm-category-action">Xác nhận</button>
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

      // Modal Tắt / Bật lại / Xóa
      modalAction: this.container.querySelector("#modal-category-action"),
      actionTitle: this.container.querySelector("#modal-category-action-title"),
      actionIntro: this.container.querySelector("#category-action-intro"),
      actionSearch: this.container.querySelector("#category-action-search"),
      actionFilter: this.container.querySelector("#category-action-filter"),
      btnActionSelectAll: this.container.querySelector("#btn-category-action-select-all"),
      btnActionClear: this.container.querySelector("#btn-category-action-clear"),
      actionCounter: this.container.querySelector("#category-action-counter"),
      actionList: this.container.querySelector("#category-action-list"),
      actionSummary: this.container.querySelector("#category-action-summary"),
      actionConfirmWrap: this.container.querySelector("#category-action-confirm-wrap"),
      actionConfirmCheck: this.container.querySelector("#category-action-confirm-check"),
      btnCloseAction: this.container.querySelector("#btn-close-category-action"),
      btnCancelAction: this.container.querySelector("#btn-cancel-category-action"),
      btnConfirmAction: this.container.querySelector("#btn-confirm-category-action")
    };
  }

  _setupA11y() {
    this.categoryModalA11y = createModalA11y(this.dom.modalCategory, () => this.closeCategoryModal());
    this.actionModalA11y = createModalA11y(this.dom.modalAction, () => this.closeActionModal());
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

    // 7. Đóng Modal Tắt / Bật lại / Xóa
    this.dom.btnCloseAction?.addEventListener("click", () => this.closeActionModal(), { signal });
    this.dom.btnCancelAction?.addEventListener("click", () => this.closeActionModal(), { signal });
    this.dom.modalAction?.addEventListener("click", (e) => {
      if (e.target === this.dom.modalAction) this.closeActionModal();
    }, { signal });

    // 7b. Chọn dịch vụ đi kèm: tìm kiếm, lọc, chọn tất cả (đang lọc), bỏ chọn, tick từng dòng
    this.dom.actionSearch?.addEventListener("input", (e) => {
      if (!this.state.action) return;
      this.state.action.query = slugify(e.target.value);
      this.renderActionList();
    }, { signal });
    this.dom.actionFilter?.addEventListener("change", (e) => {
      if (!this.state.action) return;
      this.state.action.statusFilter = e.target.value;
      this.renderActionList();
    }, { signal });
    this.dom.btnActionSelectAll?.addEventListener("click", () => {
      const a = this.state.action;
      if (!a) return;
      this._visibleActionServices().forEach((s) => a.selected.add(s.id));
      this.renderActionList();
    }, { signal });
    this.dom.btnActionClear?.addEventListener("click", () => {
      if (!this.state.action) return;
      this.state.action.selected.clear();
      this.renderActionList();
    }, { signal });
    this.dom.actionList?.addEventListener("change", (e) => {
      const a = this.state.action;
      const input = e.target;
      if (!a || !(input instanceof HTMLInputElement) || input.type !== "checkbox") return;
      if (input.checked) a.selected.add(input.value);
      else a.selected.delete(input.value);
      this.refreshActionFooter();
    }, { signal });
    this.dom.actionConfirmCheck?.addEventListener("change", () => this.refreshActionFooter(), { signal });

    // 8. Xác nhận tắt / bật lại / xóa
    this.dom.btnConfirmAction?.addEventListener("click", async () => {
      if (this.isSaving) return;
      this.isSaving = true;
      try {
        await this.handleConfirmAction();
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
        if (this.dom.modalAction && !this.dom.modalAction.classList.contains("d-none")) {
          this.closeActionModal();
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

    // Tắt / Bật lại danh mục: mở hộp thoại chọn các dịch vụ đi kèm
    this.dom.tableBody.querySelectorAll(".btn-toggle-category").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = btn.dataset.id;
        const cat = store.categories.getById(id);
        this.openActionModal(cat?.status === "active" ? "disable" : "enable", id, btn);
      });
    });

    // Xóa danh mục: mở hộp thoại chọn các dịch vụ xóa kèm
    this.dom.tableBody.querySelectorAll(".btn-delete-category").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = btn.dataset.id;
        this.openActionModal("delete", id, btn);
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

  /**
   * Mở hộp thoại tắt / bật lại / xóa danh mục kèm các dịch vụ được chọn.
   * @param {"disable"|"enable"|"delete"} mode
   */
  openActionModal(mode, id, opener) {
    const cat = store.categories.getById(id);
    if (!cat) return;

    // Chụp danh sách dịch vụ của danh mục tại thời điểm mở. "Bật lại" chỉ liệt kê dịch vụ đang tắt.
    const services = store.services
      .getAll(false)
      .filter((s) => getServiceCategoryIds(s).includes(id) && (mode !== "enable" || s.status !== "active"))
      .map((s) => ({
        id: s.id,
        name: s.name || "Dịch vụ",
        key: slugify(s.name || ""),
        price: s.price,
        status: s.status === "active" ? "active" : "inactive",
        others: getServiceCategoryIds(s)
          .filter((c) => c !== id)
          .map((c) => store.categories.getById(c)?.name)
          .filter(Boolean)
      }))
      .sort((a, b) => a.name.localeCompare(b.name, "vi"));

    this.state.action = { mode, categoryId: id, services, selected: new Set(), query: "", statusFilter: "all" };

    const safeName = escapeHtml(cat.name || "Danh mục");
    const titles = { disable: "Tắt danh mục", enable: "Bật lại danh mục", delete: "Xóa danh mục" };
    const intros = {
      disable: `Tắt danh mục <strong>${safeName}</strong>. Tick những dịch vụ cần tắt cùng danh mục. Dịch vụ không tick giữ nguyên trạng thái và vẫn hiển thị cho khách ở tab "Tất cả".`,
      enable: `Bật lại danh mục <strong>${safeName}</strong>. Tick những dịch vụ đang tắt cần bật lại cùng danh mục.`,
      delete: `Xóa danh mục <strong>${safeName}</strong>. Tick những dịch vụ cần xóa cùng danh mục (đã có lịch hẹn thì chỉ ẩn đi, chưa có thì xóa hẳn). Dịch vụ không tick được giữ lại và gỡ khỏi danh mục này.`
    };
    this.dom.actionTitle.textContent = titles[mode];
    this.dom.actionTitle.style.color = mode === "delete" ? "var(--color-error)" : "";
    this.dom.actionIntro.innerHTML = intros[mode];
    this.dom.actionSearch.value = "";
    this.dom.actionFilter.value = "all";
    this.dom.actionConfirmCheck.checked = false;
    this.dom.btnConfirmAction.className = mode === "delete" ? "btn btn-danger" : "btn btn-primary";

    this.renderActionList();
    this.dom.modalAction.classList.remove("d-none");
    scrollLockManager.acquire("admin-category-action-modal");
    this.actionModalA11y?.open(opener);
  }

  closeActionModal() {
    if (!this.dom.modalAction) return;
    this.actionModalA11y?.close();
    this.dom.modalAction.classList.add("d-none");
    scrollLockManager.release("admin-category-action-modal");
    this.state.action = null;
  }

  /** Dịch vụ đang hiển thị trong hộp thoại theo ô tìm kiếm và bộ lọc trạng thái */
  _visibleActionServices() {
    const a = this.state.action;
    if (!a) return [];
    return a.services.filter(
      (s) => (a.statusFilter === "all" || s.status === a.statusFilter) && (!a.query || s.key.includes(a.query))
    );
  }

  /** Dựng lại bảng dịch vụ (tối đa vài nghìn dòng) rồi cập nhật bộ đếm, dòng tóm tắt và nút xác nhận */
  renderActionList() {
    const a = this.state.action;
    if (!a || !this.dom.actionList) return;
    const rows = this._visibleActionServices();

    if (a.services.length === 0) {
      this.dom.actionList.innerHTML = `<div style="padding: var(--space-4); color: var(--color-gray-500); font-size: var(--font-size-sm);">${
        a.mode === "enable" ? "Không có dịch vụ nào đang tắt trong danh mục này." : "Danh mục này chưa có dịch vụ nào."
      }</div>`;
    } else if (rows.length === 0) {
      this.dom.actionList.innerHTML = `<div style="padding: var(--space-4); color: var(--color-gray-500); font-size: var(--font-size-sm);">Không có dịch vụ nào khớp bộ lọc.</div>`;
    } else {
      this.dom.actionList.innerHTML = rows
        .map((s) => {
          const others = s.others.length ? ` · Còn thuộc: ${escapeHtml(s.others.join(", "))}` : "";
          const badge =
            s.status === "active"
              ? `<span class="badge badge-confirmed">Đang bật</span>`
              : `<span class="badge badge-cancelled">Đang tắt</span>`;
          return `
            <label style="display: flex; align-items: center; gap: 10px; padding: 8px 12px; border-bottom: 1px solid var(--color-gray-100); cursor: pointer;">
              <input type="checkbox" value="${escapeHtml(s.id)}" ${a.selected.has(s.id) ? "checked" : ""}>
              <span style="flex: 1; min-width: 0;">
                <strong style="color: var(--color-charcoal-dark);">${escapeHtml(s.name)}</strong><br>
                <small style="color: var(--color-gray-500);">${escapeHtml(formatCurrency(s.price))}${others}</small>
              </span>
              ${badge}
            </label>`;
        })
        .join("");
    }
    this.refreshActionFooter();
  }

  /** Cập nhật bộ đếm, dòng tóm tắt, ô xác nhận xóa và nhãn/trạng thái của nút xác nhận */
  refreshActionFooter() {
    const a = this.state.action;
    if (!a) return;
    const total = a.services.length;
    const n = a.selected.size;
    const rest = a.services.filter((s) => !a.selected.has(s.id));
    this.dom.actionCounter.textContent = `Đã chọn ${n} / ${total} dịch vụ (đang hiển thị ${this._visibleActionServices().length})`;

    let summary = "";
    let label = "Xác nhận";
    if (a.mode === "disable") {
      summary = `Sẽ tắt danh mục, tắt ${n} dịch vụ, giữ nguyên ${rest.length} dịch vụ.`;
      label = "Tắt danh mục";
    } else if (a.mode === "enable") {
      summary = `Sẽ bật lại danh mục và bật ${n} dịch vụ.`;
      label = "Bật lại danh mục";
    } else {
      summary = `Sẽ xóa danh mục, xóa ${n} dịch vụ, giữ lại ${rest.length} dịch vụ (gỡ khỏi danh mục này).`;
      label = n > 0 ? `Xóa danh mục và ${n} dịch vụ` : "Xóa danh mục";
    }
    this.dom.actionSummary.textContent = summary;
    this.dom.btnConfirmAction.textContent = label;

    const needConfirm = a.mode === "delete" && n > 0;
    this.dom.actionConfirmWrap.classList.toggle("d-none", !needConfirm);
    if (!needConfirm) this.dom.actionConfirmCheck.checked = false;
    this.dom.btnConfirmAction.disabled = needConfirm && !this.dom.actionConfirmCheck.checked;
  }

  async handleConfirmAction() {
    const a = this.state.action;
    if (!a) return;
    const cat = store.categories.getById(a.categoryId);
    const name = cat ? cat.name : "Danh mục";

    this.dom.btnConfirmAction.disabled = true;
    this.dom.btnConfirmAction.textContent = "Đang xử lý...";
    const result = await store.categories.applyAction(a.categoryId, a.mode, [...a.selected]);
    if (result.success && isRemote()) await syncNow(); // làm mới danh mục + dịch vụ từ server

    if (!this.state.action) return; // hộp thoại đã bị đóng trong lúc chờ (đổi trang)
    if (result.success) {
      const messages = {
        disable: `Đã tắt danh mục "${name}" và ${result.changed} dịch vụ.`,
        enable: `Đã bật lại danh mục "${name}" và ${result.changed} dịch vụ.`,
        delete: `Đã xóa danh mục "${name}": xóa ${(result.deletedHard || 0) + (result.deletedSoft || 0)} dịch vụ, giữ lại ${result.kept} dịch vụ.`
      };
      toast.success(messages[a.mode]);
      this.closeActionModal();
    } else {
      toast.error(store.categories.lastError?.message || "Không thể thực hiện thao tác với danh mục.");
      this.refreshActionFooter(); // giữ hộp thoại mở để thử lại
    }

    this.loadData();
    this.renderStats();
    this.render();
  }
}

export const categoriesPageModule = new CategoriesPageModule();
