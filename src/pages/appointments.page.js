/**
 * BONG BEAUTY SALON — ADMIN APPOINTMENTS PAGE CONTROLLER
 * Phạm vi: Giao diện Quản trị Lịch hẹn (Appointments Management)
 * Mục đích: Quản lý danh sách lịch hẹn toàn diện: Tìm kiếm, Lọc đa tiêu chí, Xem chi tiết,
 *           Chuyển trạng thái có kiểm soát quy trình nghiệp vụ (Strict Workflow Control),
 *           và giải phóng khung giờ tức thì khi hủy lịch.
 */

import { store } from "../core/store.js";
import { formatCurrency, formatDate } from "../utils/formatters.js";
import { escapeHtml } from "../utils/helpers.js";
import { toast } from "../components/toast.js";
import { initI18n, t } from "../locales/i18n.js";
import { VALID_STATUS_TRANSITIONS } from "../repositories/appointment.repository.js";

const STATUS_CONFIG = {
  pending: {
    label: "Chờ xác nhận",
    badgeClass: "badge-pending",
    quickAction: { label: "✓ Duyệt lịch", next: "confirmed", btnClass: "btn-primary" }
  },
  confirmed: {
    label: "Đã xác nhận",
    badgeClass: "badge-confirmed",
    quickAction: { label: "🚶‍♂️ Đón khách", next: "checked_in", btnClass: "btn-accent" }
  },
  checked_in: {
    label: "Khách đã đến",
    badgeClass: "badge-in-progress",
    quickAction: { label: "💳 Hoàn thành", next: "completed", btnClass: "btn-primary" }
  },
  completed: {
    label: "Hoàn thành",
    badgeClass: "badge-completed",
    quickAction: null
  },
  cancelled: {
    label: "Đã hủy",
    badgeClass: "badge-cancelled",
    quickAction: null
  }
};

class AppointmentsPageController {
  constructor() {
    this.state = {
      appointments: [],
      staffMap: new Map(),
      servicesMap: new Map(),
      searchKeyword: "",
      dateFilter: "",
      statusFilter: "all",
      staffFilter: "all",
      sortBy: "date_asc",
      selectedAppointmentId: null,
      quickCancelId: null
    };

    this.dom = {};
  }

  init() {
    initI18n();
    this.cacheDom();
    this.bindEvents();
    this.loadData();
    this.populateStaffFilter();
    this.render();
  }

  cacheDom() {
    this.dom = {
      tableBody: document.getElementById("appointments-table-body"),
      countText: document.getElementById("appointments-count-text"),
      searchInput: document.getElementById("appointment-search-input"),
      dateFilter: document.getElementById("appointment-date-filter"),
      statusFilter: document.getElementById("appointment-status-filter"),
      staffFilter: document.getElementById("appointment-staff-filter"),
      sortSelect: document.getElementById("appointment-sort-select"),
      btnClearFilters: document.getElementById("btn-clear-filters"),

      // Detail Modal
      modalDetail: document.getElementById("modal-appointment-detail"),
      detailBookingCode: document.getElementById("detail-booking-code"),
      detailCustomerName: document.getElementById("detail-customer-name"),
      detailCustomerPhone: document.getElementById("detail-customer-phone"),
      detailCustomerEmail: document.getElementById("detail-customer-email"),
      detailStaffName: document.getElementById("detail-staff-name"),
      detailCustomerNotes: document.getElementById("detail-customer-notes"),
      detailNotesWrap: document.getElementById("detail-notes-wrap"),
      detailDatetimeBadge: document.getElementById("detail-datetime-badge"),
      detailServicesList: document.getElementById("detail-services-list"),
      detailTotalDuration: document.getElementById("detail-total-duration"),
      detailTotalPrice: document.getElementById("detail-total-price"),
      detailCurrentStatusBadge: document.getElementById("detail-current-status-badge"),
      workflowControlArea: document.getElementById("workflow-control-area"),
      selectNextStatus: document.getElementById("select-next-status"),
      cancelReasonGroup: document.getElementById("cancel-reason-group"),
      inputCancelReason: document.getElementById("input-cancel-reason"),
      workflowHint: document.getElementById("workflow-hint"),
      btnApplyTransition: document.getElementById("btn-apply-transition"),
      workflowTerminalNotice: document.getElementById("workflow-terminal-notice"),
      terminalStatusName: document.getElementById("terminal-status-name"),
      btnCloseDetailModal: document.getElementById("btn-close-detail-modal"),
      btnDismissDetailModal: document.getElementById("btn-dismiss-detail-modal"),

      // Quick Cancel Modal
      modalQuickCancel: document.getElementById("modal-quick-cancel"),
      quickCancelCode: document.getElementById("quick-cancel-code"),
      quickCancelReason: document.getElementById("quick-cancel-reason"),
      btnCloseQuickCancel: document.getElementById("btn-close-quick-cancel"),
      btnDismissQuickCancel: document.getElementById("btn-dismiss-quick-cancel"),
      btnConfirmQuickCancel: document.getElementById("btn-confirm-quick-cancel")
    };
  }

  loadData() {
    this.state.appointments = store.appointments.getAll(false);

    // Cache nhân viên
    const staffList = store.staff.getAll(true);
    this.state.staffMap.clear();
    staffList.forEach((stf) => this.state.staffMap.set(stf.id, stf));

    // Cache dịch vụ
    const servicesList = store.services.getAll(true);
    this.state.servicesMap.clear();
    servicesList.forEach((srv) => this.state.servicesMap.set(srv.id, srv));
  }

  populateStaffFilter() {
    if (!this.dom.staffFilter) return;
    const staffList = store.staff.getAll(false);
    this.dom.staffFilter.innerHTML = '<option value="all">Tất cả nhân viên</option>';
    staffList.forEach((stf) => {
      const opt = document.createElement("option");
      opt.value = stf.id;
      opt.textContent = `${stf.fullName || stf.name} (${stf.position || stf.role || "KTV"})`;
      this.dom.staffFilter.appendChild(opt);
    });
  }

  bindEvents() {
    // Search input with debounce
    let searchDebounce = null;
    this.dom.searchInput?.addEventListener("input", (e) => {
      clearTimeout(searchDebounce);
      searchDebounce = setTimeout(() => {
        this.state.searchKeyword = e.target.value.trim().toLowerCase();
        this.render();
      }, 250);
    });

    // Date filter
    this.dom.dateFilter?.addEventListener("change", (e) => {
      this.state.dateFilter = e.target.value;
      this.render();
    });

    // Status filter
    this.dom.statusFilter?.addEventListener("change", (e) => {
      this.state.statusFilter = e.target.value;
      this.render();
    });

    // Staff filter
    this.dom.staffFilter?.addEventListener("change", (e) => {
      this.state.staffFilter = e.target.value;
      this.render();
    });

    // Sort select
    this.dom.sortSelect?.addEventListener("change", (e) => {
      this.state.sortBy = e.target.value;
      this.render();
    });

    // Clear filters button
    this.dom.btnClearFilters?.addEventListener("click", () => {
      this.state.searchKeyword = "";
      this.state.dateFilter = "";
      this.state.statusFilter = "all";
      this.state.staffFilter = "all";
      this.state.sortBy = "date_asc";

      if (this.dom.searchInput) this.dom.searchInput.value = "";
      if (this.dom.dateFilter) this.dom.dateFilter.value = "";
      if (this.dom.statusFilter) this.dom.statusFilter.value = "all";
      if (this.dom.staffFilter) this.dom.staffFilter.value = "all";
      if (this.dom.sortSelect) this.dom.sortSelect.value = "date_asc";

      this.render();
    });

    // Detail Modal events
    this.dom.btnCloseDetailModal?.addEventListener("click", () => this.closeDetailModal());
    this.dom.btnDismissDetailModal?.addEventListener("click", () => this.closeDetailModal());

    // When next status dropdown changes
    this.dom.selectNextStatus?.addEventListener("change", (e) => {
      if (e.target.value === "cancelled") {
        this.dom.cancelReasonGroup?.classList.remove("d-none");
      } else {
        this.dom.cancelReasonGroup?.classList.add("d-none");
      }
    });

    // Apply Status Transition button
    this.dom.btnApplyTransition?.addEventListener("click", () => {
      this.handleApplyTransition();
    });

    // Quick Cancel Modal events
    this.dom.btnCloseQuickCancel?.addEventListener("click", () => this.closeQuickCancelModal());
    this.dom.btnDismissQuickCancel?.addEventListener("click", () => this.closeQuickCancelModal());
    this.dom.btnConfirmQuickCancel?.addEventListener("click", () => {
      this.handleConfirmQuickCancel();
    });

    // Reset Demo
    document.querySelectorAll('[data-action="reset-demo"]').forEach((btn) => {
      btn.addEventListener("click", () => {
        if (confirm("Mày có chắc chắn muốn khôi phục toàn bộ dữ liệu mẫu ban đầu không?")) {
          import("../data/seed.json").then((module) => {
            store.storage.resetToDemo(module.default);
            this.loadData();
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
      if (e.detail?.key === store.appointments.storageKey || e.detail?.key === "ALL") {
        this.loadData();
        this.render();
      }
    });
  }

  getFilteredAppointments() {
    let list = [...this.state.appointments];

    // Lọc tìm kiếm
    if (this.state.searchKeyword) {
      const kw = this.state.searchKeyword;
      list = list.filter((apt) => {
        const codeMatch = apt.bookingCode ? apt.bookingCode.toLowerCase().includes(kw) : false;
        const nameMatch = apt.customerName ? apt.customerName.toLowerCase().includes(kw) : false;
        const phoneMatch = apt.phone ? apt.phone.includes(kw) : false;
        return codeMatch || nameMatch || phoneMatch;
      });
    }

    // Lọc theo ngày
    if (this.state.dateFilter) {
      list = list.filter((apt) => apt.appointmentDate === this.state.dateFilter);
    }

    // Lọc theo trạng thái
    if (this.state.statusFilter !== "all") {
      list = list.filter((apt) => apt.status === this.state.statusFilter);
    }

    // Lọc theo nhân viên
    if (this.state.staffFilter !== "all") {
      list = list.filter((apt) => apt.staffId === this.state.staffFilter);
    }

    // Sắp xếp
    list.sort((a, b) => {
      const dateA = `${a.appointmentDate}T${a.startTime}`;
      const dateB = `${b.appointmentDate}T${b.startTime}`;
      switch (this.state.sortBy) {
        case "date_asc":
          return dateA.localeCompare(dateB);
        case "date_desc":
          return dateB.localeCompare(dateA);
        case "price_desc":
          return (b.totalPrice || 0) - (a.totalPrice || 0);
        case "created_desc":
          return (b.createdAt || "").localeCompare(a.createdAt || "");
        default:
          return 0;
      }
    });

    return list;
  }

  getServicesText(apt) {
    // Ưu tiên đọc tên từ snapshot đông băng lúc đặt lịch
    if (Array.isArray(apt.servicesSnapshot) && apt.servicesSnapshot.length > 0) {
      return apt.servicesSnapshot.map((s) => s.name).join(", ");
    }
    // Fallback nếu lịch cũ chưa có snapshot
    if (Array.isArray(apt.serviceIds)) {
      return apt.serviceIds
        .map((id) => this.state.servicesMap.get(id)?.name || id)
        .join(", ");
    }
    return "Dịch vụ salon";
  }

  render() {
    if (!this.dom.tableBody) return;
    const filtered = this.getFilteredAppointments();

    if (this.dom.countText) {
      this.dom.countText.textContent = `Hiển thị ${filtered.length} / ${this.state.appointments.length} lịch hẹn`;
    }

    if (filtered.length === 0) {
      this.dom.tableBody.innerHTML = `
        <tr>
          <td colspan="8">
            <div class="empty-state">
              <div class="empty-state-icon">📅</div>
              <h3 style="font-size: var(--font-size-base); color: var(--color-charcoal-dark); margin-bottom: var(--space-2);">Không có lịch hẹn nào thỏa mãn bộ lọc</h3>
              <p style="font-size: var(--font-size-sm); color: var(--color-gray-500);">Thử đổi ngày, trạng thái hoặc xóa từ khóa tìm kiếm.</p>
            </div>
          </td>
        </tr>
      `;
      return;
    }

    this.dom.tableBody.innerHTML = filtered
      .map((apt) => {
        const staff = this.state.staffMap.get(apt.staffId);
        const staffName = staff ? (staff.fullName || staff.name) : (apt.staffId || "Chưa phân công");
        const statusCfg = STATUS_CONFIG[apt.status] || {
          label: apt.status,
          badgeClass: "badge-pending",
          quickAction: null
        };

        const servicesSummary = this.getServicesText(apt);
        const formattedDate = formatDate(apt.appointmentDate);
        const timeRange = `${apt.startTime} - ${apt.endTime}`;

        const safeCode = escapeHtml(apt.bookingCode || apt.id);
        const safeCustomer = escapeHtml(apt.customerName || "Khách");
        const safePhone = escapeHtml(apt.phone || "");
        const safeStaff = escapeHtml(staffName);
        const safeServices = escapeHtml(servicesSummary);
        const safeDate = escapeHtml(formattedDate);
        const safeTime = escapeHtml(timeRange);

        // Quick transition button
        let actionButtonsHtml = `
          <button type="button" class="btn btn-sm btn-outline btn-view-apt" data-id="${escapeHtml(apt.id)}" title="Xem chi tiết & chuyển trạng thái">
            👁 Chi tiết
          </button>
        `;

        if (statusCfg.quickAction) {
          actionButtonsHtml += `
            <button type="button" class="btn btn-sm ${statusCfg.quickAction.btnClass} btn-quick-transition" data-id="${escapeHtml(apt.id)}" data-next="${escapeHtml(statusCfg.quickAction.next)}">
              ${escapeHtml(statusCfg.quickAction.label)}
            </button>
          `;
        }

        if (apt.status !== "completed" && apt.status !== "cancelled") {
          actionButtonsHtml += `
            <button type="button" class="btn btn-sm btn-outline btn-quick-cancel" data-id="${escapeHtml(apt.id)}" style="color: var(--color-error); border-color: var(--color-gray-300);" title="Hủy lịch hẹn">
              ✕
            </button>
          `;
        }

        return `
          <tr data-appointment-id="${escapeHtml(apt.id)}">
            <td>
              <strong style="color: var(--color-gold); font-family: monospace; font-size: var(--font-size-sm);">${safeCode}</strong>
            </td>
            <td>
              <div style="font-weight: var(--font-weight-semibold); color: var(--color-charcoal-dark);">${safeCustomer}</div>
              <div style="font-size: var(--font-size-xs); color: var(--color-gray-500);">${safePhone}</div>
            </td>
            <td>
              <div class="service-meta-desc" style="max-width: 200px;" title="${safeServices}">${safeServices}</div>
              <div style="font-size: var(--font-size-xs); color: var(--color-gray-500);">⏱ ${Number(apt.totalDuration) || 0} phút</div>
            </td>
            <td>
              <span>👩‍💼 ${safeStaff}</span>
            </td>
            <td>
              <div style="font-weight: var(--font-weight-medium);">${safeDate}</div>
              <div style="font-size: var(--font-size-xs); color: var(--color-gold); font-weight: bold;">${safeTime}</div>
            </td>
            <td>
              <strong style="color: var(--color-success);">${formatCurrency(apt.totalPrice)}</strong>
            </td>
            <td>
              <span class="badge ${statusCfg.badgeClass}">${escapeHtml(statusCfg.label)}</span>
            </td>
            <td>
              <div class="action-buttons justify-center">
                ${actionButtonsHtml}
              </div>
            </td>
          </tr>
        `;
      })
      .join("");

    this.bindRowActions();
  }

  bindRowActions() {
    // Xem chi tiết
    this.dom.tableBody.querySelectorAll(".btn-view-apt").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = btn.dataset.id;
        this.openDetailModal(id);
      });
    });

    // Chuyển nhanh trạng thái
    this.dom.tableBody.querySelectorAll(".btn-quick-transition").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = btn.dataset.id;
        const next = btn.dataset.next;
        this.performTransition(id, next);
      });
    });

    // Nút hủy nhanh
    this.dom.tableBody.querySelectorAll(".btn-quick-cancel").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = btn.dataset.id;
        this.openQuickCancelModal(id);
      });
    });
  }

  openDetailModal(id) {
    const apt = store.appointments.getById(id);
    if (!apt) {
      toast.error("Không tìm thấy thông tin lịch hẹn.");
      return;
    }

    this.state.selectedAppointmentId = id;

    // Điền thông tin cơ bản
    this.dom.detailBookingCode.textContent = `MÃ LỊCH HẸN: ${apt.bookingCode || apt.id}`;
    this.dom.detailCustomerName.textContent = apt.customerName;
    this.dom.detailCustomerPhone.textContent = apt.phone;
    this.dom.detailCustomerEmail.textContent = apt.email || "Không có";

    const staff = this.state.staffMap.get(apt.staffId);
    this.dom.detailStaffName.textContent = staff ? `${staff.fullName || staff.name} (${staff.position || staff.role || "KTV"})` : (apt.staffId || "Chưa phân công");

    if (apt.notes) {
      this.dom.detailCustomerNotes.textContent = apt.notes;
      this.dom.detailNotesWrap.classList.remove("d-none");
    } else {
      this.dom.detailNotesWrap.classList.add("d-none");
    }

    this.dom.detailDatetimeBadge.textContent = `📅 ${formatDate(apt.appointmentDate)} | ⏰ ${apt.startTime} - ${apt.endTime}`;

    // Render danh sách dịch vụ (bảo toàn giá cố định tại thời điểm đặt)
    let servicesHtml = "";
    if (Array.isArray(apt.servicesSnapshot) && apt.servicesSnapshot.length > 0) {
      servicesHtml = apt.servicesSnapshot
        .map(
          (s) => `
            <div style="display: flex; justify-content: space-between; align-items: center; padding: var(--space-2) 0; border-bottom: 1px dashed var(--color-gray-200); font-size: var(--font-size-sm);">
              <div>
                <strong>${escapeHtml(s.name)}</strong>
                <span class="text-muted" style="font-size: var(--font-size-xs); margin-left: var(--space-2);">⏱ ${Number(s.duration) || 0} phút</span>
              </div>
              <strong style="color: var(--color-charcoal-dark);">${formatCurrency(s.price)}</strong>
            </div>
          `
        )
        .join("");
    } else if (Array.isArray(apt.serviceIds)) {
      servicesHtml = apt.serviceIds
        .map((srvId) => {
          const s = this.state.servicesMap.get(srvId);
          const name = s ? s.name : srvId;
          const price = s ? formatCurrency(s.price) : "";
          const dur = s ? `⏱ ${Number(s.duration) || 0} phút` : "";
          return `
            <div style="display: flex; justify-content: space-between; align-items: center; padding: var(--space-2) 0; border-bottom: 1px dashed var(--color-gray-200); font-size: var(--font-size-sm);">
              <div><strong>${escapeHtml(name)}</strong> <span class="text-muted" style="font-size: var(--font-size-xs); margin-left: var(--space-2);">${dur}</span></div>
              <strong style="color: var(--color-charcoal-dark);">${price}</strong>
            </div>
          `;
        })
        .join("");
    }
    this.dom.detailServicesList.innerHTML = servicesHtml;

    this.dom.detailTotalDuration.textContent = `${apt.totalDuration} phút`;
    this.dom.detailTotalPrice.textContent = formatCurrency(apt.totalPrice);

    // Trạng thái hiện tại
    const currentCfg = STATUS_CONFIG[apt.status] || { label: apt.status, badgeClass: "badge-pending" };
    this.dom.detailCurrentStatusBadge.innerHTML = `<span class="badge ${currentCfg.badgeClass}">${currentCfg.label}</span>`;

    // Cấu hình quy trình chuyển trạng thái (Strict Workflow Transitions)
    const allowedNext = store.appointments.getNextValidStatuses(apt.status);

    if (allowedNext.length === 0) {
      // Trạng thái kết thúc (completed hoặc cancelled)
      this.dom.workflowControlArea.classList.add("d-none");
      this.dom.workflowTerminalNotice.classList.remove("d-none");
      this.dom.terminalStatusName.textContent = currentCfg.label;
    } else {
      this.dom.workflowControlArea.classList.remove("d-none");
      this.dom.workflowTerminalNotice.classList.add("d-none");

      this.dom.selectNextStatus.innerHTML = allowedNext
        .map((st) => {
          const cfg = STATUS_CONFIG[st];
          return `<option value="${st}">${cfg ? cfg.label : st}</option>`;
        })
        .join("");

      // Ẩn lý do hủy lúc đầu
      this.dom.cancelReasonGroup.classList.add("d-none");
      if (this.dom.inputCancelReason) this.dom.inputCancelReason.value = "";

      if (allowedNext[0] === "cancelled") {
        this.dom.cancelReasonGroup.classList.remove("d-none");
      }

      this.dom.workflowHint.textContent = `Chỉ cho phép chuyển sang: ${allowedNext
        .map((s) => STATUS_CONFIG[s]?.label || s)
        .join(" hoặc ")}`;
    }

    this.dom.modalDetail.classList.remove("d-none");
  }

  closeDetailModal() {
    this.dom.modalDetail.classList.add("d-none");
    this.state.selectedAppointmentId = null;
  }

  handleApplyTransition() {
    if (!this.state.selectedAppointmentId) return;

    const nextStatus = this.dom.selectNextStatus.value;
    const reason = this.dom.inputCancelReason ? this.dom.inputCancelReason.value.trim() : "";

    this.performTransition(this.state.selectedAppointmentId, nextStatus, reason, () => {
      this.closeDetailModal();
    });
  }

  performTransition(appointmentId, nextStatus, reason = "", onSuccess = null) {
    const apt = store.appointments.getById(appointmentId);
    if (!apt) return;

    const result = store.appointments.transitionStatus(appointmentId, nextStatus, reason);

    if (result.success) {
      const nextLabel = STATUS_CONFIG[nextStatus]?.label || nextStatus;
      toast.success(`Đã chuyển trạng thái lịch hẹn "${apt.bookingCode}" sang "${nextLabel}".`);

      if (nextStatus === "cancelled") {
        toast.info("Khung giờ của lịch hẹn đã được giải phóng trên hệ thống Đặt lịch.");
      }

      this.loadData();
      this.render();

      if (typeof onSuccess === "function") onSuccess();
    } else {
      toast.error(result.message || "Không thể chuyển trạng thái lịch hẹn.");
    }
  }

  openQuickCancelModal(id) {
    const apt = store.appointments.getById(id);
    if (!apt) return;

    this.state.quickCancelId = id;
    this.dom.quickCancelCode.textContent = apt.bookingCode || apt.id;
    if (this.dom.quickCancelReason) this.dom.quickCancelReason.value = "";

    this.dom.modalQuickCancel.classList.remove("d-none");
  }

  closeQuickCancelModal() {
    this.dom.modalQuickCancel.classList.add("d-none");
    this.state.quickCancelId = null;
  }

  handleConfirmQuickCancel() {
    if (!this.state.quickCancelId) return;

    const reason = this.dom.quickCancelReason ? this.dom.quickCancelReason.value.trim() : "";
    this.performTransition(this.state.quickCancelId, "cancelled", reason, () => {
      this.closeQuickCancelModal();
    });
  }
}

// Khởi tạo controller khi DOM sẵn sàng
document.addEventListener("DOMContentLoaded", () => {
  const page = new AppointmentsPageController();
  page.init();
});
