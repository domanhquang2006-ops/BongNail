/**
 * BONG BEAUTY SALON — ADMIN SERVICES PAGE CONTROLLER
 * Phạm vi: Giao diện Quản trị Salon (Admin Services CRUD)
 * Mục đích: Quản lý đầy đủ danh mục dịch vụ salon: Hiển thị, Tìm kiếm, Lọc, Sắp xếp, Thêm mới, Chỉnh sửa và Xóa an toàn (Xóa mềm khi có tham chiếu lịch hẹn).
 */

import { store } from "../core/store.js";
import { formatCurrency } from "../utils/formatters.js";
import { escapeHtml } from "../utils/helpers.js";
import { t, initI18n } from "../locales/i18n.js";
import { toast } from "../components/toast.js";

class ServicesPageController {
  constructor() {
    this.state = {
      services: [],
      searchKeyword: "",
      categoryFilter: "all",
      statusFilter: "all",
      sortBy: "name_asc",
      targetDeleteId: null,
      targetDeleteReferenced: false
    };

    this.dom = {};
  }

  init() {
    initI18n();
    this.cacheDom();
    this.bindEvents();
    this.loadData();
    this.populateCategorySelects();
    this.render();
  }

  cacheDom() {
    this.dom = {
      tableBody: document.getElementById("services-table-body"),
      countText: document.getElementById("services-count-text"),
      searchInput: document.getElementById("service-search-input"),
      categoryFilter: document.getElementById("service-category-filter"),
      statusFilter: document.getElementById("service-status-filter"),
      sortSelect: document.getElementById("service-sort-select"),
      btnAddService: document.getElementById("btn-add-service"),

      // Service Modal
      modalService: document.getElementById("modal-service"),
      modalServiceTitle: document.getElementById("modal-service-title"),
      serviceForm: document.getElementById("service-form"),
      serviceIdInput: document.getElementById("service-id-input"),
      serviceNameInput: document.getElementById("service-name-input"),
      serviceCategoryInput: document.getElementById("service-category-input"),
      serviceStatusInput: document.getElementById("service-status-input"),
      servicePriceInput: document.getElementById("service-price-input"),
      serviceDurationInput: document.getElementById("service-duration-input"),
      serviceDescInput: document.getElementById("service-desc-input"),
      serviceImageInput: document.getElementById("service-image-input"),
      serviceStaffChecklist: document.getElementById("service-staff-checklist"),
      btnCloseServiceModal: document.getElementById("btn-close-service-modal"),
      btnCancelServiceModal: document.getElementById("btn-cancel-service-modal"),
      btnSubmitService: document.getElementById("btn-submit-service"),

      // Validation Errors
      errorName: document.getElementById("error-service-name"),
      errorCategory: document.getElementById("error-service-category"),
      errorPrice: document.getElementById("error-service-price"),
      errorDuration: document.getElementById("error-service-duration"),

      // Delete Modal
      modalDelete: document.getElementById("modal-delete"),
      deleteModalMsg: document.getElementById("delete-modal-msg"),
      deleteModalWarning: document.getElementById("delete-modal-warning"),
      btnCloseDeleteModal: document.getElementById("btn-close-delete-modal"),
      btnCancelDeleteModal: document.getElementById("btn-cancel-delete-modal"),
      btnConfirmDelete: document.getElementById("btn-confirm-delete")
    };
  }

  bindEvents() {
    // Tìm kiếm với cơ chế debounce
    let searchDebounceTimer = null;
    this.dom.searchInput?.addEventListener("input", (e) => {
      clearTimeout(searchDebounceTimer);
      searchDebounceTimer = setTimeout(() => {
        this.state.searchKeyword = e.target.value.trim().toLowerCase();
        this.render();
      }, 250);
    });

    // Lọc theo danh mục
    this.dom.categoryFilter?.addEventListener("change", (e) => {
      this.state.categoryFilter = e.target.value;
      this.render();
    });

    // Lọc theo trạng thái
    this.dom.statusFilter?.addEventListener("change", (e) => {
      this.state.statusFilter = e.target.value;
      this.render();
    });

    // Sắp xếp
    this.dom.sortSelect?.addEventListener("change", (e) => {
      this.state.sortBy = e.target.value;
      this.render();
    });

    // Nút Thêm Dịch vụ
    this.dom.btnAddService?.addEventListener("click", () => {
      this.openCreateModal();
    });

    // Đóng Modal Dịch vụ
    this.dom.btnCloseServiceModal?.addEventListener("click", () => this.closeServiceModal());
    this.dom.btnCancelServiceModal?.addEventListener("click", () => this.closeServiceModal());

    // Submit Form Dịch vụ
    this.dom.serviceForm?.addEventListener("submit", (e) => {
      e.preventDefault();
      this.handleSubmitService();
    });

    // Đóng Modal Xóa
    this.dom.btnCloseDeleteModal?.addEventListener("click", () => this.closeDeleteModal());
    this.dom.btnCancelDeleteModal?.addEventListener("click", () => this.closeDeleteModal());

    // Xác nhận Xóa
    this.dom.btnConfirmDelete?.addEventListener("click", () => {
      this.handleConfirmDelete();
    });

    // Reset Demo Data
    document.querySelectorAll('[data-action="reset-demo"]').forEach((btn) => {
      btn.addEventListener("click", () => {
        if (confirm("Mày có chắc chắn muốn khôi phục toàn bộ dữ liệu mẫu ban đầu không? Mọi dữ liệu vừa tạo sẽ được đặt lại.")) {
          import("../data/seed.json").then((module) => {
            store.storage.resetToDemo(module.default);
            this.loadData();
            this.render();
            toast.info("Đã đặt lại dữ liệu mẫu thành công.");
          });
        }
      });
    });

    // Đổi ngôn ngữ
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

    // Lắng nghe cập nhật kho lưu trữ từ các tab khác
    window.addEventListener("salonStorageUpdated", (e) => {
      if (
        e.detail?.key === store.services.storageKey ||
        e.detail?.key === store.categories.storageKey ||
        e.detail?.key === "ALL"
      ) {
        this.loadData();
        this.populateCategorySelects();
        this.render();
      }
    });
  }

  loadData() {
    this.state.services = store.services.getAll(false);
    this.state.categories = store.categories.getAllSorted(false);
  }

  populateCategorySelects() {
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

    // 2. Nạp danh mục vào form modal tạo/sửa dịch vụ (chỉ các danh mục đang hoạt động)
    if (this.dom.serviceCategoryInput) {
      const activeCats = this.state.categories.filter((c) => c.status === "active");
      this.dom.serviceCategoryInput.innerHTML = "";

      if (activeCats.length === 0) {
        const opt = document.createElement("option");
        opt.value = "";
        opt.textContent = "-- Tiệm chưa có danh mục hoạt động nào --";
        opt.disabled = true;
        opt.selected = true;
        this.dom.serviceCategoryInput.appendChild(opt);
      } else {
        const defaultOpt = document.createElement("option");
        defaultOpt.value = "";
        defaultOpt.textContent = "-- Chọn danh mục dịch vụ --";
        this.dom.serviceCategoryInput.appendChild(defaultOpt);

        activeCats.forEach((cat) => {
          const opt = document.createElement("option");
          opt.value = cat.id;
          opt.textContent = cat.name;
          this.dom.serviceCategoryInput.appendChild(opt);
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
        const nameMatch = s.name.toLowerCase().includes(kw);
        const descMatch = s.description ? s.description.toLowerCase().includes(kw) : false;
        return nameMatch || descMatch;
      });
    }

    // Lọc theo danh mục động
    if (this.state.categoryFilter !== "all") {
      const filterId = this.state.categoryFilter;
      const matchedCat = this.state.categories.find((c) => c.id === filterId || c.slug === filterId);
      list = list.filter((s) => {
        if (s.categoryId === filterId) return true;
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
          return a.name.localeCompare(b.name, "vi");
        case "price_asc":
          return a.price - b.price;
        case "price_desc":
          return b.price - a.price;
        case "duration_asc":
          return a.duration - b.duration;
        default:
          return 0;
      }
    });

    return list;
  }

  getCategoryLabel(srv) {
    if (!srv) return { label: "Chưa phân loại", badgeClass: "badge-pending" };
    const catId = srv.categoryId || srv.category;
    const cat = this.state.categories.find((c) => c.id === catId || c.slug === catId);
    if (cat) {
      const badgeClass = cat.status === "active" ? "badge-pending" : "badge-cancelled";
      return { label: cat.name, badgeClass };
    }
    return { label: srv.category || "Chưa phân loại", badgeClass: "badge-pending" };
  }

  render() {
    if (!this.dom.tableBody) return;
    const filtered = this.getFilteredServices();

    if (this.dom.countText) {
      this.dom.countText.textContent = `Hiển thị ${filtered.length} / ${this.state.services.length} dịch vụ`;
    }

    if (filtered.length === 0) {
      this.dom.tableBody.innerHTML = `
        <tr>
          <td colspan="7">
            <div class="empty-state">
              <div class="empty-state-icon">🔍</div>
              <h3 style="font-size: var(--font-size-base); color: var(--color-charcoal-dark); margin-bottom: var(--space-2);">Không tìm thấy dịch vụ nào</h3>
              <p style="font-size: var(--font-size-sm); color: var(--color-gray-500);">Thử đổi từ khóa tìm kiếm hoặc điều chỉnh bộ lọc.</p>
            </div>
          </td>
        </tr>
      `;
      return;
    }

    this.dom.tableBody.innerHTML = filtered
      .map((srv) => {
        const catInfo = this.getCategoryLabel(srv);
        const isActive = srv.status === "active";
        const statusBadge = isActive
          ? `<span class="badge badge-confirmed">Đang hoạt động</span>`
          : `<span class="badge badge-cancelled">Ngưng hoạt động</span>`;

        const FALLBACK_THUMB = "data:image/svg+xml;utf8,%3Csvg xmlns='http://www.w3.org/2000/svg' width='44' height='44' viewBox='0 0 44 44'%3E%3Crect width='44' height='44' fill='%23F4EBE1'/%3E%3Ctext x='50%25' y='55%25' dominant-baseline='middle' text-anchor='middle' font-family='sans-serif' font-size='18' fill='%23C5A880'%3E✨%3C/text%3E%3C/svg%3E";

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
              <span class="badge ${catInfo.badgeClass}">${escapeHtml(catInfo.label)}</span>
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

    this.bindRowActions();
  }

  bindRowActions() {
    const FALLBACK_THUMB = "data:image/svg+xml;utf8,%3Csvg xmlns='http://www.w3.org/2000/svg' width='44' height='44' viewBox='0 0 44 44'%3E%3Crect width='44' height='44' fill='%23F4EBE1'/%3E%3Ctext x='50%25' y='55%25' dominant-baseline='middle' text-anchor='middle' font-family='sans-serif' font-size='18' fill='%23C5A880'%3E✨%3C/text%3E%3C/svg%3E";
    this.dom.tableBody.querySelectorAll("img.service-thumb").forEach((img) => {
      img.addEventListener("error", () => {
        img.src = FALLBACK_THUMB;
      }, { once: true });
    });

    // Sửa dịch vụ
    this.dom.tableBody.querySelectorAll(".btn-edit-srv").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = btn.dataset.id;
        this.openEditModal(id);
      });
    });

    // Đổi trạng thái Bật/Tắt
    this.dom.tableBody.querySelectorAll(".btn-toggle-srv").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = btn.dataset.id;
        const updated = store.services.toggleStatus(id);
        if (updated) {
          const statusText = updated.status === "active" ? "Đã kích hoạt hoạt động" : "Đã chuyển sang ngưng hoạt động";
          toast.success(`${updated.name}: ${statusText}`);
          this.loadData();
          this.render();
        }
      });
    });

    // Xóa dịch vụ
    this.dom.tableBody.querySelectorAll(".btn-delete-srv").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = btn.dataset.id;
        this.openDeleteModal(id);
      });
    });
  }

  openCreateModal() {
    this.populateCategorySelects();
    this.renderStaffChecklist([]);
    this.resetServiceForm();
    this.dom.modalServiceTitle.textContent = "Thêm Dịch vụ Mới";
    this.dom.serviceIdInput.value = "";
    this.dom.serviceStatusInput.value = "active";
    this.dom.modalService.classList.remove("d-none");
    this.dom.serviceNameInput.focus();
  }

  openEditModal(id) {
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
    this.dom.serviceNameInput.value = srv.name;
    const catVal = srv.categoryId || srv.category;
    if (this.dom.serviceCategoryInput) {
      this.dom.serviceCategoryInput.value = catVal;
    }
    this.dom.serviceStatusInput.value = srv.status || "active";
    this.dom.servicePriceInput.value = srv.price;
    this.dom.serviceDurationInput.value = srv.duration;
    this.dom.serviceDescInput.value = srv.description || "";
    this.dom.serviceImageInput.value = srv.image || "";

    this.dom.modalService.classList.remove("d-none");
    this.dom.serviceNameInput.focus();
  }

  closeServiceModal() {
    this.dom.modalService.classList.add("d-none");
    this.resetServiceForm();
  }

  resetServiceForm() {
    this.dom.serviceForm.reset();
    this.dom.serviceIdInput.value = "";
    this.dom.errorName.classList.add("d-none");
    this.dom.errorCategory?.classList.add("d-none");
    this.dom.errorPrice.classList.add("d-none");
    this.dom.errorDuration.classList.add("d-none");
    this.dom.serviceNameInput.classList.remove("is-invalid");
    this.dom.serviceCategoryInput?.classList.remove("is-invalid");
    this.dom.servicePriceInput.classList.remove("is-invalid");
    this.dom.serviceDurationInput.classList.remove("is-invalid");
  }

  handleSubmitService() {
    const id = this.dom.serviceIdInput.value.trim();
    const name = this.dom.serviceNameInput.value.trim();
    const categoryId = this.dom.serviceCategoryInput.value;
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

    // Validation Category ID với toàn vẹn tham chiếu
    const catValidation = store.services.validateCategory(categoryId);
    if (!catValidation.isValid) {
      if (this.dom.errorCategory) {
        this.dom.errorCategory.textContent = catValidation.message || "Danh mục được chọn không hợp lệ.";
        this.dom.errorCategory.classList.remove("d-none");
      }
      this.dom.serviceCategoryInput?.classList.add("is-invalid");
      isValid = false;
    } else {
      this.dom.errorCategory?.classList.add("d-none");
      this.dom.serviceCategoryInput?.classList.remove("is-invalid");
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

    // Lấy thông tin category để lưu kèm slug dự phòng
    const catObj = store.categories.getById(categoryId);
    const categorySlug = catObj ? catObj.slug : categoryId;

    let targetServiceId = id;

    if (id) {
      // Cập nhật dịch vụ hiện có
      const updated = store.services.update(id, {
        name,
        categoryId,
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
        toast.error("Không thể cập nhật dịch vụ.");
      }
    } else {
      // Tạo mới dịch vụ
      const newId = `srv_${Date.now()}`;
      targetServiceId = newId;
      const created = store.services.create({
        id: newId,
        name,
        categoryId,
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
        toast.error("Không thể thêm dịch vụ.");
      }
    }

    // Đồng bộ phân công chuyên viên phụ trách an toàn (Tùy chọn)
    if (targetServiceId && this.dom.serviceStaffChecklist) {
      const selectedStaffIds = Array.from(
        this.dom.serviceStaffChecklist.querySelectorAll('input[type="checkbox"]:checked')
      ).map((cb) => cb.value);

      const allActiveStaff = store.staff.getActive();
      const blockedStaffNames = [];

      allActiveStaff.forEach((stf) => {
        const hasSrv = Array.isArray(stf.assignedServiceIds) && stf.assignedServiceIds.includes(targetServiceId);
        const shouldHave = selectedStaffIds.includes(stf.id);

        if (shouldHave && !hasSrv) {
          const currentList = Array.isArray(stf.assignedServiceIds) ? stf.assignedServiceIds : [];
          store.staff.update(stf.id, {
            assignedServiceIds: Array.from(new Set([...currentList, targetServiceId]))
          });
        } else if (!shouldHave && hasSrv) {
          // Kiểm tra xem thợ có lịch hẹn tương lai chứa dịch vụ này không
          const upcoming = store.staff.getUpcomingAppointments(stf.id);
          const hasUpcomingForService = upcoming.some(
            (apt) => Array.isArray(apt.serviceIds) && apt.serviceIds.includes(targetServiceId)
          );
          if (hasUpcomingForService) {
            blockedStaffNames.push(stf.fullName || stf.name || stf.id);
            return; // Chặn gỡ phân công của thợ này
          }
          const filteredList = (stf.assignedServiceIds || []).filter((sId) => sId !== targetServiceId);
          store.staff.update(stf.id, { assignedServiceIds: filteredList });
        }
      });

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

  openDeleteModal(id) {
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
        Mày có chắc chắn muốn xóa vĩnh viễn dịch vụ <strong>${safeName}</strong>? Thao tác này không thể hoàn tác.
      `;
      this.dom.deleteModalWarning.classList.add("d-none");
      this.dom.btnConfirmDelete.textContent = "Xóa vĩnh viễn";
    }

    this.dom.modalDelete.classList.remove("d-none");
  }

  closeDeleteModal() {
    this.dom.modalDelete.classList.add("d-none");
    this.state.targetDeleteId = null;
    this.state.targetDeleteReferenced = false;
  }

  handleConfirmDelete() {
    if (!this.state.targetDeleteId) return;

    const srv = store.services.getById(this.state.targetDeleteId);
    const serviceName = srv ? srv.name : "Dịch vụ";
    const result = store.services.deleteService(this.state.targetDeleteId);

    if (result.success) {
      if (result.softDeleted) {
        toast.info(`Dịch vụ "${serviceName}" đã được chuyển sang trạng thái ngưng hoạt động (xóa mềm) để bảo toàn lịch sử.`);
      } else {
        // Dọn dẹp liên kết kỹ năng khỏi nhân viên khi xóa cứng
        const allStaff = store.staff.getAll(true);
        allStaff.forEach((stf) => {
          if (Array.isArray(stf.assignedServiceIds) && stf.assignedServiceIds.includes(this.state.targetDeleteId)) {
            const filtered = stf.assignedServiceIds.filter((id) => id !== this.state.targetDeleteId);
            store.staff.update(stf.id, { assignedServiceIds: filtered });
          }
        });
        toast.success(`Đã xóa vĩnh viễn dịch vụ "${serviceName}".`);
      }
    } else {
      toast.error("Không thể xóa dịch vụ.");
    }

    this.closeDeleteModal();
    this.loadData();
    this.render();
  }
}

// Khởi tạo controller khi DOM sẵn sàng
document.addEventListener("DOMContentLoaded", () => {
  const page = new ServicesPageController();
  page.init();
});
