/**
 * BONG BEAUTY SALON — SPA SERVICES PAGE MODULE (VANILLA JS ES6)
 * Phạm vi: Khu vực Quản trị Admin — Quản lý Dịch vụ
 * Mục đích:
 *   - Triển khai chuẩn vòng đời Page Module (mount / unmount).
 *   - Quản lý hủy sự kiện sạch sẽ bằng AbortController.
 *   - Quản lý khóa cuộn tập trung bằng ScrollLockManager.
 *   - Bảo tồn 100% nghiệp vụ CRUD: Thêm, sửa, sắp xếp, lọc danh mục động, lọc trạng thái,
 *     phân công chuyên viên và xóa an toàn (xóa mềm khi đã có lịch hẹn liên kết).
 *   - Trợ năng Modal A11y (Tab/Shift+Tab trap, Escape, Focus restoration).
 */

import { store } from "../../core/store.js";
import { formatCurrency } from "../../utils/formatters.js";
import { escapeHtml, createModalA11y, guardAsyncMethods } from "../../utils/helpers.js";
import { t, translatePage } from "../../locales/i18n.js";
import { toast } from "../../components/toast.js";
import { scrollLockManager } from "../../utils/scroll-lock.js";
import { servicePath, compressToWebp, uploadMedia, resolveImageUrl } from "../../services/media.service.js";
import { createMediaPicker } from "../../components/media-picker.js";
import { getServiceCategoryIds } from "../../utils/service-categories.js";

const FALLBACK_THUMB = "data:image/svg+xml;utf8,%3Csvg xmlns='http://www.w3.org/2000/svg' width='44' height='44' viewBox='0 0 44 44'%3E%3Crect width='44' height='44' fill='%23F4EBE1'/%3E%3Ctext x='50%25' y='55%25' dominant-baseline='middle' text-anchor='middle' font-family='sans-serif' font-size='18' fill='%23C5A880'%3E✨%3C/text%3E%3C/svg%3E";

export class ServicesPageModule {
  constructor() {
    this.state = {
      services: [],
      categories: [],
      searchKeyword: "",
      categoryFilter: "all",
      statusFilter: "all",
      sortBy: "name_asc",
      targetDeleteId: null,
      targetDeleteReferenced: false
    };

    this.dom = {};
    this.abortController = null;
    this.searchDebounceTimer = null;
    this.container = null;
    this.serviceModalA11y = null;
    this.deleteModalA11y = null;
  }

  getTitle() {
    return t("nav.services") || "Quản lý Dịch vụ — BongBeauty Admin";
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
    this.populateCategorySelects();
    this.render();
  }

  unmount() {
    // 1. Đóng và dọn dẹp các modal nếu đang mở
    if (this.serviceModalA11y) {
      this.serviceModalA11y.close();
      this.serviceModalA11y = null;
    }
    if (this.deleteModalA11y) {
      this.deleteModalA11y.close();
      this.deleteModalA11y = null;
    }

    // 2. Mở khóa cuộn an toàn
    scrollLockManager.releaseByPrefix("admin-service");

    // 3. Dọn sạch timer debounce
    if (this.searchDebounceTimer) {
      clearTimeout(this.searchDebounceTimer);
      this.searchDebounceTimer = null;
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
      <!-- Toolbar: Search, Filters, and Add Button -->
      <div class="admin-toolbar">
        <div class="toolbar-group">
          <div class="search-input-wrap">
            <span class="search-icon" aria-hidden="true">🔍</span>
            <input type="text" id="service-search-input" placeholder="Tìm kiếm dịch vụ theo tên hoặc mô tả..." aria-label="Tìm kiếm dịch vụ theo tên hoặc mô tả">
          </div>

          <select id="service-category-filter" class="filter-select" aria-label="Lọc theo danh mục">
            <option value="all">Tất cả danh mục</option>
          </select>

          <select id="service-status-filter" class="filter-select" aria-label="Lọc theo trạng thái">
            <option value="all">Tất cả trạng thái</option>
            <option value="active">Đang hoạt động</option>
            <option value="inactive">Ngưng hoạt động</option>
          </select>

          <select id="service-sort-select" class="filter-select" aria-label="Sắp xếp danh sách dịch vụ">
            <option value="name_asc">Tên (A &rarr; Z)</option>
            <option value="price_asc">Giá (Thấp &rarr; Cao)</option>
            <option value="price_desc">Giá (Cao &rarr; Thấp)</option>
            <option value="duration_asc">Thời lượng (Ngắn &rarr; Dài)</option>
          </select>

          <button type="button" id="btn-clear-service-filters" class="btn btn-sm btn-outline" data-i18n="common.resetFiltersTitle" data-i18n-attr="title" aria-label="Đặt lại bộ lọc">
            <span>🔄</span> <span data-i18n="common.clearFilters">${t("common.clearFilters")}</span>
          </button>
        </div>

        <div>
          <button type="button" id="btn-add-service" class="btn btn-primary">
            <span aria-hidden="true">➕</span>
            <span>Thêm Dịch vụ</span>
          </button>
        </div>
      </div>

      <!-- Services Data Table Card -->
      <div class="admin-card">
        <div class="admin-table-wrap">
          <table class="admin-table">
            <thead>
              <tr>
                <th style="width: 70px;">Hình ảnh</th>
                <th>Tên & Mô tả Dịch vụ</th>
                <th style="width: 140px;">Danh mục</th>
                <th style="width: 130px;">Giá tiền</th>
                <th style="width: 110px;">Thời lượng</th>
                <th style="width: 140px;">Trạng thái</th>
                <th style="width: 180px; text-align: center;">Thao tác</th>
              </tr>
            </thead>
            <tbody id="services-table-body">
              <!-- Render động -->
            </tbody>
          </table>
        </div>
        
        <div style="padding: var(--space-4) var(--space-6); background: #FFFFFF; border-top: 1px solid var(--color-gray-200); display: flex; justify-content: space-between; align-items: center; font-size: var(--font-size-xs); color: var(--color-gray-500);">
          <div id="services-count-text">Hiển thị 0 dịch vụ</div>
          <div>Hệ thống Quản lý Salon BongBeauty &copy; 2026</div>
        </div>
      </div>

      <!-- Modal Tạo / Sửa Dịch vụ -->
      <div class="modal-overlay d-none" id="modal-service" role="dialog" aria-modal="true" aria-labelledby="modal-service-title">
        <div class="modal-container" style="max-width: 580px;">
          <div class="modal-header">
            <h3 class="modal-title" id="modal-service-title">Thêm Dịch vụ Mới</h3>
            <button type="button" class="modal-close-btn" id="btn-close-service-modal" aria-label="Đóng">&times;</button>
          </div>

          <form id="service-form" novalidate>
            <input type="hidden" id="service-id-input" value="">

            <div class="modal-body">
              <div class="form-group">
                <label class="form-label required" for="service-name-input">Tên Dịch vụ</label>
                <input type="text" id="service-name-input" class="form-control" placeholder="Nhập tên dịch vụ (ví dụ: Massage Cổ Vai Gáy)" required>
                <div class="form-error-msg d-none" id="error-service-name">Tên dịch vụ bắt buộc và phải có ít nhất 3 ký tự.</div>
              </div>

              <div style="display: grid; grid-template-columns: 1fr 1fr; gap: var(--space-4);">
                <div class="form-group">
                  <label class="form-label" id="service-category-label">Danh mục (chọn nhiều, có thể bỏ trống)</label>
                  <div id="service-category-list" role="group" aria-labelledby="service-category-label" style="max-height: 140px; overflow-y: auto; border: 1px solid var(--color-gray-200); border-radius: 6px; padding: var(--space-2);">
                    <!-- Nạp động danh mục -->
                  </div>
                  <div class="form-error-msg d-none" id="error-service-category">Danh mục không hợp lệ.</div>
                </div>

                <div class="form-group">
                  <label class="form-label required" for="service-status-input">Trạng thái Hoạt động</label>
                  <select id="service-status-input" class="form-control" required>
                    <option value="active">Đang hoạt động (Hiển thị đặt lịch)</option>
                    <option value="inactive">Ngưng hoạt động (Tạm ẩn)</option>
                  </select>
                </div>
              </div>

              <div style="display: grid; grid-template-columns: 1fr 1fr; gap: var(--space-4);">
                <div class="form-group">
                  <label class="form-label required" for="service-price-input">Giá Tiền (VND)</label>
                  <input type="number" id="service-price-input" class="form-control" placeholder="250000" min="1000" step="1000" required>
                  <div class="form-error-msg d-none" id="error-service-price">Giá tiền phải là số dương lớn hơn 0.</div>
                </div>

                <div class="form-group">
                  <label class="form-label required" for="service-duration-input">Thời Lượng (Phút)</label>
                  <input type="number" id="service-duration-input" class="form-control" placeholder="60" min="5" max="360" step="5" required>
                  <div class="form-error-msg d-none" id="error-service-duration">Thời lượng phải từ 5 đến 360 phút.</div>
                </div>
              </div>

              <div class="form-group">
                <label class="form-label" for="service-desc-input">Mô Tả Chi Tiết</label>
                <textarea id="service-desc-input" class="form-control" rows="3" placeholder="Mô tả các bước thực hiện, công dụng hoặc ghi chú dịch vụ..."></textarea>
              </div>

              <div class="form-group">
                <label class="form-label" for="service-image-file">Ảnh Dịch Vụ (Tùy chọn)</label>
                <div id="service-image-picker"></div>
                <div style="font-size: 11px; color: var(--color-gray-500); margin-top: 4px;">Ảnh được thu nhỏ và lưu lên kho ảnh của salon. Có thể để trống.</div>
                <details style="margin-top: var(--space-2);">
                  <summary style="font-size: 11px; color: var(--color-gray-500); cursor: pointer;">Hoặc nhập đường dẫn ảnh có sẵn</summary>
                  <input type="text" id="service-image-input" class="form-control" placeholder="assets/images/services/goi-dau.jpg" style="margin-top: var(--space-2);">
                </details>
              </div>

              <div class="form-group">
                <label class="form-label">Phân công Chuyên viên phụ trách (Tùy chọn)</label>
                <div id="service-staff-checklist" style="display: grid; grid-template-columns: 1fr 1fr; gap: var(--space-2); max-height: 140px; overflow-y: auto; padding: var(--space-2); background: var(--color-gray-50); border: 1px solid var(--color-gray-200); border-radius: var(--radius-md);">
                  <!-- Nạp động checkbox nhân viên -->
                </div>
                <div style="font-size: var(--font-size-xs); color: var(--color-gray-500); margin-top: 4px;">
                  Chọn các chuyên viên có kỹ năng làm dịch vụ này để hiển thị khung giờ khả dụng cho khách đặt lịch.
                </div>
              </div>
            </div>

            <div class="modal-footer">
              <button type="button" class="btn btn-outline" id="btn-cancel-service-modal">Hủy bỏ</button>
              <button type="submit" class="btn btn-primary" id="btn-submit-service">Lưu Dịch vụ</button>
            </div>
          </form>
        </div>
      </div>

      <!-- Modal Xác nhận Xóa / Xóa mềm -->
      <div class="modal-overlay d-none" id="modal-delete" role="dialog" aria-modal="true" aria-labelledby="modal-delete-title">
        <div class="modal-container" style="max-width: 480px;">
          <div class="modal-header">
            <h3 class="modal-title" id="modal-delete-title" style="color: var(--color-error);">Xác nhận Xóa Dịch vụ</h3>
            <button type="button" class="modal-close-btn" id="btn-close-delete-modal" aria-label="Đóng">&times;</button>
          </div>
          <div class="modal-body">
            <p id="delete-modal-msg" style="line-height: var(--line-height-relaxed); color: var(--color-charcoal);">
              Bạn có chắc chắn muốn xóa dịch vụ này không?
            </p>
            <div id="delete-modal-warning" class="d-none" style="margin-top: var(--space-3); padding: var(--space-3); background-color: #FFFBEB; border-left: 4px solid var(--color-warning); font-size: var(--font-size-xs); color: #92400E;">
              ⚠️ <strong>Bảo toàn dữ liệu:</strong> Dịch vụ này đã có lịch hẹn liên kết trong hệ thống. Để bảo toàn lịch sử đặt lịch của khách hàng, dịch vụ sẽ được chuyển sang trạng thái <em>Ngưng hoạt động (Xóa mềm)</em> thay vì xóa vĩnh viễn khỏi cơ sở dữ liệu.
            </div>
          </div>
          <div class="modal-footer">
            <button type="button" class="btn btn-outline" id="btn-cancel-delete-modal">Hủy bỏ</button>
            <button type="button" class="btn btn-danger" id="btn-confirm-delete">Xác nhận</button>
          </div>
        </div>
      </div>
    `;
  }

  _cacheDom() {
    this.dom = {
      tableBody: this.container.querySelector("#services-table-body"),
      countText: this.container.querySelector("#services-count-text"),
      searchInput: this.container.querySelector("#service-search-input"),
      categoryFilter: this.container.querySelector("#service-category-filter"),
      statusFilter: this.container.querySelector("#service-status-filter"),
      sortSelect: this.container.querySelector("#service-sort-select"),
      btnClearFilters: this.container.querySelector("#btn-clear-service-filters"),
      btnAddService: this.container.querySelector("#btn-add-service"),

      // Service Modal
      modalService: this.container.querySelector("#modal-service"),
      modalServiceTitle: this.container.querySelector("#modal-service-title"),
      serviceForm: this.container.querySelector("#service-form"),
      serviceIdInput: this.container.querySelector("#service-id-input"),
      serviceNameInput: this.container.querySelector("#service-name-input"),
      serviceCategoryList: this.container.querySelector("#service-category-list"),
      serviceStatusInput: this.container.querySelector("#service-status-input"),
      servicePriceInput: this.container.querySelector("#service-price-input"),
      serviceDurationInput: this.container.querySelector("#service-duration-input"),
      serviceDescInput: this.container.querySelector("#service-desc-input"),
      serviceImageInput: this.container.querySelector("#service-image-input"),
      serviceImagePickerHost: this.container.querySelector("#service-image-picker"),
      serviceStaffChecklist: this.container.querySelector("#service-staff-checklist"),
      btnCloseServiceModal: this.container.querySelector("#btn-close-service-modal"),
      btnCancelServiceModal: this.container.querySelector("#btn-cancel-service-modal"),
      btnSubmitService: this.container.querySelector("#btn-submit-service"),

      // Validation Errors
      errorName: this.container.querySelector("#error-service-name"),
      errorCategory: this.container.querySelector("#error-service-category"),
      errorPrice: this.container.querySelector("#error-service-price"),
      errorDuration: this.container.querySelector("#error-service-duration"),

      // Delete Modal
      modalDelete: this.container.querySelector("#modal-delete"),
      deleteModalMsg: this.container.querySelector("#delete-modal-msg"),
      deleteModalWarning: this.container.querySelector("#delete-modal-warning"),
      btnCloseDeleteModal: this.container.querySelector("#btn-close-delete-modal"),
      btnCancelDeleteModal: this.container.querySelector("#btn-cancel-delete-modal"),
      btnConfirmDelete: this.container.querySelector("#btn-confirm-delete")
    };

    // Khung chọn ảnh dịch vụ: chọn xong là nén và tải lên ngay, đường dẫn ghi vào ô ảnh (lưu theo form khi bấm Lưu)
    this.imagePicker = createMediaPicker({
      inputId: "service-image-file",
      previewId: "service-image-preview",
      onSelect: (file) => this._handleServiceImageFile(file),
      onRemove: () => {
        this.dom.serviceImageInput.value = "";
      },
      onError: (message) => {
        if (message) toast.error(message);
      }
    });
    this.dom.serviceImagePickerHost?.appendChild(this.imagePicker.root);
  }

  _setupA11y() {
    this.serviceModalA11y = createModalA11y(this.dom.modalService, () => this.closeServiceModal());
    this.deleteModalA11y = createModalA11y(this.dom.modalDelete, () => this.closeDeleteModal());
  }

  /** Nén ảnh dịch vụ đã chọn, tải lên kho ảnh rồi ghi đường dẫn vào ô ảnh. Lỗi thì trả xem trước về ảnh đã lưu. */
  async _handleServiceImageFile(file) {
    const path = servicePath();
    const savedUrl = () => resolveImageUrl(this.dom.serviceImageInput.value.trim());
    this.imagePicker.setBusy(true);
    try {
      const blob = await compressToWebp(file);
      const res = await uploadMedia(path, blob);
      if (!res.success) {
        toast.error(res.message);
        this.imagePicker.setPreview(savedUrl());
        return;
      }
      this.dom.serviceImageInput.value = path;
      this.imagePicker.setPreview(resolveImageUrl(path));
      toast.success("Đã tải ảnh dịch vụ lên.");
    } catch (err) {
      toast.error("Không xử lý được ảnh này. Thử ảnh khác.");
      this.imagePicker.setPreview(savedUrl());
    } finally {
      this.imagePicker.setBusy(false);
    }
  }

  _bindEvents(signal) {
    // 1. Tìm kiếm có debounce (250ms)
    this.dom.searchInput?.addEventListener("input", (e) => {
      clearTimeout(this.searchDebounceTimer);
      this.searchDebounceTimer = setTimeout(() => {
        this.state.searchKeyword = e.target.value.trim().toLowerCase();
        this.render();
      }, 250);
    }, { signal });

    // 2. Lọc theo danh mục
    this.dom.categoryFilter?.addEventListener("change", (e) => {
      this.state.categoryFilter = e.target.value;
      this.render();
    }, { signal });

    // 3. Lọc theo trạng thái
    this.dom.statusFilter?.addEventListener("change", (e) => {
      this.state.statusFilter = e.target.value;
      this.render();
    }, { signal });

    // 4. Sắp xếp
    this.dom.sortSelect?.addEventListener("change", (e) => {
      this.state.sortBy = e.target.value;
      this.render();
    }, { signal });

    // 4b. Xóa bộ lọc dịch vụ
    this.dom.btnClearFilters?.addEventListener("click", () => {
      this.state.searchKeyword = "";
      this.state.categoryFilter = "all";
      this.state.statusFilter = "all";
      this.state.sortBy = "name_asc";
      if (this.dom.searchInput) this.dom.searchInput.value = "";
      if (this.dom.categoryFilter) this.dom.categoryFilter.value = "all";
      if (this.dom.statusFilter) this.dom.statusFilter.value = "all";
      if (this.dom.sortSelect) this.dom.sortSelect.value = "name_asc";
      this.render();
    }, { signal });

    // 5. Nút Thêm Dịch vụ
    this.dom.btnAddService?.addEventListener("click", (e) => {
      this.openCreateModal(e.currentTarget);
    }, { signal });

    // 6. Đóng Modal Dịch vụ
    this.dom.btnCloseServiceModal?.addEventListener("click", () => this.closeServiceModal(), { signal });
    this.dom.btnCancelServiceModal?.addEventListener("click", () => this.closeServiceModal(), { signal });
    this.dom.modalService?.addEventListener("click", (e) => {
      if (e.target === this.dom.modalService) this.closeServiceModal();
    }, { signal });

    // 7. Submit Form Dịch vụ
    this.dom.serviceForm?.addEventListener("submit", (e) => {
      e.preventDefault();
      this.handleSubmitService();
    }, { signal });

    // 8. Đóng Modal Xóa
    this.dom.btnCloseDeleteModal?.addEventListener("click", () => this.closeDeleteModal(), { signal });
    this.dom.btnCancelDeleteModal?.addEventListener("click", () => this.closeDeleteModal(), { signal });
    this.dom.modalDelete?.addEventListener("click", (e) => {
      if (e.target === this.dom.modalDelete) this.closeDeleteModal();
    }, { signal });

    // 9. Xác nhận Xóa
    this.dom.btnConfirmDelete?.addEventListener("click", () => {
      this.handleConfirmDelete();
    }, { signal });

    // 10. Phím Escape đóng modal
    window.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        if (this.dom.modalService && !this.dom.modalService.classList.contains("d-none")) {
          this.closeServiceModal();
        }
        if (this.dom.modalDelete && !this.dom.modalDelete.classList.contains("d-none")) {
          this.closeDeleteModal();
        }
      }
    }, { signal });

    // 11. Lắng nghe cập nhật kho lưu trữ
    window.addEventListener("salonStorageUpdated", (e) => {
      if (
        e.detail?.key === store.services.storageKey ||
        e.detail?.key === store.categories.storageKey ||
        e.detail?.key === store.staff.storageKey ||
        e.detail?.key === "ALL"
      ) {
        this.loadData();
        this.populateCategorySelects();
        this.render();
      }
    }, { signal });

    // 12. Đồng bộ đa tab
    window.addEventListener("storage", (e) => {
      if (!e.key || e.key.startsWith("salon_") || e.key === "ALL") {
        this.loadData();
        this.populateCategorySelects();
        this.render();
      }
    }, { signal });

    // 13. Đổi ngôn ngữ
    window.addEventListener("languageChanged", () => {
      translatePage(this.container);
      this.render();
    }, { signal });
  }

  loadData() {
    this.state.services = store.services.getAll(false) || [];
    this.state.categories = store.categories.getAllSorted(false) || [];
  }

  populateCategorySelects(selectedIds = null) {
    // Giữ nguyên các ô đã tick khi danh sách được nạp lại (ví dụ dữ liệu đồng bộ lúc modal đang mở)
    const keepChecked = new Set(
      selectedIds || Array.from(this.dom.serviceCategoryList?.querySelectorAll("input:checked") || [], (el) => el.value)
    );

    // 1. Nạp danh mục vào bộ lọc danh mục
    if (this.dom.categoryFilter) {
      const currentFilter = this.state.categoryFilter;
      this.dom.categoryFilter.innerHTML = '<option value="all">Tất cả danh mục</option>';
      this.state.categories.forEach((cat) => {
        const opt = document.createElement("option");
        opt.value = cat.id;
        opt.textContent = `${cat.name} (${cat.status === "active" ? "Bật" : "Tắt"})`;
        if (cat.id === currentFilter) opt.selected = true;
        this.dom.categoryFilter.appendChild(opt);
      });
    }

    // 2. Nạp danh mục vào form modal tạo/sửa dịch vụ: danh mục đang bật; danh mục đang tắt chỉ hiện khi đã được tick
    if (this.dom.serviceCategoryList) {
      const list = this.dom.serviceCategoryList;
      list.innerHTML = "";
      const visible = this.state.categories.filter((c) => c.status === "active" || keepChecked.has(c.id));

      if (visible.length === 0) {
        list.innerHTML = `<span class="text-muted" style="font-size: var(--font-size-xs);">Tiệm chưa có danh mục hoạt động nào (có thể để trống).</span>`;
      } else {
        visible.forEach((cat) => {
          const label = document.createElement("label");
          label.style.cssText = "display: flex; align-items: center; gap: 8px; padding: 4px; cursor: pointer;";
          const input = document.createElement("input");
          input.type = "checkbox";
          input.value = cat.id;
          input.checked = keepChecked.has(cat.id);
          const text = document.createElement("span");
          text.textContent = cat.status === "active" ? cat.name : `${cat.name} (đang tắt)`;
          label.append(input, text);
          list.appendChild(label);
        });
      }
    }
  }

  renderStaffChecklist(selectedStaffIds = []) {
    if (!this.dom.serviceStaffChecklist) return;
    this.dom.serviceStaffChecklist.innerHTML = "";

    const activeStaff = store.staff.getActive();
    if (activeStaff.length === 0) {
      this.dom.serviceStaffChecklist.innerHTML = `
        <span class="text-muted" style="grid-column: 1 / -1; font-size: var(--font-size-xs); padding: 4px;">
          Tiệm chưa có nhân viên nào đang hoạt động.
        </span>
      `;
      return;
    }

    activeStaff.forEach((stf) => {
      const isChecked = selectedStaffIds.includes(stf.id);
      const safeName = escapeHtml(stf.fullName || stf.name || "KTV");
      const safePos = escapeHtml(stf.position || "Kỹ thuật viên");

      const label = document.createElement("label");
      label.style.display = "flex";
      label.style.alignItems = "center";
      label.style.gap = "var(--space-2)";
      label.style.fontSize = "var(--font-size-xs)";
      label.style.cursor = "pointer";
      label.style.padding = "4px 8px";
      label.style.background = "#fff";
      label.style.border = "1px solid var(--color-gray-200)";
      label.style.borderRadius = "var(--radius-sm)";

      label.innerHTML = `
        <input type="checkbox" value="${escapeHtml(stf.id)}" ${isChecked ? "checked" : ""}>
        <span><strong>${safeName}</strong> <span class="text-muted">(${safePos})</span></span>
      `;

      this.dom.serviceStaffChecklist.appendChild(label);
    });
  }

  getFilteredServices() {
    let list = [...this.state.services];

    // Lọc theo từ khóa tìm kiếm (tên hoặc mô tả)
    if (this.state.searchKeyword) {
      const kw = this.state.searchKeyword;
      list = list.filter((s) => {
        const nameMatch = (s.name || "").toLowerCase().includes(kw);
        const descMatch = s.description ? s.description.toLowerCase().includes(kw) : false;
        return nameMatch || descMatch;
      });
    }

    // Lọc theo danh mục động
    if (this.state.categoryFilter !== "all") {
      const filterId = this.state.categoryFilter;
      const matchedCat = this.state.categories.find((c) => c.id === filterId || c.slug === filterId);
      list = list.filter((s) => {
        if (getServiceCategoryIds(s).includes(filterId)) return true;
        if (matchedCat && (s.category === matchedCat.slug || s.category === matchedCat.id)) return true;
        return false;
      });
    }

    // Lọc theo trạng thái
    if (this.state.statusFilter !== "all") {
      list = list.filter((s) => s.status === this.state.statusFilter);
    }

    // Sắp xếp
    list.sort((a, b) => {
      switch (this.state.sortBy) {
        case "name_asc":
          return (a.name || "").localeCompare(b.name || "", "vi");
        case "price_asc":
          return (Number(a.price) || 0) - (Number(b.price) || 0);
        case "price_desc":
          return (Number(b.price) || 0) - (Number(a.price) || 0);
        case "duration_asc":
          return (Number(a.duration) || 0) - (Number(b.duration) || 0);
        default:
          return 0;
      }
    });

    return list;
  }

  /** Huy hiệu cho từng danh mục của dịch vụ; "Chưa phân loại" nếu dịch vụ không thuộc danh mục nào */
  getCategoryLabels(srv) {
    const labels = getServiceCategoryIds(srv)
      .map((id) => this.state.categories.find((c) => c.id === id))
      .filter(Boolean)
      .map((cat) => ({ label: cat.name, badgeClass: cat.status === "active" ? "badge-pending" : "badge-cancelled" }));
    return labels.length > 0 ? labels : [{ label: "Chưa phân loại", badgeClass: "badge-pending" }];
  }

  render() {
    if (!this.dom.tableBody) return;
    const filtered = this.getFilteredServices();

    if (this.dom.countText) {
      this.dom.countText.textContent = `Hiển thị ${filtered.length} / ${this.state.services.length} dịch vụ`;
    }

    const hasActiveFilters = Boolean(
      this.state.searchKeyword ||
      this.state.categoryFilter !== "all" ||
      this.state.statusFilter !== "all" ||
      this.state.sortBy !== "name_asc"
    );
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
      this.dom.tableBody.innerHTML = `
        <tr>
          <td colspan="7">
            <div class="empty-state">
              <div class="empty-state-icon">🔍</div>
              <h3 style="font-size: var(--font-size-base); color: var(--color-charcoal-dark); margin-bottom: var(--space-2);" data-i18n="services.noMatchTitle">${t("services.noMatchTitle")}</h3>
              <p style="font-size: var(--font-size-sm); color: var(--color-gray-500); margin-bottom: var(--space-3);" data-i18n="services.noMatchSub">${t("services.noMatchSub")}</p>
              <button type="button" class="btn btn-sm btn-outline btn-reset-service-filters-empty" style="margin: 0 auto;">
                <span>🔄</span> <span data-i18n="common.clearFiltersNow">${t("common.clearFiltersNow")}</span>
              </button>
            </div>
          </td>
        </tr>
      `;
      this.dom.tableBody.querySelector(".btn-reset-service-filters-empty")?.addEventListener("click", () => {
        this.dom.btnClearFilters?.click();
      });
      return;
    }

    this.dom.tableBody.innerHTML = filtered
      .map((srv) => {
        const catBadges = this.getCategoryLabels(srv)
          .map((c) => `<span class="badge ${c.badgeClass}">${escapeHtml(c.label)}</span>`)
          .join(" ");
        const isActive = srv.status === "active";
        const statusBadge = isActive
          ? `<span class="badge badge-confirmed">Đang hoạt động</span>`
          : `<span class="badge badge-cancelled">Ngưng hoạt động</span>`;

        const safeId = escapeHtml(srv.id);
        const safeName = escapeHtml(srv.name || "Dịch vụ");
        const safeDesc = escapeHtml(srv.description || "Chưa có mô tả chi tiết");
        const safeImage = srv.image ? escapeHtml(srv.image) : FALLBACK_THUMB;

        return `
          <tr data-service-id="${safeId}">
            <td>
              <img src="${safeImage}" alt="${safeName}" class="service-thumb">
            </td>
            <td>
              <div class="service-meta-title">${safeName}</div>
              <div class="service-meta-desc">${safeDesc}</div>
            </td>
            <td>
              ${catBadges}
            </td>
            <td>
              <strong style="color: var(--color-charcoal-dark);">${formatCurrency(srv.price)}</strong>
            </td>
            <td>
              <span>⏱ ${Number(srv.duration) || 0} phút</span>
            </td>
            <td>
              ${statusBadge}
            </td>
            <td>
              <div class="action-buttons justify-center">
                <button type="button" class="btn btn-sm btn-outline btn-edit-srv" data-id="${safeId}" title="Chỉnh sửa dịch vụ">
                  ✏️ Sửa
                </button>
                <button type="button" class="btn btn-sm btn-outline btn-toggle-srv" data-id="${safeId}" title="${isActive ? 'Tạm ngưng kích hoạt' : 'Kích hoạt lại'}">
                  ${isActive ? "⏸ Tắt" : "▶ Bật"}
                </button>
                <button type="button" class="btn btn-sm btn-danger btn-delete-srv" data-id="${safeId}" title="Xóa dịch vụ">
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

    this.dom.tableBody.querySelectorAll("img.service-thumb").forEach((img) => {
      img.addEventListener("error", () => {
        img.src = FALLBACK_THUMB;
      }, { once: true });
    });

    // Sửa dịch vụ
    this.dom.tableBody.querySelectorAll(".btn-edit-srv").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = btn.dataset.id;
        this.openEditModal(id, btn);
      });
    });

    // Đổi trạng thái Bật/Tắt
    this.dom.tableBody.querySelectorAll(".btn-toggle-srv").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const id = btn.dataset.id;
        const updated = await store.services.toggleStatus(id);
        if (updated) {
          const statusText = updated.status === "active" ? "Đã kích hoạt hoạt động" : "Đã chuyển sang ngưng hoạt động";
          toast.success(`${updated.name}: ${statusText}`);
          this.loadData();
          this.render();
        } else {
          toast.error(store.services.lastError?.message || "Không thể thay đổi trạng thái dịch vụ (kiểm tra danh mục cha còn hoạt động).");
        }
      });
    });

    // Xóa dịch vụ
    this.dom.tableBody.querySelectorAll(".btn-delete-srv").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = btn.dataset.id;
        this.openDeleteModal(id, btn);
      });
    });
  }

  openCreateModal(opener) {
    this.populateCategorySelects();
    this.renderStaffChecklist([]);
    this.resetServiceForm();
    this.dom.modalServiceTitle.textContent = "Thêm Dịch vụ Mới";
    this.dom.serviceIdInput.value = "";
    this.dom.serviceStatusInput.value = "active";
    this.dom.modalService.classList.remove("d-none");
    scrollLockManager.acquire("admin-service-modal");
    this.serviceModalA11y?.open(opener || this.dom.btnAddService);
  }

  openEditModal(id, opener) {
    const srv = store.services.getById(id);
    if (!srv) {
      toast.error("Không tìm thấy dịch vụ cần chỉnh sửa.");
      return;
    }

    this.populateCategorySelects();
    const activeStaff = store.staff.getActive();
    const assignedStaffIds = activeStaff
      .filter((s) => Array.isArray(s.assignedServiceIds) && s.assignedServiceIds.includes(id))
      .map((s) => s.id);
    this.renderStaffChecklist(assignedStaffIds);

    this.resetServiceForm();
    this.dom.modalServiceTitle.textContent = "Chỉnh sửa Dịch vụ";
    this.dom.serviceIdInput.value = srv.id;
    this.dom.serviceNameInput.value = srv.name || "";
    // Dựng lại danh sách sau khi reset form để tick đúng các danh mục của dịch vụ
    this.populateCategorySelects(getServiceCategoryIds(srv));
    this.dom.serviceStatusInput.value = srv.status || "active";
    this.dom.servicePriceInput.value = srv.price || "";
    this.dom.serviceDurationInput.value = srv.duration || "";
    this.dom.serviceDescInput.value = srv.description || "";
    this.dom.serviceImageInput.value = srv.image || "";
    this.imagePicker?.setPreview(resolveImageUrl(srv.image));

    this.dom.modalService.classList.remove("d-none");
    scrollLockManager.acquire("admin-service-modal");
    this.serviceModalA11y?.open(opener);
  }

  closeServiceModal() {
    this.serviceModalA11y?.close();
    this.dom.modalService.classList.add("d-none");
    scrollLockManager.release("admin-service-modal");
    this.resetServiceForm();
  }

  resetServiceForm() {
    this.dom.serviceForm?.reset();
    this.imagePicker?.clear();
    if (this.dom.serviceIdInput) this.dom.serviceIdInput.value = "";
    this.dom.errorName?.classList.add("d-none");
    this.dom.errorCategory?.classList.add("d-none");
    this.dom.errorPrice?.classList.add("d-none");
    this.dom.errorDuration?.classList.add("d-none");
    this.dom.serviceNameInput?.classList.remove("is-invalid");
    this.dom.serviceCategoryList?.classList.remove("is-invalid");
    this.dom.servicePriceInput?.classList.remove("is-invalid");
    this.dom.serviceDurationInput?.classList.remove("is-invalid");
  }

  async handleSubmitService() {
    const id = this.dom.serviceIdInput.value.trim();
    const name = this.dom.serviceNameInput.value.trim();
    const categoryIds = Array.from(this.dom.serviceCategoryList?.querySelectorAll("input:checked") || [], (el) => el.value);
    const status = this.dom.serviceStatusInput.value;
    const price = parseInt(this.dom.servicePriceInput.value, 10);
    const duration = parseInt(this.dom.serviceDurationInput.value, 10);
    const description = this.dom.serviceDescInput.value.trim();
    const image = this.dom.serviceImageInput.value.trim();

    // Validation
    let isValid = true;

    if (!name || name.length < 3) {
      this.dom.errorName.classList.remove("d-none");
      this.dom.serviceNameInput.classList.add("is-invalid");
      isValid = false;
    } else {
      this.dom.errorName.classList.add("d-none");
      this.dom.serviceNameInput.classList.remove("is-invalid");
    }

    // Danh mục là nhãn: được để trống; nếu có thì mỗi danh mục phải còn tồn tại
    const catValidation = store.services.validateCategories(categoryIds);
    if (!catValidation.isValid) {
      if (this.dom.errorCategory) {
        this.dom.errorCategory.textContent = catValidation.message || "Danh mục được chọn không hợp lệ.";
        this.dom.errorCategory.classList.remove("d-none");
      }
      this.dom.serviceCategoryList?.classList.add("is-invalid");
      isValid = false;
    } else {
      this.dom.errorCategory?.classList.add("d-none");
      this.dom.serviceCategoryList?.classList.remove("is-invalid");
    }

    if (isNaN(price) || price <= 0) {
      this.dom.errorPrice.classList.remove("d-none");
      this.dom.servicePriceInput.classList.add("is-invalid");
      isValid = false;
    } else {
      this.dom.errorPrice.classList.add("d-none");
      this.dom.servicePriceInput.classList.remove("is-invalid");
    }

    if (isNaN(duration) || duration < 5 || duration > 360) {
      this.dom.errorDuration.classList.remove("d-none");
      this.dom.serviceDurationInput.classList.add("is-invalid");
      isValid = false;
    } else {
      this.dom.errorDuration.classList.add("d-none");
      this.dom.serviceDurationInput.classList.remove("is-invalid");
    }

    if (!isValid) return;

    // Slug cũ (dự phòng): lấy theo danh mục đầu tiên, rỗng nếu dịch vụ không thuộc danh mục nào
    const categorySlug = store.categories.getById(categoryIds[0])?.slug || "";

    let targetServiceId = id;

    if (id) {
      // Cập nhật dịch vụ hiện có
      const updated = await store.services.update(id, {
        name,
        categoryIds,
        category: categorySlug,
        salonId: "salon_default",
        status,
        price,
        duration,
        description,
        image
      });

      if (updated) {
        toast.success(`Đã cập nhật dịch vụ "${updated.name}" thành công.`);
      } else {
        toast.error(store.services.lastError?.message || "Không thể cập nhật dịch vụ.");
        return; // giữ modal mở để thử lại
      }
    } else {
      // Tạo mới dịch vụ
      const newId = `srv_${Date.now()}`;
      targetServiceId = newId;
      const created = await store.services.create({
        id: newId,
        name,
        categoryIds,
        category: categorySlug,
        salonId: "salon_default",
        status,
        price,
        duration,
        description,
        image
      });

      if (created) {
        toast.success(`Đã thêm dịch vụ "${created.name}" thành công.`);
      } else {
        toast.error(store.services.lastError?.message || "Không thể thêm dịch vụ.");
        return; // không gán thợ cho dịch vụ chưa tạo được
      }
    }

    // Đồng bộ phân công chuyên viên phụ trách an toàn (Tùy chọn)
    if (targetServiceId && this.dom.serviceStaffChecklist) {
      const selectedStaffIds = Array.from(
        this.dom.serviceStaffChecklist.querySelectorAll('input[type="checkbox"]:checked')
      ).map((cb) => cb.value);

      const allActiveStaff = store.staff.getActive();
      const blockedStaffNames = [];

      for (const stf of allActiveStaff) {
        const hasSrv = Array.isArray(stf.assignedServiceIds) && stf.assignedServiceIds.includes(targetServiceId);
        const shouldHave = selectedStaffIds.includes(stf.id);

        if (shouldHave && !hasSrv) {
          const currentList = Array.isArray(stf.assignedServiceIds) ? stf.assignedServiceIds : [];
          const assigned = await store.staff.update(stf.id, {
            assignedServiceIds: Array.from(new Set([...currentList, targetServiceId]))
          });
          if (!assigned) blockedStaffNames.push(`${stf.fullName || stf.name || stf.id} (lỗi lưu)`);
        } else if (!shouldHave && hasSrv) {
          // Kiểm tra xem thợ có lịch hẹn tương lai chứa dịch vụ này không
          const upcoming = store.staff.getUpcomingAppointments(stf.id);
          const hasUpcomingForService = upcoming.some(
            (apt) => Array.isArray(apt.serviceIds) && apt.serviceIds.includes(targetServiceId)
          );
          if (hasUpcomingForService) {
            blockedStaffNames.push(stf.fullName || stf.name || stf.id);
            continue;
          }
          const filteredList = (stf.assignedServiceIds || []).filter((sId) => sId !== targetServiceId);
          const unassigned = await store.staff.update(stf.id, { assignedServiceIds: filteredList });
          if (!unassigned) blockedStaffNames.push(`${stf.fullName || stf.name || stf.id} (lỗi lưu)`);
        }
      }

      if (blockedStaffNames.length > 0) {
        toast.warning(
          `Cảnh báo: Không thể gỡ chuyên viên (${blockedStaffNames.join(", ")}) do đang có lịch hẹn tương lai đặt dịch vụ này. Vui lòng điều chuyển lịch hẹn trước!`
        );
      }
    }

    this.closeServiceModal();
    this.loadData();
    this.render();
  }

  openDeleteModal(id, opener) {
    const srv = store.services.getById(id);
    if (!srv) return;

    this.state.targetDeleteId = id;
    const isReferenced = store.services.isReferenced(id);
    this.state.targetDeleteReferenced = isReferenced;
    const safeName = escapeHtml(srv.name || "Dịch vụ");

    if (isReferenced) {
      this.dom.deleteModalMsg.innerHTML = `
        Dịch vụ <strong>${safeName}</strong> đã có lịch hẹn liên kết trong hệ thống.
      `;
      this.dom.deleteModalWarning.classList.remove("d-none");
      this.dom.btnConfirmDelete.textContent = "Xác nhận Ngưng hoạt động (Xóa mềm)";
    } else {
      this.dom.deleteModalMsg.innerHTML = `
        Bạn có chắc chắn muốn xóa vĩnh viễn dịch vụ <strong>${safeName}</strong>? Thao tác này không thể hoàn tác.
      `;
      this.dom.deleteModalWarning.classList.add("d-none");
      this.dom.btnConfirmDelete.textContent = "Xóa vĩnh viễn";
    }

    this.dom.modalDelete.classList.remove("d-none");
    scrollLockManager.acquire("admin-service-delete-modal");
    this.deleteModalA11y?.open(opener);
  }

  closeDeleteModal() {
    this.deleteModalA11y?.close();
    this.dom.modalDelete.classList.add("d-none");
    scrollLockManager.release("admin-service-delete-modal");
    this.state.targetDeleteId = null;
    this.state.targetDeleteReferenced = false;
  }

  async handleConfirmDelete() {
    if (!this.state.targetDeleteId) return;

    const srv = store.services.getById(this.state.targetDeleteId);
    const serviceName = srv ? srv.name : "Dịch vụ";
    const result = await store.services.deleteService(this.state.targetDeleteId);

    if (result.success) {
      if (result.softDeleted) {
        toast.info(`Dịch vụ "${serviceName}" đã được chuyển sang trạng thái ngưng hoạt động (xóa mềm) để bảo toàn lịch sử.`);
      } else {
        // Dọn dẹp liên kết kỹ năng khỏi nhân viên khi xóa cứng
        const allStaff = store.staff.getAll(true);
        const deletedServiceId = this.state.targetDeleteId;
        for (const stf of allStaff) {
          if (Array.isArray(stf.assignedServiceIds) && stf.assignedServiceIds.includes(deletedServiceId)) {
            const filtered = stf.assignedServiceIds.filter((id) => id !== deletedServiceId);
            await store.staff.update(stf.id, { assignedServiceIds: filtered });
          }
        }
        toast.success(`Đã xóa vĩnh viễn dịch vụ "${serviceName}".`);
      }
    } else {
      toast.error(store.services.lastError?.message || "Không thể xóa dịch vụ.");
    }

    this.closeDeleteModal();
    this.loadData();
    this.render();
  }
}

guardAsyncMethods(ServicesPageModule.prototype, ["handleSubmitService", "handleConfirmDelete"]);

export const servicesPageModule = new ServicesPageModule();
