/**
 * BONG BEAUTY SALON — ADMIN STAFF MANAGEMENT PAGE CONTROLLER
 * Phạm vi: Giao diện Quản trị Chuyên viên (Staff Management & Working Hours)
 * Mục đích: Quản lý kỹ thuật viên, ca làm việc, giờ nghỉ giữa ca, ngày nghỉ cố định,
 *           chuyên môn dịch vụ và kiểm tra xung đột với lịch hẹn đã đặt.
 */

import { store } from "../core/store.js";
import { toast } from "../components/toast.js";
import { escapeHtml } from "../utils/helpers.js";
import { initI18n, t } from "../locales/i18n.js";

const DAY_LABELS = {
  1: "Thứ 2",
  2: "Thứ 3",
  3: "Thứ 4",
  4: "Thứ 5",
  5: "Thứ 6",
  6: "Thứ 7",
  0: "Chủ nhật"
};

class StaffPageController {
  constructor() {
    this.state = {
      staffList: [],
      servicesList: [],
      searchKeyword: "",
      statusFilter: "all",
      selectedStaffId: null,
      targetDeleteId: null,
      confirmedConflict: false
    };

    this.dom = {};
  }

  init() {
    initI18n();
    this.cacheDom();
    this.bindEvents();
    this.loadData();
    this.render();
  }

  cacheDom() {
    this.dom = {
      tableBody: document.getElementById("staff-table-body"),
      countText: document.getElementById("staff-count-text"),
      searchInput: document.getElementById("staff-search-input"),
      statusFilter: document.getElementById("staff-status-filter"),
      btnAddStaff: document.getElementById("btn-add-staff"),

      // Staff Modal
      modalStaff: document.getElementById("modal-staff"),
      modalStaffTitle: document.getElementById("modal-staff-title"),
      staffForm: document.getElementById("staff-form"),
      staffIdInput: document.getElementById("staff-id-input"),
      staffNameInput: document.getElementById("staff-name-input"),
      staffPhoneInput: document.getElementById("staff-phone-input"),
      staffPositionInput: document.getElementById("staff-position-input"),
      staffStatusInput: document.getElementById("staff-status-input"),
      staffShiftStart: document.getElementById("staff-shift-start"),
      staffShiftEnd: document.getElementById("staff-shift-end"),
      staffBreakStart: document.getElementById("staff-break-start"),
      staffBreakEnd: document.getElementById("staff-break-end"),
      daysOffGroup: document.getElementById("days-off-checkbox-group"),
      servicesChecklist: document.getElementById("staff-services-checklist"),
      conflictAlert: document.getElementById("staff-conflict-alert"),
      conflictCount: document.getElementById("conflict-count"),
      conflictList: document.getElementById("conflict-list"),
      btnCloseStaffModal: document.getElementById("btn-close-staff-modal"),
      btnCancelStaffModal: document.getElementById("btn-cancel-staff-modal"),
      btnSubmitStaff: document.getElementById("btn-submit-staff"),

      // Validation Errors
      errorName: document.getElementById("error-staff-name"),
      errorPhone: document.getElementById("error-staff-phone"),
      errorPosition: document.getElementById("error-staff-position"),
      errorHours: document.getElementById("error-staff-hours"),
      errorServices: document.getElementById("error-staff-services"),

      // Delete Modal
      modalDeleteStaff: document.getElementById("modal-delete-staff"),
      deleteStaffMsg: document.getElementById("delete-staff-msg"),
      deleteStaffWarning: document.getElementById("delete-staff-warning"),
      deleteStaffUpcomingAlert: document.getElementById("delete-staff-upcoming-alert"),
      deleteUpcomingCount: document.getElementById("delete-upcoming-count"),
      btnCloseDeleteStaff: document.getElementById("btn-close-delete-staff"),
      btnCancelDeleteStaff: document.getElementById("btn-cancel-delete-staff"),
      btnConfirmDeleteStaff: document.getElementById("btn-confirm-delete-staff")
    };
  }

  loadData() {
    this.state.staffList = store.staff.getAll(false);
    this.state.servicesList = store.services.getAll(false);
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

    // Status filter
    this.dom.statusFilter?.addEventListener("change", (e) => {
      this.state.statusFilter = e.target.value;
      this.render();
    });

    // Button Add Staff
    this.dom.btnAddStaff?.addEventListener("click", () => {
      this.openCreateModal();
    });

    // Close Staff Modal
    this.dom.btnCloseStaffModal?.addEventListener("click", () => this.closeStaffModal());
    this.dom.btnCancelStaffModal?.addEventListener("click", () => this.closeStaffModal());

    // Submit Staff Form
    this.dom.staffForm?.addEventListener("submit", (e) => {
      e.preventDefault();
      this.handleSubmitStaff();
    });

    // Close Delete Modal
    this.dom.btnCloseDeleteStaff?.addEventListener("click", () => this.closeDeleteModal());
    this.dom.btnCancelDeleteStaff?.addEventListener("click", () => this.closeDeleteModal());

    // Confirm Delete
    this.dom.btnConfirmDeleteStaff?.addEventListener("click", () => {
      this.handleConfirmDelete();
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
      if (e.detail?.key === store.staff.storageKey || e.detail?.key === "ALL") {
        this.loadData();
        this.render();
      }
    });
  }

  getFilteredStaff() {
    let list = [...this.state.staffList];

    if (this.state.searchKeyword) {
      const kw = this.state.searchKeyword;
      list = list.filter((stf) => {
        const nameMatch = (stf.fullName || stf.name || "").toLowerCase().includes(kw);
        const posMatch = (stf.position || "").toLowerCase().includes(kw);
        const phoneMatch = (stf.phone || "").includes(kw);
        return nameMatch || posMatch || phoneMatch;
      });
    }

    if (this.state.statusFilter !== "all") {
      list = list.filter((stf) => stf.status === this.state.statusFilter);
    }

    return list;
  }

  renderServicesChecklist(assignedIds = []) {
    if (!this.dom.servicesChecklist) return;

    if (this.state.servicesList.length === 0) {
      this.dom.servicesChecklist.innerHTML = `<span class="text-muted" style="font-size: var(--font-size-xs);">Chưa có dịch vụ nào trong hệ thống.</span>`;
      return;
    }

    this.dom.servicesChecklist.innerHTML = this.state.servicesList
      .map((srv) => {
        const isChecked = assignedIds.includes(srv.id);
        const safeId = escapeHtml(srv.id);
        const safeName = escapeHtml(srv.name || "Dịch vụ");
        const safeCat = escapeHtml(srv.category || "");
        return `
          <label style="display: flex; align-items: center; justify-content: space-between; padding: var(--space-2) 0; border-bottom: 1px dashed var(--color-gray-100); font-size: var(--font-size-xs); cursor: pointer;">
            <div style="display: flex; align-items: center; gap: var(--space-2);">
              <input type="checkbox" name="assigned-service" value="${safeId}" ${isChecked ? "checked" : ""}>
              <strong>${safeName}</strong>
            </div>
            <span class="text-muted">⏱ ${Number(srv.duration) || 0}p | ${safeCat}</span>
          </label>
        `;
      })
      .join("");
  }

  render() {
    if (!this.dom.tableBody) return;
    const filtered = this.getFilteredStaff();

    if (this.dom.countText) {
      this.dom.countText.textContent = `Hiển thị ${filtered.length} / ${this.state.staffList.length} chuyên viên`;
    }

    if (filtered.length === 0) {
      this.dom.tableBody.innerHTML = `
        <tr>
          <td colspan="8">
            <div class="empty-state">
              <div class="empty-state-icon">👩‍💼</div>
              <h3 style="font-size: var(--font-size-base); color: var(--color-charcoal-dark); margin-bottom: var(--space-2);">Không tìm thấy chuyên viên nào</h3>
              <p style="font-size: var(--font-size-sm); color: var(--color-gray-500);">Thử đổi từ khóa tìm kiếm hoặc điều chỉnh bộ lọc trạng thái.</p>
            </div>
          </td>
        </tr>
      `;
      return;
    }

    const servicesMap = new Map(this.state.servicesList.map((s) => [s.id, s.name]));

    this.dom.tableBody.innerHTML = filtered
      .map((stf) => {
        const fullName = stf.fullName || stf.name || "Kỹ thuật viên";
        const initials = fullName
          .split(" ")
          .map((w) => w[0])
          .join("")
          .slice(-2);
        const isActive = stf.status === "active";
        const statusBadge = isActive
          ? `<span class="badge badge-confirmed">Đang làm việc</span>`
          : `<span class="badge badge-cancelled">Tạm ngưng</span>`;

        // Chuyên môn
        const assignedNames = Array.isArray(stf.assignedServiceIds)
          ? stf.assignedServiceIds.map((id) => servicesMap.get(id) || id).join(", ")
          : "Chưa phân công";

        // Ca làm & Giờ nghỉ
        const shiftStr = `${stf.workingHours?.start || "09:00"} - ${stf.workingHours?.end || "18:00"}`;
        const breakStr = stf.breakTime?.start ? `Nghỉ: ${stf.breakTime.start} - ${stf.breakTime.end}` : "Không nghỉ trưa";

        // Ngày nghỉ tuần
        const daysOffStr = Array.isArray(stf.daysOff) && stf.daysOff.length > 0
          ? stf.daysOff.map((d) => DAY_LABELS[d] || `T${d}`).join(", ")
          : "Không nghỉ cố định";

        const safeId = escapeHtml(stf.id);
        const safeName = escapeHtml(fullName);
        const safePhone = escapeHtml(stf.phone || "Chưa có SĐT");
        const safePosition = escapeHtml(stf.position || "Kỹ thuật viên");
        const safeAssigned = escapeHtml(assignedNames);
        const safeShift = escapeHtml(shiftStr);
        const safeBreak = escapeHtml(breakStr);
        const safeDaysOff = escapeHtml(daysOffStr);
        const safeInitials = escapeHtml(initials);

        return `
          <tr data-staff-id="${safeId}">
            <td>
              <div style="width: 44px; height: 44px; border-radius: var(--radius-full); background: var(--color-gold-light, #F4EBE1); color: var(--color-gold); display: flex; align-items: center; justify-content: center; font-weight: bold; font-size: var(--font-size-sm); border: 1px solid var(--color-gold);">
                ${safeInitials}
              </div>
            </td>
            <td>
              <div style="font-weight: var(--font-weight-semibold); color: var(--color-charcoal-dark);">${safeName}</div>
              <div style="font-size: var(--font-size-xs); color: var(--color-gray-500);">${safePhone}</div>
            </td>
            <td>
              <span class="badge badge-pending" style="font-size: 11px;">${safePosition}</span>
            </td>
            <td>
              <div class="service-meta-desc" style="max-width: 220px;" title="${safeAssigned}">${safeAssigned}</div>
            </td>
            <td>
              <div style="font-weight: var(--font-weight-medium);">${safeShift}</div>
              <div style="font-size: var(--font-size-xs); color: var(--color-gray-500);">${safeBreak}</div>
            </td>
            <td>
              <span style="font-size: var(--font-size-xs); font-weight: var(--font-weight-medium); color: var(--color-charcoal);">${safeDaysOff}</span>
            </td>
            <td>
              ${statusBadge}
            </td>
            <td>
              <div class="action-buttons justify-center">
                <button type="button" class="btn btn-sm btn-outline btn-edit-staff" data-id="${safeId}" title="Chỉnh sửa hồ sơ và ca làm">
                  ✏️ Sửa
                </button>
                <button type="button" class="btn btn-sm btn-outline btn-toggle-staff" data-id="${safeId}" title="${isActive ? 'Tạm ngưng làm việc' : 'Kích hoạt lại'}">
                  ${isActive ? "⏸ Tắt" : "▶ Bật"}
                </button>
                <button type="button" class="btn btn-sm btn-danger btn-delete-staff" data-id="${safeId}" title="Xóa chuyên viên">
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
    // Sửa chuyên viên
    this.dom.tableBody.querySelectorAll(".btn-edit-staff").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = btn.dataset.id;
        this.openEditModal(id);
      });
    });

    // Bật/Tắt trạng thái nhanh
    this.dom.tableBody.querySelectorAll(".btn-toggle-staff").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = btn.dataset.id;
        const res = store.staff.toggleStatus(id);
        if (res.success) {
          const updated = res.staff;
          const statusText = updated.status === "active" ? "Đã kích hoạt làm việc" : "Đã chuyển sang tạm ngưng";
          toast.success(`${updated.fullName || updated.name}: ${statusText}`);
          this.loadData();
          this.render();
        } else {
          if (res.reason === "has_upcoming") {
            toast.error(
              `Không thể tạm ngưng: Chuyên viên còn ${res.upcomingCount} lịch hẹn sắp tới chưa phục vụ! Vui lòng vào Quản lý Lịch hẹn để điều chuyển hoặc hủy lịch trước.`
            );
          } else {
            toast.error("Không thể thay đổi trạng thái chuyên viên.");
          }
        }
      });
    });

    // Xóa chuyên viên
    this.dom.tableBody.querySelectorAll(".btn-delete-staff").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = btn.dataset.id;
        this.openDeleteModal(id);
      });
    });
  }

  openCreateModal() {
    this.resetStaffForm();
    this.state.selectedStaffId = null;
    this.state.confirmedConflict = false;
    this.dom.modalStaffTitle.textContent = "Thêm Kỹ Thuật Viên Mới";
    this.dom.staffIdInput.value = "";
    this.dom.staffStatusInput.value = "active";
    this.dom.staffShiftStart.value = "09:00";
    this.dom.staffShiftEnd.value = "18:00";
    this.dom.staffBreakStart.value = "12:00";
    this.dom.staffBreakEnd.value = "13:00";

    this.renderServicesChecklist([]);
    this.dom.modalStaff.classList.remove("d-none");
    this.dom.staffNameInput.focus();
  }

  openEditModal(id) {
    const stf = store.staff.getById(id);
    if (!stf) {
      toast.error("Không tìm thấy thông tin kỹ thuật viên.");
      return;
    }

    this.resetStaffForm();
    this.state.selectedStaffId = id;
    this.state.confirmedConflict = false;
    this.dom.modalStaffTitle.textContent = "Chỉnh sửa Kỹ Thuật Viên";
    this.dom.staffIdInput.value = stf.id;
    this.dom.staffNameInput.value = stf.fullName || stf.name || "";
    this.dom.staffPhoneInput.value = stf.phone || "";
    this.dom.staffPositionInput.value = stf.position || "";
    this.dom.staffStatusInput.value = stf.status || "active";

    this.dom.staffShiftStart.value = stf.workingHours?.start || "09:00";
    this.dom.staffShiftEnd.value = stf.workingHours?.end || "18:00";
    this.dom.staffBreakStart.value = stf.breakTime?.start || "";
    this.dom.staffBreakEnd.value = stf.breakTime?.end || "";

    // Set daysOff checkboxes
    const daysOffSet = new Set(Array.isArray(stf.daysOff) ? stf.daysOff : []);
    this.dom.daysOffGroup.querySelectorAll('input[type="checkbox"]').forEach((cb) => {
      cb.checked = daysOffSet.has(Number(cb.value));
    });

    // Render assigned services checklist
    this.renderServicesChecklist(Array.isArray(stf.assignedServiceIds) ? stf.assignedServiceIds : []);

    this.dom.modalStaff.classList.remove("d-none");
    this.dom.staffNameInput.focus();
  }

  closeStaffModal() {
    this.dom.modalStaff.classList.add("d-none");
    this.resetStaffForm();
  }

  resetStaffForm() {
    this.dom.staffForm.reset();
    this.dom.staffIdInput.value = "";
    this.dom.errorName.classList.add("d-none");
    this.dom.errorPhone.classList.add("d-none");
    this.dom.errorPosition.classList.add("d-none");
    this.dom.errorHours.classList.add("d-none");
    this.dom.errorServices.classList.add("d-none");
    this.dom.conflictAlert.classList.add("d-none");
    this.dom.conflictList.innerHTML = "";
    this.state.confirmedConflict = false;
  }

  handleSubmitStaff() {
    const id = this.dom.staffIdInput.value.trim();
    const fullName = this.dom.staffNameInput.value.trim();
    const phone = this.dom.staffPhoneInput.value.trim();
    const position = this.dom.staffPositionInput.value.trim();
    const status = this.dom.staffStatusInput.value;
    const shiftStart = this.dom.staffShiftStart.value;
    const shiftEnd = this.dom.staffShiftEnd.value;
    const breakStart = this.dom.staffBreakStart.value;
    const breakEnd = this.dom.staffBreakEnd.value;

    // Lấy các ngày nghỉ được chọn
    const daysOff = Array.from(this.dom.daysOffGroup.querySelectorAll('input[type="checkbox"]:checked')).map((cb) =>
      Number(cb.value)
    );

    // Lấy các dịch vụ chuyên môn được chọn
    const assignedServiceIds = Array.from(
      this.dom.servicesChecklist.querySelectorAll('input[type="checkbox"]:checked')
    ).map((cb) => cb.value);

    // Validation
    let isValid = true;

    if (!fullName || fullName.length < 3) {
      this.dom.errorName.classList.remove("d-none");
      isValid = false;
    } else {
      this.dom.errorName.classList.add("d-none");
    }

    const cleanPhone = phone.replace(/\D/g, "");
    if (!cleanPhone || cleanPhone.length !== 10) {
      this.dom.errorPhone.classList.remove("d-none");
      isValid = false;
    } else {
      this.dom.errorPhone.classList.add("d-none");
    }

    if (!position) {
      this.dom.errorPosition.classList.remove("d-none");
      isValid = false;
    } else {
      this.dom.errorPosition.classList.add("d-none");
    }

    if (!shiftStart || !shiftEnd || shiftStart >= shiftEnd) {
      this.dom.errorHours.classList.remove("d-none");
      isValid = false;
    } else {
      this.dom.errorHours.classList.add("d-none");
    }

    if (assignedServiceIds.length === 0) {
      this.dom.errorServices.classList.remove("d-none");
      isValid = false;
    } else {
      this.dom.errorServices.classList.add("d-none");
    }

    if (!isValid) return;

    const workingHours = { start: shiftStart, end: shiftEnd };
    const breakTime = breakStart && breakEnd ? { start: breakStart, end: breakEnd } : null;

    // Kiểm tra xung đột với lịch hẹn hiện có nếu đang sửa hồ sơ chuyên viên
    if (id) {
      const conflictResult = store.staff.checkScheduleConflict(id, {
        workingHours,
        breakTime,
        daysOff,
        assignedServiceIds
      });

      if (conflictResult.hasConflict) {
        this.dom.conflictCount.textContent = conflictResult.conflicts.length;
        this.dom.conflictList.innerHTML = conflictResult.conflicts
          .map(
            (c) => `
              <li>
                Lịch <strong>${escapeHtml(c.appointment.bookingCode)}</strong> (${escapeHtml(c.appointment.appointmentDate)} ${escapeHtml(c.appointment.startTime)}-${escapeHtml(c.appointment.endTime)}): ${escapeHtml(c.reason)}
              </li>
            `
          )
          .join("");
        this.dom.conflictAlert.classList.remove("d-none");
        toast.error(
          `Chặn lưu thay đổi: Phát hiện ${conflictResult.conflicts.length} lịch hẹn xung đột! Mày phải vào Quản lý Lịch hẹn để điều chuyển hoặc hủy các lịch này trước khi cập nhật ca làm.`
        );
        return; // Chặn tuyệt đối, không cho phép lưu đè khi có xung đột
      } else {
        this.dom.conflictAlert.classList.add("d-none");
      }
    }

    if (id) {
      // Cập nhật
      const updated = store.staff.update(id, {
        fullName,
        phone,
        position,
        status,
        workingHours,
        breakTime,
        daysOff,
        assignedServiceIds
      });

      if (updated) {
        toast.success(`Đã cập nhật thông tin chuyên viên "${fullName}".`);
      } else {
        toast.error("Không thể cập nhật chuyên viên.");
      }
    } else {
      // Thêm mới
      const newId = `stf_${Date.now()}`;
      const created = store.staff.create({
        id: newId,
        fullName,
        phone,
        position,
        status,
        workingHours,
        breakTime,
        daysOff,
        assignedServiceIds
      });

      if (created) {
        toast.success(`Đã thêm chuyên viên "${fullName}".`);
      } else {
        toast.error("Không thể thêm chuyên viên.");
      }
    }

    this.closeStaffModal();
    this.loadData();
    this.render();
  }

  openDeleteModal(id) {
    const stf = store.staff.getById(id);
    if (!stf) return;

    this.state.targetDeleteId = id;
    const name = stf.fullName || stf.name || "Chuyên viên";
    const isReferenced = store.staff.isReferenced(id);
    const upcoming = store.staff.getUpcomingAppointments(id);

    this.dom.deleteStaffMsg.innerHTML = `Mày có chắc chắn muốn xóa chuyên viên <strong>${escapeHtml(name)}</strong>?`;

    if (isReferenced) {
      this.dom.deleteStaffWarning.classList.remove("d-none");
      this.dom.btnConfirmDeleteStaff.textContent = "Xác nhận Tạm ngưng (Xóa mềm)";
    } else {
      this.dom.deleteStaffWarning.classList.add("d-none");
      this.dom.btnConfirmDeleteStaff.textContent = "Xóa vĩnh viễn";
    }

    if (upcoming.length > 0) {
      this.dom.deleteUpcomingCount.textContent = upcoming.length;
      this.dom.deleteStaffUpcomingAlert.classList.remove("d-none");
      this.dom.btnConfirmDeleteStaff.disabled = true;
      this.dom.btnConfirmDeleteStaff.style.opacity = "0.5";
      this.dom.btnConfirmDeleteStaff.style.cursor = "not-allowed";
      this.dom.btnConfirmDeleteStaff.title = "Không thể xóa: Chuyên viên còn lịch hẹn chưa giải quyết!";
    } else {
      this.dom.deleteStaffUpcomingAlert.classList.add("d-none");
      this.dom.btnConfirmDeleteStaff.disabled = false;
      this.dom.btnConfirmDeleteStaff.style.opacity = "1";
      this.dom.btnConfirmDeleteStaff.style.cursor = "pointer";
      this.dom.btnConfirmDeleteStaff.title = "";
    }

    this.dom.modalDeleteStaff.classList.remove("d-none");
  }

  closeDeleteModal() {
    this.dom.modalDeleteStaff.classList.add("d-none");
    this.state.targetDeleteId = null;
  }

  handleConfirmDelete() {
    if (!this.state.targetDeleteId) return;

    const stf = store.staff.getById(this.state.targetDeleteId);
    const name = stf ? stf.fullName || stf.name : "Chuyên viên";
    const result = store.staff.deleteStaff(this.state.targetDeleteId);

    if (result.success) {
      if (result.softDeleted) {
        toast.info(`Chuyên viên "${name}" đã được chuyển sang trạng thái Tạm ngưng (Xóa mềm) để bảo toàn lịch sử.`);
      } else {
        toast.success(`Đã xóa vĩnh viễn chuyên viên "${name}".`);
      }
    } else {
      if (result.reason === "has_upcoming") {
        toast.error(`Không thể xóa: Chuyên viên còn ${result.upcomingCount} lịch hẹn sắp tới chưa phục vụ! Vui lòng điều chuyển lịch trước.`);
      } else {
        toast.error("Không thể xóa chuyên viên.");
      }
    }

    this.closeDeleteModal();
    this.loadData();
    this.render();
  }
}

// Khởi tạo controller khi DOM sẵn sàng
document.addEventListener("DOMContentLoaded", () => {
  const page = new StaffPageController();
  page.init();
});
