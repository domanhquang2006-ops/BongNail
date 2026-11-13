/**
 * BONG BEAUTY SALON — SPA APPOINTMENTS PAGE MODULE (VANILLA JS ES6)
 * Phạm vi: Khu vực Quản trị Admin — Quản lý Lịch hẹn Salon
 * Mục đích:
 *   - Triển khai chuẩn vòng đời Page Module (mount / unmount).
 *   - Quản lý hủy sự kiện sạch sẽ bằng AbortController.
 *   - Quản lý khóa cuộn tập trung bằng ScrollLockManager.
 *   - Bảo tồn 100% nghiệp vụ quản lý lịch hẹn:
 *     + Tìm kiếm debounce (250ms) theo mã đặt lịch, tên khách hàng hoặc SĐT.
 *     + Lọc đa chiều: theo ngày hẹn, trạng thái (pending, confirmed, checked_in, completed, cancelled),
 *       nhân viên phụ trách.
 *     + Sắp xếp linh hoạt (ngày tăng/giảm, tổng tiền, ngày tạo).
 *     + Quy trình nghiệp vụ chuyển trạng thái nghiêm ngặt (Strict Workflow Control) qua Repository.
 *     + Chuyển trạng thái nhanh trực tiếp trên từng dòng dữ liệu (Duyệt lịch, Đón khách, Hoàn thành).
 *     + Hủy lịch nhanh có nhập lý do & giải phóng slot tức thì trên Booking Engine.
 *     + Bảo tồn snapshot đóng băng dịch vụ, thời lượng và đơn giá lúc đặt lịch.
 *   - Trợ năng Modal A11y (Tab/Shift+Tab trap, Escape, Focus restoration).
 */

import { store } from "../../core/store.js";
import { formatCurrency, formatDate } from "../../utils/formatters.js";
import { escapeHtml, createModalA11y, getSalonNow, guardAsyncMethods } from "../../utils/helpers.js";
import { toast } from "../../components/toast.js";
import { t, translatePage } from "../../locales/i18n.js";
import { scrollLockManager } from "../../utils/scroll-lock.js";
import { bookingService } from "../../services/booking.service.js";
import { availabilityEngine } from "../../services/availability.service.js";
import { pricingService } from "../../services/pricing.service.js";
import { validationService } from "../../services/validation.service.js";
import { appointmentTiming, summarizeTimings } from "../../services/reminder.service.js";
import { paymentSetupWarning } from "../../services/payment.service.js";
import { isRemote } from "../../core/config.js";

/** Dấu hiệu thời gian của lịch hôm nay trên bảng Admin: chip nhỏ + vạch trái mảnh (không tô cả dòng) để không rối mắt */
const TIMING_STYLE = {
  today: { chip: "background: var(--color-gray-100, #f3f4f6); color: var(--color-gray-600, #4b5563);", bar: "" },
  soon: { chip: "background: #FEF3C7; color: #92400E;", bar: "#F59E0B" },
  due: { chip: "background: #FEE2E2; color: #B91C1C;", bar: "#DC2626" }
};

function timingLabel(timing) {
  if (timing.kind === "due") return timing.minutes > 0 ? `Quá ${timing.minutes} phút` : "Đã đến giờ";
  if (timing.kind === "soon") return `Còn ${timing.minutes} phút`;
  return "Hôm nay";
}

/**
 * Tóm tắt thanh toán của một lịch hẹn để hiển thị trong bảng và hộp chi tiết.
 * Tiền/trạng thái thanh toán do server (webhook SePay / ghi nhận tại quầy) quyết định, trang này chỉ đọc.
 * @returns {{ text: string, color: string }}
 */
function paymentSummary(apt) {
  const paid = Number(apt.paidAmount) || 0;
  const total = Number(apt.totalPrice) || 0;
  const deposit = Number(apt.depositAmount) || 0;
  if (apt.refundStatus === "required") {
    return { text: `⚠ Cần hoàn tiền ${formatCurrency(paid)}`, color: "var(--color-error)" };
  }
  if (apt.paymentStatus === "refunded" || apt.refundStatus === "refunded") {
    return { text: "Đã hoàn tiền", color: "var(--color-gray-500)" };
  }
  if (apt.paymentStatus === "paid") return { text: "Đã thanh toán đủ", color: "var(--color-success)" };
  if (apt.paymentStatus === "partially_paid") {
    return { text: `Đã thu ${formatCurrency(paid)} / ${formatCurrency(total)}`, color: "var(--color-success)" };
  }
  if (paid > 0) return { text: `Đã nhận ${formatCurrency(paid)} (chưa đủ cọc)`, color: "#B45309" };
  if (deposit > 0 && apt.status === "pending") return { text: `Chờ cọc ${formatCurrency(deposit)}`, color: "#B45309" };
  return { text: "Chưa thanh toán", color: "var(--color-gray-500)" };
}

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

export class AppointmentsPageModule {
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
    this.abortController = null;
    this.searchDebounceTimer = null;
    this.container = null;
    this.detailModalA11y = null;
    this.quickCancelModalA11y = null;
    this.createModalA11y = null;
  }

  getTitle() {
    return t("appointments.managementTitle") || "Quản lý Lịch hẹn — BongBeauty Admin";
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
    this.populateStaffFilter();
    this.render();
    this.checkUrlParams();

    // 7. Mỗi phút cập nhật chip/vạch thời gian tại chỗ (không vẽ lại bảng để không mất tiêu điểm khi đang thao tác)
    this.timingTimer = setInterval(() => this._refreshTimings(), 60 * 1000);
  }

  /** Chip + vạch trái + dòng tóm tắt theo giờ salon hiện tại */
  _refreshTimings() {
    if (!this.dom.tableBody) return;
    const now = new Date();
    this.dom.tableBody.querySelectorAll("tr[data-appointment-id]").forEach((row) => {
      const apt = this.state.appointments.find((a) => a.id === row.getAttribute("data-appointment-id"));
      const chip = row.querySelector(".apt-timing");
      const firstCell = row.querySelector("td");
      const timing = apt ? appointmentTiming(apt, now) : null;
      if (chip) {
        chip.textContent = timing ? timingLabel(timing) : "";
        chip.setAttribute("style", timing ? `display: inline-block; margin-top: 4px; padding: 1px 8px; border-radius: 999px; font-size: 11px; font-weight: 600; ${TIMING_STYLE[timing.kind].chip}` : "display: none;");
      }
      if (firstCell) firstCell.style.boxShadow = timing && TIMING_STYLE[timing.kind].bar ? `inset 3px 0 0 ${TIMING_STYLE[timing.kind].bar}` : "";
    });
    this._renderTodaySummary(now);
  }

  /** Dòng nhắc khi thanh toán cọc online chưa bật (chỉ chế độ Supabase; chế độ local không có thanh toán online) */
  _renderPaymentWarning() {
    const box = this.dom.paymentWarning;
    if (!box) return;
    const message = isRemote() ? paymentSetupWarning(store.getSettings()) : "";
    box.textContent = message;
    box.hidden = !message;
  }

  _renderTodaySummary(now = new Date()) {
    const box = this.dom.todaySummary;
    if (!box) return;
    const s = summarizeTimings(this.state.appointments, now);
    const total = s.today + s.soon + s.due;
    box.hidden = total === 0;
    if (total === 0) return;
    const parts = [`Hôm nay: ${total} lịch`];
    if (s.soon) parts.push(`${s.soon} sắp đến (trong 60 phút)`);
    if (s.due) parts.push(`${s.due} đã đến giờ chưa đón khách`);
    box.textContent = parts.join(" · ");
  }

  unmount() {
    // 1. Đóng và dọn dẹp các modal nếu đang mở
    if (this.detailModalA11y) {
      this.detailModalA11y.close();
      this.detailModalA11y = null;
    }
    if (this.quickCancelModalA11y) {
      this.quickCancelModalA11y.close();
      this.quickCancelModalA11y = null;
    }
    if (this.createModalA11y) {
      this.createModalA11y.close();
      this.createModalA11y = null;
    }

    // 2. Mở khóa cuộn an toàn
    scrollLockManager.releaseByPrefix("admin-appointment");

    // 3. Dọn sạch timer debounce
    if (this.searchDebounceTimer) {
      clearTimeout(this.searchDebounceTimer);
      this.searchDebounceTimer = null;
    }

    clearInterval(this.timingTimer);
    this.timingTimer = null;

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
      <!-- Toolbar: Search, Filters & Sorters -->
      <div class="admin-toolbar">
        <div class="toolbar-group" style="flex: 1 1 100%; display: flex; flex-wrap: wrap; gap: var(--space-3); justify-content: space-between;">
          <div style="display: flex; gap: var(--space-3); flex-wrap: wrap; flex-grow: 1;">
            <div class="search-input-wrap" style="min-width: 280px; flex-grow: 1;">
              <span class="search-icon" aria-hidden="true">🔍</span>
              <input type="text" id="appointment-search-input" placeholder="Tìm theo mã lịch hẹn, tên khách hàng hoặc số điện thoại..." aria-label="Tìm kiếm lịch hẹn">
            </div>

            <input type="date" id="appointment-date-filter" class="filter-select" title="Lọc theo ngày hẹn" aria-label="Lọc theo ngày hẹn">

            <select id="appointment-status-filter" class="filter-select" aria-label="Lọc theo trạng thái">
              <option value="all">Tất cả trạng thái</option>
              <option value="pending">Chờ xác nhận</option>
              <option value="confirmed">Đã xác nhận</option>
              <option value="checked_in">Khách đã đến</option>
              <option value="completed">Hoàn thành</option>
              <option value="cancelled">Đã hủy</option>
            </select>

            <select id="appointment-staff-filter" class="filter-select" aria-label="Lọc theo nhân viên">
              <option value="all">Tất cả nhân viên</option>
            </select>

            <select id="appointment-sort-select" class="filter-select" aria-label="Sắp xếp danh sách">
              <option value="date_asc">Ngày hẹn (Sắp tới trước)</option>
              <option value="date_desc">Ngày hẹn (Xa nhất trước)</option>
              <option value="price_desc">Tổng tiền (Cao &rarr; Thấp)</option>
              <option value="created_desc">Đặt gần đây nhất</option>
            </select>

            <button type="button" id="btn-clear-filters" class="btn btn-sm btn-outline" data-i18n="common.resetFiltersTitle" data-i18n-attr="title" aria-label="Đặt lại bộ lọc">
              <span>🔄</span> <span data-i18n="common.clearFilters">${t("common.clearFilters")}</span>
            </button>
          </div>

          <div>
            <button id="btn-open-create-appointment" class="btn btn-primary" type="button">
              <span>+</span> <span data-i18n="appointments.createBtn">${t("appointments.createBtn") || "Tạo Lịch Hẹn"}</span>
            </button>
          </div>
        </div>
      </div>

      <!-- Nhắc khi chưa bật thanh toán cọc online (thiếu ngân hàng/số tài khoản hoặc tỷ lệ cọc = 0) -->
      <div id="appointments-payment-warning" role="status" hidden style="margin: 0 0 var(--space-3); padding: 8px 14px; border-left: 3px solid #F59E0B; border-radius: 6px; background: #FEF3C7; color: #92400E; font-size: var(--font-size-sm);"></div>

      <!-- Tóm tắt lịch hôm nay (sắp đến / đến giờ); ẩn khi hôm nay không có lịch cần chú ý -->
      <div id="appointments-today-summary" role="status" hidden style="margin: 0 0 var(--space-3); padding: 8px 14px; border-radius: 8px; background: var(--color-gray-100, #f3f4f6); color: var(--color-gray-700, #374151); font-size: var(--font-size-sm);"></div>

      <!-- Appointments Data Table Card -->
      <div class="admin-card" style="padding: 0; overflow: hidden;">
        <div class="admin-table-wrap">
          <table class="admin-table">
            <thead>
              <tr>
                <th style="width: 140px;">Mã Lịch Hẹn</th>
                <th>Khách Hàng</th>
                <th>Dịch Vụ</th>
                <th style="width: 130px;">Kỹ Thuật Viên</th>
                <th style="width: 160px;">Ngày &amp; Giờ</th>
                <th style="width: 120px;">Tổng Tiền</th>
                <th style="width: 130px;">Trạng Thái</th>
                <th style="width: 200px; text-align: center;">Thao Tác</th>
              </tr>
            </thead>
            <tbody id="appointments-table-body">
              <!-- Render động bởi AppointmentsPageModule -->
            </tbody>
          </table>
        </div>
        
        <div style="padding: var(--space-4) var(--space-6); background: #FFFFFF; border-top: 1px solid var(--color-gray-200); display: flex; justify-content: space-between; align-items: center; font-size: var(--font-size-xs); color: var(--color-gray-500);">
          <div id="appointments-count-text">Hiển thị 0 lịch hẹn</div>
          <div>Hệ thống Quản lý Salon BongBeauty &copy; 2026</div>
        </div>
      </div>

      <!-- Modal Xem Chi Tiết & Chuyển Trạng Thái Lịch Hẹn -->
      <div class="modal-overlay d-none" id="modal-appointment-detail" role="dialog" aria-modal="true" aria-labelledby="modal-detail-title">
        <div class="modal-container" style="max-width: 640px;">
          <div class="modal-header">
            <div>
              <h3 class="modal-title" id="modal-detail-title">Chi Tiết Lịch Hẹn</h3>
              <div id="detail-booking-code" style="font-size: var(--font-size-xs); color: var(--color-gold); font-weight: bold; margin-top: var(--space-1);"></div>
            </div>
            <button type="button" class="modal-close-btn" id="btn-close-detail-modal" aria-label="Đóng">&times;</button>
          </div>

          <div class="modal-body" style="max-height: 75vh; overflow-y: auto;">
            
            <!-- Khối Thông Tin Khách Hàng -->
            <div style="background-color: var(--color-gray-50); border-radius: var(--radius-lg); padding: var(--space-4); margin-bottom: var(--space-4); border: 1px solid var(--color-gray-200);">
              <h4 style="font-size: var(--font-size-sm); color: var(--color-charcoal-dark); margin-bottom: var(--space-3); border-bottom: 1px solid var(--color-gray-200); padding-bottom: var(--space-2);">
                👤 Thông Tin Khách Hàng
              </h4>
              <div style="display: grid; grid-template-columns: 1fr 1fr; gap: var(--space-3); font-size: var(--font-size-sm);">
                <div><strong>Họ tên:</strong> <span id="detail-customer-name"></span></div>
                <div><strong>Số điện thoại:</strong> <span id="detail-customer-phone"></span></div>
                <div><strong>Email:</strong> <span id="detail-customer-email"></span></div>
                <div><strong>Chuyên viên phục vụ:</strong> <span id="detail-staff-name"></span></div>
              </div>
              <div id="detail-notes-wrap" style="margin-top: var(--space-3); font-size: var(--font-size-xs); color: var(--color-gray-600);">
                <strong>Ghi chú:</strong> <span id="detail-customer-notes"></span>
              </div>
            </div>

            <!-- Khối Thông Tin Lịch & Dịch Vụ Cố Định (Snapshot) -->
            <div style="background-color: #FFFFFF; border-radius: var(--radius-lg); padding: var(--space-4); margin-bottom: var(--space-4); border: 1px solid var(--color-gray-200);">
              <div class="d-flex justify-between align-center" style="margin-bottom: var(--space-3); border-bottom: 1px solid var(--color-gray-200); padding-bottom: var(--space-2);">
                <h4 style="font-size: var(--font-size-sm); color: var(--color-charcoal-dark); margin: 0;">
                  💆‍♀️ Dịch Vụ Đã Đặt &amp; Thời Lượng Cố Định
                </h4>
                <div style="font-size: var(--font-size-xs); color: var(--color-gray-500);" id="detail-datetime-badge"></div>
              </div>

              <div id="detail-services-list" style="margin-bottom: var(--space-3);">
                <!-- Danh sách dịch vụ kèm giá đóng băng lúc đặt -->
              </div>

              <div style="border-top: 1px dashed var(--color-gray-300); padding-top: var(--space-3); display: flex; justify-content: space-between; align-items: center;">
                <div style="font-size: var(--font-size-sm); color: var(--color-gray-600);">
                  Tổng thời lượng: <strong id="detail-total-duration"></strong>
                </div>
                <div style="font-size: var(--font-size-base); color: var(--color-charcoal-dark);">
                  Tổng thanh toán: <strong id="detail-total-price" style="color: var(--color-success); font-size: var(--font-size-lg);"></strong>
                </div>
              </div>
            </div>

            <!-- Khối Thanh toán (đọc từ server; admin ghi nhận khoản thu tại quầy) -->
            <div id="detail-payment-block" style="background-color: #F8FAFC; border-radius: var(--radius-lg); padding: var(--space-4); border: 1px solid var(--color-gray-300); margin-bottom: var(--space-4);">
              <h4 style="font-size: var(--font-size-sm); color: var(--color-charcoal-dark); margin-bottom: var(--space-2);">💳 Thanh toán</h4>
              <div id="detail-payment-summary" style="font-size: var(--font-size-sm); line-height: 1.8;"></div>
              <div id="mark-paid-controls" style="display: flex; gap: var(--space-2); align-items: flex-end; margin-top: var(--space-3); flex-wrap: wrap;">
                <div class="form-group" style="flex: 1; min-width: 160px; margin: 0;">
                  <label class="form-label" for="mark-paid-amount">Ghi nhận khoản thu tại quầy (₫):</label>
                  <input type="number" id="mark-paid-amount" class="form-control" min="1000" step="1000" placeholder="Ví dụ: 100000">
                </div>
                <button type="button" class="btn btn-outline" id="btn-mark-paid">Ghi nhận thanh toán</button>
              </div>
              <span id="err-mark-paid" style="color: var(--color-error); font-size: var(--font-size-xs); display: block; margin-top: var(--space-1);"></span>
            </div>

            <!-- Khối Đổi Ngày, Giờ & Chuyên Viên (Reschedule Control) -->
            <div id="reschedule-control-area" style="background-color: #F8FAFC; border-radius: var(--radius-lg); padding: var(--space-4); border: 1px solid var(--color-gray-300); margin-bottom: var(--space-4);">
              <h4 style="font-size: var(--font-size-sm); color: var(--color-charcoal-dark); margin-bottom: var(--space-2);">
                📅 Điều Chỉnh Lịch Hẹn & Chuyên Viên (Reschedule Appointment)
              </h4>
              <p style="font-size: var(--font-size-xs); color: var(--color-gray-500); margin-bottom: var(--space-3);">
                Mọi thay đổi ngày, giờ hoặc chuyên viên sẽ được kiểm tra ca làm việc, ngày nghỉ và chống trùng lịch (Anti-overlap) tự động.
              </p>
              <div style="display: grid; grid-template-columns: 1fr 1fr; gap: var(--space-3); margin-bottom: var(--space-3);">
                <div class="form-group">
                  <label class="form-label" for="reschedule-date">Ngày hẹn mới:</label>
                  <input type="date" id="reschedule-date" class="form-control">
                </div>
                <div class="form-group">
                  <label class="form-label" for="reschedule-time">Giờ bắt đầu mới:</label>
                  <input type="time" id="reschedule-time" class="form-control" step="1800">
                </div>
              </div>
              <div class="form-group" style="margin-bottom: var(--space-3);">
                <label class="form-label" for="reschedule-staff">Chuyên viên phụ trách:</label>
                <select id="reschedule-staff" class="form-control"></select>
              </div>
              <div class="d-flex justify-end">
                <button type="button" class="btn btn-outline" id="btn-apply-reschedule">
                  💾 Lưu Thay Đổi Lịch Hẹn
                </button>
              </div>
            </div>

            <!-- Khối Quy Trình Chuyển Đổi Trạng Thái Nghiệp Vụ (Strict Workflow) -->
            <div style="background-color: #FFFDF8; border-radius: var(--radius-lg); padding: var(--space-4); border: 1px solid var(--color-gold); box-shadow: var(--shadow-sm);">
              <h4 style="font-size: var(--font-size-sm); color: var(--color-charcoal-dark); margin-bottom: var(--space-2);">
                ⚡ Quy Trình Nghiệp Vụ Salon (Status Workflow)
              </h4>
              <div class="d-flex align-center" style="gap: var(--space-3); margin-bottom: var(--space-3); font-size: var(--font-size-sm);">
                <span>Trạng thái hiện tại:</span>
                <span id="detail-current-status-badge"></span>
              </div>

              <div id="workflow-control-area">
                <div class="form-group" style="margin-bottom: var(--space-3);">
                  <label class="form-label" for="select-next-status">Chuyển sang trạng thái tiếp theo hợp lệ:</label>
                  <select id="select-next-status" class="form-control">
                    <!-- Sinh động theo getNextValidStatuses -->
                  </select>
                </div>

                <div class="form-group d-none" id="cancel-reason-group">
                  <label class="form-label required" for="input-cancel-reason">Lý do hủy lịch:</label>
                  <input type="text" id="input-cancel-reason" class="form-control" placeholder="Nhập lý do hủy (ví dụ: Khách bận đột xuất, Salon hết phòng...)">
                </div>

                <div class="d-flex justify-between align-center" style="margin-top: var(--space-3);">
                  <div style="font-size: var(--font-size-xs); color: var(--color-gray-500);" id="workflow-hint"></div>
                  <button type="button" class="btn btn-primary" id="btn-apply-transition">
                    Cập nhật Trạng thái
                  </button>
                </div>
              </div>

              <div id="workflow-terminal-notice" class="d-none" style="padding: var(--space-3); background-color: var(--color-gray-100); border-radius: var(--radius-md); font-size: var(--font-size-xs); color: var(--color-gray-600); text-align: center;">
                🔒 Lịch hẹn này đã ở trạng thái kết thúc (<span id="terminal-status-name"></span>). Theo quy trình nghiệp vụ salon, trạng thái này không thể đảo ngược hoặc sửa đổi thêm.
              </div>
            </div>

          </div>

          <div class="modal-footer">
            <button type="button" class="btn btn-outline" id="btn-dismiss-detail-modal">Đóng</button>
          </div>
        </div>
      </div>

      <!-- Modal Xác Nhận Hủy Lịch Nhanh -->
      <div class="modal-overlay d-none" id="modal-quick-cancel" role="dialog" aria-modal="true" aria-labelledby="modal-cancel-title">
        <div class="modal-container" style="max-width: 460px;">
          <div class="modal-header">
            <h3 class="modal-title" id="modal-cancel-title" style="color: var(--color-error);">Xác nhận Hủy Lịch Hẹn</h3>
            <button type="button" class="modal-close-btn" id="btn-close-quick-cancel" aria-label="Đóng">&times;</button>
          </div>
          <div class="modal-body">
            <p style="font-size: var(--font-size-sm); color: var(--color-charcoal); line-height: var(--line-height-relaxed);">
              Bạn có chắc chắn muốn hủy lịch hẹn <strong id="quick-cancel-code"></strong>?
            </p>
            <div style="margin-top: var(--space-3);">
              <label class="form-label" for="quick-cancel-reason">Lý do hủy (tùy chọn):</label>
              <input type="text" id="quick-cancel-reason" class="form-control" placeholder="Ví dụ: Khách bận đột xuất...">
            </div>
            <div style="margin-top: var(--space-3); padding: var(--space-2) var(--space-3); background: #FEF2F2; border-left: 3px solid var(--color-error); font-size: var(--font-size-xs); color: #991B1B;">
              ℹ️ Khi hủy lịch, khung giờ đã đặt của kỹ thuật viên sẽ lập tức được giải phóng trên hệ thống Booking của khách hàng.
            </div>
          </div>
          <div class="modal-footer">
            <button type="button" class="btn btn-outline" id="btn-dismiss-quick-cancel">Quay lại</button>
            <button type="button" class="btn btn-danger" id="btn-confirm-quick-cancel">Xác nhận Hủy Lịch</button>
          </div>
        </div>
      </div>

      <!-- Modal Tạo Lịch Hẹn Trực Tiếp Từ Admin -->
      <div class="modal-overlay d-none" id="modal-create-appointment" role="dialog" aria-modal="true" aria-labelledby="modal-create-apt-title">
        <div class="modal-container" style="max-width: 640px;">
          <div class="modal-header">
            <h3 class="modal-title" id="modal-create-apt-title" data-i18n="appointments.createModalTitle">Tạo Lịch Hẹn Salon Mới</h3>
            <button type="button" class="modal-close-btn" id="btn-close-create-apt" aria-label="Đóng">&times;</button>
          </div>

          <form id="form-admin-create-apt" novalidate>
            <div class="modal-body" style="max-height: 75vh; overflow-y: auto;">
              
              <!-- 1. Chọn khách hàng hoặc nhập mới -->
              <div class="form-group" style="margin-bottom: var(--space-3);">
                <label class="form-label required" for="create-apt-customer-select">Khách hàng:</label>
                <select id="create-apt-customer-select" class="form-control">
                  <option value="new">+ Nhập khách hàng mới / Khách vãng lai</option>
                </select>
              </div>

              <!-- Form nhập khách mới nếu chọn value="new" -->
              <div id="create-apt-new-customer-box" style="background: var(--color-gray-50); border: 1px solid var(--color-gray-200); border-radius: var(--radius-md); padding: var(--space-3); margin-bottom: var(--space-3);">
                <div style="display: grid; grid-template-columns: 1fr 1fr; gap: var(--space-3);">
                  <div class="form-group">
                    <label class="form-label required" for="create-apt-name">Họ và tên khách:</label>
                    <input type="text" id="create-apt-name" class="form-control" placeholder="Ví dụ: Lê Bảo Anh">
                    <span class="form-error-msg" id="err-create-name" style="color: var(--color-error); font-size: var(--font-size-xs);"></span>
                  </div>
                  <div class="form-group">
                    <label class="form-label required" for="create-apt-phone">Số điện thoại:</label>
                    <input type="tel" id="create-apt-phone" class="form-control" placeholder="Ví dụ: 0912345678">
                    <span class="form-error-msg" id="err-create-phone" style="color: var(--color-error); font-size: var(--font-size-xs);"></span>
                  </div>
                </div>
                <div class="form-group" style="margin-top: var(--space-2); margin-bottom: 0;">
                  <label class="form-label" for="create-apt-email">Email (tùy chọn):</label>
                  <input type="email" id="create-apt-email" class="form-control" placeholder="khach@example.com">
                </div>
              </div>

              <!-- 2. Chọn dịch vụ (Multi-select checklist) -->
              <div class="form-group" style="margin-bottom: var(--space-3);">
                <label class="form-label required">Chọn dịch vụ phục vụ:</label>
                <div id="create-apt-services-list" style="max-height: 160px; overflow-y: auto; border: 1px solid var(--color-gray-300); border-radius: var(--radius-md); padding: var(--space-2); background: #FFFFFF;">
                  <!-- Checkbox danh sách dịch vụ render động -->
                </div>
                <span class="form-error-msg" id="err-create-services" style="color: var(--color-error); font-size: var(--font-size-xs);"></span>
                <div class="d-flex justify-between align-center" style="margin-top: var(--space-2); padding: var(--space-2) var(--space-3); background: #F8FAFC; border-radius: var(--radius-sm); font-size: var(--font-size-xs);">
                  <span>Tổng thời gian: <strong id="create-apt-summary-duration">0 phút</strong></span>
                  <span>Tổng thanh toán: <strong id="create-apt-summary-price" style="color: var(--color-success); font-size: var(--font-size-sm);">0 đ</strong></span>
                </div>
              </div>

              <!-- 3. Chọn Kỹ thuật viên & Ngày hẹn -->
              <div style="display: grid; grid-template-columns: 1fr 1fr; gap: var(--space-3); margin-bottom: var(--space-3);">
                <div class="form-group">
                  <label class="form-label required" for="create-apt-staff-select">Kỹ thuật viên:</label>
                  <select id="create-apt-staff-select" class="form-control">
                    <option value="any">Chuyên viên linh hoạt (Sớm nhất)</option>
                  </select>
                </div>
                <div class="form-group">
                  <label class="form-label required" for="create-apt-date-input">Ngày hẹn:</label>
                  <input type="date" id="create-apt-date-input" class="form-control">
                  <span class="form-error-msg" id="err-create-date" style="color: var(--color-error); font-size: var(--font-size-xs);"></span>
                </div>
              </div>

              <!-- 4. Chọn Khung giờ trống (Availability Slot) -->
              <div class="form-group" style="margin-bottom: var(--space-3);">
                <label class="form-label required" for="create-apt-slot-select">Khung giờ bắt đầu:</label>
                <select id="create-apt-slot-select" class="form-control">
                  <option value="">-- Chọn dịch vụ và ngày hẹn trước --</option>
                </select>
                <span class="form-error-msg" id="err-create-slot" style="color: var(--color-error); font-size: var(--font-size-xs);"></span>
                <div id="create-apt-slot-notice" style="font-size: var(--font-size-xs); color: var(--color-gray-500); margin-top: 4px;"></div>
              </div>

              <!-- 5. Ghi chú -->
              <div class="form-group" style="margin-bottom: 0;">
                <label class="form-label" for="create-apt-notes">Ghi chú cho tiệm:</label>
                <textarea id="create-apt-notes" class="form-control" rows="2" placeholder="Ghi chú sở thích, yêu cầu làm nhẹ tay hoặc thông tin thêm..."></textarea>
              </div>

            </div>

            <div class="modal-footer">
              <button type="button" class="btn btn-outline" id="btn-dismiss-create-apt">Hủy bỏ</button>
              <button type="submit" class="btn btn-primary" id="btn-submit-create-apt">Xác nhận Tạo Lịch</button>
            </div>
          </form>
        </div>
      </div>
    `;
  }

  _cacheDom() {
    this.dom = {
      tableBody: this.container.querySelector("#appointments-table-body"),
      todaySummary: this.container.querySelector("#appointments-today-summary"),
      paymentWarning: this.container.querySelector("#appointments-payment-warning"),
      countText: this.container.querySelector("#appointments-count-text"),
      searchInput: this.container.querySelector("#appointment-search-input"),
      dateFilter: this.container.querySelector("#appointment-date-filter"),
      statusFilter: this.container.querySelector("#appointment-status-filter"),
      staffFilter: this.container.querySelector("#appointment-staff-filter"),
      sortSelect: this.container.querySelector("#appointment-sort-select"),
      btnClearFilters: this.container.querySelector("#btn-clear-filters"),

      // Detail Modal
      modalDetail: this.container.querySelector("#modal-appointment-detail"),
      detailBookingCode: this.container.querySelector("#detail-booking-code"),
      detailCustomerName: this.container.querySelector("#detail-customer-name"),
      detailCustomerPhone: this.container.querySelector("#detail-customer-phone"),
      detailCustomerEmail: this.container.querySelector("#detail-customer-email"),
      detailStaffName: this.container.querySelector("#detail-staff-name"),
      detailCustomerNotes: this.container.querySelector("#detail-customer-notes"),
      detailNotesWrap: this.container.querySelector("#detail-notes-wrap"),
      detailDatetimeBadge: this.container.querySelector("#detail-datetime-badge"),
      detailServicesList: this.container.querySelector("#detail-services-list"),
      detailTotalDuration: this.container.querySelector("#detail-total-duration"),
      detailTotalPrice: this.container.querySelector("#detail-total-price"),
      detailPaymentSummary: this.container.querySelector("#detail-payment-summary"),
      markPaidControls: this.container.querySelector("#mark-paid-controls"),
      markPaidAmount: this.container.querySelector("#mark-paid-amount"),
      btnMarkPaid: this.container.querySelector("#btn-mark-paid"),
      errMarkPaid: this.container.querySelector("#err-mark-paid"),
      detailCurrentStatusBadge: this.container.querySelector("#detail-current-status-badge"),
      rescheduleControlArea: this.container.querySelector("#reschedule-control-area"),
      rescheduleDate: this.container.querySelector("#reschedule-date"),
      rescheduleTime: this.container.querySelector("#reschedule-time"),
      rescheduleStaff: this.container.querySelector("#reschedule-staff"),
      btnApplyReschedule: this.container.querySelector("#btn-apply-reschedule"),
      workflowControlArea: this.container.querySelector("#workflow-control-area"),
      selectNextStatus: this.container.querySelector("#select-next-status"),
      cancelReasonGroup: this.container.querySelector("#cancel-reason-group"),
      inputCancelReason: this.container.querySelector("#input-cancel-reason"),
      workflowHint: this.container.querySelector("#workflow-hint"),
      btnApplyTransition: this.container.querySelector("#btn-apply-transition"),
      workflowTerminalNotice: this.container.querySelector("#workflow-terminal-notice"),
      terminalStatusName: this.container.querySelector("#terminal-status-name"),
      btnCloseDetailModal: this.container.querySelector("#btn-close-detail-modal"),
      btnDismissDetailModal: this.container.querySelector("#btn-dismiss-detail-modal"),

      // Quick Cancel Modal
      modalQuickCancel: this.container.querySelector("#modal-quick-cancel"),
      quickCancelCode: this.container.querySelector("#quick-cancel-code"),
      quickCancelReason: this.container.querySelector("#quick-cancel-reason"),
      btnCloseQuickCancel: this.container.querySelector("#btn-close-quick-cancel"),
      btnDismissQuickCancel: this.container.querySelector("#btn-dismiss-quick-cancel"),
      btnConfirmQuickCancel: this.container.querySelector("#btn-confirm-quick-cancel"),

      // Create Appointment Modal
      btnOpenCreateAppointment: this.container.querySelector("#btn-open-create-appointment"),
      modalCreateAppointment: this.container.querySelector("#modal-create-appointment"),
      formCreateAppointment: this.container.querySelector("#form-admin-create-apt"),
      createCustomerSelect: this.container.querySelector("#create-apt-customer-select"),
      createNewCustomerBox: this.container.querySelector("#create-apt-new-customer-box"),
      createCustName: this.container.querySelector("#create-apt-name"),
      createCustPhone: this.container.querySelector("#create-apt-phone"),
      createCustEmail: this.container.querySelector("#create-apt-email"),
      createServicesList: this.container.querySelector("#create-apt-services-list"),
      createSummaryDuration: this.container.querySelector("#create-apt-summary-duration"),
      createSummaryPrice: this.container.querySelector("#create-apt-summary-price"),
      createStaffSelect: this.container.querySelector("#create-apt-staff-select"),
      createDateInput: this.container.querySelector("#create-apt-date-input"),
      createSlotSelect: this.container.querySelector("#create-apt-slot-select"),
      createSlotNotice: this.container.querySelector("#create-apt-slot-notice"),
      createNotes: this.container.querySelector("#create-apt-notes"),
      btnCloseCreateModal: this.container.querySelector("#btn-close-create-apt"),
      btnDismissCreateModal: this.container.querySelector("#btn-dismiss-create-apt"),
      btnSubmitCreateAppointment: this.container.querySelector("#btn-submit-create-apt"),
      errCreateName: this.container.querySelector("#err-create-name"),
      errCreatePhone: this.container.querySelector("#err-create-phone"),
      errCreateServices: this.container.querySelector("#err-create-services"),
      errCreateDate: this.container.querySelector("#err-create-date"),
      errCreateSlot: this.container.querySelector("#err-create-slot")
    };
  }

  _setupA11y() {
    this.detailModalA11y = createModalA11y(this.dom.modalDetail, () => this.closeDetailModal());
    this.quickCancelModalA11y = createModalA11y(this.dom.modalQuickCancel, () => this.closeQuickCancelModal());
    this.createModalA11y = createModalA11y(this.dom.modalCreateAppointment, () => this.closeCreateAppointmentModal());
  }

  checkUrlParams() {
    try {
      const urlParams = new URLSearchParams(window.location.search);
      const targetId = urlParams.get("id");
      const targetCode = urlParams.get("code");
      if (targetId) {
        setTimeout(() => this.openDetailModal(targetId), 150);
      } else if (targetCode) {
        const found = this.state.appointments.find(
          (a) => (a.bookingCode || "").toUpperCase() === targetCode.toUpperCase()
        );
        if (found) setTimeout(() => this.openDetailModal(found.id), 150);
      }
    } catch (e) {
      console.warn("[AppointmentsPage] Lỗi đọc tham số URL:", e);
    }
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

    // 2. Lọc theo ngày
    this.dom.dateFilter?.addEventListener(
      "change",
      (e) => {
        this.state.dateFilter = e.target.value;
        this.render();
      },
      { signal }
    );

    // 3. Lọc theo trạng thái
    this.dom.statusFilter?.addEventListener(
      "change",
      (e) => {
        this.state.statusFilter = e.target.value;
        this.render();
      },
      { signal }
    );

    // 4. Lọc theo nhân viên
    this.dom.staffFilter?.addEventListener(
      "change",
      (e) => {
        this.state.staffFilter = e.target.value;
        this.render();
      },
      { signal }
    );

    // 5. Sắp xếp
    this.dom.sortSelect?.addEventListener(
      "change",
      (e) => {
        this.state.sortBy = e.target.value;
        this.render();
      },
      { signal }
    );

    // 6. Xóa bộ lọc
    this.dom.btnClearFilters?.addEventListener(
      "click",
      () => {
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
      },
      { signal }
    );

    // 7. Đóng modal chi tiết
    this.dom.btnCloseDetailModal?.addEventListener("click", () => this.closeDetailModal(), { signal });
    this.dom.btnDismissDetailModal?.addEventListener("click", () => this.closeDetailModal(), { signal });
    this.dom.modalDetail?.addEventListener(
      "click",
      (e) => {
        if (e.target === this.dom.modalDetail) this.closeDetailModal();
      },
      { signal }
    );

    // 8. Đổi trạng thái tiếp theo trong modal chi tiết
    this.dom.selectNextStatus?.addEventListener(
      "change",
      (e) => {
        if (e.target.value === "cancelled") {
          this.dom.cancelReasonGroup?.classList.remove("d-none");
        } else {
          this.dom.cancelReasonGroup?.classList.add("d-none");
        }
      },
      { signal }
    );

    // 9. Áp dụng chuyển đổi trạng thái
    this.dom.btnMarkPaid?.addEventListener("click", () => this.handleMarkPaid(), { signal });

    this.dom.btnApplyTransition?.addEventListener(
      "click",
      () => {
        this.handleApplyTransition();
      },
      { signal }
    );

    // 9.5. Áp dụng điều chỉnh lịch hẹn & chuyên viên (Reschedule)
    this.dom.btnApplyReschedule?.addEventListener(
      "click",
      () => {
        this.handleApplyReschedule();
      },
      { signal }
    );

    // 10. Đóng modal hủy nhanh
    this.dom.btnCloseQuickCancel?.addEventListener("click", () => this.closeQuickCancelModal(), { signal });
    this.dom.btnDismissQuickCancel?.addEventListener("click", () => this.closeQuickCancelModal(), { signal });
    this.dom.modalQuickCancel?.addEventListener(
      "click",
      (e) => {
        if (e.target === this.dom.modalQuickCancel) this.closeQuickCancelModal();
      },
      { signal }
    );

    // 11. Xác nhận hủy nhanh
    this.dom.btnConfirmQuickCancel?.addEventListener(
      "click",
      () => {
        this.handleConfirmQuickCancel();
      },
      { signal }
    );

    // 11.5. Mở và đóng Modal Tạo Lịch Hẹn Trực Tiếp
    this.dom.btnOpenCreateAppointment?.addEventListener(
      "click",
      (e) => {
        this.openCreateAppointmentModal(e.currentTarget);
      },
      { signal }
    );
    this.dom.btnCloseCreateModal?.addEventListener(
      "click",
      () => {
        this.closeCreateAppointmentModal();
      },
      { signal }
    );
    this.dom.btnDismissCreateModal?.addEventListener(
      "click",
      () => {
        this.closeCreateAppointmentModal();
      },
      { signal }
    );
    this.dom.modalCreateAppointment?.addEventListener(
      "click",
      (e) => {
        if (e.target === this.dom.modalCreateAppointment) {
          this.closeCreateAppointmentModal();
        }
      },
      { signal }
    );
    this.dom.createCustomerSelect?.addEventListener(
      "change",
      () => {
        this.handleCustomerSelectChange();
      },
      { signal }
    );
    this.dom.createServicesList?.addEventListener(
      "change",
      () => {
        this.updateCreateAppointmentCalculations();
      },
      { signal }
    );
    this.dom.createStaffSelect?.addEventListener(
      "change",
      () => {
        this.refreshCreateAppointmentSlots();
      },
      { signal }
    );
    this.dom.createDateInput?.addEventListener(
      "change",
      () => {
        this.refreshCreateAppointmentSlots();
      },
      { signal }
    );
    this.dom.formCreateAppointment?.addEventListener(
      "submit",
      (e) => {
        e.preventDefault();
        this.handleCreateAppointmentSubmit();
      },
      { signal }
    );

    // 12. Phím Escape toàn cục đóng modal
    window.addEventListener(
      "keydown",
      (e) => {
        if (e.key === "Escape") {
          if (this.dom.modalDetail && !this.dom.modalDetail.classList.contains("d-none")) {
            this.closeDetailModal();
          }
          if (this.dom.modalQuickCancel && !this.dom.modalQuickCancel.classList.contains("d-none")) {
            this.closeQuickCancelModal();
          }
          if (this.dom.modalCreateAppointment && !this.dom.modalCreateAppointment.classList.contains("d-none")) {
            this.closeCreateAppointmentModal();
          }
        }
      },
      { signal }
    );

    // 13. Lắng nghe cập nhật kho lưu trữ
    window.addEventListener(
      "salonStorageUpdated",
      (e) => {
        if (
          e.detail?.key === store.appointments.storageKey ||
          e.detail?.key === store.staff.storageKey ||
          e.detail?.key === store.services.storageKey ||
          e.detail?.key === "ALL"
        ) {
          this.loadData();
          this.populateStaffFilter();
          this.render();
        }
      },
      { signal }
    );

    // 14. Lắng nghe thay đổi ngôn ngữ
    window.addEventListener(
      "languageChanged",
      () => {
        translatePage(this.container);
        this.render();
      },
      { signal }
    );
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
    if (Array.isArray(apt.servicesSnapshot) && apt.servicesSnapshot.length > 0) {
      return apt.servicesSnapshot.map((s) => s.name).join(", ");
    }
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

    this._renderTodaySummary();
    this._renderPaymentWarning();

    const isFiltered = !!(this.state.searchKeyword || this.state.dateFilter || this.state.statusFilter !== "all" || this.state.staffFilter !== "all" || this.state.sortBy !== "date_asc");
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
              <div class="empty-state-icon">📅</div>
              <h3 style="font-size: var(--font-size-base); color: var(--color-charcoal-dark); margin-bottom: var(--space-2);" data-i18n="appointments.noMatchTitle">${t("appointments.noMatchTitle")}</h3>
              <p style="font-size: var(--font-size-sm); color: var(--color-gray-500); margin-bottom: var(--space-3);" data-i18n="appointments.noMatchSub">${t("appointments.noMatchSub")}</p>
              <button type="button" class="btn btn-sm btn-outline btn-reset-filters-empty" style="margin: 0 auto;">
                <span>🔄</span> <span data-i18n="common.clearFiltersNow">${t("common.clearFiltersNow")}</span>
              </button>
            </div>
          </td>
        </tr>
      `;
      this.dom.tableBody.querySelector(".btn-reset-filters-empty")?.addEventListener("click", () => {
        this.dom.btnClearFilters?.click();
      });
      return;
    }

    this.dom.tableBody.innerHTML = filtered
      .map((apt) => {
        const staff = this.state.staffMap.get(apt.staffId);
        const staffName = staff ? staff.fullName || staff.name : apt.staffId || "Chưa phân công";
        const statusCfg = STATUS_CONFIG[apt.status] || {
          label: apt.status,
          badgeClass: "badge-pending",
          quickAction: null
        };

        const servicesSummary = this.getServicesText(apt);
        const formattedDate = formatDate(apt.appointmentDate);
        const timeRange = `${apt.startTime} - ${apt.endTime}`;

        const timing = appointmentTiming(apt);
        const safeCode = escapeHtml(apt.bookingCode || apt.id);
        const safeCustomer = escapeHtml(apt.customerName || "Khách");
        const safePhone = escapeHtml(apt.phone || "");
        const safeStaff = escapeHtml(staffName);
        const safeServices = escapeHtml(servicesSummary);
        const safeDate = escapeHtml(formattedDate);
        const safeTime = escapeHtml(timeRange);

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
            <td${timing && TIMING_STYLE[timing.kind].bar ? ` style="box-shadow: inset 3px 0 0 ${TIMING_STYLE[timing.kind].bar};"` : ""}>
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
              <span class="apt-timing" style="${timing ? `display: inline-block; margin-top: 4px; padding: 1px 8px; border-radius: 999px; font-size: 11px; font-weight: 600; ${TIMING_STYLE[timing.kind].chip}` : "display: none;"}">${timing ? escapeHtml(timingLabel(timing)) : ""}</span>
            </td>
            <td>
              <strong style="color: var(--color-success);">${formatCurrency(apt.totalPrice)}</strong>
              <div style="font-size: 11px; color: ${paymentSummary(apt).color};">${escapeHtml(paymentSummary(apt).text)}</div>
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

    this._bindRowActions();
  }

  _bindRowActions() {
    // Xem chi tiết
    this.dom.tableBody.querySelectorAll(".btn-view-apt").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = btn.dataset.id;
        this.openDetailModal(id, btn);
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
        this.openQuickCancelModal(id, btn);
      });
    });
  }

  openDetailModal(id, opener) {
    const apt = store.appointments.getById(id);
    if (!apt) {
      toast.error("Không tìm thấy thông tin lịch hẹn.");
      return;
    }

    this.state.selectedAppointmentId = id;

    this.dom.detailBookingCode.textContent = `MÃ LỊCH HẸN: ${apt.bookingCode || apt.id}`;
    this.dom.detailCustomerName.textContent = apt.customerName;
    this.dom.detailCustomerPhone.textContent = apt.phone;
    this.dom.detailCustomerEmail.textContent = apt.email || "Không có";

    const staff = this.state.staffMap.get(apt.staffId);
    this.dom.detailStaffName.textContent = staff ? `${staff.fullName || staff.name} (${staff.position || staff.role || "KTV"})` : apt.staffId || "Chưa phân công";

    if (apt.notes) {
      this.dom.detailCustomerNotes.textContent = apt.notes;
      this.dom.detailNotesWrap.classList.remove("d-none");
    } else {
      this.dom.detailNotesWrap.classList.add("d-none");
    }

    this.dom.detailDatetimeBadge.textContent = `📅 ${formatDate(apt.appointmentDate)} | ⏰ ${apt.startTime} - ${apt.endTime}`;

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
    // Giá đã SAU giảm (cọc/thanh toán tính trên số này); lịch có voucher ghi rõ mức giảm để thu đúng tại quầy
    this.dom.detailTotalPrice.textContent =
      Number(apt.discountAmount) > 0
        ? `${formatCurrency(apt.totalPrice)} (đã giảm ${formatCurrency(apt.discountAmount)} — voucher ${apt.voucherCode || ""}, giá gốc ${formatCurrency(apt.subtotal)})`
        : formatCurrency(apt.totalPrice);
    this.renderDetailPayment(apt);

    const currentCfg = STATUS_CONFIG[apt.status] || { label: apt.status, badgeClass: "badge-pending" };
    this.dom.detailCurrentStatusBadge.innerHTML = `<span class="badge ${currentCfg.badgeClass}">${currentCfg.label}</span>`;

    const allowedNext = store.appointments.getNextValidStatuses(apt.status);

    if (allowedNext.length === 0) {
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

      this.dom.cancelReasonGroup.classList.add("d-none");
      if (this.dom.inputCancelReason) this.dom.inputCancelReason.value = "";

      if (allowedNext[0] === "cancelled") {
        this.dom.cancelReasonGroup.classList.remove("d-none");
      }

      this.dom.workflowHint.textContent = `Chỉ cho phép chuyển sang: ${allowedNext
        .map((s) => STATUS_CONFIG[s]?.label || s)
        .join(" hoặc ")}`;
    }

    // Khởi tạo khối Reschedule (Đổi ngày, giờ, chuyên viên)
    if (apt.status === "completed" || apt.status === "cancelled") {
      this.dom.rescheduleControlArea?.classList.add("d-none");
    } else {
      this.dom.rescheduleControlArea?.classList.remove("d-none");
      if (this.dom.rescheduleDate) this.dom.rescheduleDate.value = apt.appointmentDate || "";
      if (this.dom.rescheduleTime) this.dom.rescheduleTime.value = apt.startTime || "";
      if (this.dom.rescheduleStaff) {
        const staffList = store.staff.getAll().filter((s) => !s.isDeleted);
        this.dom.rescheduleStaff.innerHTML = staffList
          .map(
            (s) =>
              `<option value="${escapeHtml(s.id)}" ${s.id === apt.staffId ? "selected" : ""}>${escapeHtml(s.fullName || s.name)} (${escapeHtml(s.position || "KTV")})</option>`
          )
          .join("");
      }
    }

    this.dom.modalDetail.classList.remove("d-none");
    scrollLockManager.acquire("admin-appointment-detail");
    this.detailModalA11y?.open(opener);
  }

  /** Hiển thị tóm tắt thanh toán + ô ghi nhận khoản thu trong hộp chi tiết */
  renderDetailPayment(apt) {
    if (!this.dom.detailPaymentSummary) return;
    const total = Number(apt.totalPrice) || 0;
    const paid = Number(apt.paidAmount) || 0;
    const deposit = Number(apt.depositAmount) || 0;
    const summary = paymentSummary(apt);

    const rows = [
      `<div><strong style="color: ${summary.color};">${escapeHtml(summary.text)}</strong></div>`,
      deposit > 0 ? `<div>Tiền cọc yêu cầu: <strong>${formatCurrency(deposit)}</strong></div>` : "",
      `<div>Đã thu: <strong>${formatCurrency(paid)}</strong> / ${formatCurrency(total)}</div>`
    ];
    if (apt.refundStatus === "required") {
      rows.push(`<div style="color: var(--color-error);">Lịch đã hủy/quá hạn nhưng đã nhận tiền — cần liên hệ khách để hoàn tiền thủ công.</div>`);
    }
    this.dom.detailPaymentSummary.innerHTML = rows.join("");

    const canCollect = apt.status !== "cancelled" && apt.paymentStatus !== "paid" && apt.paymentStatus !== "refunded";
    this.dom.markPaidControls?.classList.toggle("d-none", !canCollect);
    if (this.dom.errMarkPaid) this.dom.errMarkPaid.textContent = "";
    if (canCollect && this.dom.markPaidAmount) {
      const depositLeft = deposit > paid && apt.status === "pending" ? deposit - paid : 0;
      this.dom.markPaidAmount.value = String(depositLeft || Math.max(0, total - paid) || "");
    }
  }

  async handleMarkPaid() {
    const id = this.state.selectedAppointmentId;
    if (!id) return;
    if (this.dom.errMarkPaid) this.dom.errMarkPaid.textContent = "";

    const amount = Math.round(Number(this.dom.markPaidAmount?.value));
    if (!Number.isFinite(amount) || amount <= 0) {
      if (this.dom.errMarkPaid) this.dom.errMarkPaid.textContent = "Vui lòng nhập số tiền hợp lệ (lớn hơn 0).";
      return;
    }

    const result = await store.appointments.markPaid(id, amount, "cash", "Ghi nhận tại quầy");
    if (result.success) {
      toast.success(`Đã ghi nhận khoản thu ${formatCurrency(amount)}.`);
      this.loadData();
      this.render();
      const fresh = store.appointments.getById(id);
      if (fresh) this.renderDetailPayment(fresh);
    } else {
      toast.error(result.message || "Không thể ghi nhận thanh toán.");
    }
  }

  async handleApplyReschedule() {
    if (!this.state.selectedAppointmentId) return;

    const newDate = this.dom.rescheduleDate?.value;
    const newStartTime = this.dom.rescheduleTime?.value;
    const newStaffId = this.dom.rescheduleStaff?.value;

    if (!newDate || !newStartTime) {
      toast.error("Vui lòng nhập ngày và giờ hẹn hợp lệ.");
      return;
    }

    const result = await store.appointments.rescheduleAppointment({
      appointmentId: this.state.selectedAppointmentId,
      newDate,
      newStartTime,
      newStaffId,
      staffList: store.staff.getAll()
    });

    if (result.success) {
      toast.success("Đã cập nhật ngày giờ và kỹ thuật viên cho lịch hẹn thành công.");
      const updatedApt = result.appointment;
      if (this.dom.detailDatetimeBadge) {
        this.dom.detailDatetimeBadge.textContent = `📅 ${formatDate(updatedApt.appointmentDate)} | ⏰ ${updatedApt.startTime} - ${updatedApt.endTime}`;
      }
      const staff = this.state.staffMap.get(updatedApt.staffId);
      if (this.dom.detailStaffName) {
        this.dom.detailStaffName.textContent = staff
          ? `${staff.fullName || staff.name} (${staff.position || staff.role || "KTV"})`
          : updatedApt.staffId;
      }
      this.loadData();
      this.render();
    } else {
      toast.error(result.message || "Không thể đổi lịch hẹn do xung đột thời gian hoặc ca làm.");
    }
  }

  closeDetailModal() {
    this.detailModalA11y?.close();
    this.dom.modalDetail.classList.add("d-none");
    scrollLockManager.release("admin-appointment-detail");
    this.state.selectedAppointmentId = null;
  }

  async handleApplyTransition() {
    if (!this.state.selectedAppointmentId) return;

    const nextStatus = this.dom.selectNextStatus.value;
    const reason = this.dom.inputCancelReason ? this.dom.inputCancelReason.value.trim() : "";

    await this.performTransition(this.state.selectedAppointmentId, nextStatus, reason, () => {
      this.closeDetailModal();
    });
  }

  async performTransition(appointmentId, nextStatus, reason = "", onSuccess = null) {
    const apt = store.appointments.getById(appointmentId);
    if (!apt) return;

    const result = await store.appointments.transitionStatus(appointmentId, nextStatus, reason);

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

  openQuickCancelModal(id, opener) {
    const apt = store.appointments.getById(id);
    if (!apt) return;

    this.state.quickCancelId = id;
    this.dom.quickCancelCode.textContent = apt.bookingCode || apt.id;
    if (this.dom.quickCancelReason) this.dom.quickCancelReason.value = "";

    this.dom.modalQuickCancel.classList.remove("d-none");
    scrollLockManager.acquire("admin-appointment-cancel");
    this.quickCancelModalA11y?.open(opener);
  }

  closeQuickCancelModal() {
    this.quickCancelModalA11y?.close();
    this.dom.modalQuickCancel.classList.add("d-none");
    scrollLockManager.release("admin-appointment-cancel");
    this.state.quickCancelId = null;
  }

  async handleConfirmQuickCancel() {
    if (!this.state.quickCancelId) return;

    const reason = this.dom.quickCancelReason ? this.dom.quickCancelReason.value.trim() : "";
    await this.performTransition(this.state.quickCancelId, "cancelled", reason, () => {
      this.closeQuickCancelModal();
    });
  }

  openCreateAppointmentModal(opener) {
    if (!this.dom.modalCreateAppointment) return;

    // Reset error messages
    if (this.dom.errCreateName) this.dom.errCreateName.textContent = "";
    if (this.dom.errCreatePhone) this.dom.errCreatePhone.textContent = "";
    if (this.dom.errCreateServices) this.dom.errCreateServices.textContent = "";
    if (this.dom.errCreateDate) this.dom.errCreateDate.textContent = "";
    if (this.dom.errCreateSlot) this.dom.errCreateSlot.textContent = "";

    // 1. Populate Customers Select
    if (this.dom.createCustomerSelect) {
      const customers = store.customers.getAll().filter((c) => !c.isDeleted);
      let custHtml = `<option value="new">${t("appointments.newCustomerOption") || "+ Nhập khách hàng mới / Khách vãng lai"}</option>`;
      customers.forEach((c) => {
        custHtml += `<option value="${escapeHtml(c.id)}">${escapeHtml(c.fullName || c.name)} (${escapeHtml(c.phone)})</option>`;
      });
      this.dom.createCustomerSelect.innerHTML = custHtml;
      this.dom.createCustomerSelect.value = "new";
    }
    if (this.dom.createNewCustomerBox) {
      this.dom.createNewCustomerBox.classList.remove("d-none");
    }
    if (this.dom.createCustName) this.dom.createCustName.value = "";
    if (this.dom.createCustPhone) this.dom.createCustPhone.value = "";
    if (this.dom.createCustEmail) this.dom.createCustEmail.value = "";
    if (this.dom.createNotes) this.dom.createNotes.value = "";

    // 2. Populate Services List with checkboxes
    if (this.dom.createServicesList) {
      const services = store.services.getAll().filter((s) => s.status === "active" && !s.isDeleted);
      this.dom.createServicesList.innerHTML = services
        .map(
          (s) => `
        <label style="display: flex; align-items: center; justify-content: space-between; padding: 6px 8px; border-radius: 4px; cursor: pointer; margin-bottom: 2px; border-bottom: 1px solid var(--color-gray-100);" class="service-checkbox-label">
          <div style="display: flex; align-items: center; gap: 8px;">
            <input type="checkbox" name="create-apt-service" value="${escapeHtml(s.id)}" class="create-apt-srv-cb">
            <span style="font-size: var(--font-size-sm); font-weight: 500;">${escapeHtml(s.name)}</span>
          </div>
          <div style="font-size: var(--font-size-xs); color: var(--color-gray-600);">
            <span>${s.duration} phút</span> &bull; <strong style="color: var(--color-gold);">${formatCurrency(s.price)}</strong>
          </div>
        </label>
      `
        )
        .join("");
    }

    // 3. Set Date default = Today, min = Today
    const todayStr = this._getTodayDateString();
    if (this.dom.createDateInput) {
      this.dom.createDateInput.min = todayStr;
      this.dom.createDateInput.value = todayStr;
    }

    // 4. Update Staff Select & Slots
    this.updateCreateAppointmentCalculations();

    // 5. Open Modal
    this.dom.modalCreateAppointment.classList.remove("d-none");
    scrollLockManager.acquire("admin-appointment-create");
    this.createModalA11y?.open(opener);
  }

  _getTodayDateString() {
    return getSalonNow().date; // giờ salon, khớp server
  }

  closeCreateAppointmentModal() {
    this.createModalA11y?.close();
    this.dom.modalCreateAppointment?.classList.add("d-none");
    scrollLockManager.release("admin-appointment-create");
  }

  handleCustomerSelectChange() {
    const val = this.dom.createCustomerSelect?.value;
    if (val === "new") {
      this.dom.createNewCustomerBox?.classList.remove("d-none");
    } else {
      this.dom.createNewCustomerBox?.classList.add("d-none");
    }
  }

  getSelectedServiceIds() {
    if (!this.dom.createServicesList) return [];
    const checked = Array.from(this.dom.createServicesList.querySelectorAll('input[type="checkbox"]:checked'));
    return checked.map((cb) => cb.value);
  }

  updateCreateAppointmentCalculations() {
    const serviceIds = this.getSelectedServiceIds();
    const { totalDuration, totalPrice } = pricingService.calculateTotals(serviceIds);

    if (this.dom.createSummaryDuration) {
      this.dom.createSummaryDuration.textContent = `${totalDuration} phút`;
    }
    if (this.dom.createSummaryPrice) {
      this.dom.createSummaryPrice.textContent = formatCurrency(totalPrice);
    }

    // Cập nhật danh sách Kỹ thuật viên phù hợp chuyên môn
    if (this.dom.createStaffSelect) {
      const currentSelectedStaff = this.dom.createStaffSelect.value;
      const allActiveStaff = store.staff.getAll().filter((s) => s.status === "active" && !s.isDeleted);
      let staffHtml = '<option value="any">Chuyên viên linh hoạt (Sớm nhất)</option>';

      allActiveStaff.forEach((stf) => {
        const hasSkills =
          serviceIds.length === 0 ||
          serviceIds.every(
            (srvId) => Array.isArray(stf.assignedServiceIds) && stf.assignedServiceIds.includes(srvId)
          );
        if (hasSkills) {
          staffHtml += `<option value="${escapeHtml(stf.id)}">${escapeHtml(stf.fullName || stf.name)} (${escapeHtml(stf.position || "KTV")})</option>`;
        }
      });

      this.dom.createStaffSelect.innerHTML = staffHtml;
      if (Array.from(this.dom.createStaffSelect.options).some((o) => o.value === currentSelectedStaff)) {
        this.dom.createStaffSelect.value = currentSelectedStaff;
      } else {
        this.dom.createStaffSelect.value = "any";
      }
    }

    this.refreshCreateAppointmentSlots();
  }

  refreshCreateAppointmentSlots() {
    if (!this.dom.createSlotSelect) return;
    const serviceIds = this.getSelectedServiceIds();
    const date = this.dom.createDateInput?.value;
    const staffId = this.dom.createStaffSelect?.value || "any";

    if (this.dom.errCreateServices) this.dom.errCreateServices.textContent = "";
    if (this.dom.errCreateSlot) this.dom.errCreateSlot.textContent = "";

    if (serviceIds.length === 0 || !date) {
      this.dom.createSlotSelect.innerHTML = '<option value="">-- Chọn dịch vụ và ngày hẹn trước --</option>';
      if (this.dom.createSlotNotice) this.dom.createSlotNotice.textContent = "";
      return;
    }

    const { totalDuration } = pricingService.calculateTotals(serviceIds);
    const slots = availabilityEngine.generateSlots({
      date,
      totalDuration,
      staffId,
      serviceIds
    });

    const availableSlots = slots.filter((s) => s.available);

    if (availableSlots.length === 0) {
      this.dom.createSlotSelect.innerHTML = '<option value="">-- Không có khung giờ phù hợp --</option>';
      if (this.dom.createSlotNotice) {
        this.dom.createSlotNotice.textContent = "Toàn bộ khung giờ trong ngày đã kín lịch hoặc ngoài ca làm việc.";
        this.dom.createSlotNotice.style.color = "var(--color-error)";
      }
    } else {
      let optHtml = '<option value="">-- Chọn khung giờ bắt đầu --</option>';
      slots.forEach((s) => {
        if (s.available) {
          optHtml += `<option value="${s.time}">🕒 ${s.time} - ${s.endTime} (Còn trống)</option>`;
        } else {
          optHtml += `<option value="${s.time}" disabled>🔒 ${s.time} - ${s.endTime} (${s.reason || "Kín lịch"})</option>`;
        }
      });
      this.dom.createSlotSelect.innerHTML = optHtml;
      if (this.dom.createSlotNotice) {
        this.dom.createSlotNotice.textContent = `Tìm thấy ${availableSlots.length} khung giờ khả dụng cho dịch vụ này.`;
        this.dom.createSlotNotice.style.color = "var(--color-success)";
      }
    }
  }

  async handleCreateAppointmentSubmit() {
    if (this.dom.errCreateName) this.dom.errCreateName.textContent = "";
    if (this.dom.errCreatePhone) this.dom.errCreatePhone.textContent = "";
    if (this.dom.errCreateServices) this.dom.errCreateServices.textContent = "";
    if (this.dom.errCreateDate) this.dom.errCreateDate.textContent = "";
    if (this.dom.errCreateSlot) this.dom.errCreateSlot.textContent = "";

    const customerMode = this.dom.createCustomerSelect?.value;
    let customerName = "";
    let customerPhone = "";
    let customerEmail = "";

    if (customerMode === "new") {
      customerName = (this.dom.createCustName?.value || "").trim();
      customerPhone = (this.dom.createCustPhone?.value || "").trim();
      customerEmail = (this.dom.createCustEmail?.value || "").trim();

      if (!customerName || customerName.length < 2) {
        if (this.dom.errCreateName) this.dom.errCreateName.textContent = "Họ và tên khách hàng bắt buộc (tối thiểu 2 ký tự).";
        return;
      }

      if (!validationService.isValidVietnamesePhone(customerPhone)) {
        if (this.dom.errCreatePhone) this.dom.errCreatePhone.textContent = "Số điện thoại không hợp lệ (phải gồm 10 chữ số chuẩn VN).";
        return;
      }

      if (customerEmail && !validationService.isValidEmail(customerEmail)) {
        toast.error("Định dạng email không hợp lệ.");
        return;
      }
    } else {
      const existingCustomer = store.customers.getById(customerMode);
      if (!existingCustomer) {
        toast.error("Không tìm thấy thông tin khách hàng đã chọn.");
        return;
      }
      customerName = existingCustomer.fullName || existingCustomer.name;
      customerPhone = existingCustomer.phone;
      customerEmail = existingCustomer.email || "";
    }

    const serviceIds = this.getSelectedServiceIds();
    if (serviceIds.length === 0) {
      if (this.dom.errCreateServices) this.dom.errCreateServices.textContent = "Vui lòng chọn ít nhất một dịch vụ.";
      return;
    }

    const date = this.dom.createDateInput?.value;
    if (!date) {
      if (this.dom.errCreateDate) this.dom.errCreateDate.textContent = "Vui lòng chọn ngày hẹn.";
      return;
    }
    if (!validationService.isNotPastDate(date)) {
      if (this.dom.errCreateDate) this.dom.errCreateDate.textContent = "Không thể đặt lịch vào ngày trong quá khứ.";
      return;
    }

    const startTime = this.dom.createSlotSelect?.value;
    if (!startTime) {
      if (this.dom.errCreateSlot) this.dom.errCreateSlot.textContent = "Vui lòng chọn khung giờ hẹn còn trống.";
      return;
    }

    const staffId = this.dom.createStaffSelect?.value || "any";
    const notes = (this.dom.createNotes?.value || "").trim();

    // Gọi trực tiếp luồng nghiệp vụ tạo lịch duy nhất bookingService.createBooking
    // asAdmin: đặt tại quầy/điện thoại nên không bắt đặt cọc giữ chỗ
    const bookingResult = await bookingService.createBooking(
      {
        serviceIds,
        date,
        startTime,
        staffId,
        customerName,
        phone: customerPhone,
        email: customerEmail,
        notes
      },
      { asAdmin: true }
    );

    if (bookingResult.success) {
      toast.success(`Tạo lịch hẹn thành công! Mã đặt lịch: ${bookingResult.appointment.bookingCode}`);
      this.closeCreateAppointmentModal();
      this.loadData();
      this.render();
    } else {
      toast.error(bookingResult.message || "Không thể tạo lịch hẹn.");
    }
  }
}

guardAsyncMethods(AppointmentsPageModule.prototype, [
  "handleApplyReschedule",
  "handleApplyTransition",
  "handleConfirmQuickCancel",
  "handleCreateAppointmentSubmit",
  "handleMarkPaid"
]);

export const appointmentsPageModule = new AppointmentsPageModule();
