/**
 * BONG BEAUTY SALON — SPA DASHBOARD PAGE MODULE
 * Phạm vi: Khu vực Quản trị Admin
 * Mục đích:
 *   - Triển khai chuẩn vòng đời Page Module (mount / unmount), hủy sự kiện bằng AbortController, chống race condition khi nạp báo cáo.
 *   - Báo cáo doanh thu: chọn kiểu xem Ngày (một tháng, mỗi cột một ngày) / Tháng (một năm, mỗi cột một tháng) / Năm (mọi năm)
 *     hoặc khoảng tùy chọn từ ngày–đến ngày,
 *     hai cách xem do admin chọn: "Tổng quan" (biểu đồ + bảng) và "Kế toán" (bảng chi tiết theo kỳ, thợ, dịch vụ, từng khoản thu),
 *     và xuất Excel (.xlsx) đúng khoảng đang xem.
 *   - Chỉ số vận hành theo cùng khoảng, nguồn lực, lịch hẹn sắp tới và top dịch vụ.
 * Số liệu tiền do server tính (RPC revenue_report, giờ salon); chế độ demo tính theo ngày hẹn (xem services/revenue-report.service.js).
 */

import { store } from "../../core/store.js";
import { statisticsService } from "../../services/statistics.service.js";
import {
  revenueReportService,
  exportRevenueXlsx,
  resolveView,
  validateRange,
  describeRange,
  formatPeriod,
  VIEW_MODES,
  GROUP_LABELS,
  METHOD_LABELS,
  STATUS_LABELS
} from "../../services/revenue-report.service.js";
import { buildRevenueChartSvg } from "../components/revenue-chart.js";
import { toast } from "../../components/toast.js";
import { formatCurrency, formatDate } from "../../utils/formatters.js";
import { escapeHtml, getSalonNow } from "../../utils/helpers.js";
import { t, translatePage } from "../../locales/i18n.js";

const STATUS_BADGES = {
  pending: '<span class="badge badge-pending">Chờ xác nhận</span>',
  confirmed: '<span class="badge badge-confirmed">Đã xác nhận</span>',
  checked_in: '<span class="badge badge-in-progress">Đã đến tiệm</span>',
  completed: '<span class="badge badge-completed">Hoàn thành</span>',
  cancelled: '<span class="badge badge-cancelled">Đã hủy</span>'
};

const PAYMENT_BADGES = {
  paid: '<span class="badge badge-completed" style="font-size: 11px;">Đã thanh toán</span>',
  unpaid: '<span class="badge badge-pending" style="font-size: 11px;">Chưa thanh toán</span>',
  partially_paid: '<span class="badge badge-in-progress" style="font-size: 11px;">Một phần</span>',
  refunded: '<span class="badge badge-cancelled" style="font-size: 11px;">Hoàn tiền</span>'
};

const VIEWS = { overview: "Tổng quan", accounting: "Kế toán" };
const DETAIL_PAGE = 200;
const PREF_KEY = "bb_dashboard_prefs";

/** Ghi nhớ cách xem và khoảng thời gian admin đã chọn (chỉ để tiện, không bắt buộc; lỗi bộ nhớ thì bỏ qua) */
function readPrefs() {
  try {
    const raw = JSON.parse(window.localStorage.getItem(PREF_KEY) || "{}");
    return {
      view: Object.hasOwn(VIEWS, raw.view) ? raw.view : "overview",
      mode: Object.hasOwn(VIEW_MODES, raw.mode) && raw.mode !== "custom" ? raw.mode : "day"
    };
  } catch (err) {
    return { view: "overview", mode: "day" };
  }
}
function writePrefs(prefs) {
  try {
    window.localStorage.setItem(PREF_KEY, JSON.stringify(prefs));
  } catch (err) {
    /* bộ nhớ trình duyệt bị chặn: bỏ qua */
  }
}

const cur = (v) => escapeHtml(formatCurrency(Number(v) || 0));
const num = (v) => (Number(v) || 0).toLocaleString("vi-VN");

export class DashboardPageModule {
  constructor() {
    const prefs = readPrefs();
    this.state = {
      mode: prefs.mode,
      month: "",
      year: "",
      custom: { from: "", to: "" },
      group: "day",
      view: prefs.view,
      tab: "period",
      detailLimit: DETAIL_PAGE,
      report: null,
      loading: false,
      error: "",
      appointments: [],
      customers: [],
      services: [],
      staff: [],
      staffMap: new Map(),
      servicesMap: new Map()
    };

    this.dom = {};
    this.abortController = null;
    this.timerIds = [];
    this.reqToken = 0;
    this.container = null;
  }

  getTitle() {
    return t("dashboard.title") || "Bảng Điều khiển Salon — BongBeauty Admin";
  }

  async mount(outletElement, context) {
    this.container = outletElement;
    this.abortController = new AbortController();
    const signal = this.abortController.signal;

    this.container.innerHTML = this._getTemplateHtml();
    translatePage(this.container);
    this._cacheDom();
    this._bindEvents(signal);

    this.state.group = this._view().group;
    this.loadData();
    this.render();
    this.loadReport();
  }

  unmount() {
    if (this.abortController) {
      this.abortController.abort();
      this.abortController = null;
    }
    this.timerIds.forEach((id) => clearTimeout(id));
    this.timerIds = [];
    this.reqToken += 1; // bỏ kết quả nạp báo cáo đang chạy dở
    this.dom = {};
    this.container = null;
  }

  /* ---------------------------------------------------------------- khoảng thời gian */

  /** Khoảng và cách gộp theo kiểu xem đang chọn (nguồn duy nhất cho cả hai) */
  _view() {
    const { mode, month, year, custom } = this.state;
    return resolveView(mode, getSalonNow().date, { month, year, custom });
  }

  _currentRange() {
    const { from, to } = this._view();
    return { from, to };
  }

  /* ---------------------------------------------------------------- khung giao diện */

  _getTemplateHtml() {
    const modeButtons = Object.entries(VIEW_MODES)
      .map(([k, label]) => `<button type="button" class="btn btn-sm btn-outline rv-preset" data-mode="${k}" aria-pressed="false">${escapeHtml(label)}</button>`)
      .join("");
    const viewButtons = Object.entries(VIEWS)
      .map(([k, label]) => `<button type="button" class="rv-seg" data-view="${k}" role="tab" aria-selected="false">${escapeHtml(label)}</button>`)
      .join("");

    return `
      <!-- Báo cáo doanh thu: kiểu xem Ngày/Tháng/Năm/Tùy chọn, mốc, cách xem, xuất Excel -->
      <section class="rv-toolbar admin-card" aria-label="Bộ lọc báo cáo doanh thu">
        <div class="rv-toolbar-row">
          <div class="rv-presets" role="group" aria-label="Xem theo">${modeButtons}</div>
          <div class="rv-controls">
            <label class="rv-field" id="rv-pick-month"><span>Tháng</span>
              <input type="month" id="rv-month" class="form-control">
            </label>
            <label class="rv-field" id="rv-pick-year"><span>Năm</span>
              <input type="number" id="rv-year" class="form-control" min="2000" max="2100" step="1">
            </label>
            <div class="rv-views" role="tablist" aria-label="Cách xem thống kê">${viewButtons}</div>
            <button type="button" class="btn btn-primary" id="rv-export" disabled>⬇ Xuất Excel</button>
          </div>
        </div>
        <div id="rv-custom" class="rv-custom d-none">
          <label class="rv-field"><span>Từ ngày</span><input type="date" id="rv-from" class="form-control"></label>
          <label class="rv-field"><span>Đến ngày</span><input type="date" id="rv-to" class="form-control"></label>
          <button type="button" class="btn btn-outline" id="rv-apply">Áp dụng</button>
          <span id="rv-range-error" class="rv-error" role="alert"></span>
        </div>
        <div class="rv-meta">
          <strong id="rv-range-label"></strong>
          <span class="live-dot" aria-hidden="true"></span>
          <span id="rv-source-note">Dữ liệu đồng bộ thời gian thực</span>
        </div>
      </section>

      <div id="rv-notice" class="rv-notice d-none" role="status"></div>

      <!-- Chỉ số tiền -->
      <div class="rv-kpis" id="rv-kpis">
        <div class="metric-card rv-kpi rv-kpi--gold">
          <div class="metric-title">Thực thu</div>
          <div class="metric-value" id="kpi-collected">—</div>
          <div class="metric-sub" id="kpi-collected-sub">Tiền thật nhận theo ngày thu</div>
        </div>
        <div class="metric-card rv-kpi rv-kpi--green">
          <div class="metric-title">Giá trị dịch vụ hoàn thành</div>
          <div class="metric-value" id="kpi-completed">—</div>
          <div class="metric-sub" id="kpi-completed-sub">Theo ngày hẹn</div>
        </div>
        <div class="metric-card rv-kpi rv-kpi--blue">
          <div class="metric-title">Còn phải thu</div>
          <div class="metric-value" id="kpi-outstanding">—</div>
          <div class="metric-sub">Phần chưa thu của lịch chưa hủy</div>
        </div>
        <div class="metric-card rv-kpi rv-kpi--red">
          <div class="metric-title">Cần hoàn tiền</div>
          <div class="metric-value" id="kpi-refund">—</div>
          <div class="metric-sub">Không tính vào doanh thu</div>
        </div>
      </div>

      <div id="rv-body" class="rv-body" aria-live="polite"></div>

      <!-- Vận hành trong khoảng đã chọn -->
      <h2 class="rv-section-title">Vận hành</h2>
      <div class="metrics-grid">
        <div class="metric-card">
          <div class="metric-title" data-i18n="dashboard.totalBookings">Tổng lịch hẹn</div>
          <div class="metric-value" id="metric-total-bookings">0</div>
          <div class="metric-sub" id="metric-total-sub">0 lịch trong kỳ chọn</div>
        </div>

        <div class="metric-card">
          <div class="metric-title" data-i18n="dashboard.todayBookings">Lịch hôm nay</div>
          <div class="metric-value" id="metric-today-bookings" style="color: var(--color-info);">0</div>
          <div class="metric-sub">Cần phục vụ trong ngày</div>
        </div>

        <div class="metric-card">
          <div class="metric-title" data-i18n="dashboard.pendingBookings">Chờ xác nhận</div>
          <div class="metric-value" id="metric-pending-bookings" style="color: var(--color-warning);">0</div>
          <div class="metric-sub">Cần salon duyệt ngay</div>
        </div>

        <div class="metric-card">
          <div class="metric-title" data-i18n="dashboard.completedBookings">Đã hoàn thành</div>
          <div class="metric-value" id="metric-completed-bookings" style="color: var(--color-success);">0</div>
          <div class="metric-sub">Đã phục vụ xong</div>
        </div>

        <div class="metric-card">
          <div class="metric-title" data-i18n="dashboard.cancelledBookings">Lịch đã hủy</div>
          <div class="metric-value" id="metric-cancelled-bookings" style="color: var(--color-error);">0</div>
          <div class="metric-sub">Không phát sinh doanh thu</div>
        </div>
      </div>

      <!-- Nguồn lực hiện tại -->
      <div class="resource-strip">
        <div class="resource-item">
          <div class="resource-icon">👥</div>
          <div>
            <div style="font-size: var(--font-size-xs); color: var(--color-gray-500);" data-i18n="dashboard.activeCustomers">Khách hàng hoạt động</div>
            <div style="font-size: var(--font-size-lg); font-weight: bold; color: var(--color-charcoal-dark);" id="res-active-customers">0</div>
          </div>
        </div>

        <div class="resource-item">
          <div class="resource-icon">💆‍♀️</div>
          <div>
            <div style="font-size: var(--font-size-xs); color: var(--color-gray-500);" data-i18n="dashboard.activeServices">Dịch vụ đang hoạt động</div>
            <div style="font-size: var(--font-size-lg); font-weight: bold; color: var(--color-charcoal-dark);" id="res-active-services">0</div>
          </div>
        </div>

        <div class="resource-item">
          <div class="resource-icon">👩‍💼</div>
          <div>
            <div style="font-size: var(--font-size-xs); color: var(--color-gray-500);" data-i18n="dashboard.activeStaff">Nhân viên đang làm việc</div>
            <div style="font-size: var(--font-size-lg); font-weight: bold; color: var(--color-charcoal-dark);" id="res-active-staff">0</div>
          </div>
        </div>
      </div>

      <div class="dashboard-2col">
        <!-- Cột trái: lịch hẹn sắp tới -->
        <div class="admin-card" style="padding: var(--space-6);">
          <div class="d-flex justify-between align-center" style="margin-bottom: var(--space-4);">
            <h2 style="font-size: var(--font-size-base); color: var(--color-charcoal-dark); margin: 0;" data-i18n="dashboard.upcomingAppointments">
              Lịch hẹn sắp tới
            </h2>
            <a href="/admin/appointments" class="btn btn-sm btn-outline" style="font-size: var(--font-size-xs);" data-i18n="dashboard.viewAll">
              ${t("dashboard.viewAll")}
            </a>
          </div>

          <div id="upcoming-table-wrap" class="admin-table-wrap">
            <table class="admin-table">
              <thead>
                <tr>
                  <th>Mã lịch</th>
                  <th>Khách hàng</th>
                  <th>Dịch vụ</th>
                  <th>Chuyên viên</th>
                  <th>Thời gian</th>
                  <th>Trạng thái</th>
                  <th>Thanh toán</th>
                  <th style="text-align: center;">Xem</th>
                </tr>
              </thead>
              <tbody id="upcoming-appointments-body"></tbody>
            </table>
          </div>

          <div id="upcoming-empty-state" class="empty-state d-none" style="padding: var(--space-8) var(--space-4);">
            <div class="empty-state-icon">📅</div>
            <div style="font-size: var(--font-size-sm); color: var(--color-gray-600); margin-bottom: var(--space-3);" data-i18n="dashboard.noUpcoming">
              Chưa có lịch hẹn sắp tới nào trong hệ thống.
            </div>
            <a href="/booking.html" class="btn btn-sm btn-primary" target="_blank">
              Tạo lịch hẹn mới
            </a>
          </div>
        </div>

        <!-- Cột phải: top dịch vụ -->
        <div class="admin-card" style="padding: var(--space-6);">
          <div class="d-flex justify-between align-center" style="margin-bottom: var(--space-4);">
            <h2 style="font-size: var(--font-size-base); color: var(--color-charcoal-dark); margin: 0;" data-i18n="dashboard.topServices">
              Top dịch vụ được đặt nhiều nhất
            </h2>
            <span class="badge badge-pending" style="font-size: 11px;">Theo kỳ lọc</span>
          </div>

          <div id="top-services-list"></div>

          <div id="top-services-empty" class="empty-state d-none" style="padding: var(--space-8) var(--space-4);">
            <div class="empty-state-icon">📊</div>
            <div style="font-size: var(--font-size-sm); color: var(--color-gray-600);" data-i18n="dashboard.noTopServices">
              Chưa có dữ liệu thống kê dịch vụ trong kỳ này.
            </div>
          </div>
        </div>
      </div>
    `;
  }

  _cacheDom() {
    const q = (s) => this.container.querySelector(s);
    this.dom = {
      modeButtons: this.container.querySelectorAll("[data-mode]"),
      viewButtons: this.container.querySelectorAll("[data-view]"),
      month: q("#rv-month"),
      year: q("#rv-year"),
      pickMonth: q("#rv-pick-month"),
      pickYear: q("#rv-pick-year"),
      custom: q("#rv-custom"),
      from: q("#rv-from"),
      to: q("#rv-to"),
      apply: q("#rv-apply"),
      rangeError: q("#rv-range-error"),
      rangeLabel: q("#rv-range-label"),
      sourceNote: q("#rv-source-note"),
      exportBtn: q("#rv-export"),
      notice: q("#rv-notice"),
      kpiCollected: q("#kpi-collected"),
      kpiCollectedSub: q("#kpi-collected-sub"),
      kpiCompleted: q("#kpi-completed"),
      kpiCompletedSub: q("#kpi-completed-sub"),
      kpiOutstanding: q("#kpi-outstanding"),
      kpiRefund: q("#kpi-refund"),
      body: q("#rv-body"),
      metricTotalBookings: q("#metric-total-bookings"),
      metricTotalSub: q("#metric-total-sub"),
      metricTodayBookings: q("#metric-today-bookings"),
      metricPendingBookings: q("#metric-pending-bookings"),
      metricCompletedBookings: q("#metric-completed-bookings"),
      metricCancelledBookings: q("#metric-cancelled-bookings"),
      resCustomers: q("#res-active-customers"),
      resServices: q("#res-active-services"),
      resStaff: q("#res-active-staff"),
      upcomingContainer: q("#upcoming-appointments-body"),
      upcomingEmpty: q("#upcoming-empty-state"),
      upcomingTableWrap: q("#upcoming-table-wrap"),
      topServicesContainer: q("#top-services-list"),
      topServicesEmpty: q("#top-services-empty")
    };
  }

  _bindEvents(signal) {
    this.dom.modeButtons.forEach((btn) => {
      btn.addEventListener("click", () => this.setMode(btn.dataset.mode), { signal });
    });
    this.dom.viewButtons.forEach((btn) => {
      btn.addEventListener("click", () => this.setView(btn.dataset.view), { signal });
    });
    this.dom.month.addEventListener("change", () => this.setMonth(this.dom.month.value), { signal });
    this.dom.year.addEventListener("change", () => this.setYear(this.dom.year.value), { signal });
    this.dom.apply.addEventListener("click", () => this.applyCustom(), { signal });
    this.dom.exportBtn.addEventListener("click", () => this.exportExcel(), { signal });

    // Chuyển tab / hiện thêm / thử lại nằm trong vùng nội dung được vẽ lại: dùng ủy quyền sự kiện
    this.dom.body.addEventListener("click", (e) => {
      const tab = e.target.closest("[data-tab]");
      if (tab) {
        this.state.tab = tab.dataset.tab;
        this.renderBody();
        return;
      }
      if (e.target.closest("[data-more]")) {
        this.state.detailLimit += DETAIL_PAGE;
        this.renderBody();
        return;
      }
      if (e.target.closest("[data-retry]")) this.loadReport();
    }, { signal });

    const refresh = () => {
      this.loadData();
      this.renderOperations();
      // Dữ liệu đổi (đồng bộ): nạp lại báo cáo sau một nhịp để không gọi server liên tục
      clearTimeout(this._refreshTimer);
      this._refreshTimer = setTimeout(() => this.loadReport({ silent: true }), 1500);
      this.timerIds.push(this._refreshTimer);
    };
    window.addEventListener("salonStorageUpdated", refresh, { signal });
    window.addEventListener("storage", (e) => {
      if (!e.key || e.key.startsWith("salon_") || e.key === "ALL") refresh();
    }, { signal });

    window.addEventListener("languageChanged", () => {
      translatePage(this.container);
      this.render();
    }, { signal });
  }

  /* ---------------------------------------------------------------- thao tác */

  setMode(mode) {
    if (!Object.hasOwn(VIEW_MODES, mode)) return;
    this.state.mode = mode;
    if (mode !== "custom") {
      writePrefs({ view: this.state.view, mode });
      this.dom.rangeError.textContent = "";
    } else if (!this.state.custom.from && !this.state.custom.to) {
      // Gợi ý ban đầu: 30 ngày gần nhất
      const today = getSalonNow().date;
      this.state.custom = { from: shiftDate(today, -29), to: today };
    }
    this.state.group = this._view().group;
    this.renderToolbar();
    if (mode !== "custom") this.loadReport();
    else this.dom.from.focus();
  }

  /** Chọn tháng cho kiểu "Ngày" (giá trị không hợp lệ: giữ lại tháng đang chọn) */
  setMonth(value) {
    if (/^\d{4}-(0[1-9]|1[0-2])$/.test(value)) {
      this.state.month = value;
      this.state.group = this._view().group;
      this.loadReport();
    } else {
      this.renderToolbar();
    }
  }

  /** Chọn năm cho kiểu "Tháng" (giá trị không hợp lệ: giữ lại năm đang chọn) */
  setYear(value) {
    const y = Number(value);
    if (/^\d{4}$/.test(value) && y >= 2000 && y <= 2100) {
      this.state.year = value;
      this.state.group = this._view().group;
      this.loadReport();
    } else {
      this.renderToolbar();
    }
  }

  applyCustom() {
    const from = this.dom.from.value;
    const to = this.dom.to.value;
    const range = { from: from || null, to: to || null };
    const error = !from || !to ? "Vui lòng chọn đủ ngày bắt đầu và ngày kết thúc." : validateRange(range);
    this.dom.rangeError.textContent = error;
    if (error) return;
    this.state.custom = { from, to };
    this.state.group = this._view().group;
    this.renderToolbar();
    this.loadReport();
  }

  setView(view) {
    if (!Object.hasOwn(VIEWS, view) || view === this.state.view) return;
    this.state.view = view;
    writePrefs({ view, mode: this.state.mode === "custom" ? "day" : this.state.mode });
    this.renderToolbar();
    this.renderBody();
  }

  async exportExcel() {
    const report = this.state.report;
    if (!report) return;
    this.dom.exportBtn.disabled = true;
    this.dom.exportBtn.textContent = "Đang tạo file…";
    const res = await exportRevenueXlsx(report);
    if (!this.dom.exportBtn) return;
    this.dom.exportBtn.textContent = "⬇ Xuất Excel";
    this.dom.exportBtn.disabled = !this.state.report;
    if (res.success) toast.success(`Đã xuất ${res.filename}`);
    else toast.error(res.message);
  }

  /* ---------------------------------------------------------------- nạp dữ liệu */

  loadData() {
    this.state.appointments = store.appointments.getAll(false) || [];
    this.state.customers = store.customers.getAll(false) || [];
    this.state.services = store.services.getAll(false) || [];
    this.state.staff = store.staff.getAll(false) || [];

    this.state.staffMap.clear();
    this.state.staff.forEach((st) => this.state.staffMap.set(st.id, st));

    this.state.servicesMap.clear();
    this.state.services.forEach((sv) => this.state.servicesMap.set(sv.id, sv));
  }

  async loadReport({ silent = false } = {}) {
    if (!this.container) return;
    const token = ++this.reqToken;
    const range = this._currentRange();
    const rangeError = validateRange(range);
    if (rangeError) {
      this.state.error = rangeError;
      this.state.report = null;
      this.renderAll();
      return;
    }
    if (!silent) {
      this.state.loading = true;
      this.state.error = "";
      this.state.detailLimit = DETAIL_PAGE;
      this.renderAll();
    }
    const res = await revenueReportService.load({
      ...range,
      group: this.state.group,
      appointments: this.state.appointments,
      staffMap: this.state.staffMap,
      servicesMap: this.state.servicesMap
    });
    if (token !== this.reqToken || !this.container) return; // đã có yêu cầu mới hơn hoặc đã rời trang
    this.state.loading = false;
    if (res.success) {
      this.state.report = res.report;
      this.state.error = "";
    } else if (!silent || !this.state.report) {
      this.state.error = res.message || "Không tải được báo cáo doanh thu.";
      this.state.report = null;
    }
    this.renderAll();
  }

  /* ---------------------------------------------------------------- vẽ giao diện */

  render() {
    this.renderAll();
    this.renderResources();
    this.renderUpcomingAppointments();
  }

  renderAll() {
    if (!this.container) return;
    this.renderToolbar();
    this.renderKpis();
    this.renderBody();
    this.renderOperations();
    this.renderTopServices();
  }

  renderToolbar() {
    const { mode, view, month, year, custom, report } = this.state;
    const today = getSalonNow().date;
    this.dom.modeButtons.forEach((btn) => {
      const on = btn.dataset.mode === mode;
      btn.classList.toggle("is-active", on);
      btn.setAttribute("aria-pressed", String(on));
    });
    this.dom.viewButtons.forEach((btn) => {
      const on = btn.dataset.view === view;
      btn.classList.toggle("is-active", on);
      btn.setAttribute("aria-selected", String(on));
    });
    // Ô chọn mốc chỉ hiện đúng cái cần: Ngày -> tháng, Tháng -> năm; Năm và Tùy chọn không cần
    this.dom.pickMonth.classList.toggle("d-none", mode !== "day");
    this.dom.pickYear.classList.toggle("d-none", mode !== "month");
    const monthValue = month || today.slice(0, 7);
    const yearValue = year || today.slice(0, 4);
    if (this.dom.month.value !== monthValue) this.dom.month.value = monthValue;
    if (this.dom.year.value !== yearValue) this.dom.year.value = yearValue;
    this.dom.custom.classList.toggle("d-none", mode !== "custom");
    if (mode === "custom") {
      if (this.dom.from.value !== custom.from) this.dom.from.value = custom.from;
      if (this.dom.to.value !== custom.to) this.dom.to.value = custom.to;
    }
    this.dom.rangeLabel.textContent = describeRange(this._currentRange());
    this.dom.exportBtn.disabled = !report || this.state.loading;
    this.dom.sourceNote.textContent = report?.source === "local"
      ? "Chế độ demo: doanh thu tính theo ngày hẹn"
      : "Dữ liệu đồng bộ thời gian thực";
  }

  renderKpis() {
    const { report, loading } = this.state;
    const s = report?.summary;
    const set = (el, text) => {
      if (el) el.textContent = text;
    };
    if (!s) {
      const placeholder = loading ? "Đang tải…" : "—";
      [this.dom.kpiCollected, this.dom.kpiCompleted, this.dom.kpiOutstanding, this.dom.kpiRefund].forEach((el) => set(el, placeholder));
      set(this.dom.kpiCollectedSub, "Tiền thật nhận theo ngày thu");
      set(this.dom.kpiCompletedSub, "Theo ngày hẹn");
      return;
    }
    set(this.dom.kpiCollected, formatCurrency(s.collected));
    set(this.dom.kpiCollectedSub, `SePay ${formatCurrency(s.sepay)} · Tiền mặt ${formatCurrency(s.cash)} · Khác ${formatCurrency(s.manual)}`);
    set(this.dom.kpiCompleted, formatCurrency(s.completedValue));
    set(this.dom.kpiCompletedSub, `${num(s.completedCount)} lịch hoàn thành · ${num(s.bookings)} lịch chưa hủy`);
    set(this.dom.kpiOutstanding, formatCurrency(s.outstanding));
    set(this.dom.kpiRefund, formatCurrency(s.refundDue));
  }

  renderBody() {
    if (!this.dom.body) return;
    const { report, loading, error, view } = this.state;
    this.dom.notice.classList.toggle("d-none", !error || !report);
    if (loading && !report) {
      this.dom.body.innerHTML = '<div class="admin-card rv-card"><div class="sh-skeleton rv-skeleton"></div></div>';
      return;
    }
    if (error && !report) {
      this.dom.body.innerHTML = `<div class="admin-card rv-card rv-state"><p>${escapeHtml(error)}</p><button type="button" class="btn btn-outline" data-retry>Thử lại</button></div>`;
      return;
    }
    if (!report) {
      this.dom.body.innerHTML = "";
      return;
    }
    this.dom.body.innerHTML = view === "accounting" ? this._accountingHtml(report) : this._overviewHtml(report);
  }

  _emptyHtml(text) {
    return `<p class="rv-empty">${escapeHtml(text)}</p>`;
  }

  _overviewHtml(report) {
    const groupLabel = (GROUP_LABELS[report.group] || "").toLowerCase();
    const chart = buildRevenueChartSvg(report.rows);
    const tab = this.state.tab;
    const tabs = [["period", `Theo ${groupLabel}`], ["details", "Chi tiết khoản thu"]]
      .map(([k, label]) => `<button type="button" class="rv-tab${tab === k ? " is-active" : ""}" data-tab="${k}" role="tab" aria-selected="${tab === k}">${escapeHtml(label)}</button>`)
      .join("");
    return `
      <div class="admin-card rv-card">
        <div class="rv-card-head">
          <h2>Doanh thu theo ${escapeHtml(groupLabel)}</h2>
          <div class="rv-legend">
            <span><i class="rv-dot rv-dot--collected"></i>Thực thu: tiền đã vào trong kỳ</span>
            <span><i class="rv-dot rv-dot--value"></i>Dịch vụ làm xong: giá trị lịch hoàn thành trong kỳ</span>
          </div>
        </div>
        <p class="rv-hint">Tiền tính theo ngày tiền về; dịch vụ tính theo ngày hẹn, nên hai thanh có thể nằm ở hai ngày khác nhau.</p>
        ${chart || this._emptyHtml("Chưa có dữ liệu doanh thu trong khoảng này.")}
      </div>
      <div class="admin-card rv-card">
        <div class="rv-tabs" role="tablist">${tabs}</div>
        ${tab === "period" ? this._periodTableHtml(report, false) : this._detailsTableHtml(report)}
      </div>`;
  }

  _accountingHtml(report) {
    const groupLabel = (GROUP_LABELS[report.group] || "").toLowerCase();
    return `
      <div class="admin-card rv-card"><div class="rv-card-head"><h2>Báo cáo theo ${escapeHtml(groupLabel)}</h2></div>${this._periodTableHtml(report, true)}</div>
      <div class="rv-two">
        <div class="admin-card rv-card"><div class="rv-card-head"><h2>Theo thợ</h2></div>${this._staffTableHtml(report)}</div>
        <div class="admin-card rv-card"><div class="rv-card-head"><h2>Theo dịch vụ (lịch hoàn thành)</h2></div>${this._serviceTableHtml(report)}</div>
      </div>
      <div class="admin-card rv-card"><div class="rv-card-head"><h2>Chi tiết khoản thu</h2></div>${this._detailsTableHtml(report)}</div>`;
  }

  _periodTableHtml(report, full) {
    const rows = report.rows || [];
    if (!rows.length) return this._emptyHtml("Chưa có dữ liệu trong khoảng này.");
    const s = report.summary || {};
    const head = full
      ? ["Kỳ", "Thực thu", "SePay", "Tiền mặt", "Khác", "Cần hoàn", "Giá trị hoàn thành", "Lịch HT", "Lịch chưa hủy", "Lịch hủy"]
      : ["Kỳ", "Thực thu", "Giá trị hoàn thành", "Lịch chưa hủy"];
    const body = rows
      .map((r) => `<tr><td>${escapeHtml(formatPeriod(r.period))}</td>${
        full
          ? `<td class="rv-num"><strong>${cur(r.collected)}</strong></td><td class="rv-num">${cur(r.sepay)}</td><td class="rv-num">${cur(r.cash)}</td><td class="rv-num">${cur(r.manual)}</td><td class="rv-num rv-neg">${cur(r.refundDue)}</td><td class="rv-num">${cur(r.completedValue)}</td><td class="rv-num">${num(r.completedCount)}</td><td class="rv-num">${num(r.bookings)}</td><td class="rv-num">${num(r.cancelled)}</td>`
          : `<td class="rv-num"><strong>${cur(r.collected)}</strong></td><td class="rv-num">${cur(r.completedValue)}</td><td class="rv-num">${num(r.bookings)}</td>`
      }</tr>`)
      .join("");
    const foot = full
      ? `<td>Tổng</td><td class="rv-num">${cur(s.collected)}</td><td class="rv-num">${cur(s.sepay)}</td><td class="rv-num">${cur(s.cash)}</td><td class="rv-num">${cur(s.manual)}</td><td class="rv-num">${cur(s.refundDue)}</td><td class="rv-num">${cur(s.completedValue)}</td><td class="rv-num">${num(s.completedCount)}</td><td class="rv-num">${num(s.bookings)}</td><td class="rv-num">${num(s.cancelled)}</td>`
      : `<td>Tổng</td><td class="rv-num">${cur(s.collected)}</td><td class="rv-num">${cur(s.completedValue)}</td><td class="rv-num">${num(s.bookings)}</td>`;
    return `<div class="admin-table-wrap rv-table-wrap"><table class="admin-table rv-table"><thead><tr>${head.map((h, i) => `<th${i ? ' class="rv-num"' : ""}>${escapeHtml(h)}</th>`).join("")}</tr></thead><tbody>${body}</tbody><tfoot><tr>${foot}</tr></tfoot></table></div>`;
  }

  _staffTableHtml(report) {
    const rows = report.byStaff || [];
    if (!rows.length) return this._emptyHtml("Chưa có dữ liệu.");
    return `<div class="admin-table-wrap rv-table-wrap"><table class="admin-table rv-table"><thead><tr><th>Thợ</th><th class="rv-num">Thực thu</th><th class="rv-num">Giá trị hoàn thành</th><th class="rv-num">Lịch HT</th></tr></thead><tbody>${rows
      .map((r) => `<tr><td>${escapeHtml(r.staffName)}</td><td class="rv-num"><strong>${cur(r.collected)}</strong></td><td class="rv-num">${cur(r.completedValue)}</td><td class="rv-num">${num(r.completedCount)}</td></tr>`)
      .join("")}</tbody></table></div>`;
  }

  _serviceTableHtml(report) {
    const rows = report.byService || [];
    if (!rows.length) return this._emptyHtml("Chưa có lịch hoàn thành trong khoảng này.");
    return `<div class="admin-table-wrap rv-table-wrap"><table class="admin-table rv-table"><thead><tr><th>Dịch vụ</th><th class="rv-num">Lượt</th><th class="rv-num">Giá trị</th></tr></thead><tbody>${rows
      .map((r) => `<tr><td>${escapeHtml(r.name)}</td><td class="rv-num">${num(r.count)}</td><td class="rv-num"><strong>${cur(r.value)}</strong></td></tr>`)
      .join("")}</tbody></table></div>`;
  }

  _detailsTableHtml(report) {
    const all = report.details || [];
    if (!all.length) return this._emptyHtml("Chưa có khoản thu nào trong khoảng này.");
    const shown = all.slice(0, this.state.detailLimit);
    const body = shown
      .map((d) => {
        const refund = d.refundStatus === "required" ? '<span class="badge badge-cancelled">Cần hoàn</span>' : d.refundStatus === "refunded" ? '<span class="badge badge-pending">Đã hoàn</span>' : "";
        return `<tr><td>${escapeHtml(formatDate(d.paidDay))}</td><td><strong>${escapeHtml(d.bookingCode || "")}</strong></td><td>${escapeHtml(d.customerName || "")}<div class="rv-sub">${escapeHtml(d.phone || "")}</div></td><td>${escapeHtml(d.services || "")}</td><td>${escapeHtml(d.staffName || "")}</td><td>${escapeHtml(STATUS_LABELS[d.status] || d.status || "")}</td><td class="rv-num"><strong>${cur(d.amount)}</strong></td><td>${escapeHtml(METHOD_LABELS[d.method] || d.method || "")} ${refund}</td></tr>`;
      })
      .join("");
    const more = shown.length < all.length
      ? `<div class="rv-more"><button type="button" class="btn btn-outline" data-more>Hiện thêm ${Math.min(DETAIL_PAGE, all.length - shown.length)} khoản (còn ${all.length - shown.length})</button></div>`
      : "";
    const note = report.truncated ? `<p class="rv-sub">Chỉ hiển thị 5000 khoản mới nhất; file Excel cũng giới hạn như vậy. Hãy thu hẹp khoảng thời gian để xem đủ.</p>` : "";
    return `<div class="admin-table-wrap rv-table-wrap"><table class="admin-table rv-table"><thead><tr><th>Ngày thu</th><th>Mã lịch</th><th>Khách hàng</th><th>Dịch vụ</th><th>Thợ</th><th>Trạng thái</th><th class="rv-num">Số tiền</th><th>Hình thức</th></tr></thead><tbody>${body}</tbody></table></div>${more}${note}`;
  }

  /* ---------------------------------------------------------------- vận hành, nguồn lực, sắp tới, top dịch vụ */

  renderOperations() {
    const { from, to } = this._currentRange();
    const filteredApts = statisticsService.filterAppointmentsByRange(this.state.appointments, from, to);
    const aptMetrics = statisticsService.calculateAppointmentMetrics(filteredApts, this.state.appointments);

    if (this.dom.metricTotalBookings) this.dom.metricTotalBookings.textContent = aptMetrics.total;
    if (this.dom.metricTotalSub) {
      this.dom.metricTotalSub.textContent = `Tỷ lệ hoàn thành: ${aptMetrics.completionRate}%`;
    }
    if (this.dom.metricTodayBookings) this.dom.metricTodayBookings.textContent = aptMetrics.today;
    if (this.dom.metricPendingBookings) this.dom.metricPendingBookings.textContent = aptMetrics.pending;
    if (this.dom.metricCompletedBookings) this.dom.metricCompletedBookings.textContent = aptMetrics.completed;
    if (this.dom.metricCancelledBookings) this.dom.metricCancelledBookings.textContent = aptMetrics.cancelled;
  }

  renderResources() {
    const resMetrics = statisticsService.calculateCurrentResources(
      this.state.customers,
      this.state.services,
      this.state.staff
    );

    if (this.dom.resCustomers) this.dom.resCustomers.textContent = resMetrics.activeCustomers;
    if (this.dom.resServices) this.dom.resServices.textContent = resMetrics.activeServices;
    if (this.dom.resStaff) this.dom.resStaff.textContent = resMetrics.activeStaff;
  }

  renderUpcomingAppointments() {
    if (!this.dom.upcomingContainer) return;
    const upcomingList = statisticsService.getUpcomingAppointments(this.state.appointments, 6);

    if (upcomingList.length === 0) {
      this.dom.upcomingTableWrap?.classList.add("d-none");
      this.dom.upcomingEmpty?.classList.remove("d-none");
      this.dom.upcomingContainer.innerHTML = "";
      return;
    }

    this.dom.upcomingTableWrap?.classList.remove("d-none");
    this.dom.upcomingEmpty?.classList.add("d-none");

    this.dom.upcomingContainer.innerHTML = upcomingList.map((apt) => {
      const staffObj = this.state.staffMap.get(apt.staffId);
      const staffName = staffObj ? (staffObj.fullName || staffObj.name) : "Chưa xếp";
      let serviceNames = "Không rõ";
      if (Array.isArray(apt.servicesSnapshot) && apt.servicesSnapshot.length > 0) {
        serviceNames = apt.servicesSnapshot.map((s) => s.name || s.serviceName).join(", ");
      } else if (Array.isArray(apt.serviceIds)) {
        serviceNames = apt.serviceIds
          .map((sId) => this.state.servicesMap.get(sId)?.name || sId)
          .join(", ");
      } else if (apt.serviceId) {
        serviceNames = this.state.servicesMap.get(apt.serviceId)?.name || "Dịch vụ đơn";
      }

      const statusBadge = STATUS_BADGES[apt.status] || apt.status;
      const paymentBadge = PAYMENT_BADGES[apt.paymentStatus] || (apt.paymentStatus === "paid" ? PAYMENT_BADGES.paid : PAYMENT_BADGES.unpaid);
      const formattedDate = formatDate(apt.appointmentDate);
      const timeStr = `${apt.startTime || ""}${apt.endTime ? ` - ${apt.endTime}` : ""}`;

      return `
        <tr>
          <td><strong style="color: var(--color-gold); font-size: var(--font-size-xs);">${escapeHtml(apt.bookingCode || apt.id)}</strong></td>
          <td>
            <strong>${escapeHtml(apt.customerName || "Khách Vãng Lai")}</strong>
            <div style="font-size: 11px; color: var(--color-gray-500);">${escapeHtml(apt.phone || apt.customerPhone || "")}</div>
          </td>
          <td><span style="font-size: var(--font-size-xs);">${escapeHtml(serviceNames)}</span></td>
          <td><span style="font-size: var(--font-size-xs);">${escapeHtml(staffName)}</span></td>
          <td><div style="font-weight: 500; font-size: var(--font-size-xs);">${formattedDate} (${timeStr})</div></td>
          <td>${statusBadge}</td>
          <td>${paymentBadge}</td>
          <td style="text-align: center;">
            <a href="/admin/appointments" class="btn btn-sm btn-outline" data-i18n="dashboard.details" aria-label="${t("dashboard.details")}: ${escapeHtml(apt.bookingCode || apt.id)}">${t("dashboard.details")}</a>
          </td>
        </tr>
      `;
    }).join("");
  }

  renderTopServices() {
    if (!this.dom.topServicesContainer) return;
    const { from, to } = this._currentRange();
    const filteredApts = statisticsService.filterAppointmentsByRange(this.state.appointments, from, to);
    const topServices = statisticsService.calculateTopServices(filteredApts, 5, this.state.servicesMap);

    if (topServices.length === 0) {
      this.dom.topServicesEmpty?.classList.remove("d-none");
      this.dom.topServicesContainer.innerHTML = "";
      return;
    }

    this.dom.topServicesEmpty?.classList.add("d-none");
    this.dom.topServicesContainer.innerHTML = topServices.map((srv, index) => {
      const safeName = escapeHtml(srv.name || "Dịch vụ");
      return `
        <div class="top-service-item" style="margin-bottom: var(--space-3);">
          <div class="d-flex justify-between align-center" style="margin-bottom: var(--space-1); font-size: var(--font-size-sm);">
            <div style="overflow: hidden; text-overflow: ellipsis; white-space: nowrap; padding-right: var(--space-2);">
              <span style="font-weight: bold; color: var(--color-gold); margin-right: var(--space-2);">#${index + 1}</span>
              <span>${safeName}</span>
            </div>
            <div style="text-align: right; flex-shrink: 0; font-size: var(--font-size-xs);">
              <strong>${srv.count} lượt</strong>
              <span class="text-muted">(${srv.percentage}%)</span>
            </div>
          </div>
          <div class="progress-bar-wrap" style="height: 6px; background: var(--color-gray-200); border-radius: var(--radius-full); overflow: hidden;">
            <div class="progress-bar-fill" style="width: ${srv.percentage}%; height: 100%; background: var(--color-gold);"></div>
          </div>
        </div>
      `;
    }).join("");
  }
}

/** Dịch ngày "YYYY-MM-DD" đi n ngày (dùng cho gợi ý khoảng tùy chọn) */
function shiftDate(dateStr, days) {
  const [y, m, d] = dateStr.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

export const dashboardPageModule = new DashboardPageModule();
