/**
 * BONG BEAUTY SALON — ADMIN CUSTOMER MANAGEMENT PAGE CONTROLLER
 * Phạm vi: Giao diện Quản trị Khách hàng (Customer Management & History)
 * Mục đích: Quản lý danh sách khách hàng, tìm kiếm thời gian thực, xem lịch sử đặt hẹn,
 *           kiểm tra trùng lặp SĐT, tính toán giá trị dịch vụ & số tiền thực thu,
 *           xóa mềm bảo toàn dữ liệu và vệ sinh đầu vào an toàn (XSS Sanitization).
 */

import { store } from "../core/store.js";
import { toast } from "../components/toast.js";
import { initI18n } from "../locales/i18n.js";
import { escapeHtml, formatVND } from "../utils/helpers.js";

const STATUS_BADGES = {
  pending: '<span class="badge badge-pending">Chờ duyệt</span>',
  confirmed: '<span class="badge badge-confirmed">Đã duyệt</span>',
  checked_in: '<span class="badge badge-checked-in">Đã đến</span>',
  completed: '<span class="badge badge-completed">Hoàn thành</span>',
  cancelled: '<span class="badge badge-cancelled">Đã hủy</span>'
};

const PAYMENT_BADGES = {
  unpaid: '<span class="badge badge-cancelled" style="font-size: 10px;">Chưa trả</span>',
  partially_paid: '<span class="badge badge-pending" style="font-size: 10px;">Cọc / Một phần</span>',
  paid: '<span class="badge badge-confirmed" style="font-size: 10px;">Đã thanh toán</span>',
  refunded: '<span class="badge badge-cancelled" style="font-size: 10px;">Đã hoàn tiền</span>'
};

class CustomerPageController {
  constructor() {
    this.state = {
      customers: [],
      searchKeyword: "",
      statusFilter: "all",
      tierFilter: "all",
      selectedCustomerId: null,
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
      tableBody: document.getElementById("customer-table-body"),
      countText: document.getElementById("customer-count-text"),
      searchInput: document.getElementById("customer-search-input"),
      statusFilter: document.getElementById("customer-status-filter"),
      tierFilter: document.getElementById("customer-tier-filter"),
      btnAddCustomer: document.getElementById("btn-add-customer"),

      // Stats Elements
      statTotalCustomers: document.getElementById("stat-total-customers"),
      statVipCustomers: document.getElementById("stat-vip-customers"),
      statCompletedValue: document.getElementById("stat-completed-value"),
      statPaidAmount: document.getElementById("stat-paid-amount"),

      // Customer Modal
      modalCustomer: document.getElementById("modal-customer"),
      modalCustomerTitle: document.getElementById("modal-customer-title"),
      customerForm: document.getElementById("customer-form"),
      customerIdInput: document.getElementById("customer-id-input"),
      customerNameInput: document.getElementById("customer-name-input"),
      customerPhoneInput: document.getElementById("customer-phone-input"),
      customerEmailInput: document.getElementById("customer-email-input"),
      customerTierInput: document.getElementById("customer-tier-input"),
      customerStatusInput: document.getElementById("customer-status-input"),
      customerNotesInput: document.getElementById("customer-notes-input"),
      btnCloseCustomerModal: document.getElementById("btn-close-customer-modal"),
      btnCancelCustomerModal: document.getElementById("btn-cancel-customer-modal"),
      btnSubmitCustomer: document.getElementById("btn-submit-customer"),

      // Validation Errors
      errorName: document.getElementById("error-customer-name"),
      errorPhone: document.getElementById("error-customer-phone"),
      errorPhoneDuplicate: document.getElementById("error-customer-phone-duplicate"),
      errorEmail: document.getElementById("error-customer-email"),

      // History Modal
      modalHistory: document.getElementById("modal-customer-history"),
      historySubtitle: document.getElementById("history-customer-subtitle"),
      histTotalCount: document.getElementById("hist-total-count"),
      histCompletedCount: document.getElementById("hist-completed-count"),
      histCancelledCount: document.getElementById("hist-cancelled-count"),
      histCompletedValue: document.getElementById("hist-completed-value"),
      histPaidAmount: document.getElementById("hist-paid-amount"),
      historyList: document.getElementById("history-appointments-list"),
      btnCloseHistoryModal: document.getElementById("btn-close-history-modal"),
      btnCloseHistoryFooter: document.getElementById("btn-close-history-footer"),

      // Delete Modal
      modalDeleteCustomer: document.getElementById("modal-delete-customer"),
      deleteCustomerMsg: document.getElementById("delete-customer-msg"),
      deleteCustomerWarning: document.getElementById("delete-customer-warning"),
      btnCloseDeleteCustomer: document.getElementById("btn-close-delete-customer"),
      btnCancelDeleteCustomer: document.getElementById("btn-cancel-delete-customer"),
      btnConfirmDeleteCustomer: document.getElementById("btn-confirm-delete-customer")
    };
  }

  loadData() {
    this.state.customers = store.customers.getAll(false);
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

    // Tier filter
    this.dom.tierFilter?.addEventListener("change", (e) => {
      this.state.tierFilter = e.target.value;
      this.render();
    });

    // Button Add Customer
    this.dom.btnAddCustomer?.addEventListener("click", () => {
      this.openCreateModal();
    });

    // Close Customer Modal
    this.dom.btnCloseCustomerModal?.addEventListener("click", () => this.closeCustomerModal());
    this.dom.btnCancelCustomerModal?.addEventListener("click", () => this.closeCustomerModal());

    // Submit Customer Form
    this.dom.customerForm?.addEventListener("submit", (e) => {
      e.preventDefault();
      this.handleSubmitCustomer();
    });

    // Close History Modal
    this.dom.btnCloseHistoryModal?.addEventListener("click", () => this.closeHistoryModal());
    this.dom.btnCloseHistoryFooter?.addEventListener("click", () => this.closeHistoryModal());

    // Close Delete Modal
    this.dom.btnCloseDeleteCustomer?.addEventListener("click", () => this.closeDeleteModal());
    this.dom.btnCancelDeleteCustomer?.addEventListener("click", () => this.closeDeleteModal());

    // Confirm Delete
    this.dom.btnConfirmDeleteCustomer?.addEventListener("click", () => {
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
        e.detail?.key === store.customers.storageKey ||
        e.detail?.key === store.appointments.storageKey ||
        e.detail?.key === "ALL"
      ) {
        this.loadData();
        this.renderStats();
        this.render();
      }
    });
  }

  getFilteredCustomers() {
    let list = [...this.state.customers];

    if (this.state.searchKeyword) {
      const kw = this.state.searchKeyword;
      list = list.filter((cus) => {
        const nameMatch = (cus.fullName || "").toLowerCase().includes(kw);
        const phoneMatch = (cus.phone || "").includes(kw);
        const emailMatch = (cus.email || "").toLowerCase().includes(kw);
        return nameMatch || phoneMatch || emailMatch;
      });
    }

    if (this.state.statusFilter !== "all") {
      list = list.filter((cus) => {
        if (this.state.statusFilter === "active") {
          return cus.status === "active" && !cus.isDeleted;
        }
        if (this.state.statusFilter === "inactive") {
          return cus.status === "inactive" || cus.isDeleted;
        }
        return true;
      });
    }

    if (this.state.tierFilter !== "all") {
      list = list.filter((cus) => {
        const stats = store.customers.calculateCustomerStats(cus.id);
        const isVip = cus.membershipTier === "vip" || stats.totalBookings >= 3;
        return this.state.tierFilter === "vip" ? isVip : !isVip;
      });
    }

    return list;
  }

  renderStats() {
    const allCustomers = this.state.customers.filter((c) => !c.isDeleted);
    let vipCount = 0;
    let totalCompletedVal = 0;
    let totalPaidVal = 0;

    allCustomers.forEach((cus) => {
      const stats = store.customers.calculateCustomerStats(cus.id);
      if (cus.membershipTier === "vip" || stats.totalBookings >= 3) {
        vipCount += 1;
      }
      totalCompletedVal += stats.completedServicesValue;
      totalPaidVal += stats.actualPaidAmount;
    });

    if (this.dom.statTotalCustomers) this.dom.statTotalCustomers.textContent = allCustomers.length;
    if (this.dom.statVipCustomers) this.dom.statVipCustomers.textContent = vipCount;
    if (this.dom.statCompletedValue) this.dom.statCompletedValue.textContent = formatVND(totalCompletedVal);
    if (this.dom.statPaidAmount) this.dom.statPaidAmount.textContent = formatVND(totalPaidVal);
  }

  render() {
    if (!this.dom.tableBody) return;
    const filtered = this.getFilteredCustomers();

    if (this.dom.countText) {
      this.dom.countText.textContent = `Hiển thị ${filtered.length} / ${this.state.customers.length} khách hàng`;
    }

    if (filtered.length === 0) {
      this.dom.tableBody.innerHTML = `
        <tr>
          <td colspan="10">
            <div class="empty-state">
              <div class="empty-state-icon">👥</div>
              <h3 style="font-size: var(--font-size-base); color: var(--color-charcoal-dark); margin-bottom: var(--space-2);">Không tìm thấy khách hàng nào</h3>
              <p style="font-size: var(--font-size-sm); color: var(--color-gray-500);">Thử đổi từ khóa tìm kiếm hoặc điều chỉnh bộ lọc.</p>
            </div>
          </td>
        </tr>
      `;
      return;
    }

    this.dom.tableBody.innerHTML = filtered
      .map((cus, index) => {
        const safeName = escapeHtml(cus.fullName || "Khách Vãng Lai");
        const safePhone = escapeHtml(cus.phone || "—");
        const safeEmail = escapeHtml(cus.email || "");

        const initials = safeName
          .split(" ")
          .map((w) => w[0])
          .join("")
          .slice(-2);

        const stats = store.customers.calculateCustomerStats(cus.id);
        const isVip = cus.membershipTier === "vip" || stats.totalBookings >= 3;
        const tierBadge = isVip
          ? `<span class="badge badge-confirmed" style="background: #FEF3C7; color: #92400E; border: 1px solid #F59E0B; font-weight: bold;">⭐ VIP</span>`
          : `<span class="badge badge-pending" style="font-size: 11px;">Tiêu chuẩn</span>`;

        const isActive = cus.status === "active" && !cus.isDeleted;
        const statusBadge = isActive
          ? `<span class="badge badge-confirmed">Hoạt động</span>`
          : `<span class="badge badge-cancelled">Tạm ngưng</span>`;

        const lastVisitStr = stats.lastVisitDate ? escapeHtml(stats.lastVisitDate) : "Chưa có";

        return `
          <tr data-customer-id="${escapeHtml(cus.id)}">
            <td style="color: var(--color-gray-400); font-size: var(--font-size-xs);">${index + 1}</td>
            <td>
              <div style="display: flex; align-items: center; gap: var(--space-2);">
                <div style="width: 36px; height: 36px; border-radius: var(--radius-full); background: var(--color-gray-100); color: var(--color-charcoal); display: flex; align-items: center; justify-content: center; font-weight: bold; font-size: var(--font-size-xs); flex-shrink: 0; border: 1px solid var(--color-gray-200);">
                  ${initials}
                </div>
                <div>
                  <div style="font-weight: var(--font-weight-semibold); color: var(--color-charcoal-dark);">${safeName}</div>
                  <div style="font-size: var(--font-size-xs); color: var(--color-gray-500);">${safeEmail || "Chưa có email"}</div>
                </div>
              </div>
            </td>
            <td>
              <div style="font-family: monospace; font-size: var(--font-size-sm); font-weight: var(--font-weight-medium); color: var(--color-charcoal);">${safePhone}</div>
            </td>
            <td>
              ${tierBadge}
            </td>
            <td>
              <span style="font-weight: var(--font-weight-semibold);">${stats.totalBookings}</span> lượt 
              <span style="font-size: var(--font-size-xs); color: var(--color-success);">(✓${stats.completedBookings})</span>
            </td>
            <td>
              <div style="font-weight: var(--font-weight-medium); color: var(--color-charcoal-dark);">${formatVND(stats.completedServicesValue)}</div>
              <div style="font-size: 10px; color: var(--color-gray-400);">Đã hoàn tất</div>
            </td>
            <td>
              <div style="font-weight: var(--font-weight-medium); color: var(--color-primary-dark);">${formatVND(stats.actualPaidAmount)}</div>
              <div style="font-size: 10px; color: var(--color-gray-400);">Đã thực thu</div>
            </td>
            <td>
              <div style="font-size: var(--font-size-xs); color: var(--color-gray-600);">${lastVisitStr}</div>
            </td>
            <td>
              ${statusBadge}
            </td>
            <td>
              <div class="action-buttons justify-center">
                <button type="button" class="btn btn-sm btn-outline btn-view-history" data-id="${escapeHtml(cus.id)}" title="Xem lịch sử đặt lịch">
                  📜 Lịch sử
                </button>
                <button type="button" class="btn btn-sm btn-outline btn-edit-customer" data-id="${escapeHtml(cus.id)}" title="Chỉnh sửa hồ sơ">
                  ✏️ Sửa
                </button>
                <button type="button" class="btn btn-sm btn-danger btn-delete-customer" data-id="${escapeHtml(cus.id)}" title="Xóa hồ sơ khách hàng">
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
    // Xem lịch sử đặt lịch
    this.dom.tableBody.querySelectorAll(".btn-view-history").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = btn.dataset.id;
        this.openHistoryModal(id);
      });
    });

    // Sửa hồ sơ khách hàng
    this.dom.tableBody.querySelectorAll(".btn-edit-customer").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = btn.dataset.id;
        this.openEditModal(id);
      });
    });

    // Xóa khách hàng
    this.dom.tableBody.querySelectorAll(".btn-delete-customer").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = btn.dataset.id;
        this.openDeleteModal(id);
      });
    });
  }

  openCreateModal() {
    this.resetCustomerForm();
    this.state.selectedCustomerId = null;
    this.dom.modalCustomerTitle.textContent = "Thêm Hồ Sơ Khách Hàng";
    this.dom.customerIdInput.value = "";
    this.dom.customerStatusInput.value = "active";
    this.dom.customerTierInput.value = "standard";
    this.dom.modalCustomer.classList.remove("d-none");
    this.dom.customerNameInput.focus();
  }

  openEditModal(id) {
    const cus = store.customers.getById(id);
    if (!cus) {
      toast.error("Không tìm thấy thông tin khách hàng.");
      return;
    }

    this.resetCustomerForm();
    this.state.selectedCustomerId = id;
    this.dom.modalCustomerTitle.textContent = "Chỉnh sửa Hồ Sơ Khách Hàng";
    this.dom.customerIdInput.value = cus.id;
    this.dom.customerNameInput.value = cus.fullName || "";
    this.dom.customerPhoneInput.value = cus.phone || "";
    this.dom.customerEmailInput.value = cus.email || "";
    this.dom.customerTierInput.value = cus.membershipTier || "standard";
    this.dom.customerStatusInput.value = cus.status || "active";
    this.dom.customerNotesInput.value = cus.notes || "";

    this.dom.modalCustomer.classList.remove("d-none");
    this.dom.customerNameInput.focus();
  }

  closeCustomerModal() {
    this.dom.modalCustomer.classList.add("d-none");
    this.resetCustomerForm();
  }

  resetCustomerForm() {
    this.dom.customerForm.reset();
    this.dom.customerIdInput.value = "";
    this.dom.errorName.classList.add("d-none");
    this.dom.errorPhone.classList.add("d-none");
    this.dom.errorPhoneDuplicate.classList.add("d-none");
    this.dom.errorEmail.classList.add("d-none");
  }

  handleSubmitCustomer() {
    const id = this.dom.customerIdInput.value.trim();
    const fullName = this.dom.customerNameInput.value.trim();
    const phone = this.dom.customerPhoneInput.value.trim();
    const email = this.dom.customerEmailInput.value.trim();
    const membershipTier = this.dom.customerTierInput.value;
    const status = this.dom.customerStatusInput.value;
    const notes = this.dom.customerNotesInput.value.trim();

    // Validation
    let isValid = true;

    if (!fullName || fullName.length < 2) {
      this.dom.errorName.classList.remove("d-none");
      isValid = false;
    } else {
      this.dom.errorName.classList.add("d-none");
    }

    const cleanPhone = phone.replace(/\D/g, "");
    if (!cleanPhone || cleanPhone.length !== 10) {
      this.dom.errorPhone.classList.remove("d-none");
      this.dom.errorPhoneDuplicate.classList.add("d-none");
      isValid = false;
    } else {
      this.dom.errorPhone.classList.add("d-none");

      // Kiểm tra trùng lặp số điện thoại
      const isTaken = store.customers.isPhoneTaken(cleanPhone, id || null);
      if (isTaken) {
        this.dom.errorPhoneDuplicate.classList.remove("d-none");
        isValid = false;
      } else {
        this.dom.errorPhoneDuplicate.classList.add("d-none");
      }
    }

    if (email) {
      const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
      if (!emailRegex.test(email)) {
        this.dom.errorEmail.classList.remove("d-none");
        isValid = false;
      } else {
        this.dom.errorEmail.classList.add("d-none");
      }
    } else {
      this.dom.errorEmail.classList.add("d-none");
    }

    if (!isValid) return;

    if (id) {
      // Cập nhật khách hàng
      const updated = store.customers.update(id, {
        fullName,
        phone: cleanPhone,
        email,
        membershipTier,
        status,
        notes
      });

      if (updated) {
        toast.success(`Đã cập nhật hồ sơ khách hàng "${fullName}".`);
      } else {
        toast.error("Không thể cập nhật khách hàng.");
      }
    } else {
      // Kiểm tra xem số điện thoại có thuộc khách từng bị xóa mềm không
      const softDeletedCustomer = store.customers.getByPhone(cleanPhone, true);
      if (softDeletedCustomer && softDeletedCustomer.isDeleted) {
        // Tái kích hoạt hồ sơ cũ để bảo toàn lịch sử
        store.customers.reactivate(softDeletedCustomer.id, {
          fullName,
          phone: cleanPhone,
          email,
          membershipTier,
          status,
          notes
        });
        toast.info(`Số điện thoại này thuộc về hồ sơ cũ đã từng giao dịch. Hệ thống đã tự động tái kích hoạt để bảo toàn lịch sử!`);
      } else {
        // Thêm mới hoàn toàn
        const newId = `cus_${Date.now()}`;
        store.customers.create({
          id: newId,
          fullName,
          phone: cleanPhone,
          email,
          membershipTier,
          status,
          isDeleted: false,
          notes
        });
        toast.success(`Đã thêm khách hàng mới "${fullName}".`);
      }
    }

    this.closeCustomerModal();
    this.loadData();
    this.renderStats();
    this.render();
  }

  openHistoryModal(id) {
    const cus = store.customers.getById(id);
    if (!cus) return;

    const safeName = escapeHtml(cus.fullName || "Khách hàng");
    const safePhone = escapeHtml(cus.phone || "");
    this.dom.historySubtitle.textContent = `Hồ sơ: ${safeName} (${safePhone}) | ID: ${cus.id}`;

    const stats = store.customers.calculateCustomerStats(id);
    this.dom.histTotalCount.textContent = stats.totalBookings;
    this.dom.histCompletedCount.textContent = stats.completedBookings;
    this.dom.histCancelledCount.textContent = stats.cancelledBookings;
    this.dom.histCompletedValue.textContent = formatVND(stats.completedServicesValue);
    this.dom.histPaidAmount.textContent = formatVND(stats.actualPaidAmount);

    const appointments = store.customers.getCustomerAppointments(id);

    if (appointments.length === 0) {
      this.dom.historyList.innerHTML = `
        <div style="text-align: center; padding: var(--space-6); color: var(--color-gray-500); font-size: var(--font-size-sm);">
          Khách hàng này chưa có lịch hẹn nào trong hệ thống.
        </div>
      `;
    } else {
      this.dom.historyList.innerHTML = appointments
        .map((apt) => {
          const bookingCode = escapeHtml(apt.bookingCode || apt.id);
          const dateStr = escapeHtml(apt.appointmentDate || "");
          const timeStr = `${escapeHtml(apt.startTime || "")} - ${escapeHtml(apt.endTime || "")}`;
          const serviceNames = Array.isArray(apt.servicesSnapshot)
            ? apt.servicesSnapshot.map((s) => escapeHtml(s.name)).join(", ")
            : "Dịch vụ đã đặt";
          const staff = store.staff.getById(apt.staffId);
          const staffName = staff ? escapeHtml(staff.fullName || staff.name) : "Chưa chỉ định";

          const statusBadge = STATUS_BADGES[apt.status] || apt.status;
          const paymentBadge = PAYMENT_BADGES[apt.paymentStatus] || apt.paymentStatus;
          const priceStr = formatVND(apt.totalPrice || 0);

          return `
            <div class="history-apt-item">
              <div style="flex: 1;">
                <div style="display: flex; align-items: center; gap: var(--space-2); margin-bottom: 4px;">
                  <strong style="color: var(--color-charcoal-dark); font-family: monospace;">${bookingCode}</strong>
                  <span>${statusBadge}</span>
                  <span>${paymentBadge}</span>
                </div>
                <div style="font-size: var(--font-size-xs); color: var(--color-charcoal); font-weight: var(--font-weight-medium);">
                  ✂️ ${serviceNames}
                </div>
                <div style="font-size: 11px; color: var(--color-gray-500); margin-top: 2px;">
                  📅 ${dateStr} (${timeStr}) | 👩‍💼 Kỹ thuật viên: <strong>${staffName}</strong>
                </div>
              </div>
              <div style="text-align: right; flex-shrink: 0;">
                <div style="font-weight: var(--font-weight-bold); color: var(--color-gold); font-size: var(--font-size-sm);">${priceStr}</div>
                <div style="font-size: 10px; color: var(--color-gray-400);">${apt.totalDuration || 0} phút</div>
              </div>
            </div>
          `;
        })
        .join("");
    }

    this.dom.modalHistory.classList.remove("d-none");
  }

  closeHistoryModal() {
    this.dom.modalHistory.classList.add("d-none");
  }

  openDeleteModal(id) {
    const cus = store.customers.getById(id);
    if (!cus) return;

    this.state.targetDeleteId = id;
    const safeName = escapeHtml(cus.fullName || "Khách hàng");
    const isReferenced = store.customers.isReferenced(id);

    this.dom.deleteCustomerMsg.innerHTML = `Mày có chắc chắn muốn xóa hồ sơ khách hàng <strong>${safeName}</strong>?`;

    if (isReferenced) {
      this.dom.deleteCustomerWarning.classList.remove("d-none");
      this.dom.btnConfirmDeleteCustomer.textContent = "Xác nhận Tạm ngưng (Xóa mềm)";
    } else {
      this.dom.deleteCustomerWarning.classList.add("d-none");
      this.dom.btnConfirmDeleteCustomer.textContent = "Xóa vĩnh viễn";
    }

    this.dom.modalDeleteCustomer.classList.remove("d-none");
  }

  closeDeleteModal() {
    this.dom.modalDeleteCustomer.classList.add("d-none");
    this.state.targetDeleteId = null;
  }

  handleConfirmDelete() {
    if (!this.state.targetDeleteId) return;

    const cus = store.customers.getById(this.state.targetDeleteId);
    const safeName = cus ? cus.fullName : "Khách hàng";
    const result = store.customers.deleteCustomer(this.state.targetDeleteId);

    if (result.success) {
      if (result.softDeleted) {
        toast.info(`Khách hàng "${safeName}" đã được chuyển sang trạng thái Tạm ngưng (Xóa mềm) để bảo toàn lịch sử giao dịch.`);
      } else {
        toast.success(`Đã xóa vĩnh viễn hồ sơ khách hàng "${safeName}".`);
      }
    } else {
      toast.error("Không thể xóa khách hàng.");
    }

    this.closeDeleteModal();
    this.loadData();
    this.renderStats();
    this.render();
  }
}

// Khởi tạo controller khi DOM sẵn sàng
document.addEventListener("DOMContentLoaded", () => {
  const page = new CustomerPageController();
  page.init();
});
