/**
 * BONG BEAUTY SALON — CUSTOMER BOOKING PAGE CONTROLLER
 * Phạm vi: Tầng Giao diện Người dùng (Page Controller)
 * Mục đích: Điều phối toàn bộ luồng Đặt lịch: Hiển thị dịch vụ, chọn chuyên viên,
 *           sinh khung giờ trống thời gian thực, validation và tạo lịch hẹn.
 */

import { store } from "../core/store.js";
import { pricingService } from "../services/pricing.service.js";
import { availabilityEngine } from "../services/availability.service.js";
import { validationService } from "../services/validation.service.js";
import { bookingService } from "../services/booking.service.js";
import { formatCurrency, formatDuration, formatDate } from "../utils/formatters.js";
import { escapeHtml } from "../utils/helpers.js";
import { toast } from "../components/toast.js";
import { modal } from "../components/modal.js";
import { t } from "../locales/i18n.js";

export class BookingPageController {
  constructor() {
    this.state = {
      activeCategory: "all",
      selectedServiceIds: new Set(),
      staffId: "any",
      date: this.getTodayDateString(),
      startTime: null,
      endTime: null,
      customerName: "",
      phone: "",
      email: "",
      notes: ""
    };

    this.dom = {};
  }

  getTodayDateString() {
    const today = new Date();
    const yyyy = today.getFullYear();
    const mm = String(today.getMonth() + 1).padStart(2, "0");
    const dd = String(today.getDate()).padStart(2, "0");
    return `${yyyy}-${mm}-${dd}`;
  }

  init() {
    this.cacheDomElements();
    this.renderCategoryFilter();
    this.renderServicesList();
    this.renderStaffOptions();
    this.initDatePicker();
    this.refreshTimeSlots();
    this.updateSummary();
    this.bindEvents();

    // Lắng nghe sự kiện chuyển đổi ngôn ngữ để cập nhật lại nhãn động
    window.addEventListener("languageChanged", () => {
      this.renderCategoryFilter();
      this.renderServicesList();
      this.renderStaffOptions();
      this.refreshTimeSlots();
      this.updateSummary();
    });

    // Lắng nghe cập nhật kho lưu trữ từ admin để cập nhật lại danh mục và dịch vụ
    window.addEventListener("salonStorageUpdated", () => {
      this.renderCategoryFilter();
      this.renderServicesList();
      this.renderStaffOptions();
      this.refreshTimeSlots();
      this.updateSummary();
    });
  }

  cacheDomElements() {
    this.dom.categoryTabs = document.getElementById("category-tabs");
    this.dom.servicesGrid = document.getElementById("service-list-container");
    this.dom.staffContainer = document.getElementById("staff-list-container");
    this.dom.dateInput = document.getElementById("booking-date-input");
    this.dom.slotsContainer = document.getElementById("time-slots-container");
    this.dom.slotsNotice = document.getElementById("time-slots-notice");

    // Form inputs
    this.dom.inputName = document.getElementById("cust-name");
    this.dom.inputPhone = document.getElementById("cust-phone");
    this.dom.inputEmail = document.getElementById("cust-email");
    this.dom.inputNotes = document.getElementById("cust-notes");

    // Summary Card
    this.dom.summaryServicesList = document.getElementById("summary-services-list");
    this.dom.summaryDuration = document.getElementById("summary-duration");
    this.dom.summaryPrice = document.getElementById("summary-price");
    this.dom.summaryStaff = document.getElementById("summary-staff");
    this.dom.summaryDateTime = document.getElementById("summary-datetime");
    this.dom.submitBtn = document.getElementById("btn-submit-booking");
  }

  /**
   * Render các tab lọc danh mục động lấy từ Repository
   */
  renderCategoryFilter() {
    if (!this.dom.categoryTabs) return;
    this.dom.categoryTabs.innerHTML = "";

    const activeCats = store.categories.getActive();
    if (activeCats.length === 0) {
      this.dom.categoryTabs.innerHTML = `<span class="text-muted" style="font-size: var(--font-size-sm); padding: var(--space-2) 0;">Tiệm đang cập nhật danh mục dịch vụ.</span>`;
      return;
    }

    const categories = [
      { id: "all", label: t("common.all") || "Tất cả" },
      ...activeCats.map((cat) => ({ id: cat.id, label: cat.name }))
    ];

    // Reset activeCategory nếu không còn nằm trong danh mục hoạt động
    if (
      this.state.activeCategory !== "all" &&
      !activeCats.some((c) => c.id === this.state.activeCategory || c.slug === this.state.activeCategory)
    ) {
      this.state.activeCategory = "all";
    }

    categories.forEach((cat) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = `category-tab-btn ${this.state.activeCategory === cat.id ? "is-active" : ""}`;
      btn.textContent = cat.label;
      btn.dataset.category = cat.id;

      btn.addEventListener("click", () => {
        this.state.activeCategory = cat.id;
        this.renderCategoryFilter();
        this.renderServicesList();
      });

      this.dom.categoryTabs.appendChild(btn);
    });
  }

  /**
   * Render danh sách thẻ dịch vụ theo danh mục được chọn
   */
  renderServicesList() {
    if (!this.dom.servicesGrid) return;
    this.dom.servicesGrid.innerHTML = "";

    // Kiểm tra xem tiệm có danh mục hoạt động nào không
    const activeCats = store.categories.getActive();
    if (activeCats.length === 0) {
      this.dom.servicesGrid.innerHTML = `
        <div class="empty-state" style="grid-column: 1 / -1; padding: var(--space-6); text-align: center;">
          <div style="font-size: 2.5rem; margin-bottom: var(--space-2);">💆‍♀️</div>
          <h3 style="font-size: var(--font-size-base); color: var(--color-charcoal-dark); margin-bottom: var(--space-1);">Chưa có dịch vụ nào khả dụng</h3>
          <p style="font-size: var(--font-size-sm); color: var(--color-gray-500);">Chủ salon vui lòng vào trang Quản trị &rarr; Danh mục & Dịch vụ để thiết lập menu dịch vụ cho tiệm.</p>
        </div>
      `;
      return;
    }

    // Chỉ lấy các dịch vụ đang ở trạng thái hoạt động (active) cho khách hàng đặt lịch
    const services = store.services.getByCategory(this.state.activeCategory, true);

    if (services.length === 0) {
      this.dom.servicesGrid.innerHTML = `
        <div class="text-muted" style="grid-column: 1 / -1; padding: var(--space-4); text-align: center;">
          ${t("common.noData") || "Không tìm thấy dịch vụ nào trong danh mục này."}
        </div>
      `;
      return;
    }

    services.forEach((srv) => {
      const isSelected = this.state.selectedServiceIds.has(srv.id);
      const safeName = escapeHtml(srv.name || "Dịch vụ");
      const safeDesc = escapeHtml(srv.description || "");

      const card = document.createElement("article");
      card.className = `service-card ${isSelected ? "is-selected" : ""}`;
      card.dataset.serviceId = srv.id;

      card.innerHTML = `
        <div class="service-card-header">
          <h3 class="service-card-title">${safeName}</h3>
          <input type="checkbox" class="service-checkbox" ${isSelected ? "checked" : ""} aria-label="${safeName}">
        </div>
        <p class="service-card-desc">${safeDesc}</p>
        <div class="service-card-footer">
          <span class="badge badge-confirmed">${formatDuration(srv.duration)}</span>
          <span class="service-card-price">${formatCurrency(srv.price)}</span>
        </div>
      `;

      // Xử lý sự kiện click chọn thẻ dịch vụ
      card.addEventListener("click", (e) => {
        // Tránh kích hoạt 2 lần nếu click thẳng vào checkbox
        if (e.target.tagName !== "INPUT") {
          const chk = card.querySelector(".service-checkbox");
          if (chk) chk.checked = !chk.checked;
        }
        this.toggleServiceSelection(srv.id);
      });

      this.dom.servicesGrid.appendChild(card);
    });
  }

  /**
   * Chọn / Bỏ chọn một dịch vụ
   * @param {string} serviceId 
   */
  toggleServiceSelection(serviceId) {
    if (this.state.selectedServiceIds.has(serviceId)) {
      this.state.selectedServiceIds.delete(serviceId);
    } else {
      this.state.selectedServiceIds.add(serviceId);
    }

    // Cập nhật giao diện thẻ
    const card = this.dom.servicesGrid.querySelector(`[data-service-id="${serviceId}"]`);
    if (card) {
      const isSelected = this.state.selectedServiceIds.has(serviceId);
      card.classList.toggle("is-selected", isSelected);
      const chk = card.querySelector(".service-checkbox");
      if (chk) chk.checked = isSelected;
    }

    // Cập nhật lại danh sách thợ khả dụng, khung giờ và thanh tóm tắt
    this.renderStaffOptions();
    this.refreshTimeSlots();
    this.updateSummary();
  }

  /**
   * Render các lựa chọn Kỹ thuật viên (Chuyên viên bất kỳ + thợ có thể làm các dịch vụ được chọn)
   */
  renderStaffOptions() {
    if (!this.dom.staffContainer) return;
    this.dom.staffContainer.innerHTML = "";

    const selectedIds = Array.from(this.state.selectedServiceIds);
    const availableStaff = store.staff.getStaffForServices(selectedIds);

    // Nếu khách đã chọn dịch vụ nhưng dịch vụ đó chưa có thợ nào phụ trách
    if (selectedIds.length > 0 && availableStaff.length === 0) {
      this.dom.staffContainer.innerHTML = `
        <div class="empty-state" style="grid-column: 1 / -1; padding: var(--space-4); text-align: center; background: var(--color-gray-50); border: 1px dashed var(--color-gray-300); border-radius: var(--radius-md);">
          <div style="font-size: 1.5rem; margin-bottom: var(--space-1);">⚠️</div>
          <strong style="font-size: var(--font-size-sm); color: var(--color-charcoal-dark); display: block; margin-bottom: 2px;">
            Chưa có chuyên viên khả dụng cho dịch vụ này
          </strong>
          <span class="text-muted" style="font-size: var(--font-size-xs);">
            Dịch vụ vừa chọn hiện đang chờ salon phân công kỹ thuật viên. Quý khách vui lòng chọn dịch vụ khác hoặc liên hệ hotline.
          </span>
        </div>
      `;
      this.state.staffId = null;
      return;
    }

    // 1. Thẻ "Chuyên viên bất kỳ"
    const anyCard = document.createElement("div");
    anyCard.className = `staff-card ${this.state.staffId === "any" ? "is-selected" : ""}`;
    anyCard.dataset.staffId = "any";
    anyCard.innerHTML = `
      <div class="staff-avatar">⚡</div>
      <strong style="font-size: var(--font-size-sm); display: block; margin-bottom: 2px;">${t("booking.anyStaff")}</strong>
      <span class="text-muted" style="font-size: var(--font-size-xs);">Ưu tiên khung giờ sớm nhất</span>
    `;
    anyCard.addEventListener("click", () => this.selectStaff("any"));
    this.dom.staffContainer.appendChild(anyCard);

    // 2. Thẻ các kỹ thuật viên cụ thể
    availableStaff.forEach((stf) => {
      const isSelected = this.state.staffId === stf.id;
      const initials = (stf.fullName || stf.name || "KTV").split(" ").map((w) => w[0]).join("").slice(-2);
      const safeName = escapeHtml(stf.fullName || stf.name || "Kỹ thuật viên");
      const safePos = escapeHtml(stf.position || "Kỹ thuật viên");
      const safeShift = `${escapeHtml(stf.workingHours?.start || "09:00")} - ${escapeHtml(stf.workingHours?.end || "19:00")}`;

      const card = document.createElement("div");
      card.className = `staff-card ${isSelected ? "is-selected" : ""}`;
      card.dataset.staffId = stf.id;
      card.innerHTML = `
        <div class="staff-avatar">${escapeHtml(initials)}</div>
        <strong style="font-size: var(--font-size-sm); display: block; margin-bottom: 2px;">${safeName}</strong>
        <span class="text-muted" style="font-size: var(--font-size-xs);">${safePos}</span>
        <div style="font-size: 11px; color: var(--color-gray-500); margin-top: 4px;">
          Ca làm: ${safeShift}
        </div>
      `;
      card.addEventListener("click", () => this.selectStaff(stf.id));
      this.dom.staffContainer.appendChild(card);
    });
  }

  /**
   * Chọn một kỹ thuật viên
   * @param {string} staffId 
   */
  selectStaff(staffId) {
    this.state.staffId = staffId;
    this.dom.staffContainer.querySelectorAll(".staff-card").forEach((card) => {
      card.classList.toggle("is-selected", card.dataset.staffId === staffId);
    });
    this.refreshTimeSlots();
    this.updateSummary();
  }

  /**
   * Khởi tạo ngày chọn (mặc định hôm nay, min = hôm nay)
   */
  initDatePicker() {
    if (!this.dom.dateInput) return;
    this.dom.dateInput.min = this.getTodayDateString();
    this.dom.dateInput.value = this.state.date;

    this.dom.dateInput.addEventListener("change", (e) => {
      this.state.date = e.target.value;
      this.state.startTime = null; // Đổi ngày thì reset giờ
      this.refreshTimeSlots();
      this.updateSummary();
    });
  }

  /**
   * Làm mới danh sách khung giờ trống (Availability Engine)
   */
  refreshTimeSlots() {
    if (!this.dom.slotsContainer) return;
    this.dom.slotsContainer.innerHTML = "";

    const selectedIds = Array.from(this.state.selectedServiceIds);
    const { totalDuration } = pricingService.calculateTotals(selectedIds);

    // Nếu chưa chọn dịch vụ nào
    if (totalDuration === 0) {
      if (this.dom.slotsNotice) {
        this.dom.slotsNotice.textContent = t("validation.selectAtLeastOneService");
        this.dom.slotsNotice.classList.remove("d-none");
      }
      return;
    }

    if (this.dom.slotsNotice) {
      this.dom.slotsNotice.classList.add("d-none");
    }

    // Gọi Availability Engine tính toán các khung giờ
    const slots = availabilityEngine.generateSlots({
      date: this.state.date,
      totalDuration,
      staffId: this.state.staffId,
      serviceIds: selectedIds
    });

    const availableStaff = store.staff.getStaffForServices(selectedIds);
    if (availableStaff.length === 0) {
      this.dom.slotsContainer.innerHTML = `
        <div class="text-muted" style="grid-column: 1 / -1; padding: var(--space-4); text-align: center;">
          Chưa có khung giờ khả dụng do dịch vụ chưa có chuyên viên phụ trách. Vui lòng chọn dịch vụ khác.
        </div>
      `;
      return;
    }

    if (slots.length === 0) {
      this.dom.slotsContainer.innerHTML = `
        <div class="text-muted" style="grid-column: 1 / -1; padding: var(--space-4); text-align: center;">
          Không có khung giờ nào khả dụng vào ngày đã chọn. Vui lòng chọn ngày hoặc chuyên viên khác.
        </div>
      `;
      return;
    }

    slots.forEach((slot) => {
      const isSelected = this.state.startTime === slot.time;
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = `time-slot-btn ${isSelected ? "is-selected" : ""}`;
      btn.textContent = slot.time;
      btn.title = slot.available ? `Thời gian kết thúc dự kiến: ${slot.endTime}` : (slot.reason === "ALREADY_BOOKED" ? "Đã có khách đặt" : "Không khả dụng");

      if (!slot.available) {
        btn.disabled = true;
      } else {
        btn.addEventListener("click", () => {
          this.state.startTime = slot.time;
          this.state.endTime = slot.endTime;
          this.refreshTimeSlots();
          this.updateSummary();
        });
      }

      this.dom.slotsContainer.appendChild(btn);
    });
  }

  /**
   * Cập nhật thẻ tóm tắt đơn đặt lịch nổi (Floating Booking Summary)
   */
  updateSummary() {
    const selectedIds = Array.from(this.state.selectedServiceIds);
    const { totalDuration, totalPrice, services } = pricingService.calculateTotals(selectedIds);

    // Cập nhật danh sách dịch vụ đã chọn
    if (this.dom.summaryServicesList) {
      this.dom.summaryServicesList.innerHTML = "";
      if (services.length === 0) {
        this.dom.summaryServicesList.innerHTML = `<p class="text-muted" style="font-size: var(--font-size-xs);">Chưa chọn dịch vụ nào</p>`;
      } else {
        services.forEach((srv) => {
          const item = document.createElement("div");
          item.className = "summary-service-item";
          item.innerHTML = `
            <span>${escapeHtml(srv.name)} (${Number(srv.duration) || 0}p)</span>
            <strong>${formatCurrency(srv.price)}</strong>
          `;
          this.dom.summaryServicesList.appendChild(item);
        });
      }
    }

    // Cập nhật tổng thời lượng & giá
    if (this.dom.summaryDuration) {
      this.dom.summaryDuration.textContent = formatDuration(totalDuration);
    }
    if (this.dom.summaryPrice) {
      this.dom.summaryPrice.textContent = formatCurrency(totalPrice);
    }

    // Cập nhật thông tin thợ & ngày giờ
    if (this.dom.summaryStaff) {
      if (this.state.staffId === "any") {
        this.dom.summaryStaff.textContent = "Chuyên viên linh hoạt";
      } else {
        const staff = store.staff.getById(this.state.staffId);
        this.dom.summaryStaff.textContent = staff ? staff.fullName : "--";
      }
    }

    if (this.dom.summaryDateTime) {
      if (this.state.startTime) {
        this.dom.summaryDateTime.textContent = `${this.state.startTime} - ${this.state.endTime || ""} (${formatDate(this.state.date)})`;
      } else {
        this.dom.summaryDateTime.textContent = `${formatDate(this.state.date)} (Chưa chọn giờ)`;
      }
    }

    // Kích hoạt / Vô hiệu hóa nút Submit
    if (this.dom.submitBtn) {
      const isReadyToSubmit = services.length > 0 && !!this.state.startTime && !!this.state.date;
      this.dom.submitBtn.disabled = !isReadyToSubmit;
    }
  }

  /**
   * Đăng ký các sự kiện form người dùng
   */
  bindEvents() {
    // Realtime input binding
    if (this.dom.inputName) {
      this.dom.inputName.addEventListener("input", (e) => {
        this.state.customerName = e.target.value;
        this.clearFieldError("customerName");
      });
    }

    if (this.dom.inputPhone) {
      this.dom.inputPhone.addEventListener("input", (e) => {
        this.state.phone = e.target.value;
        this.clearFieldError("phone");
      });
    }

    if (this.dom.inputEmail) {
      this.dom.inputEmail.addEventListener("input", (e) => {
        this.state.email = e.target.value;
        this.clearFieldError("email");
      });
    }

    if (this.dom.inputNotes) {
      this.dom.inputNotes.addEventListener("input", (e) => {
        this.state.notes = e.target.value;
      });
    }

    // Submit booking button
    if (this.dom.submitBtn) {
      this.dom.submitBtn.addEventListener("click", () => this.handleBookingSubmit());
    }
  }

  clearFieldError(fieldName) {
    const errorEl = document.getElementById(`err-${fieldName}`);
    if (errorEl) errorEl.textContent = "";
    const inputEl = document.getElementById(`cust-${fieldName === "customerName" ? "name" : fieldName}`);
    if (inputEl) inputEl.classList.remove("is-invalid");
  }

  displayValidationErrors(errors) {
    Object.entries(errors).forEach(([field, msg]) => {
      const errorEl = document.getElementById(`err-${field}`);
      if (errorEl) errorEl.textContent = msg;

      const inputId = field === "customerName" ? "cust-name" : `cust-${field}`;
      const inputEl = document.getElementById(inputId);
      if (inputEl) inputEl.classList.add("is-invalid");
    });
  }

  /**
   * Xử lý xác nhận đặt lịch (Submit Booking)
   */
  handleBookingSubmit() {
    // 1. Thu thập dữ liệu
    const bookingPayload = {
      serviceIds: Array.from(this.state.selectedServiceIds),
      staffId: this.state.staffId,
      date: this.state.date,
      startTime: this.state.startTime,
      customerName: this.dom.inputName ? this.dom.inputName.value : "",
      phone: this.dom.inputPhone ? this.dom.inputPhone.value : "",
      email: this.dom.inputEmail ? this.dom.inputEmail.value : "",
      notes: this.dom.inputNotes ? this.dom.inputNotes.value : ""
    };

    // 2. Vô hiệu hóa nút trong quá trình xử lý (Chống Double Submit)
    this.dom.submitBtn.disabled = true;
    const originalText = this.dom.submitBtn.textContent;
    this.dom.submitBtn.textContent = "Đang kiểm tra và xác nhận lịch...";

    // 3. Gọi Booking Service xử lý
    setTimeout(() => {
      const result = bookingService.createBooking(bookingPayload);

      this.dom.submitBtn.disabled = false;
      this.dom.submitBtn.textContent = originalText;

      if (!result.success) {
        if (result.errors) {
          this.displayValidationErrors(result.errors);
          toast.error("Vui lòng kiểm tra lại thông tin khách hàng.");
        } else if (result.message) {
          toast.error(result.message);
          // Cập nhật lại danh sách slot nếu bị trùng giờ vừa xong
          this.refreshTimeSlots();
        }
        return;
      }

      // Đặt lịch thành công!
      toast.success(t("booking.bookingSuccess"));
      this.showConfirmationModal(result.appointment, result.bookingCode);
      this.resetBookingForm();
    }, 250);
  }

  /**
   * Hiển thị Modal Popup chi tiết đơn đặt lịch thành công kèm mã Booking Code
   */
  showConfirmationModal(appointment, bookingCode) {
    const staff = store.staff.getById(appointment.staffId);
    const { services } = pricingService.calculateTotals(appointment.serviceIds);

    const content = `
      <div style="text-align: center; margin-bottom: var(--space-4);">
        <div style="font-size: 3rem; margin-bottom: var(--space-2);">🎉</div>
        <h4 style="font-size: var(--font-size-xl); color: var(--color-charcoal-dark); margin-bottom: var(--space-1);">${t("booking.bookingSuccess")}</h4>
        <p class="text-muted" style="font-size: var(--font-size-sm);">${t("booking.keepCodeNote")}</p>
      </div>

      <div style="background: var(--color-rose-light); border: 2px dashed var(--color-gold); border-radius: var(--radius-lg); padding: var(--space-4); text-align: center; margin-bottom: var(--space-4);">
        <span style="font-size: var(--font-size-xs); text-transform: uppercase; letter-spacing: 0.05em; color: var(--color-gray-600);">${t("booking.bookingCode")}</span>
        <div style="font-size: var(--font-size-3xl); font-weight: bold; color: var(--color-charcoal-dark); letter-spacing: 0.05em; margin-top: 4px;">
          ${escapeHtml(bookingCode)}
        </div>
      </div>

      <div style="border-top: 1px solid var(--color-gray-200); padding-top: var(--space-3); font-size: var(--font-size-sm);">
        <div style="display: flex; justify-content: space-between; margin-bottom: 6px;">
          <span class="text-muted">Khách hàng:</span>
          <strong>${escapeHtml(appointment.customerName)} (${escapeHtml(appointment.phone)})</strong>
        </div>
        <div style="display: flex; justify-content: space-between; margin-bottom: 6px;">
          <span class="text-muted">Chuyên viên:</span>
          <strong>${escapeHtml(staff ? (staff.fullName || staff.name) : "Chuyên viên salon")}</strong>
        </div>
        <div style="display: flex; justify-content: space-between; margin-bottom: 6px;">
          <span class="text-muted">Thời gian:</span>
          <strong>${escapeHtml(appointment.startTime)} - ${escapeHtml(appointment.endTime)} (${escapeHtml(formatDate(appointment.appointmentDate))})</strong>
        </div>
        <div style="display: flex; justify-content: space-between; margin-bottom: 6px;">
          <span class="text-muted">Dịch vụ (${services.length}):</span>
          <span style="text-align: right; max-width: 60%;">${escapeHtml(services.map((s) => s.name).join(", "))}</span>
        </div>
        <div style="display: flex; justify-content: space-between; margin-top: 8px; padding-top: 8px; border-top: 1px dashed var(--color-gray-200); font-size: var(--font-size-base);">
          <span>Tổng thanh toán:</span>
          <strong style="color: var(--color-gold-dark);">${formatCurrency(appointment.totalPrice)}</strong>
        </div>
      </div>
    `;

    modal.open({
      title: "Xác nhận Lịch hẹn",
      content,
      actions: [
        {
          label: "Về trang chủ",
          className: "btn btn-outline",
          onClick: () => { window.location.href = "index.html"; }
        },
        {
          label: "Đặt thêm lịch mới",
          className: "btn btn-accent",
          onClick: () => {}
        }
      ]
    });
  }

  resetBookingForm() {
    this.state.selectedServiceIds.clear();
    this.state.staffId = "any";
    this.state.startTime = null;
    this.state.endTime = null;
    if (this.dom.inputName) this.dom.inputName.value = "";
    if (this.dom.inputPhone) this.dom.inputPhone.value = "";
    if (this.dom.inputEmail) this.dom.inputEmail.value = "";
    if (this.dom.inputNotes) this.dom.inputNotes.value = "";

    this.renderServicesList();
    this.renderStaffOptions();
    this.refreshTimeSlots();
    this.updateSummary();
  }
}

// Khởi chạy Controller khi trang tải xong và đồng bộ khi dữ liệu sẵn sàng
const bookingPageController = new BookingPageController();

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", () => bookingPageController.init());
} else {
  bookingPageController.init();
}

// Khi main.js hoàn thành nạp seed data bất đồng bộ
window.addEventListener("salonAppReady", () => {
  bookingPageController.init();
});

// Khi kho LocalStorage được cập nhật hoặc đặt lại demo
window.addEventListener("salonStorageUpdated", () => {
  bookingPageController.init();
});
