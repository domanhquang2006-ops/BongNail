/**
 * BONG BEAUTY SALON — SPA STAFF PAGE MODULE (VANILLA JS ES6)
 * Phạm vi: Khu vực Quản trị Admin — Quản lý Kỹ thuật viên & Ca làm việc
 * Mục đích:
 *   - Triển khai chuẩn vòng đời Page Module (mount / unmount).
 *   - Quản lý hủy sự kiện sạch sẽ bằng AbortController.
 *   - Quản lý khóa cuộn tập trung bằng ScrollLockManager.
 *   - Bảo tồn 100% nghiệp vụ CRUD: Thêm, sửa, tìm kiếm debounce, lọc trạng thái,
 *     thiết lập ca làm việc, giờ nghỉ trưa, ngày nghỉ cố định, chuyên môn dịch vụ.
 *   - Ràng buộc toàn vẹn lịch hẹn:
 *     + Kiểm tra và chặn xung đột ca làm/ngày nghỉ/dịch vụ khi đang có lịch hẹn tương lai.
 *     + Chặn tạm ngưng làm việc nếu còn lịch hẹn tương lai chưa phục vụ.
 *     + Xóa an toàn: Xóa mềm (Tạm ngưng) nếu đã có tham chiếu lịch sử, chặn xóa nếu còn lịch sắp tới.
 *   - Trợ năng Modal A11y (Tab/Shift+Tab trap, Escape, Focus restoration).
 */

import { store } from "../../core/store.js";
import { escapeHtml, createModalA11y, guardAsyncMethods } from "../../utils/helpers.js";
import { t, translatePage } from "../../locales/i18n.js";
import { toast } from "../../components/toast.js";
import { scrollLockManager } from "../../utils/scroll-lock.js";
import { staffAccountService } from "../../services/staff-account.service.js";

const DAY_LABELS = {
  1: "Thứ 2",
  2: "Thứ 3",
  3: "Thứ 4",
  4: "Thứ 5",
  5: "Thứ 6",
  6: "Thứ 7",
  0: "Chủ nhật"
};

export class StaffPageModule {
  constructor() {
    this.state = {
      staffList: [],
      servicesList: [],
      searchKeyword: "",
      statusFilter: "all",
      selectedStaffId: null,
      targetDeleteId: null,
      confirmedConflict: false,
      // staffId -> tài khoản đăng nhập đang gắn với thợ (chỉ chế độ Supabase)
      staffAccounts: new Map()
    };

    this.dom = {};
    this.abortController = null;
    this.searchDebounceTimer = null;
    this.container = null;
    this.staffModalA11y = null;
    this.deleteModalA11y = null;
  }

  getTitle() {
    return t("nav.staff") || "Quản lý Kỹ thuật viên & Ca làm việc — BongBeauty Admin";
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
    this.render();
    this.loadStaffAccounts();
  }

  unmount() {
    // 1. Đóng và dọn dẹp các modal nếu đang mở
    if (this.staffModalA11y) {
      this.staffModalA11y.close();
      this.staffModalA11y = null;
    }
    if (this.deleteModalA11y) {
      this.deleteModalA11y.close();
      this.deleteModalA11y = null;
    }

    // 2. Mở khóa cuộn an toàn
    scrollLockManager.releaseByPrefix("admin-staff");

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
      <!-- Breadcrumb & Title Area -->
      <div class="admin-header-block">
        <div>
          <div style="font-size: var(--font-size-xs); color: var(--color-gray-500); margin-bottom: var(--space-1);">
            <a href="/admin/index.html" style="color: var(--color-gray-500); text-decoration: none;">Tổng quan</a> &sol; Chuyên viên & Ca làm việc
          </div>
          <h1 style="font-size: var(--font-size-2xl); font-weight: var(--font-weight-bold); color: var(--color-charcoal-dark); margin: 0;">
            Quản lý Kỹ thuật viên &amp; Ca làm việc
          </h1>
        </div>
      </div>

      <!-- Toolbar: Search, Filters, and Add Button -->
      <div class="admin-toolbar">
        <div class="toolbar-group">
          <div class="search-input-wrap">
            <span class="search-icon" aria-hidden="true">🔍</span>
            <input type="text" id="staff-search-input" placeholder="Tìm theo tên, SĐT hoặc chức danh..." aria-label="Tìm kiếm chuyên viên">
          </div>

          <select id="staff-status-filter" class="filter-select" aria-label="Lọc theo trạng thái làm việc">
            <option value="all">Tất cả trạng thái</option>
            <option value="active">Đang làm việc</option>
            <option value="inactive">Tạm ngưng / Nghỉ phép</option>
          </select>

          <button type="button" id="btn-clear-staff-filters" class="btn btn-sm btn-outline" data-i18n="common.resetFiltersTitle" data-i18n-attr="title" aria-label="Đặt lại bộ lọc">
            <span>🔄</span> <span data-i18n="common.clearFilters">${t("common.clearFilters")}</span>
          </button>
        </div>

        <button type="button" class="btn btn-primary" id="btn-add-staff">
          <span>+</span> Thêm Kỹ Thuật Viên
        </button>
      </div>

      <!-- Data Table Container -->
      <div class="admin-card" style="padding: 0; overflow: hidden;">
        <div class="admin-table-wrap">
          <table class="admin-table">
            <thead>
              <tr>
                <th style="width: 60px;">Ảnh</th>
                <th>Họ và Tên</th>
                <th style="width: 140px;">Vị trí</th>
                <th>Chuyên môn (Dịch vụ)</th>
                <th style="width: 150px;">Ca làm việc</th>
                <th style="width: 120px;">Nghỉ cố định</th>
                <th style="width: 130px;">Trạng thái</th>
                <th style="width: 180px; text-align: center;">Thao tác</th>
              </tr>
            </thead>
            <tbody id="staff-table-body">
              <!-- Render động bởi StaffPageModule -->
            </tbody>
          </table>
        </div>
        
        <div style="padding: var(--space-4) var(--space-6); background: #FFFFFF; border-top: 1px solid var(--color-gray-200); display: flex; justify-content: space-between; align-items: center; font-size: var(--font-size-xs); color: var(--color-gray-500);">
          <div id="staff-count-text">Hiển thị 0 chuyên viên</div>
          <div>Hệ thống Quản lý Salon BongBeauty &copy; 2026</div>
        </div>
      </div>

      <!-- Modal Thêm / Chỉnh Sửa Kỹ Thuật Viên -->
      <div class="modal-overlay d-none" id="modal-staff" role="dialog" aria-modal="true" aria-labelledby="modal-staff-title">
        <div class="modal-container" style="max-width: 680px;">
          <div class="modal-header">
            <h3 class="modal-title" id="modal-staff-title">Thêm Kỹ Thuật Viên Mới</h3>
            <button type="button" class="modal-close-btn" id="btn-close-staff-modal" aria-label="Đóng">&times;</button>
          </div>

          <form id="staff-form" novalidate>
            <input type="hidden" id="staff-id-input" value="">

            <div class="modal-body" style="max-height: 75vh; overflow-y: auto;">
              
              <!-- Thông tin cá nhân -->
              <div style="display: grid; grid-template-columns: 1fr 1fr; gap: var(--space-4);">
                <div class="form-group">
                  <label class="form-label required" for="staff-name-input">Họ và Tên</label>
                  <input type="text" id="staff-name-input" class="form-control" placeholder="Ví dụ: Nguyễn Thị Ánh" required>
                  <div class="form-error-msg d-none" id="error-staff-name">Họ tên bắt buộc và phải có ít nhất 3 ký tự.</div>
                </div>

                <div class="form-group">
                  <label class="form-label required" for="staff-phone-input">Số Điện Thoại</label>
                  <input type="tel" id="staff-phone-input" class="form-control" placeholder="0901234567" required>
                  <div class="form-error-msg d-none" id="error-staff-phone">Số điện thoại bắt buộc (10 chữ số).</div>
                </div>
              </div>

              <div style="display: grid; grid-template-columns: 1fr 1fr; gap: var(--space-4);">
                <div class="form-group">
                  <label class="form-label required" for="staff-position-input">Chức Danh / Vị Trí</label>
                  <input type="text" id="staff-position-input" class="form-control" placeholder="Ví dụ: Chuyên viên Dưỡng sinh & Nail" required>
                  <div class="form-error-msg d-none" id="error-staff-position">Vui lòng nhập chức danh chuyên viên.</div>
                </div>

                <div class="form-group">
                  <label class="form-label required" for="staff-status-input">Trạng Thái Hoạt Động</label>
                  <select id="staff-status-input" class="form-control" required>
                    <option value="active">Đang làm việc (Cho phép đặt lịch)</option>
                    <option value="inactive">Tạm ngưng / Nghỉ phép (Ẩn khỏi đặt lịch)</option>
                  </select>
                </div>
              </div>

              <!-- Ca làm việc & Giờ nghỉ giữa ca -->
              <div style="background: var(--color-gray-50); padding: var(--space-3); border-radius: var(--radius-md); border: 1px solid var(--color-gray-200); margin-bottom: var(--space-4);">
                <h4 style="font-size: var(--font-size-sm); font-weight: var(--font-weight-semibold); margin-bottom: var(--space-3); color: var(--color-charcoal-dark);">
                  ⏰ Khung Giờ Làm Việc (Shift) & Giờ Nghỉ (Break Time)
                </h4>

                <div style="display: grid; grid-template-columns: 1fr 1fr; gap: var(--space-3); margin-bottom: var(--space-3);">
                  <div class="form-group" style="margin-bottom: 0;">
                    <label class="form-label required" for="staff-shift-start" style="font-size: 11px;">Bắt đầu Ca</label>
                    <input type="time" id="staff-shift-start" class="form-control" value="09:00" required>
                  </div>
                  <div class="form-group" style="margin-bottom: 0;">
                    <label class="form-label required" for="staff-shift-end" style="font-size: 11px;">Kết thúc Ca</label>
                    <input type="time" id="staff-shift-end" class="form-control" value="18:00" required>
                  </div>
                </div>
                <div class="form-error-msg d-none" id="error-staff-hours">Giờ kết thúc ca phải sau giờ bắt đầu.</div>

                <div style="display: grid; grid-template-columns: 1fr 1fr; gap: var(--space-3);">
                  <div class="form-group" style="margin-bottom: 0;">
                    <label class="form-label" for="staff-break-start" style="font-size: 11px;">Bắt đầu Nghỉ trưa</label>
                    <input type="time" id="staff-break-start" class="form-control" value="12:00">
                  </div>
                  <div class="form-group" style="margin-bottom: 0;">
                    <label class="form-label" for="staff-break-end" style="font-size: 11px;">Kết thúc Nghỉ trưa</label>
                    <input type="time" id="staff-break-end" class="form-control" value="13:00">
                  </div>
                </div>
                <div style="font-size: 11px; color: var(--color-gray-500); margin-top: 4px;">Để trống nếu không có giờ nghỉ cố định.</div>
              </div>

              <!-- Ngày nghỉ hàng tuần -->
              <div class="form-group">
                <label class="form-label">Ngày Nghỉ Cố Định Trong Tuần (Days Off)</label>
                <div style="display: flex; gap: var(--space-2); flex-wrap: wrap;" id="days-off-checkbox-group">
                  <label class="badge badge-pending" style="cursor: pointer; padding: 6px 10px;">
                    <input type="checkbox" name="days-off" value="1" style="margin-right: 4px;"> T2
                  </label>
                  <label class="badge badge-pending" style="cursor: pointer; padding: 6px 10px;">
                    <input type="checkbox" name="days-off" value="2" style="margin-right: 4px;"> T3
                  </label>
                  <label class="badge badge-pending" style="cursor: pointer; padding: 6px 10px;">
                    <input type="checkbox" name="days-off" value="3" style="margin-right: 4px;"> T4
                  </label>
                  <label class="badge badge-pending" style="cursor: pointer; padding: 6px 10px;">
                    <input type="checkbox" name="days-off" value="4" style="margin-right: 4px;"> T5
                  </label>
                  <label class="badge badge-pending" style="cursor: pointer; padding: 6px 10px;">
                    <input type="checkbox" name="days-off" value="5" style="margin-right: 4px;"> T6
                  </label>
                  <label class="badge badge-pending" style="cursor: pointer; padding: 6px 10px;">
                    <input type="checkbox" name="days-off" value="6" style="margin-right: 4px;"> T7
                  </label>
                  <label class="badge badge-pending" style="cursor: pointer; padding: 6px 10px;">
                    <input type="checkbox" name="days-off" value="0" style="margin-right: 4px;"> CN
                  </label>
                </div>
                <div style="font-size: var(--font-size-xs); color: var(--color-gray-500); margin-top: 4px;">
                  Hệ thống booking sẽ tự động khóa các slot đặt hẹn vào các ngày nghỉ này.
                </div>
              </div>

              <!-- Dịch vụ phụ trách (Kỹ năng) -->
              <div class="form-group">
                <label class="form-label required">Dịch Vụ Phụ Trách (Kỹ Năng Thực Hiện)</label>
                <div id="staff-services-checklist" style="max-height: 180px; overflow-y: auto; border: 1px solid var(--color-gray-200); border-radius: var(--radius-md); padding: var(--space-3); background: #fff;">
                  <!-- Render động bởi StaffPageModule -->
                </div>
                <div class="form-error-msg d-none" id="error-staff-services">Vui lòng chọn ít nhất 1 dịch vụ chuyên môn.</div>
              </div>

              <!-- Tài khoản đăng nhập của thợ (chỉ chế độ Supabase, chỉ khi sửa hồ sơ đã lưu). Cấp/thu hồi có hiệu lực ngay, không cần bấm Lưu. -->
              <div class="form-group d-none" id="staff-account-section" style="background: var(--color-gray-50); padding: var(--space-3); border-radius: var(--radius-md); border: 1px solid var(--color-gray-200);">
                <label class="form-label">🔑 Tài khoản đăng nhập cổng nhân viên</label>
                <div id="staff-account-body"></div>
                <div id="staff-account-msg" role="status" class="d-none" style="font-size: var(--font-size-xs); margin-top: var(--space-2);"></div>
              </div>

              <!-- Cảnh báo xung đột lịch hẹn nếu sửa đổi ca làm -->
              <div id="staff-conflict-alert" class="d-none" style="padding: var(--space-3); background-color: #FEF2F2; border-left: 4px solid var(--color-error); border-radius: var(--radius-sm); font-size: var(--font-size-xs); color: #991B1B; margin-top: var(--space-3);">
                🚨 <strong>Cảnh Báo Xung Đột Lịch Hẹn:</strong> Thay đổi ca làm việc/ngày nghỉ làm ảnh hưởng đến <span id="conflict-count" style="font-weight: bold;">0</span> lịch hẹn sắp tới!
                <ul id="conflict-list" style="margin-top: 4px; padding-left: var(--space-4);"></ul>
              </div>

            </div>

            <div class="modal-footer">
              <button type="button" class="btn btn-outline" id="btn-cancel-staff-modal">Hủy bỏ</button>
              <button type="submit" class="btn btn-primary" id="btn-submit-staff">Lưu Thay Đổi</button>
            </div>
          </form>
        </div>
      </div>

      <!-- Modal Xác Nhận Xóa / Tạm Ngưng Kỹ Thuật Viên -->
      <div class="modal-overlay d-none" id="modal-delete-staff" role="dialog" aria-modal="true" aria-labelledby="modal-delete-staff-title">
        <div class="modal-container" style="max-width: 480px;">
          <div class="modal-header">
            <h3 class="modal-title" id="modal-delete-staff-title" style="color: var(--color-error);">Xác nhận Xóa Chuyên Viên</h3>
            <button type="button" class="modal-close-btn" id="btn-close-delete-staff" aria-label="Đóng">&times;</button>
          </div>
          <div class="modal-body">
            <p id="delete-staff-msg" style="line-height: var(--line-height-relaxed); color: var(--color-charcoal);">
              Bạn có chắc chắn muốn xóa chuyên viên này không?
            </p>
            <div id="delete-staff-warning" class="d-none" style="margin-top: var(--space-3); padding: var(--space-3); background-color: #FFFBEB; border-left: 4px solid var(--color-warning); font-size: var(--font-size-xs); color: #92400E;">
              ⚠️ <strong>Bảo toàn lịch sử:</strong> Kỹ thuật viên này đã có lịch hẹn liên kết trong quá khứ hoặc hiện tại. Để bảo toàn lịch sử và báo cáo salon, chuyên viên sẽ được chuyển sang trạng thái <em>Tạm ngưng / Xóa mềm</em> thay vì xóa vĩnh viễn.
            </div>
            <div id="delete-staff-upcoming-alert" class="d-none" style="margin-top: var(--space-3); padding: var(--space-3); background-color: #FEF2F2; border-left: 4px solid var(--color-error); font-size: var(--font-size-xs); color: #991B1B;">
              🚨 <strong>Lưu ý quan trọng:</strong> Chuyên viên này còn <strong id="delete-upcoming-count">0</strong> lịch hẹn sắp tới chưa phục vụ! Vui lòng vào mục Quản lý Lịch hẹn để điều chuyển cho chuyên viên khác.
            </div>
          </div>
          <div class="modal-footer">
            <button type="button" class="btn btn-outline" id="btn-cancel-delete-staff">Hủy bỏ</button>
            <button type="button" class="btn btn-danger" id="btn-confirm-delete-staff">Xác nhận</button>
          </div>
        </div>
      </div>
    `;
  }

  _cacheDom() {
    this.dom = {
      tableBody: this.container.querySelector("#staff-table-body"),
      countText: this.container.querySelector("#staff-count-text"),
      searchInput: this.container.querySelector("#staff-search-input"),
      statusFilter: this.container.querySelector("#staff-status-filter"),
      btnClearFilters: this.container.querySelector("#btn-clear-staff-filters"),
      btnAddStaff: this.container.querySelector("#btn-add-staff"),

      // Staff Modal
      modalStaff: this.container.querySelector("#modal-staff"),
      modalStaffTitle: this.container.querySelector("#modal-staff-title"),
      staffForm: this.container.querySelector("#staff-form"),
      staffIdInput: this.container.querySelector("#staff-id-input"),
      staffNameInput: this.container.querySelector("#staff-name-input"),
      staffPhoneInput: this.container.querySelector("#staff-phone-input"),
      staffPositionInput: this.container.querySelector("#staff-position-input"),
      staffStatusInput: this.container.querySelector("#staff-status-input"),
      staffShiftStart: this.container.querySelector("#staff-shift-start"),
      staffShiftEnd: this.container.querySelector("#staff-shift-end"),
      staffBreakStart: this.container.querySelector("#staff-break-start"),
      staffBreakEnd: this.container.querySelector("#staff-break-end"),
      daysOffGroup: this.container.querySelector("#days-off-checkbox-group"),
      servicesChecklist: this.container.querySelector("#staff-services-checklist"),
      accountSection: this.container.querySelector("#staff-account-section"),
      accountBody: this.container.querySelector("#staff-account-body"),
      accountMsg: this.container.querySelector("#staff-account-msg"),
      conflictAlert: this.container.querySelector("#staff-conflict-alert"),
      conflictCount: this.container.querySelector("#conflict-count"),
      conflictList: this.container.querySelector("#conflict-list"),
      btnCloseStaffModal: this.container.querySelector("#btn-close-staff-modal"),
      btnCancelStaffModal: this.container.querySelector("#btn-cancel-staff-modal"),
      btnSubmitStaff: this.container.querySelector("#btn-submit-staff"),

      // Validation Errors
      errorName: this.container.querySelector("#error-staff-name"),
      errorPhone: this.container.querySelector("#error-staff-phone"),
      errorPosition: this.container.querySelector("#error-staff-position"),
      errorHours: this.container.querySelector("#error-staff-hours"),
      errorServices: this.container.querySelector("#error-staff-services"),

      // Delete Modal
      modalDeleteStaff: this.container.querySelector("#modal-delete-staff"),
      deleteStaffMsg: this.container.querySelector("#delete-staff-msg"),
      deleteStaffWarning: this.container.querySelector("#delete-staff-warning"),
      deleteStaffUpcomingAlert: this.container.querySelector("#delete-staff-upcoming-alert"),
      deleteUpcomingCount: this.container.querySelector("#delete-upcoming-count"),
      btnCloseDeleteStaff: this.container.querySelector("#btn-close-delete-staff"),
      btnCancelDeleteStaff: this.container.querySelector("#btn-cancel-delete-staff"),
      btnConfirmDeleteStaff: this.container.querySelector("#btn-confirm-delete-staff")
    };
  }

  _setupA11y() {
    this.staffModalA11y = createModalA11y(this.dom.modalStaff, () => this.closeStaffModal());
    this.deleteModalA11y = createModalA11y(this.dom.modalDeleteStaff, () => this.closeDeleteModal());
  }

  _bindEvents(signal) {
    // 1. Tìm kiếm với debounce 250ms
    this.dom.searchInput?.addEventListener(
      "input",
      (e) => {
        clearTimeout(this.searchDebounceTimer);
        this.searchDebounceTimer = setTimeout(() => {
          this.state.searchKeyword = e.target.value.trim().toLowerCase();
          this.render();
        }, 250);
      },
      { signal }
    );

    // 2. Lọc theo trạng thái
    this.dom.statusFilter?.addEventListener(
      "change",
      (e) => {
        this.state.statusFilter = e.target.value;
        this.render();
      },
      { signal }
    );

    // 2b. Xóa bộ lọc chuyên viên
    this.dom.btnClearFilters?.addEventListener(
      "click",
      () => {
        if (this.dom.searchInput) this.dom.searchInput.value = "";
        if (this.dom.statusFilter) this.dom.statusFilter.value = "all";
        this.state.searchKeyword = "";
        this.state.statusFilter = "all";
        this.render();
      },
      { signal }
    );

    // 3. Mở modal thêm chuyên viên
    this.dom.btnAddStaff?.addEventListener(
      "click",
      (e) => {
        this.openCreateModal(e.currentTarget);
      },
      { signal }
    );

    // 4. Đóng modal nhân viên
    this.dom.btnCloseStaffModal?.addEventListener("click", () => this.closeStaffModal(), { signal });
    this.dom.btnCancelStaffModal?.addEventListener("click", () => this.closeStaffModal(), { signal });
    this.dom.modalStaff?.addEventListener(
      "click",
      (e) => {
        if (e.target === this.dom.modalStaff) this.closeStaffModal();
      },
      { signal }
    );

    // 5. Submit form nhân viên
    this.dom.staffForm?.addEventListener(
      "submit",
      (e) => {
        e.preventDefault();
        this.handleSubmitStaff();
      },
      { signal }
    );

    // 5b. Cấp / thu hồi tài khoản đăng nhập của thợ (nút vẽ động nên bắt sự kiện ở phần tử cha)
    this.dom.accountBody?.addEventListener(
      "click",
      (e) => {
        const btn = e.target.closest("[data-account-action]");
        if (btn) this.handleAccountAction(btn.dataset.accountAction, btn);
      },
      { signal }
    );

    // Enter trong ô email = Cấp quyền (không để form hồ sơ thợ bị gửi nhầm)
    this.dom.accountBody?.addEventListener(
      "keydown",
      (e) => {
        if (e.key !== "Enter" || e.target.id !== "staff-account-email") return;
        e.preventDefault();
        this.dom.accountBody.querySelector('[data-account-action="grant"]')?.click();
      },
      { signal }
    );

    // 6. Đóng modal xóa
    this.dom.btnCloseDeleteStaff?.addEventListener("click", () => this.closeDeleteModal(), { signal });
    this.dom.btnCancelDeleteStaff?.addEventListener("click", () => this.closeDeleteModal(), { signal });
    this.dom.modalDeleteStaff?.addEventListener(
      "click",
      (e) => {
        if (e.target === this.dom.modalDeleteStaff) this.closeDeleteModal();
      },
      { signal }
    );

    // 7. Xác nhận xóa
    this.dom.btnConfirmDeleteStaff?.addEventListener("click", () => this.handleConfirmDelete(), { signal });

    // 8. Phím Escape toàn cục đóng modal
    window.addEventListener(
      "keydown",
      (e) => {
        if (e.key === "Escape") {
          if (this.dom.modalStaff && !this.dom.modalStaff.classList.contains("d-none")) {
            this.closeStaffModal();
          }
          if (this.dom.modalDeleteStaff && !this.dom.modalDeleteStaff.classList.contains("d-none")) {
            this.closeDeleteModal();
          }
        }
      },
      { signal }
    );

    // 9. Lắng nghe cập nhật kho lưu trữ từ các module khác
    window.addEventListener(
      "salonStorageUpdated",
      (e) => {
        if (
          e.detail?.key === store.staff.storageKey ||
          e.detail?.key === store.services.storageKey ||
          e.detail?.key === "ALL"
        ) {
          this.loadData();
          this.render();
        }
      },
      { signal }
    );

    // Lắng nghe thay đổi ngôn ngữ
    window.addEventListener(
      "languageChanged",
      () => {
        translatePage(this.container);
        this.render();
      },
      { signal }
    );
  }

  loadData() {
    this.state.staffList = store.staff.getAll(false);
    this.state.servicesList = store.services.getAll(false);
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

    const isFiltered = Boolean(this.state.searchKeyword || this.state.statusFilter !== "all");
    if (this.dom.btnClearFilters) {
      if (isFiltered) {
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
          <td colspan="8">
            <div class="empty-state">
              <div class="empty-state-icon">👩‍💼</div>
              <h3 style="font-size: var(--font-size-base); color: var(--color-charcoal-dark); margin-bottom: var(--space-2);" data-i18n="staff.noMatchTitle">${t("staff.noMatchTitle")}</h3>
              <p style="font-size: var(--font-size-sm); color: var(--color-gray-500); margin-bottom: var(--space-3);" data-i18n="staff.noMatchSub">${t("staff.noMatchSub")}</p>
              <button type="button" class="btn btn-sm btn-outline btn-reset-staff-filters-empty" style="margin: 0 auto;">
                <span>🔄</span> <span data-i18n="common.clearFiltersNow">${t("common.clearFiltersNow")}</span>
              </button>
            </div>
          </td>
        </tr>
      `;
      this.dom.tableBody.querySelector(".btn-reset-staff-filters-empty")?.addEventListener("click", () => {
        this.dom.btnClearFilters?.click();
      });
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
        const account = this.state.staffAccounts.get(stf.id);
        const accountLine = account
          ? `<div style="font-size: var(--font-size-xs); color: var(--color-success);" title="Tài khoản đăng nhập cổng nhân viên">🔑 ${escapeHtml(account.email)}</div>`
          : "";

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
              ${accountLine}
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

    this._bindRowActions();
  }

  _bindRowActions() {
    // Sửa chuyên viên
    this.dom.tableBody.querySelectorAll(".btn-edit-staff").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = btn.dataset.id;
        this.openEditModal(id, btn);
      });
    });

    // Bật/Tắt trạng thái nhanh
    this.dom.tableBody.querySelectorAll(".btn-toggle-staff").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const id = btn.dataset.id;
        const res = await store.staff.toggleStatus(id);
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
            toast.error(store.staff.lastError?.message || "Không thể thay đổi trạng thái chuyên viên.");
          }
        }
      });
    });

    // Xóa chuyên viên
    this.dom.tableBody.querySelectorAll(".btn-delete-staff").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = btn.dataset.id;
        this.openDeleteModal(id, btn);
      });
    });
  }

  openCreateModal(opener) {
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
    this.renderAccountSection(null); // hồ sơ chưa lưu => chưa cấp tài khoản được
    this.dom.modalStaff.classList.remove("d-none");
    scrollLockManager.acquire("admin-staff-modal");
    this.staffModalA11y?.open(opener || this.dom.btnAddStaff);
  }

  openEditModal(id, opener) {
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
    this.renderAccountSection(stf.id);

    this.dom.modalStaff.classList.remove("d-none");
    scrollLockManager.acquire("admin-staff-modal");
    this.staffModalA11y?.open(opener);
  }

  /* ---------------- Tài khoản đăng nhập của thợ (chế độ Supabase) ---------------- */

  async loadStaffAccounts() {
    if (!staffAccountService.isSupported()) return;
    const res = await staffAccountService.list();
    if (!res.success) return; // lỗi mạng tạm thời: bảng vẫn dùng được, chỉ thiếu nhãn tài khoản
    this.state.staffAccounts = new Map(res.accounts.map((acc) => [acc.staffId, acc]));
    this.render();
  }

  setAccountMessage(text, kind = "error") {
    const box = this.dom.accountMsg;
    if (!box) return;
    box.textContent = text || "";
    box.style.color = kind === "error" ? "var(--color-error)" : "var(--color-success)";
    box.classList.toggle("d-none", !text);
  }

  /** Vẽ phần tài khoản trong hộp sửa thợ: đã gắn -> hiện email + Thu hồi; chưa gắn -> ô nhập email + Cấp quyền */
  renderAccountSection(staffId) {
    const section = this.dom.accountSection;
    if (!section || !this.dom.accountBody) return;
    this.setAccountMessage("");
    if (!staffAccountService.isSupported() || !staffId) {
      section.classList.add("d-none");
      this.dom.accountBody.innerHTML = "";
      return;
    }

    const account = this.state.staffAccounts.get(staffId);
    section.classList.remove("d-none");
    this.dom.accountBody.innerHTML = account
      ? `
        <div style="display: flex; align-items: center; justify-content: space-between; gap: var(--space-3); flex-wrap: wrap;">
          <div style="font-size: var(--font-size-sm);">Đang liên kết: <strong>${escapeHtml(account.email)}</strong></div>
          <button type="button" class="btn btn-sm btn-danger" data-account-action="revoke" data-email="${escapeHtml(account.email)}">Thu hồi quyền</button>
        </div>`
      : `
        <div style="display: flex; gap: var(--space-2); flex-wrap: wrap;">
          <input type="email" id="staff-account-email" class="form-control" placeholder="Email tài khoản của thợ" style="flex: 1; min-width: 200px;" autocomplete="off">
          <button type="button" class="btn btn-sm btn-primary" data-account-action="grant">Cấp quyền nhân viên</button>
        </div>
        <div style="font-size: 11px; color: var(--color-gray-500); margin-top: 4px;">
          Thợ cần tự đăng ký tài khoản (trang đặt lịch → Đăng nhập → Tạo tài khoản) bằng email này trước. Có hiệu lực ngay, không cần bấm Lưu.
        </div>`;
  }

  async handleAccountAction(action, btn) {
    const staffId = this.state.selectedStaffId;
    if (!staffId) return;
    this.setAccountMessage("");
    btn.disabled = true;

    let res;
    if (action === "grant") {
      const email = this.dom.accountBody.querySelector("#staff-account-email")?.value || "";
      res = await staffAccountService.grant(email, staffId);
    } else {
      res = await staffAccountService.revoke(btn.dataset.email);
    }

    if (!res.success) {
      btn.disabled = false;
      this.setAccountMessage(res.message || "Không thể thực hiện. Vui lòng thử lại.");
      return;
    }
    toast.success(action === "grant" ? "Đã cấp quyền nhân viên." : "Đã thu hồi quyền nhân viên.");
    await this.loadStaffAccounts();
    this.renderAccountSection(staffId);
  }

  closeStaffModal() {
    this.staffModalA11y?.close();
    this.dom.modalStaff.classList.add("d-none");
    scrollLockManager.release("admin-staff-modal");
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

  async handleSubmitStaff() {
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
          `Chặn lưu thay đổi: Phát hiện ${conflictResult.conflicts.length} lịch hẹn xung đột! Bạn phải vào Quản lý Lịch hẹn để điều chuyển hoặc hủy các lịch này trước khi cập nhật ca làm.`
        );
        return; // Chặn tuyệt đối, không cho phép lưu đè khi có xung đột
      } else {
        this.dom.conflictAlert.classList.add("d-none");
      }
    }

    if (id) {
      // Cập nhật
      const updated = await store.staff.update(id, {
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
        toast.error(store.staff.lastError?.message || "Không thể cập nhật chuyên viên.");
        return; // giữ modal mở để thử lại
      }
    } else {
      // Thêm mới
      const newId = `stf_${Date.now()}`;
      const created = await store.staff.create({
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
        toast.error(store.staff.lastError?.message || "Không thể thêm chuyên viên.");
        return; // giữ modal mở để thử lại
      }
    }

    this.closeStaffModal();
    this.loadData();
    this.render();
  }

  openDeleteModal(id, opener) {
    const stf = store.staff.getById(id);
    if (!stf) return;

    this.state.targetDeleteId = id;
    const name = stf.fullName || stf.name || "Chuyên viên";
    const isReferenced = store.staff.isReferenced(id);
    const upcoming = store.staff.getUpcomingAppointments(id);

    this.dom.deleteStaffMsg.innerHTML = `Bạn có chắc chắn muốn xóa chuyên viên <strong>${escapeHtml(name)}</strong>?`;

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
    scrollLockManager.acquire("admin-staff-delete");
    this.deleteModalA11y?.open(opener);
  }

  closeDeleteModal() {
    this.deleteModalA11y?.close();
    this.dom.modalDeleteStaff.classList.add("d-none");
    scrollLockManager.release("admin-staff-delete");
    this.state.targetDeleteId = null;
  }

  async handleConfirmDelete() {
    if (!this.state.targetDeleteId) return;

    const stf = store.staff.getById(this.state.targetDeleteId);
    const name = stf ? stf.fullName || stf.name : "Chuyên viên";

    // Hồ sơ thợ còn gắn với một tài khoản đăng nhập: phải thu hồi trước (tài khoản tham chiếu hồ sơ này)
    if (this.state.staffAccounts.has(this.state.targetDeleteId)) {
      toast.error(`"${name}" đang có tài khoản đăng nhập. Mở Sửa → Thu hồi quyền nhân viên trước khi xóa.`);
      this.closeDeleteModal();
      return;
    }

    const result = await store.staff.deleteStaff(this.state.targetDeleteId);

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
        toast.error(store.staff.lastError?.message || "Không thể xóa chuyên viên.");
      }
    }

    this.closeDeleteModal();
    this.loadData();
    this.render();
  }
}

guardAsyncMethods(StaffPageModule.prototype, ["handleSubmitStaff", "handleConfirmDelete", "handleAccountAction"]);

export const staffPageModule = new StaffPageModule();
