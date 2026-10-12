/**
 * BONG BEAUTY SALON — ADMIN CATEGORY MANAGEMENT PAGE CONTROLLER
 * Phạm vi: Giao diện Quản trị Danh mục (Category Management CRUD)
 * Mục đích: Quản lý danh mục động: Thêm, sửa, sắp xếp thứ tự, bật/tắt trạng thái,
 *           chặn xóa khi còn dịch vụ trực thuộc (Referential Integrity) và vệ sinh XSS an toàn.
 */

import { store } from "../core/store.js";
import { toast } from "../components/toast.js";
import { initI18n } from "../locales/i18n.js";
import { escapeHtml } from "../utils/helpers.js";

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

class CategoryPageController {
  constructor() {
    this.state = {
      categories: [],
      searchKeyword: "",
      statusFilter: "all",
      selectedCategoryId: null,
      targetDeleteId: null
    };

    this.dom = {};
  }

  init() {
    initI18n();
    this.cacheDom();
    this.bindEvents();
    this.loadData();
    this.renderStats();
    this.render();
  }

  cacheDom() {
    this.dom = {
      tableBody: document.getElementById("category-table-body"),
      countText: document.getElementById("category-count-text"),
      searchInput: document.getElementById("category-search-input"),
      statusFilter: document.getElementById("category-status-filter"),
      btnAddCategory: document.getElementById("btn-add-category"),

      // Stats Elements
      statTotalCategories: document.getElementById("stat-total-categories"),
      statActiveCategories: document.getElementById("stat-active-categories"),
      statTotalServices: document.getElementById("stat-total-services"),

      // Category Modal
      modalCategory: document.getElementById("modal-category"),
      modalCategoryTitle: document.getElementById("modal-category-title"),
      categoryForm: document.getElementById("category-form"),
      categoryIdInput: document.getElementById("category-id-input"),
      categoryNameInput: document.getElementById("category-name-input"),
      categorySlugInput: document.getElementById("category-slug-input"),
      categoryOrderInput: document.getElementById("category-order-input"),
      categoryStatusInput: document.getElementById("category-status-input"),
      categoryDescInput: document.getElementById("category-desc-input"),
      btnCloseCategoryModal: document.getElementById("btn-close-category-modal"),
      btnCancelCategoryModal: document.getElementById("btn-cancel-category-modal"),
      btnSubmitCategory: document.getElementById("btn-submit-category"),

      // Validation Errors
      errorName: document.getElementById("error-category-name"),
      errorSlug: document.getElementById("error-category-slug"),
      errorSlugDuplicate: document.getElementById("error-category-slug-duplicate"),
      errorOrder: document.getElementById("error-category-order"),

      // Delete Modal
      modalDeleteCategory: document.getElementById("modal-delete-category"),
      deleteCategoryMsg: document.getElementById("delete-category-msg"),
      deleteServicesAlert: document.getElementById("delete-category-services-alert"),
      deleteServicesCount: document.getElementById("delete-services-count"),
      btnCloseDeleteCategory: document.getElementById("btn-close-delete-category"),
      btnCancelDeleteCategory: document.getElementById("btn-cancel-delete-category"),
      btnConfirmDeleteCategory: document.getElementById("btn-confirm-delete-category")
    };
  }

  loadData() {
    this.state.categories = store.categories.getAllSorted(false);
  }

  bindEvents() {
    // Search input with debounce (250ms)
    let searchDebounce = null;
    this.dom.searchInput?.addEventListener("input", (e) => {
      clearTimeout(searchDebounce);
      searchDebounce = setTimeout(() => {
        this.state.searchKeyword = e.target.value.trim().toLowerCase();
        this.render();
      }, 250);
    });

    // Status filter
    this.dom.statusFilter?.addEventListener("change", (e) => {
      this.state.statusFilter = e.target.value;
      this.render();
    });

    // Button Add Category
    this.dom.btnAddCategory?.addEventListener("click", () => {
      this.openCreateModal();
    });

    // Auto-generate slug when typing name (if adding new category or slug not manually customized)
    this.dom.categoryNameInput?.addEventListener("input", (e) => {
      if (!this.state.selectedCategoryId && this.dom.categorySlugInput) {
        this.dom.categorySlugInput.value = slugify(e.target.value);
      }
    });

    // Close Category Modal
    this.dom.btnCloseCategoryModal?.addEventListener("click", () => this.closeCategoryModal());
    this.dom.btnCancelCategoryModal?.addEventListener("click", () => this.closeCategoryModal());

    // Submit Category Form
    this.dom.categoryForm?.addEventListener("submit", (e) => {
      e.preventDefault();
      this.handleSubmitCategory();
    });

    // Close Delete Modal
    this.dom.btnCloseDeleteCategory?.addEventListener("click", () => this.closeDeleteModal());
    this.dom.btnCancelDeleteCategory?.addEventListener("click", () => this.closeDeleteModal());

    // Confirm Delete
    this.dom.btnConfirmDeleteCategory?.addEventListener("click", () => {
      this.handleConfirmDelete();
    });

    // Reset Demo
    document.querySelectorAll('[data-action="reset-demo"]').forEach((btn) => {
      btn.addEventListener("click", () => {
        if (confirm("Mày có chắc chắn muốn khôi phục toàn bộ dữ liệu mẫu ban đầu không?")) {
          import("../data/seed.json").then((module) => {
            store.storage.resetToDemo(module.default);
            this.loadData();
            this.renderStats();
            this.render();
            toast.info("Đã đặt lại dữ liệu mẫu thành công.");
          });
        }
      });
    });

    // Change language
    document.querySelectorAll('[data-action="change-lang"]').forEach((btn) => {
      btn.addEventListener("click", (e) => {
        const lang = e.target.dataset.lang;
        if (lang) {
          import("../locales/i18n.js").then((module) => {
            module.setLanguage(lang);
            this.render();
          });
        }
      });
    });

    // Lắng nghe cập nhật kho lưu trữ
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
    });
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

    if (filtered.length === 0) {
      this.dom.tableBody.innerHTML = `
        <tr>
          <td colspan="6">
            <div class="empty-state">
              <div class="empty-state-icon">🏷️</div>
              <h3 style="font-size: var(--font-size-base); color: var(--color-charcoal-dark); margin-bottom: var(--space-2);">Chưa có danh mục nào</h3>
              <p style="font-size: var(--font-size-sm); color: var(--color-gray-500);">Bấm nút "+ Thêm Danh mục Mới" để bắt đầu thiết lập dịch vụ cho tiệm của mày.</p>
            </div>
          </td>
        </tr>
      `;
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

    this.bindRowActions();
  }

  bindRowActions() {
    // Sửa danh mục
    this.dom.tableBody.querySelectorAll(".btn-edit-category").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = btn.dataset.id;
        this.openEditModal(id);
      });
    });

    // Bật / Tắt trạng thái
    this.dom.tableBody.querySelectorAll(".btn-toggle-category").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = btn.dataset.id;
        const result = store.categories.toggleStatus(id);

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
              `Không thể tạm ngưng: Danh mục còn ${result.servicesCount} dịch vụ đang bật! Mày phải chuyển hoặc tạm ngưng các dịch vụ này trước.`
            );
          } else {
            toast.error("Không thể thay đổi trạng thái danh mục.");
          }
        }
      });
    });

    // Xóa danh mục
    this.dom.tableBody.querySelectorAll(".btn-delete-category").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = btn.dataset.id;
        this.openDeleteModal(id);
      });
    });
  }

  openCreateModal() {
    this.resetCategoryForm();
    this.state.selectedCategoryId = null;
    this.dom.modalCategoryTitle.textContent = "Thêm Danh Mục Dịch Vụ Mới";
    this.dom.categoryIdInput.value = "";
    this.dom.categoryStatusInput.value = "active";
    this.dom.categoryOrderInput.value = this.state.categories.length + 1;
    this.dom.modalCategory.classList.remove("d-none");
    this.dom.categoryNameInput.focus();
  }

  openEditModal(id) {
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
    this.dom.categoryNameInput.focus();
  }

  closeCategoryModal() {
    this.dom.modalCategory.classList.add("d-none");
    this.resetCategoryForm();
  }

  resetCategoryForm() {
    this.dom.categoryForm.reset();
    this.dom.categoryIdInput.value = "";
    this.dom.errorName.classList.add("d-none");
    this.dom.errorSlug.classList.add("d-none");
    this.dom.errorSlugDuplicate.classList.add("d-none");
    this.dom.errorOrder.classList.add("d-none");
  }

  handleSubmitCategory() {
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

      // Check unique slug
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
      const updated = store.categories.update(id, {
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
        toast.error("Không thể cập nhật danh mục.");
      }
    } else {
      // Thêm mới danh mục
      const newId = `cat_${Date.now()}`;
      const created = store.categories.create({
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
        toast.error("Không thể thêm danh mục.");
      }
    }

    this.closeCategoryModal();
    this.loadData();
    this.renderStats();
    this.render();
  }

  openDeleteModal(id) {
    const cat = store.categories.getById(id);
    if (!cat) return;

    this.state.targetDeleteId = id;
    const safeName = escapeHtml(cat.name || "Danh mục");
    const servicesCount = store.categories.getServicesCount(id, false);

    this.dom.deleteCategoryMsg.innerHTML = `Mày có chắc chắn muốn xóa danh mục <strong>${safeName}</strong>?`;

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
  }

  closeDeleteModal() {
    this.dom.modalDeleteCategory.classList.add("d-none");
    this.state.targetDeleteId = null;
  }

  handleConfirmDelete() {
    if (!this.state.targetDeleteId) return;

    const cat = store.categories.getById(this.state.targetDeleteId);
    const safeName = cat ? cat.name : "Danh mục";
    const result = store.categories.deleteCategory(this.state.targetDeleteId);

    if (result.success) {
      toast.success(`Đã xóa danh mục "${safeName}".`);
    } else {
      if (result.reason === "has_services") {
        toast.error(`Không thể xóa: Danh mục còn ${result.servicesCount} dịch vụ trực thuộc! Vui lòng chuyển các dịch vụ này trước.`);
      } else {
        toast.error("Không thể xóa danh mục.");
      }
    }

    this.closeDeleteModal();
    this.loadData();
    this.renderStats();
    this.render();
  }
}

// Khởi tạo controller khi DOM sẵn sàng
document.addEventListener("DOMContentLoaded", () => {
  const page = new CategoryPageController();
  page.init();
});
