/**
 * BONG BEAUTY SALON — SPA CUSTOMERS PAGE MODULE (VANILLA JS ES6)
 * Phạm vi: Khu vực Quản trị Admin — Quản lý Khách hàng & Lịch sử Đặt lịch
 * Mục đích:
 *   - Triển khai chuẩn vòng đời Page Module (mount / unmount).
 *   - Quản lý hủy sự kiện sạch sẽ bằng AbortController.
 *   - Quản lý khóa cuộn tập trung bằng ScrollLockManager.
 *   - Bảo tồn 100% nghiệp vụ CRUD: Thêm, sửa, tìm kiếm debounce (250ms),
 *     lọc theo trạng thái hồ sơ, lọc theo phân hạng VIP / Tiêu chuẩn.
 *   - Xem chi tiết lịch sử đặt lịch của khách: Mã booking, dịch vụ, KTV phụ trách,
 *     giá trị thanh toán, trạng thái lịch hẹn và trạng thái thanh toán.
 *   - Ràng buộc toàn vẹn dữ liệu:
 *     + Kiểm tra trùng lặp số điện thoại khách hàng.
 *     + Tự động nhận diện và tái kích hoạt hồ sơ đã từng xóa mềm khi thêm lại cùng SĐT.
 *     + Xóa an toàn: Xóa mềm khi khách đã có lịch hẹn liên kết, xóa cứng khi chưa từng phát sinh giao dịch.
 *   - Trợ năng Modal A11y (Tab/Shift+Tab trap, Escape, Focus restoration).
 */

import { store } from "../../core/store.js";
import { toast } from "../../components/toast.js";
import { escapeHtml, formatVND, createModalA11y, normalizePhone, guardAsyncMethods } from "../../utils/helpers.js";
import { t, translatePage } from "../../locales/i18n.js";
import { isRemote } from "../../core/config.js";
import { scrollLockManager } from "../../utils/scroll-lock.js";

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

export class CustomersPageModule {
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
    this.abortController = null;
    this.searchDebounceTimer = null;
    this.container = null;
    this.customerModalA11y = null;
    this.historyModalA11y = null;
    this.deleteModalA11y = null;
  }

  getTitle() {
    return t("nav.customers") || "Quản lý Khách hàng & Lịch sử Đặt lịch — BongBeauty Admin";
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
    if (this.customerModalA11y) {
      this.customerModalA11y.close();
      this.customerModalA11y = null;
    }
    if (this.historyModalA11y) {
      this.historyModalA11y.close();
      this.historyModalA11y = null;
    }
    if (this.deleteModalA11y) {
      this.deleteModalA11y.close();
      this.deleteModalA11y = null;
    }

    // 2. Mở khóa cuộn an toàn
    scrollLockManager.releaseByPrefix("admin-customer");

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
      <style>
        .customer-stat-grid {
          display: grid;
          grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
          gap: var(--space-4);
          margin-bottom: var(--space-5);
        }
        .customer-stat-card {
          background: #FFFFFF;
          padding: var(--space-4);
          border-radius: var(--radius-lg);
          border: 1px solid var(--color-gray-200);
          box-shadow: var(--shadow-sm);
        }
        .customer-stat-label {
          font-size: var(--font-size-xs);
          color: var(--color-gray-500);
          text-transform: uppercase;
          letter-spacing: 0.5px;
          margin-bottom: var(--space-1);
        }
        .customer-stat-value {
          font-size: var(--font-size-2xl);
          font-weight: var(--font-weight-bold);
          color: var(--color-charcoal-dark);
          font-family: var(--font-serif);
        }
        .customer-stat-note {
          font-size: 11px;
          color: var(--color-gray-400);
          margin-top: 4px;
        }
        .history-apt-item {
          padding: var(--space-3);
          border-radius: var(--radius-md);
          border: 1px solid var(--color-gray-200);
          background: var(--color-gray-50);
          margin-bottom: var(--space-2);
          display: flex;
          justify-content: space-between;
          align-items: center;
          gap: var(--space-3);
        }
        .history-apt-item:last-child {
          margin-bottom: 0;
        }
      </style>

      ${isRemote() ? "" : `<!-- Chế độ demo (LocalStorage): chỉ hiện khi không dùng Supabase -->
      <div style="padding: var(--space-3) var(--space-4); background-color: #EFF6FF; border-left: 4px solid var(--color-info); border-radius: var(--radius-md); font-size: var(--font-size-xs); color: #1E40AF; margin-bottom: var(--space-4);">
        ℹ️ <strong>Chế độ demo (LocalStorage):</strong> Dữ liệu khách hàng được lưu cục bộ trên trình duyệt. Dữ liệu này không hiển thị công khai ở ngoài giao diện khách hàng.
      </div>`}
      
      <!-- Summary Statistics Cards -->
      <div class="customer-stat-grid">
        <div class="customer-stat-card">
          <div class="customer-stat-label">Tổng Khách Hàng</div>
          <div class="customer-stat-value" id="stat-total-customers">0</div>
          <div class="customer-stat-note">Hồ sơ trong hệ thống salon</div>
        </div>

        <div class="customer-stat-card">
          <div class="customer-stat-label">Khách Thân Thiết (VIP)</div>
          <div class="customer-stat-value" id="stat-vip-customers" style="color: var(--color-gold);">0</div>
          <div class="customer-stat-note">&ge; 3 lần đặt lịch hoặc hạng VIP</div>
        </div>

        <div class="customer-stat-card">
          <div class="customer-stat-label">Giá Trị Dịch Vụ Hoàn Thành</div>
          <div class="customer-stat-value" id="stat-completed-value" style="color: var(--color-success);">0 đ</div>
          <div class="customer-stat-note">Tổng giá trị các lịch đã hoàn tất</div>
        </div>

        <div class="customer-stat-card">
          <div class="customer-stat-label">Tiền Đã Thu</div>
          <div class="customer-stat-value" id="stat-paid-amount" style="color: var(--color-primary-dark, #2D3748);">0 đ</div>
          <div class="customer-stat-note">Tổng tiền thực nhận (SePay + tại quầy)</div>
        </div>
      </div>

      <!-- Toolbar: Search, Filters & Add Button -->
      <div class="admin-toolbar">
        <div class="toolbar-group" style="flex: 1 1 100%; justify-content: space-between; display: flex; flex-wrap: wrap; gap: var(--space-3);">
          <div style="display: flex; gap: var(--space-3); flex-wrap: wrap; flex-grow: 1;">
            <div class="search-input-wrap" style="min-width: 280px; position: relative;">
              <span class="search-icon" aria-hidden="true">🔍</span>
              <input type="text" id="customer-search-input" placeholder="Tìm theo tên khách hàng hoặc số điện thoại..." aria-label="Tìm kiếm khách hàng">
            </div>

            <select id="customer-status-filter" class="filter-select" aria-label="Lọc theo trạng thái">
              <option value="all">Tất cả khách hàng</option>
              <option value="active">Đang hoạt động</option>
              <option value="inactive">Đã tạm ngưng / Xóa mềm</option>
            </select>

            <select id="customer-tier-filter" class="filter-select" aria-label="Lọc theo phân hạng">
              <option value="all">Tất cả phân hạng</option>
              <option value="vip">Hạng VIP</option>
              <option value="standard">Hạng Tiêu chuẩn</option>
            </select>

            <button type="button" id="btn-clear-customer-filters" class="btn btn-sm btn-outline" data-i18n="common.resetFiltersTitle" data-i18n-attr="title" aria-label="Đặt lại bộ lọc">
              <span>🔄</span> <span data-i18n="common.clearFilters">${t("common.clearFilters")}</span>
            </button>
          </div>

          <div>
            <button id="btn-add-customer" class="btn btn-primary" type="button">
              <span>+</span> Thêm Khách hàng
            </button>
          </div>
        </div>
      </div>

      <!-- Customer Data Table Card -->
      <div class="admin-card" style="padding: 0; overflow: hidden;">
        <div class="admin-table-wrap">
          <table class="admin-table">
            <thead>
              <tr>
                <th style="width: 50px;">#</th>
                <th>Họ Tên &amp; Email</th>
                <th style="width: 130px;">Số Điện Thoại</th>
                <th style="width: 120px;">Phân Hạng</th>
                <th style="width: 130px;">Lần Đặt / Hoàn Thành</th>
                <th style="width: 150px;">GT Phục Vụ</th>
                <th style="width: 140px;">Đã Thực Thu</th>
                <th style="width: 110px;">Lần Ghé Gần Nhất</th>
                <th style="width: 110px;">Trạng Thái</th>
                <th style="width: 170px; text-align: center;">Thao Tác</th>
              </tr>
            </thead>
            <tbody id="customer-table-body">
              <!-- Render động bởi CustomersPageModule -->
            </tbody>
          </table>
        </div>
        
        <div style="padding: var(--space-4) var(--space-6); background: #FFFFFF; border-top: 1px solid var(--color-gray-200); display: flex; justify-content: space-between; align-items: center; font-size: var(--font-size-xs); color: var(--color-gray-500);">
          <div id="customer-count-text">Hiển thị 0 khách hàng</div>
          <div>Hệ thống Quản lý Salon BongBeauty &copy; 2026</div>
        </div>
      </div>

      <!-- Modal Thêm / Chỉnh Sửa Khách Hàng -->
      <div class="modal-overlay d-none" id="modal-customer" role="dialog" aria-modal="true" aria-labelledby="modal-customer-title">
        <div class="modal-container" style="max-width: 580px;">
          <div class="modal-header">
            <h3 class="modal-title" id="modal-customer-title" data-i18n="customers.addTitle">Thêm Hồ Sơ Khách Hàng</h3>
            <button type="button" class="modal-close-btn" id="btn-close-customer-modal" aria-label="Đóng">&times;</button>
          </div>

          <form id="customer-form" novalidate>
            <input type="hidden" id="customer-id-input" value="">

            <div class="modal-body">
              <div class="form-group">
                <label class="form-label required" for="customer-name-input" data-i18n="customers.fullName">Họ và Tên Khách Hàng</label>
                <input type="text" id="customer-name-input" class="form-control" placeholder="Ví dụ: Lê Mai Chi" required>
                <div class="form-error-msg d-none" id="error-customer-name" data-i18n="customers.errName">Họ tên bắt buộc và phải có ít nhất 2 ký tự.</div>
              </div>

              <div style="display: grid; grid-template-columns: 1fr 1fr; gap: var(--space-4);">
                <div class="form-group">
                  <label class="form-label required" for="customer-phone-input" data-i18n="customers.phone">Số Điện Thoại</label>
                  <input type="tel" id="customer-phone-input" class="form-control" placeholder="0912345678" required>
                  <div class="form-error-msg d-none" id="error-customer-phone" data-i18n="customers.errPhone">Số điện thoại bắt buộc (10 chữ số).</div>
                  <div class="form-error-msg d-none" id="error-customer-phone-duplicate" data-i18n="customers.errPhoneDuplicate">Số điện thoại này đã thuộc về khách hàng khác!</div>
                </div>

                <div class="form-group">
                  <label class="form-label" for="customer-email-input" data-i18n="customers.email">Email (Tùy chọn)</label>
                  <input type="email" id="customer-email-input" class="form-control" placeholder="khachhang@example.com">
                  <div class="form-error-msg d-none" id="error-customer-email" data-i18n="customers.errEmail">Địa chỉ email không đúng định dạng.</div>
                </div>
              </div>

              <div style="display: grid; grid-template-columns: 1fr 1fr; gap: var(--space-4);">
                <div class="form-group">
                  <label class="form-label required" for="customer-tier-input" data-i18n="customers.tier">Phân Hạng Thành Viên</label>
                  <select id="customer-tier-input" class="form-control" required>
                    <option value="standard">Tiêu chuẩn (Standard)</option>
                    <option value="vip">Thành viên VIP</option>
                  </select>
                </div>

                <div class="form-group">
                  <label class="form-label required" for="customer-status-input" data-i18n="customers.status">Trạng Thái Hồ Sơ</label>
                  <select id="customer-status-input" class="form-control" required>
                    <option value="active">Đang hoạt động</option>
                    <option value="inactive">Tạm ngưng / Không hoạt động</option>
                  </select>
                </div>
              </div>

              <div class="form-group">
                <label class="form-label" for="customer-notes-input" data-i18n="customers.notes">Ghi Chú &amp; Sở Thích Của Khách</label>
                <textarea id="customer-notes-input" class="form-control" rows="3" placeholder="Sở thích màu sơn, dị ứng hương liệu, yêu cầu chuyên viên..."></textarea>
              </div>
            </div>

            <div class="modal-footer">
              <button type="button" class="btn btn-outline" id="btn-cancel-customer-modal" data-i18n="common.cancel">Hủy bỏ</button>
              <button type="submit" class="btn btn-primary" id="btn-submit-customer" data-i18n="customers.saveBtn">Lưu Khách Hàng</button>
            </div>
          </form>
        </div>
      </div>

      <!-- Modal Xem Lịch Sử Đặt Hẹn Của Khách Hàng -->
      <div class="modal-overlay d-none" id="modal-customer-history" role="dialog" aria-modal="true" aria-labelledby="modal-history-title">
        <div class="modal-container" style="max-width: 720px;">
          <div class="modal-header">
            <div>
              <h3 class="modal-title" id="modal-history-title">Lịch Sử Đặt Hẹn</h3>
              <p id="history-customer-subtitle" style="font-size: var(--font-size-xs); color: var(--color-gray-500); margin-top: 2px;">
                Hồ sơ khách hàng
              </p>
            </div>
            <button type="button" class="modal-close-btn" id="btn-close-history-modal" aria-label="Đóng">&times;</button>
          </div>

          <div class="modal-body" style="max-height: 70vh; overflow-y: auto;">
            <!-- Summary Bar in History -->
            <div style="background: var(--color-gray-50); border: 1px solid var(--color-gray-200); border-radius: var(--radius-md); padding: var(--space-3) var(--space-4); margin-bottom: var(--space-4); display: flex; justify-content: space-between; flex-wrap: wrap; gap: var(--space-2); font-size: var(--font-size-xs);">
              <div>Tổng số lịch: <strong id="hist-total-count">0</strong></div>
              <div>Hoàn thành: <strong id="hist-completed-count" style="color: var(--color-success);">0</strong></div>
              <div>Đã hủy: <strong id="hist-cancelled-count" style="color: var(--color-error);">0</strong></div>
              <div>GT hoàn thành: <strong id="hist-completed-value" style="color: var(--color-gold);">0 đ</strong></div>
              <div>Đã thực thu: <strong id="hist-paid-amount" style="color: var(--color-charcoal-dark);">0 đ</strong></div>
            </div>

            <h4 style="font-size: var(--font-size-sm); color: var(--color-charcoal-dark); margin-bottom: var(--space-3);">
              Danh sách lịch hẹn từ trước tới nay:
            </h4>

            <div id="history-appointments-list">
              <!-- Render động bởi CustomersPageModule -->
            </div>
          </div>

          <div class="modal-footer">
            <button type="button" class="btn btn-outline" id="btn-close-history-footer">Đóng</button>
          </div>
        </div>
      </div>

      <!-- Modal Xác Nhận Xóa / Tạm Ngưng Khách Hàng -->
      <div class="modal-overlay d-none" id="modal-delete-customer" role="dialog" aria-modal="true" aria-labelledby="modal-delete-customer-title">
        <div class="modal-container" style="max-width: 480px;">
          <div class="modal-header">
            <h3 class="modal-title" id="modal-delete-customer-title" style="color: var(--color-error);">Xác nhận Xóa Khách Hàng</h3>
            <button type="button" class="modal-close-btn" id="btn-close-delete-customer" aria-label="Đóng">&times;</button>
          </div>
          <div class="modal-body">
            <p id="delete-customer-msg" style="line-height: var(--line-height-relaxed); color: var(--color-charcoal);">
              Bạn có chắc chắn muốn xóa hồ sơ khách hàng này không?
            </p>
            <div id="delete-customer-warning" class="d-none" style="margin-top: var(--space-3); padding: var(--space-3); background-color: #FFFBEB; border-left: 4px solid var(--color-warning); font-size: var(--font-size-xs); color: #92400E;">
              ⚠️ <strong>Bảo toàn lịch sử giao dịch:</strong> Khách hàng này đã từng có lịch hẹn trong hệ thống. Để bảo toàn lịch sử phục vụ và báo cáo tài chính, khách hàng sẽ được chuyển sang trạng thái <em>Tạm ngưng (Xóa mềm)</em> thay vì xóa vĩnh viễn khỏi cơ sở dữ liệu.
            </div>
          </div>
          <div class="modal-footer">
            <button type="button" class="btn btn-outline" id="btn-cancel-delete-customer">Hủy bỏ</button>
            <button type="button" class="btn btn-danger" id="btn-confirm-delete-customer">Xác nhận</button>
          </div>
        </div>
      </div>
    `;
  }

  _cacheDom() {
    this.dom = {
      tableBody: this.container.querySelector("#customer-table-body"),
      countText: this.container.querySelector("#customer-count-text"),
      searchInput: this.container.querySelector("#customer-search-input"),
      statusFilter: this.container.querySelector("#customer-status-filter"),
      tierFilter: this.container.querySelector("#customer-tier-filter"),
      btnClearFilters: this.container.querySelector("#btn-clear-customer-filters"),
      btnAddCustomer: this.container.querySelector("#btn-add-customer"),

      // Stats Elements
      statTotalCustomers: this.container.querySelector("#stat-total-customers"),
      statVipCustomers: this.container.querySelector("#stat-vip-customers"),
      statCompletedValue: this.container.querySelector("#stat-completed-value"),
      statPaidAmount: this.container.querySelector("#stat-paid-amount"),

      // Customer Modal
      modalCustomer: this.container.querySelector("#modal-customer"),
      modalCustomerTitle: this.container.querySelector("#modal-customer-title"),
      customerForm: this.container.querySelector("#customer-form"),
      customerIdInput: this.container.querySelector("#customer-id-input"),
      customerNameInput: this.container.querySelector("#customer-name-input"),
      customerPhoneInput: this.container.querySelector("#customer-phone-input"),
      customerEmailInput: this.container.querySelector("#customer-email-input"),
      customerTierInput: this.container.querySelector("#customer-tier-input"),
      customerStatusInput: this.container.querySelector("#customer-status-input"),
      customerNotesInput: this.container.querySelector("#customer-notes-input"),
      btnCloseCustomerModal: this.container.querySelector("#btn-close-customer-modal"),
      btnCancelCustomerModal: this.container.querySelector("#btn-cancel-customer-modal"),
      btnSubmitCustomer: this.container.querySelector("#btn-submit-customer"),

      // Validation Errors
      errorName: this.container.querySelector("#error-customer-name"),
      errorPhone: this.container.querySelector("#error-customer-phone"),
      errorPhoneDuplicate: this.container.querySelector("#error-customer-phone-duplicate"),
      errorEmail: this.container.querySelector("#error-customer-email"),

      // History Modal
      modalHistory: this.container.querySelector("#modal-customer-history"),
      historySubtitle: this.container.querySelector("#history-customer-subtitle"),
      histTotalCount: this.container.querySelector("#hist-total-count"),
      histCompletedCount: this.container.querySelector("#hist-completed-count"),
      histCancelledCount: this.container.querySelector("#hist-cancelled-count"),
      histCompletedValue: this.container.querySelector("#hist-completed-value"),
      histPaidAmount: this.container.querySelector("#hist-paid-amount"),
      historyList: this.container.querySelector("#history-appointments-list"),
      btnCloseHistoryModal: this.container.querySelector("#btn-close-history-modal"),
      btnCloseHistoryFooter: this.container.querySelector("#btn-close-history-footer"),

      // Delete Modal
      modalDeleteCustomer: this.container.querySelector("#modal-delete-customer"),
      deleteCustomerMsg: this.container.querySelector("#delete-customer-msg"),
      deleteCustomerWarning: this.container.querySelector("#delete-customer-warning"),
      btnCloseDeleteCustomer: this.container.querySelector("#btn-close-delete-customer"),
      btnCancelDeleteCustomer: this.container.querySelector("#btn-cancel-delete-customer"),
      btnConfirmDeleteCustomer: this.container.querySelector("#btn-confirm-delete-customer")
    };
  }

  _setupA11y() {
    this.customerModalA11y = createModalA11y(this.dom.modalCustomer, () => this.closeCustomerModal());
    this.historyModalA11y = createModalA11y(this.dom.modalHistory, () => this.closeHistoryModal());
    this.deleteModalA11y = createModalA11y(this.dom.modalDeleteCustomer, () => this.closeDeleteModal());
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

    // 3. Lọc theo phân hạng
    this.dom.tierFilter?.addEventListener(
      "change",
      (e) => {
        this.state.tierFilter = e.target.value;
        this.render();
      },
      { signal }
    );

    // 4. Xóa bộ lọc khách hàng
    this.dom.btnClearFilters?.addEventListener(
      "click",
      () => {
        if (this.dom.searchInput) this.dom.searchInput.value = "";
        if (this.dom.statusFilter) this.dom.statusFilter.value = "all";
        if (this.dom.tierFilter) this.dom.tierFilter.value = "all";

        this.state.searchKeyword = "";
        this.state.statusFilter = "all";
        this.state.tierFilter = "all";

        this.render();
      },
      { signal }
    );

    // 5. Mở modal thêm khách hàng
    this.dom.btnAddCustomer?.addEventListener(
      "click",
      (e) => {
        this.openCreateModal(e.currentTarget);
      },
      { signal }
    );

    // 5. Đóng modal khách hàng
    this.dom.btnCloseCustomerModal?.addEventListener("click", () => this.closeCustomerModal(), { signal });
    this.dom.btnCancelCustomerModal?.addEventListener("click", () => this.closeCustomerModal(), { signal });
    this.dom.modalCustomer?.addEventListener(
      "click",
      (e) => {
        if (e.target === this.dom.modalCustomer) this.closeCustomerModal();
      },
      { signal }
    );

    // 6. Submit form khách hàng
    this.dom.customerForm?.addEventListener(
      "submit",
      (e) => {
        e.preventDefault();
        this.handleSubmitCustomer();
      },
      { signal }
    );

    // 7. Đóng modal lịch sử
    this.dom.btnCloseHistoryModal?.addEventListener("click", () => this.closeHistoryModal(), { signal });
    this.dom.btnCloseHistoryFooter?.addEventListener("click", () => this.closeHistoryModal(), { signal });
    this.dom.modalHistory?.addEventListener(
      "click",
      (e) => {
        if (e.target === this.dom.modalHistory) this.closeHistoryModal();
      },
      { signal }
    );

    // 8. Đóng modal xóa
    this.dom.btnCloseDeleteCustomer?.addEventListener("click", () => this.closeDeleteModal(), { signal });
    this.dom.btnCancelDeleteCustomer?.addEventListener("click", () => this.closeDeleteModal(), { signal });
    this.dom.modalDeleteCustomer?.addEventListener(
      "click",
      (e) => {
        if (e.target === this.dom.modalDeleteCustomer) this.closeDeleteModal();
      },
      { signal }
    );

    // 9. Xác nhận xóa
    this.dom.btnConfirmDeleteCustomer?.addEventListener("click", () => this.handleConfirmDelete(), { signal });

    // 10. Phím Escape toàn cục đóng modal
    window.addEventListener(
      "keydown",
      (e) => {
        if (e.key === "Escape") {
          if (this.dom.modalCustomer && !this.dom.modalCustomer.classList.contains("d-none")) {
            this.closeCustomerModal();
          }
          if (this.dom.modalHistory && !this.dom.modalHistory.classList.contains("d-none")) {
            this.closeHistoryModal();
          }
          if (this.dom.modalDeleteCustomer && !this.dom.modalDeleteCustomer.classList.contains("d-none")) {
            this.closeDeleteModal();
          }
        }
      },
      { signal }
    );

    // 11. Lắng nghe cập nhật kho lưu trữ
    window.addEventListener(
      "salonStorageUpdated",
      (e) => {
        if (
          e.detail?.key === store.customers.storageKey ||
          e.detail?.key === store.appointments.storageKey ||
          e.detail?.key === "ALL"
        ) {
          this.loadData();
          this.renderStats();
          this.render();
        }
      },
      { signal }
    );

    // 12. Lắng nghe thay đổi ngôn ngữ
    window.addEventListener(
      "languageChanged",
      () => {
        translatePage(this.container);
        this.renderStats();
        this.render();
      },
      { signal }
    );
  }

  loadData() {
    this.state.customers = store.customers.getAll(false);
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

    const isFiltered = !!(this.state.searchKeyword || this.state.statusFilter !== "all" || this.state.tierFilter !== "all");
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
          <td colspan="10">
            <div class="empty-state">
              <div class="empty-state-icon">👥</div>
              <h3 style="font-size: var(--font-size-base); color: var(--color-charcoal-dark); margin-bottom: var(--space-2);" data-i18n="customers.noMatchTitle">${t("customers.noMatchTitle")}</h3>
              <p style="font-size: var(--font-size-sm); color: var(--color-gray-500); margin-bottom: var(--space-3);" data-i18n="customers.noMatchSub">${t("customers.noMatchSub")}</p>
              <button type="button" class="btn btn-sm btn-outline btn-reset-customer-filters-empty" style="margin: 0 auto;">
                <span>🔄</span> <span data-i18n="common.clearFiltersNow">${t("common.clearFiltersNow")}</span>
              </button>
            </div>
          </td>
        </tr>
      `;
      this.dom.tableBody.querySelector(".btn-reset-customer-filters-empty")?.addEventListener("click", () => {
        this.dom.btnClearFilters?.click();
      });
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

    this._bindRowActions();
  }

  _bindRowActions() {
    // Xem lịch sử đặt lịch
    this.dom.tableBody.querySelectorAll(".btn-view-history").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = btn.dataset.id;
        this.openHistoryModal(id, btn);
      });
    });

    // Sửa hồ sơ khách hàng
    this.dom.tableBody.querySelectorAll(".btn-edit-customer").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = btn.dataset.id;
        this.openEditModal(id, btn);
      });
    });

    // Xóa khách hàng
    this.dom.tableBody.querySelectorAll(".btn-delete-customer").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = btn.dataset.id;
        this.openDeleteModal(id, btn);
      });
    });
  }

  openCreateModal(opener) {
    this.resetCustomerForm();
    this.state.selectedCustomerId = null;
    this.dom.modalCustomerTitle.setAttribute("data-i18n", "customers.addTitle");
    this.dom.modalCustomerTitle.textContent = t("customers.addTitle");
    this.dom.customerIdInput.value = "";
    this.dom.customerStatusInput.value = "active";
    this.dom.customerTierInput.value = "standard";
    this.dom.modalCustomer.classList.remove("d-none");
    scrollLockManager.acquire("admin-customer-modal");
    this.customerModalA11y?.open(opener || this.dom.btnAddCustomer);
  }

  openEditModal(id, opener) {
    const cus = store.customers.getById(id);
    if (!cus) {
      toast.error("Không tìm thấy thông tin khách hàng.");
      return;
    }

    this.resetCustomerForm();
    this.state.selectedCustomerId = id;
    this.dom.modalCustomerTitle.setAttribute("data-i18n", "customers.editTitle");
    this.dom.modalCustomerTitle.textContent = t("customers.editTitle");
    this.dom.customerIdInput.value = cus.id;
    this.dom.customerNameInput.value = cus.fullName || "";
    this.dom.customerPhoneInput.value = cus.phone || "";
    this.dom.customerEmailInput.value = cus.email || "";
    this.dom.customerTierInput.value = cus.membershipTier || "standard";
    this.dom.customerStatusInput.value = cus.status || "active";
    this.dom.customerNotesInput.value = cus.notes || "";

    this.dom.modalCustomer.classList.remove("d-none");
    scrollLockManager.acquire("admin-customer-modal");
    this.customerModalA11y?.open(opener);
  }

  closeCustomerModal() {
    this.customerModalA11y?.close();
    this.dom.modalCustomer.classList.add("d-none");
    scrollLockManager.release("admin-customer-modal");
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

  async handleSubmitCustomer() {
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

    const cleanPhone = normalizePhone(phone); // chuẩn hóa +84/84 -> 0 và bỏ ký tự thừa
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
      const updated = await store.customers.update(id, {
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
        toast.error(store.customers.lastError?.message || "Không thể cập nhật khách hàng.");
        return; // giữ modal mở để thử lại
      }
    } else {
      // Kiểm tra xem số điện thoại có thuộc khách từng bị xóa mềm không
      const softDeletedCustomer = store.customers.getByPhone(cleanPhone, true);
      if (softDeletedCustomer && softDeletedCustomer.isDeleted) {
        // Tái kích hoạt hồ sơ cũ để bảo toàn lịch sử
        const reactivated = await store.customers.reactivate(softDeletedCustomer.id, {
          fullName,
          phone: cleanPhone,
          email,
          membershipTier,
          status,
          notes
        });
        if (!reactivated) {
          toast.error(store.customers.lastError?.message || "Không thể tái kích hoạt hồ sơ khách hàng.");
          return;
        }
        toast.info(`Số điện thoại này thuộc về hồ sơ cũ đã từng giao dịch. Hệ thống đã tự động tái kích hoạt để bảo toàn lịch sử!`);
      } else {
        // Thêm mới hoàn toàn
        const newId = `cus_${Date.now()}`;
        const created = await store.customers.create({
          id: newId,
          fullName,
          phone: cleanPhone,
          email,
          membershipTier,
          status,
          isDeleted: false,
          notes
        });
        if (!created) {
          toast.error(store.customers.lastError?.message || "Không thể thêm khách hàng.");
          return;
        }
        toast.success(`Đã thêm khách hàng mới "${fullName}".`);
      }
    }

    this.closeCustomerModal();
    this.loadData();
    this.renderStats();
    this.render();
  }

  openHistoryModal(id, opener) {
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
    scrollLockManager.acquire("admin-customer-history");
    this.historyModalA11y?.open(opener);
  }

  closeHistoryModal() {
    this.historyModalA11y?.close();
    this.dom.modalHistory.classList.add("d-none");
    scrollLockManager.release("admin-customer-history");
  }

  openDeleteModal(id, opener) {
    const cus = store.customers.getById(id);
    if (!cus) return;

    this.state.targetDeleteId = id;
    const safeName = escapeHtml(cus.fullName || "Khách hàng");
    const isReferenced = store.customers.isReferenced(id);

    this.dom.deleteCustomerMsg.innerHTML = `Bạn có chắc chắn muốn xóa hồ sơ khách hàng <strong>${safeName}</strong>?`;

    if (isReferenced) {
      this.dom.deleteCustomerWarning.classList.remove("d-none");
      this.dom.btnConfirmDeleteCustomer.textContent = "Xác nhận Tạm ngưng (Xóa mềm)";
    } else {
      this.dom.deleteCustomerWarning.classList.add("d-none");
      this.dom.btnConfirmDeleteCustomer.textContent = "Xóa vĩnh viễn";
    }

    this.dom.modalDeleteCustomer.classList.remove("d-none");
    scrollLockManager.acquire("admin-customer-delete");
    this.deleteModalA11y?.open(opener);
  }

  closeDeleteModal() {
    this.deleteModalA11y?.close();
    this.dom.modalDeleteCustomer.classList.add("d-none");
    scrollLockManager.release("admin-customer-delete");
    this.state.targetDeleteId = null;
  }

  async handleConfirmDelete() {
    if (!this.state.targetDeleteId) return;

    const cus = store.customers.getById(this.state.targetDeleteId);
    const safeName = cus ? cus.fullName : "Khách hàng";
    const result = await store.customers.deleteCustomer(this.state.targetDeleteId);

    if (result.success) {
      if (result.softDeleted) {
        toast.info(`Khách hàng "${safeName}" đã được chuyển sang trạng thái Tạm ngưng (Xóa mềm) để bảo toàn lịch sử giao dịch.`);
      } else {
        toast.success(`Đã xóa vĩnh viễn hồ sơ khách hàng "${safeName}".`);
      }
    } else {
      toast.error(store.customers.lastError?.message || "Không thể xóa khách hàng.");
    }

    this.closeDeleteModal();
    this.loadData();
    this.renderStats();
    this.render();
  }
}

guardAsyncMethods(CustomersPageModule.prototype, ["handleSubmitCustomer", "handleConfirmDelete"]);

export const customersPageModule = new CustomersPageModule();
