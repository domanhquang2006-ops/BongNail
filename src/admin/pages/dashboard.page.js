/**
 * BONG BEAUTY SALON — SPA DASHBOARD PAGE MODULE
 * Phạm vi: Khu vực Quản trị Admin
 * Mục đích:
 *   - Triển khai chuẩn vòng đời Page Module (mount / unmount).
 *   - Quản lý hủy sự kiện sạch sẽ bằng AbortController.
 *   - Chống race condition dữ liệu bất đồng bộ.
 *   - Hiển thị chỉ số vận hành, tài chính, nguồn lực, lịch hẹn sắp tới và top dịch vụ.
 */

import { store } from "../../core/store.js";
import { statisticsService } from "../../services/statistics.service.js";
import { formatCurrency, formatDate } from "../../utils/formatters.js";
import { escapeHtml } from "../../utils/helpers.js";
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

export class DashboardPageModule {
  constructor() {
    this.state = {
      currentPeriod: "all",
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
    this.container = null;
  }

  getTitle() {
    return t("dashboard.title") || "Bảng Điều khiển Salon — BongBeauty Admin";
  }

  async mount(outletElement, context) {
    this.container = outletElement;
    this.abortController = new AbortController();
    const signal = this.abortController.signal;

    // 1. Dựng Template nội dung Dashboard vào Outlet
    this.container.innerHTML = this._getTemplateHtml();

    // 2. Dịch các nhãn đa ngôn ngữ trong template
    translatePage(this.container);

    // 3. Cache các phần tử DOM
    this._cacheDom();

    // 4. Gắn các sự kiện có quản lý tín hiệu hủy (AbortSignal)
    this._bindEvents(signal);

    // 5. Nạp dữ liệu và tính toán thống kê
    this.loadData();

    // 6. Hiển thị dữ liệu lên giao diện
    this.render();
  }

  unmount() {
    // 1. Hủy sạch toàn bộ event listeners của trang
    if (this.abortController) {
      this.abortController.abort();
      this.abortController = null;
    }

    // 2. Dọn sạch các bộ đếm thời gian
    this.timerIds.forEach((id) => clearTimeout(id));
    this.timerIds = [];

    // 3. Dọn sạch tham chiếu DOM
    this.dom = {};
    this.container = null;
  }

  _getTemplateHtml() {
    return `
      <!-- Toolbar: Period Filter Buttons -->
      <div class="dashboard-toolbar">
        <div class="period-filter-group" role="group" aria-label="Bộ lọc khoảng thời gian">
          <button type="button" class="btn btn-sm btn-outline is-active" data-period="all" aria-pressed="true" data-i18n="dashboard.periodAll">Toàn thời gian</button>
          <button type="button" class="btn btn-sm btn-outline" data-period="today" aria-pressed="false" data-i18n="dashboard.periodToday">Hôm nay</button>
          <button type="button" class="btn btn-sm btn-outline" data-period="this_week" aria-pressed="false" data-i18n="dashboard.periodWeek">Tuần này</button>
          <button type="button" class="btn btn-sm btn-outline" data-period="this_month" aria-pressed="false" data-i18n="dashboard.periodMonth">Tháng này</button>
        </div>

        <div class="d-flex align-center" style="gap: var(--space-2); font-size: var(--font-size-xs); color: var(--color-gray-500);">
          <span class="live-dot" aria-hidden="true"></span>
          <span>Dữ liệu đồng bộ thời gian thực</span>
        </div>
      </div>

      <!-- Section 1: Operational Metrics Cards Grid -->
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

      <!-- Section 2: Financial Metrics Cards Grid -->
      <div class="metrics-grid" style="grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); margin-bottom: var(--space-6);">
        <div class="metric-card" style="border-left: 4px solid var(--color-info);">
          <div class="metric-title" data-i18n="dashboard.activeBookingsValue">Giá trị lịch chưa hủy</div>
          <div class="metric-value" id="metric-active-value" style="color: var(--color-charcoal-dark); font-size: var(--font-size-2xl);">0 ₫</div>
          <div class="metric-sub" data-i18n="dashboard.activeValueNote">Tổng giá trị các lịch chưa bị hủy trong kỳ</div>
        </div>

        <div class="metric-card" style="border-left: 4px solid var(--color-success);">
          <div class="metric-title" data-i18n="dashboard.completedServicesValue">Giá trị dịch vụ hoàn thành</div>
          <div class="metric-value" id="metric-completed-value" style="color: var(--color-success); font-size: var(--font-size-2xl);">0 ₫</div>
          <div class="metric-sub" data-i18n="dashboard.completedValueNote">Tổng giá trị các dịch vụ đã hoàn tất phục vụ</div>
        </div>

        <div class="metric-card" style="border-left: 4px solid var(--color-gold);">
          <div class="metric-title" data-i18n="dashboard.markedAsPaidValue">Doanh thu đã thu</div>
          <div class="metric-value" id="metric-paid-demo-value" style="color: var(--color-gold-dark); font-size: var(--font-size-2xl);">0 ₫</div>
          <div class="metric-sub" style="color: #92400E; font-size: 11px;" data-i18n="dashboard.paidDemoNote">
            Tổng tiền thực nhận (chuyển khoản SePay + thu tại quầy)
          </div>
        </div>
      </div>

      <!-- Section 3: Current Salon Resources -->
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

      <!-- Section 4: 2-Column Grid -->
      <div class="dashboard-2col">
        <!-- Column Left: Upcoming Appointments Table -->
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

        <!-- Column Right: Top Services Breakdown -->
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
    this.dom = {
      periodButtons: this.container.querySelectorAll("[data-period]"),
      metricTotalBookings: this.container.querySelector("#metric-total-bookings"),
      metricTotalSub: this.container.querySelector("#metric-total-sub"),
      metricTodayBookings: this.container.querySelector("#metric-today-bookings"),
      metricPendingBookings: this.container.querySelector("#metric-pending-bookings"),
      metricCompletedBookings: this.container.querySelector("#metric-completed-bookings"),
      metricCancelledBookings: this.container.querySelector("#metric-cancelled-bookings"),
      metricActiveValue: this.container.querySelector("#metric-active-value"),
      metricCompletedValue: this.container.querySelector("#metric-completed-value"),
      metricPaidDemoValue: this.container.querySelector("#metric-paid-demo-value"),
      resCustomers: this.container.querySelector("#res-active-customers"),
      resServices: this.container.querySelector("#res-active-services"),
      resStaff: this.container.querySelector("#res-active-staff"),
      upcomingContainer: this.container.querySelector("#upcoming-appointments-body"),
      upcomingEmpty: this.container.querySelector("#upcoming-empty-state"),
      upcomingTableWrap: this.container.querySelector("#upcoming-table-wrap"),
      topServicesContainer: this.container.querySelector("#top-services-list"),
      topServicesEmpty: this.container.querySelector("#top-services-empty")
    };
  }

  _bindEvents(signal) {
    this.dom.periodButtons.forEach((btn) => {
      btn.addEventListener("click", () => {
        const period = btn.dataset.period;
        if (period && period !== this.state.currentPeriod) {
          this.state.currentPeriod = period;
          this.renderPeriodFilter();
          this.renderMetrics();
          this.renderTopServices();
        }
      }, { signal });
    });

    window.addEventListener("salonStorageUpdated", () => {
      this.loadData();
      this.render();
    }, { signal });

    window.addEventListener("storage", (e) => {
      if (!e.key || e.key.startsWith("salon_") || e.key === "ALL") {
        this.loadData();
        this.render();
      }
    }, { signal });

    window.addEventListener("languageChanged", () => {
      translatePage(this.container);
      this.render();
    }, { signal });
  }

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

  render() {
    this.renderPeriodFilter();
    this.renderMetrics();
    this.renderResources();
    this.renderUpcomingAppointments();
    this.renderTopServices();
  }

  renderPeriodFilter() {
    if (!this.dom.periodButtons) return;
    this.dom.periodButtons.forEach((btn) => {
      const isActive = btn.dataset.period === this.state.currentPeriod;
      btn.classList.toggle("is-active", isActive);
      btn.setAttribute("aria-pressed", isActive ? "true" : "false");
    });
  }

  _resolvePeriod(period) {
    if (period === "this_week") return "last_7_days";
    return period || "all";
  }

  renderMetrics() {
    const period = this._resolvePeriod(this.state.currentPeriod);
    const filteredApts = statisticsService.filterAppointmentsByPeriod(
      this.state.appointments,
      period
    );

    const aptMetrics = statisticsService.calculateAppointmentMetrics(
      filteredApts,
      this.state.appointments
    );

    if (this.dom.metricTotalBookings) this.dom.metricTotalBookings.textContent = aptMetrics.total;
    if (this.dom.metricTotalSub) {
      this.dom.metricTotalSub.textContent = `Tỷ lệ hoàn thành: ${aptMetrics.completionRate}%`;
    }
    if (this.dom.metricTodayBookings) this.dom.metricTodayBookings.textContent = aptMetrics.today;
    if (this.dom.metricPendingBookings) this.dom.metricPendingBookings.textContent = aptMetrics.pending;
    if (this.dom.metricCompletedBookings) this.dom.metricCompletedBookings.textContent = aptMetrics.completed;
    if (this.dom.metricCancelledBookings) this.dom.metricCancelledBookings.textContent = aptMetrics.cancelled;

    const finMetrics = statisticsService.calculateFinancialMetrics(filteredApts);
    if (this.dom.metricActiveValue) this.dom.metricActiveValue.textContent = formatCurrency(finMetrics.activeBookingsValue);
    if (this.dom.metricCompletedValue) this.dom.metricCompletedValue.textContent = formatCurrency(finMetrics.completedServicesValue);
    if (this.dom.metricPaidDemoValue) this.dom.metricPaidDemoValue.textContent = formatCurrency(finMetrics.markedAsPaidValue);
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
    const period = this._resolvePeriod(this.state.currentPeriod);
    const filteredApts = statisticsService.filterAppointmentsByPeriod(this.state.appointments, period);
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

export const dashboardPageModule = new DashboardPageModule();
