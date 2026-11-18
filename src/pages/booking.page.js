/**
 * BONG BEAUTY SALON — CUSTOMER BOOKING PAGE CONTROLLER
 * Phạm vi: Tầng Giao diện Người dùng (Page Controller)
 * Mục đích: Điều phối toàn bộ luồng Đặt lịch: Hiển thị dịch vụ, chọn chuyên viên,
 *           sinh khung giờ trống thời gian thực, validation và tạo lịch hẹn.
 */

import { store } from "../core/store.js";
import { pricingService } from "../services/pricing.service.js";
import { resolveImageUrl } from "../services/media.service.js";
import { availabilityEngine } from "../services/availability.service.js";
import { validationService } from "../services/validation.service.js";
import { bookingService } from "../services/booking.service.js";
import { formatCurrency, formatDuration, formatDate } from "../utils/formatters.js";
import { escapeHtml, createModalA11y, generateIdempotencyKey, getSalonNow, normalizePhone, isSameSiteUrl } from "../utils/helpers.js";
import { scrollLockManager } from "../utils/scroll-lock.js";
import { toast } from "../components/toast.js";
import { modal } from "../components/modal.js";
import { t, getLocale } from "../locales/i18n.js";
import { isRemote } from "../core/config.js";
import { syncNow } from "../core/sync.service.js";
import { SALON_EVENTS } from "../core/events.js";
import { getAccount, onAccountChange, startAccount, refreshAccount } from "../services/account.service.js";
import { ROLES } from "../lib/auth.js";
import { AccountUI } from "./account.ui.js";
import { voucherService, computeDiscount, stateForOrder, describeVoucher } from "../services/voucher.service.js";
import { GATE_STEPS, getNextBookingStep } from "../services/booking-gate.js";
import { ratingService } from "../services/rating.service.js";
import { getServiceCategoryIds } from "../utils/service-categories.js";
import { createRatingSummary } from "../components/star-rating.js";
import { openVoucherWallet } from "./voucher-wallet.ui.js";
import { openSupportModal } from "../components/support-modal.js";
import {
  isPaymentEnabled,
  computeDepositAmount,
  buildQrUrl,
  describePayment,
  formatCountdown,
  watchPayment
} from "../services/payment.service.js";

/** Chuẩn hóa để tìm kiếm: bỏ dấu tiếng Việt, không phân biệt hoa thường ("gội" khớp "Gội", "goi") */
const normalizeSearch = (value) =>
  String(value || "")
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase()
    .trim();

const THEME_KEY = "salon_app_theme_v1";

export class BookingPageController {
  constructor() {
    this.state = {
      activeCategory: "all",
      searchQuery: "",
      selectedServiceIds: new Set(),
      staffId: "any",
      date: this.getTodayDateString(),
      startTime: null,
      endTime: null,
      customerName: "",
      phone: "",
      email: "",
      notes: "",
      // Khóa chống gửi trùng: sinh khi bấm đặt lịch, giữ cùng bản nháp; đổi nội dung đặt thì bỏ khóa
      idempotencyKey: null,
      // Voucher khách chọn từ ví (mã); không lưu vào bản nháp vì ví có thể đổi, server luôn tính lại mức giảm
      voucherCode: null,
      // Hình thức thanh toán để giữ chỗ: "deposit" (cọc theo %) hoặc "full" (trả đủ); KHÔNG chọn sẵn (null) để khách tự chọn; không lưu vào bản nháp
      paymentOption: null,
      // Salon bật thanh toán online nên khách bắt buộc phải chọn cọc hoặc trả đủ (do renderPayOptions cập nhật)
      needsPaymentChoice: false,
      // Khách phải TỰ chọn chuyên viên (kể cả thẻ linh hoạt) và TỰ tích xác nhận thông tin (xem services/booking-gate.js); không lưu vào bản nháp
      staffChosen: false,
      infoConfirmed: false,
      // Khung giờ đang chọn thuộc thợ đang kín lịch liên tiếp: chỉ để hiện lưu ý (không chặn đặt)
      busyNote: false
    };
    this.vouchers = [];
    this.voucherSignature = "";

    this.isSubmitting = false;
    this.dom = {};
    this.lookupModalA11y = null;
    this.cancelModalA11y = null;
    this.targetCancelAptId = null;
    this.targetCancelCode = null;
    this.isLookupInitialized = false;
    this.isInitialized = false;
    this.dataReady = false;
    this.draftRestored = false;
    this.keySignature = null;
    this.draftTimer = null;
    this.stopPaymentWatch = null;
    this.countdownTimer = null;
    this.accountUI = null;
    this.isAuthPrompting = false;
  }

  /** "Hôm nay" theo giờ salon (không phụ thuộc múi giờ trình duyệt) */
  getTodayDateString() {
    return getSalonNow().date;
  }

  /** Cộng n ngày vào chuỗi YYYY-MM-DD (không lệch múi giờ) */
  addDays(dateStr, days) {
    const [y, m, d] = dateStr.split("-").map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d + days));
    return dt.toISOString().slice(0, 10);
  }

  getMaxBookingDate() {
    const horizon = Number(store.getSettings().bookingHorizonDays) || 60;
    return this.addDays(this.getTodayDateString(), horizon);
  }

  getLandingUrl() {
    const isDev = window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1";

    // 1. Môi trường phát triển cục bộ (dev):
    if (isDev) {
      if (window.BONG_BEAUTY_CONFIG?.landingUrlDev) {
        return window.BONG_BEAUTY_CONFIG.landingUrlDev;
      }
      const metaDev = document.querySelector('meta[name="landing-url-dev"]');
      if (metaDev?.getAttribute("content")) {
        return metaDev.getAttribute("content");
      }
      return "http://localhost:5174/";
    }

    // 2. Môi trường Production:
    // a. Cấu hình tường minh toàn cục (khi Landing và Booking deploy domain riêng biệt)
    if (window.BONG_BEAUTY_CONFIG?.landingUrl) {
      return window.BONG_BEAUTY_CONFIG.landingUrl;
    }
    // b. Cấu hình tường minh qua thẻ meta
    const metaProd = document.querySelector('meta[name="landing-url"]');
    const prodContent = metaProd?.getAttribute("content");
    if (prodContent && prodContent !== "") {
      return prodContent;
    }
    // c. Fallback mặc định
    return `${window.location.origin}/`;
  }

  /**
   * Khởi tạo trang. Chỉ gắn sự kiện MỘT lần; các lần gọi sau (khi dữ liệu sẵn sàng/được làm mới)
   * chỉ vẽ lại giao diện, tránh nhân đôi listener.
   */
  init() {
    if (this.isInitialized) {
      this.refresh();
      return;
    }
    this.isInitialized = true;
    this.cacheDomElements();
    this.dataReady = store.categories.getAll().length > 0;

    // Điều hướng về Trang chủ (Landing page ở root /)
    if (this.dom.backLink) {
      this.dom.backLink.href = "/";
      this.dom.backLink.classList.remove("d-none");
    }

    this.initDatePicker();
    this.tryRestoreDraft();
    this.applyQueryParams();
    this.renderCategoryFilter();
    this.renderServicesList();
    this.refreshTimeSlots();
    this.renderStaffOptions();
    this.updateSummary();
    this.bindEvents();
    this.initAccount();
    this.initBookingLookup();
    this.bindOfflineBanner();

    // Lắng nghe sự kiện chuyển đổi ngôn ngữ để cập nhật lại nhãn động
    window.addEventListener("languageChanged", () => this.refresh());

    // Dữ liệu (catalog/khung giờ bận) được làm mới từ Supabase hoặc từ tab admin => vẽ lại, không gắn lại sự kiện
    window.addEventListener("salonStorageUpdated", () => this.refresh());
  }

  /** Vẽ lại giao diện theo dữ liệu mới nhất (không gắn thêm listener) */
  refresh() {
    if (!this.dataReady && store.categories.getAll().length > 0) this.dataReady = true;
    this.tryRestoreDraft();
    this.applyQueryParams();
    this.applyProfileToForm(); // bản nháp khôi phục có thể làm trống ô đã điền sẵn từ hồ sơ
    this.renderCategoryFilter();
    this.renderServicesList();
    this.refreshTimeSlots();
    this.renderStaffOptions();
    this.updateSummary();
  }

  /**
   * Liên kết từ trang Đội ngũ / Trang của tôi:
   *  - ?staff=<mã thợ>: chọn sẵn thợ đó (chỉ khi thợ đang hoạt động; áp dụng một lần khi dữ liệu có thợ)
   *  - ?open=bookings: mở hộp thoại "Lịch của tôi" (sau khi biết trạng thái đăng nhập, xem openFromQuery)
   */
  applyQueryParams() {
    this.queryApplied = this.queryApplied || {};
    const wanted = new URLSearchParams(window.location.search).get("staff");
    if (!wanted || this.queryApplied.staff) return;
    const staff = store.staff.getAll().find((s) => s.id === wanted && !s.isDeleted && s.status === "active");
    if (!staff) return;
    this.queryApplied.staff = true;
    this.state.staffId = staff.id;
  }

  openFromQuery() {
    this.queryApplied = this.queryApplied || {};
    const open = new URLSearchParams(window.location.search).get("open");
    if (!open || this.queryApplied.open) return;
    this.queryApplied.open = true;
    if (open === "bookings") document.getElementById("btn-open-lookup")?.click();
    if (open === "vouchers") this.openVoucherWalletModal?.();
    if (open === "support") openSupportModal();
  }

  /** main.js báo dữ liệu đã sẵn sàng (đã nạp seed hoặc đã đồng bộ lần đầu) */
  markDataReady() {
    this.dataReady = true;
    this.init();
  }

  /* ---------------- Tài khoản khách (chỉ chế độ Supabase) ---------------- */

  /** Nút Đăng nhập/tài khoản ở header, điền sẵn form từ hồ sơ, đổi nhãn "Tra cứu" thành "Lịch của tôi" */
  initAccount() {
    const area = document.getElementById("account-area");
    if (!isRemote()) {
      area?.remove(); // chế độ demo không có tài khoản
      return;
    }

    const lookupLabel = document.querySelector("#btn-open-lookup [data-i18n]");
    if (lookupLabel) {
      lookupLabel.setAttribute("data-i18n", "booking.myBookingsBtn");
      lookupLabel.textContent = t("booking.myBookingsBtn") || "Lịch của tôi";
    }

    this.accountUI = new AccountUI({
      mountEl: area,
      onOpenMyBookings: () => document.getElementById("btn-open-lookup")?.click(),
      onOpenVouchers: () => this.openVoucherWalletModal(),
      onOpenSupport: () => openSupportModal(),
      onLoggedOut: () => {
        // Đăng xuất chủ động (có thể là máy dùng chung): xóa bản nháp chứa tên/SĐT của người vừa dùng
        clearTimeout(this.draftTimer);
        store.clearBookingDraft();
        this.resetBookingForm();
      }
    });
    this.accountUI.renderHeader();
    onAccountChange((profile) => {
      this.accountUI.renderHeader(profile);
      this.applyProfileToForm();
      this.loadVouchers(); // đăng nhập => nạp ví; đăng xuất => xóa ví và voucher đang chọn
    });
    startAccount().then(() => {
      this.applyProfileToForm();
      this.loadVouchers();
      this.openFromQuery();
    });
  }

  /** Điền họ tên / SĐT / email từ hồ sơ vào các ô còn trống (không ghi đè thứ khách đang gõ) */
  applyProfileToForm() {
    const profile = getAccount();
    if (!profile || profile.role === ROLES.STAFF) return;

    let changed = false;
    const fill = (stateKey, domKey, value) => {
      if (!value || String(this.state[stateKey] || "").trim()) return;
      this.state[stateKey] = value;
      if (this.dom[domKey]) this.dom[domKey].value = value;
      changed = true;
    };
    fill("customerName", "inputName", profile.fullName);
    fill("phone", "inputPhone", profile.phone);
    fill("email", "inputEmail", profile.email);
    if (changed) this.updateSummary();
  }

  /**
   * Cổng đăng nhập trước khi đặt lịch. Trả true khi đã đăng nhập đúng loại tài khoản và được phép gửi ngay.
   * Chưa đăng nhập: lưu bản nháp, mở hộp thoại Đăng nhập/Đăng ký; xong thì điền sẵn form và để khách xem lại rồi bấm xác nhận.
   */
  async ensureCustomerSession() {
    const current = getAccount();
    if (current) {
      if (current.role === ROLES.STAFF) {
        toast.error("Tài khoản nhân viên không dùng để đặt lịch. Vui lòng đăng xuất và dùng tài khoản khách hàng.");
        return false;
      }
      return true;
    }
    if (this.isAuthPrompting || !this.accountUI) return false;

    this.isAuthPrompting = true;
    clearTimeout(this.draftTimer);
    store.saveBookingDraft(this.buildDraftPayload());
    let profile = null;
    try {
      profile = await this.accountUI.openAuthModal({
        notice: "Vui lòng đăng nhập hoặc tạo tài khoản để hoàn tất đặt lịch. Các lựa chọn của quý khách vẫn được giữ lại."
      });
    } finally {
      this.isAuthPrompting = false;
    }
    if (!profile) return false;

    this.applyProfileToForm();
    if (profile.role === ROLES.STAFF) {
      toast.error("Tài khoản nhân viên không dùng để đặt lịch. Vui lòng đăng xuất và dùng tài khoản khách hàng.");
    } else {
      toast.info("Đã đăng nhập. Quý khách kiểm tra lại thông tin rồi bấm \"Xác nhận đặt lịch\" để hoàn tất.");
    }
    return false;
  }

  /* ---------------- Voucher ---------------- */

  /** Nạp ví voucher của khách đang đăng nhập (khách mới: rỗng). Chỉ chế độ Supabase và vai trò khách hàng. */
  async loadVouchers() {
    const profile = getAccount();
    if (!isRemote() || !profile || profile.role !== ROLES.CUSTOMER) {
      this.vouchers = [];
      this.state.voucherCode = null;
    } else {
      const res = await voucherService.loadWallet();
      if (res.success) this.vouchers = res.vouchers;
    }
    this.updateSummary();
  }

  /** Phiếu đang chọn nếu còn dùng được cho đơn `subtotal`, ngược lại null */
  getUsableVoucher(subtotal) {
    if (!this.state.voucherCode) return null;
    const voucher = this.vouchers.find((v) => v.code === this.state.voucherCode);
    return voucher && stateForOrder(voucher, subtotal) === "usable" ? voucher : null;
  }

  /** Vẽ ô chọn voucher (chỉ vẽ lại khi nội dung thật sự đổi để không mất tiêu điểm) */
  renderVoucherPicker(subtotal) {
    const { voucherBox, voucherSelect, voucherHint } = this.dom;
    if (!voucherBox || !voucherSelect) return;
    if (!isRemote()) {
      voucherBox.classList.add("d-none");
      return;
    }
    voucherBox.classList.remove("d-none");

    const profile = getAccount();
    // Ô nhập mã chỉ cho tài khoản khách hàng (server cũng chặn vai trò khác)
    this.dom.voucherClaim?.classList.toggle("d-none", !(profile && profile.role === ROLES.CUSTOMER));
    const candidates = profile ? this.vouchers.filter((v) => v.state === "usable") : [];
    const signature = JSON.stringify([
      Boolean(profile),
      this.state.voucherCode,
      candidates.map((v) => [v.code, stateForOrder(v, subtotal)])
    ]);
    if (signature === this.voucherSignature) return;
    this.voucherSignature = signature;

    voucherSelect.innerHTML = "";
    voucherSelect.classList.toggle("d-none", candidates.length === 0);
    if (!profile) {
      voucherHint.textContent = "Đăng nhập để dùng voucher ưu đãi của bạn.";
      return;
    }
    if (candidates.length === 0) {
      voucherHint.textContent = "Bạn chưa có voucher nào dùng được lúc này. Có mã thì nhập bên dưới.";
      return;
    }
    const none = document.createElement("option");
    none.value = "";
    none.textContent = "Không dùng voucher";
    voucherSelect.appendChild(none);
    candidates.forEach((v) => {
      const option = document.createElement("option");
      const ok = stateForOrder(v, subtotal) === "usable";
      option.value = v.code;
      option.disabled = !ok;
      option.textContent = `${v.code} — ${describeVoucher(v)}${ok ? "" : " (chưa đủ đơn tối thiểu)"}`;
      voucherSelect.appendChild(option);
    });
    voucherSelect.value = this.state.voucherCode || "";
    voucherHint.textContent = "Mỗi lịch hẹn dùng tối đa 1 voucher; tiền cọc tính trên giá đã giảm.";
  }

  /** Hộp chọn hình thức thanh toán để giữ chỗ: chỉ hiện khi salon bật thanh toán online (chế độ Supabase) và đơn có giá trị */
  renderPayOptions(payable) {
    const { payOptionBox, payOptionDepositLabel, payOptionFullLabel, payOptionHint } = this.dom;
    if (!payOptionBox) return;
    const settings = store.getSettings();
    const enabled = isRemote() && isPaymentEnabled(settings) && payable > 0;
    this.state.needsPaymentChoice = enabled;
    payOptionBox.classList.toggle("d-none", !enabled);
    if (!enabled) return;
    const percent = Number(settings.depositPercent) || 0;
    const holdText = `Mã thanh toán có hiệu lực ${Number(settings.holdMinutes) || 5} phút; quá hạn lịch tự hủy.`;
    payOptionDepositLabel.textContent = `Cọc ${percent}% — ${formatCurrency(computeDepositAmount(payable, percent))}`;
    payOptionFullLabel.textContent = `Thanh toán toàn bộ — ${formatCurrency(payable)}`;
    // Không chọn sẵn: nhắc khách tự chọn một trong hai
    payOptionHint.textContent = this.state.paymentOption ? holdText : `Vui lòng chọn một hình thức để tiếp tục. ${holdText}`;
    document.querySelectorAll('input[name="pay-option"]').forEach((radio) => {
      radio.checked = radio.value === this.state.paymentOption;
    });
  }

  /** Khách nhập mã: server đưa phiếu vào ví; nạp lại ví rồi tự chọn phiếu vừa nhập nếu dùng được */
  async claimVoucherFromInput() {
    const { voucherCodeInput: input, voucherClaimBtn: btn } = this.dom;
    if (!input || this.claimingVoucher) return;
    if (!input.value.trim()) {
      toast.info("Vui lòng nhập mã voucher.");
      input.focus();
      return;
    }
    this.claimingVoucher = true;
    if (btn) btn.disabled = true;
    const res = await voucherService.claim(input.value);
    this.claimingVoucher = false;
    if (btn) btn.disabled = false;
    if (!res.success) {
      toast.error(res.message || "Không thêm được voucher lúc này. Vui lòng thử lại.");
      return;
    }
    input.value = "";
    await this.loadVouchers();
    const added = this.vouchers.find((v) => v.code === res.code);
    if (added && added.state === "usable") this.state.voucherCode = added.code;
    this.updateSummary();
    toast[res.alreadyHad ? "info" : "success"](res.alreadyHad ? "Voucher này đã có trong ví của bạn." : `Đã thêm voucher ${res.code} vào ví.`);
  }

  async openVoucherWalletModal() {
    const res = await voucherService.loadWallet();
    if (!res.success) {
      toast.error(res.message || "Không tải được voucher lúc này. Vui lòng thử lại.");
      return;
    }
    this.vouchers = res.vouchers;
    openVoucherWallet(res.vouchers);
  }

  /* ---------------- Bản nháp & khóa chống gửi trùng ---------------- */

  /** Chuỗi đặc trưng của nội dung đặt lịch; đổi nội dung thì khóa chống gửi trùng cũ không còn đúng */
  getBookingSignature() {
    return JSON.stringify([
      Array.from(this.state.selectedServiceIds).sort(),
      this.state.staffId,
      this.state.date,
      this.state.startTime,
      this.state.customerName.trim(),
      normalizePhone(this.state.phone),
      this.state.email.trim(),
      this.state.notes.trim(),
      this.state.voucherCode || "",
      this.state.paymentOption
    ]);
  }

  buildDraftPayload() {
    return {
      serviceIds: Array.from(this.state.selectedServiceIds),
      staffId: this.state.staffId,
      date: this.state.date,
      startTime: this.state.startTime,
      customerName: this.state.customerName,
      phone: this.state.phone,
      email: this.state.email,
      notes: this.state.notes,
      idempotencyKey: this.state.idempotencyKey
    };
  }

  /** Lưu bản nháp (debounce 400ms) — gọi mỗi khi khách đổi bất kỳ lựa chọn nào */
  scheduleDraftSave() {
    if (this.state.idempotencyKey && this.getBookingSignature() !== this.keySignature) {
      this.state.idempotencyKey = null;
    }
    clearTimeout(this.draftTimer);
    this.draftTimer = setTimeout(() => store.saveBookingDraft(this.buildDraftPayload()), 400);
  }

  /**
   * Khôi phục bản nháp còn hạn (≤ 24h) khi dữ liệu catalog đã sẵn sàng.
   * Chỉ giữ dịch vụ/thợ còn hợp lệ; giờ hẹn được kiểm tra lại bởi refreshTimeSlots().
   */
  tryRestoreDraft() {
    if (this.draftRestored || !this.dataReady) return;
    this.draftRestored = true;

    const draft = store.getBookingDraft();
    if (!draft) return;

    const validServiceIds = (draft.serviceIds || []).filter((id) => {
      const srv = store.services.getById(id);
      return srv && srv.status === "active" && !srv.isDeleted;
    });

    const today = this.getTodayDateString();
    const dateOk = draft.date && draft.date >= today && draft.date <= this.getMaxBookingDate();
    const staffOk =
      !draft.staffId ||
      draft.staffId === "any" ||
      store.staff.getStaffForServices(validServiceIds).some((stf) => stf.id === draft.staffId);

    this.state.selectedServiceIds = new Set(validServiceIds);
    this.state.staffId = staffOk && draft.staffId ? draft.staffId : "any";
    this.state.date = dateOk ? draft.date : today;
    this.state.startTime = dateOk ? draft.startTime || null : null;
    this.state.customerName = draft.customerName || "";
    this.state.phone = draft.phone || "";
    this.state.email = draft.email || "";
    this.state.notes = draft.notes || "";
    this.state.idempotencyKey = draft.idempotencyKey || null;
    this.keySignature = this.state.idempotencyKey ? this.getBookingSignature() : null;

    if (this.dom.dateInput) this.dom.dateInput.value = this.state.date;
    this.calMonth = this.state.date.slice(0, 7);
    this.renderCalendar();
    if (this.dom.inputName) this.dom.inputName.value = this.state.customerName;
    if (this.dom.inputPhone) this.dom.inputPhone.value = this.state.phone;
    if (this.dom.inputEmail) this.dom.inputEmail.value = this.state.email;
    if (this.dom.inputNotes) this.dom.inputNotes.value = this.state.notes;

    const hadContent = validServiceIds.length > 0 || this.state.customerName || this.state.phone;
    if (hadContent) this.showDraftNotice();
  }

  showDraftNotice() {
    toast.show("Đã khôi phục thông tin đặt lịch dở dang lần trước của quý khách.", "info", 9000, {
      actionLabel: "Bắt đầu lại",
      onAction: () => {
        clearTimeout(this.draftTimer);
        store.clearBookingDraft();
        this.resetBookingForm();
      }
    });
  }

  /* ---------------- Banner mất mạng ---------------- */

  bindOfflineBanner() {
    const banner = document.getElementById("offline-banner");
    const retryBtn = document.getElementById("btn-offline-retry");
    if (!banner) return;

    retryBtn?.addEventListener("click", async () => {
      retryBtn.disabled = true;
      await syncNow();
      retryBtn.disabled = false;
    });

    window.addEventListener(SALON_EVENTS.SYNC_STATUS, (e) => {
      const { ok, isNetwork } = e.detail || {};
      if (ok) this.setOfflineBanner(false);
      else if (isNetwork) this.setOfflineBanner(true);
    });
    window.addEventListener("offline", () => this.setOfflineBanner(true));
    window.addEventListener("online", () => syncNow());
    if (isRemote() && typeof navigator !== "undefined" && navigator.onLine === false) {
      this.setOfflineBanner(true);
    }
  }

  setOfflineBanner(visible, message) {
    const banner = document.getElementById("offline-banner");
    if (!banner) return;
    const text = document.getElementById("offline-banner-text");
    if (text && message) text.textContent = message;
    banner.classList.toggle("d-none", !visible);
  }

  cacheDomElements() {
    this.dom.categoryTabs = document.getElementById("category-tabs");
    this.dom.servicesGrid = document.getElementById("service-list-container");
    document.getElementById("theme-toggle")?.addEventListener("click", () => {
      const next = document.documentElement.dataset.theme === "light" ? "dark" : "light";
      document.documentElement.dataset.theme = next;
      try { localStorage.setItem(THEME_KEY, next); } catch (err) { /* trình duyệt chặn lưu: chỉ đổi lần này */ }
    });
    this.dom.serviceSearch = document.getElementById("service-search");
    this.dom.serviceSearch?.addEventListener("input", (e) => {
      this.state.searchQuery = e.target.value;
      this.renderServicesList();
    });
    this.dom.staffContainer = document.getElementById("staff-list-container");
    this.dom.dateInput = document.getElementById("booking-date-input");
    this.dom.slotsContainer = document.getElementById("time-slots-container");
    this.dom.slotsNotice = document.getElementById("time-slots-notice");
    this.dom.busyNote = document.getElementById("busy-note");
    this.dom.summaryBusy = document.getElementById("summary-busy");

    // Form inputs
    this.dom.inputName = document.getElementById("cust-name");
    this.dom.inputPhone = document.getElementById("cust-phone");
    this.dom.inputEmail = document.getElementById("cust-email");
    this.dom.inputNotes = document.getElementById("cust-notes");
    this.dom.infoConfirm = document.getElementById("info-confirm");

    // Summary Card (Desktop)
    this.dom.summaryServicesList = document.getElementById("summary-services-list");
    this.dom.summaryDuration = document.getElementById("summary-duration");
    this.dom.summaryPrice = document.getElementById("summary-price");
    this.dom.summaryStaff = document.getElementById("summary-staff");
    this.dom.summaryDateTime = document.getElementById("summary-datetime");
    this.dom.submitBtn = document.getElementById("btn-submit-booking");
    this.dom.voucherBox = document.getElementById("voucher-box");
    this.dom.voucherSelect = document.getElementById("voucher-select");
    this.dom.voucherHint = document.getElementById("voucher-hint");
    this.dom.voucherClaim = document.getElementById("voucher-claim");
    this.dom.voucherCodeInput = document.getElementById("voucher-code-input");
    this.dom.voucherClaimBtn = document.getElementById("voucher-claim-btn");
    this.dom.payOptionBox = document.getElementById("pay-option-box");
    this.dom.payOptionDepositLabel = document.getElementById("pay-option-deposit-label");
    this.dom.payOptionFullLabel = document.getElementById("pay-option-full-label");
    this.dom.payOptionHint = document.getElementById("pay-option-hint");
    this.dom.summarySubtotalRow = document.getElementById("summary-subtotal-row");
    this.dom.summarySubtotal = document.getElementById("summary-subtotal");
    this.dom.summaryDiscountRow = document.getElementById("summary-discount-row");
    this.dom.summaryDiscount = document.getElementById("summary-discount");
    this.dom.summaryVoucherCode = document.getElementById("summary-voucher-code");

    // Mobile Sticky Summary Bar & Navigation
    this.dom.mobileSummaryBar = document.getElementById("mobile-summary-bar");
    this.dom.mobileStepStatus = document.getElementById("mobile-step-status");
    this.dom.mobileSummaryPrice = document.getElementById("mobile-summary-price");
    this.dom.mobileSummaryDuration = document.getElementById("mobile-summary-duration");
    this.dom.mobileSubmitBtn = document.getElementById("btn-mobile-submit-booking");
    this.dom.mobileBtnText = document.getElementById("mobile-btn-text");
    this.dom.backLink = document.getElementById("back-to-landing");

    // Step Progress Strip
    this.dom.progSteps = [
      document.getElementById("progress-step-1"),
      document.getElementById("progress-step-2"),
      document.getElementById("progress-step-3"),
      document.getElementById("progress-step-4")
    ];
    this.dom.progLines = [
      document.getElementById("progress-line-1"),
      document.getElementById("progress-line-2"),
      document.getElementById("progress-line-3")
    ];
  }

  /**
   * Render các tab lọc danh mục động lấy từ Repository
   */
  renderCategoryFilter() {
    if (!this.dom.categoryTabs) return;
    this.dom.categoryTabs.innerHTML = "";

    const activeCats = store.categories.getActive();
    if (activeCats.length === 0) {
      this.dom.categoryTabs.innerHTML = `<span class="text-muted" style="font-size: var(--font-size-sm); padding: var(--space-2) 0;">${this.dataReady ? "Tiệm đang cập nhật danh mục dịch vụ." : "Đang tải danh mục dịch vụ..."}</span>`;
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
      this.dom.servicesGrid.innerHTML = this.dataReady
        ? `
        <div class="empty-state" style="grid-column: 1 / -1; padding: var(--space-6); text-align: center;">
          <div style="font-size: 2.5rem; margin-bottom: var(--space-2);">💆‍♀️</div>
          <h3 style="font-size: var(--font-size-base); color: var(--color-charcoal-dark); margin-bottom: var(--space-1);">Chưa có dịch vụ nào khả dụng</h3>
          <p style="font-size: var(--font-size-sm); color: var(--color-gray-500);">Salon đang cập nhật menu dịch vụ. Quý khách vui lòng quay lại sau hoặc liên hệ hotline để được hỗ trợ.</p>
        </div>
      `
        : `<div class="text-muted" style="grid-column: 1 / -1; padding: var(--space-4);">Đang tải danh sách dịch vụ salon...</div>`;
      return;
    }

    // Chỉ lấy các dịch vụ đang ở trạng thái hoạt động (active) cho khách hàng đặt lịch
    const query = normalizeSearch(this.state.searchQuery);
    const services = store.services
      .getByCategory(this.state.activeCategory, true)
      .filter((srv) => {
        if (!query) return true;
        const categoryName = getServiceCategoryIds(srv).map((id) => store.categories.getById(id)?.name || "").join(" ");
        return normalizeSearch(`${srv.name} ${srv.description || ""} ${categoryName}`).includes(query);
      });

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
      const imageUrl = escapeHtml(resolveImageUrl(srv.image));
      const categoryName = escapeHtml(
        getServiceCategoryIds(srv).map((id) => store.categories.getById(id)?.name).filter(Boolean).join(", ")
      );

      const card = document.createElement("article");
      card.className = `service-card ${isSelected ? "is-selected" : ""}`;
      card.dataset.serviceId = srv.id;

      card.innerHTML = `
        <div class="service-card-media${imageUrl ? "" : " is-empty"}" ${imageUrl ? `style="background-image:url('${imageUrl}')"` : ""}></div>
        ${categoryName ? `<span class="service-card-kind">${categoryName}</span>` : ""}
        <div class="service-card-header">
          <h3 class="service-card-title">${safeName}</h3>
          <input type="checkbox" class="service-checkbox" ${isSelected ? "checked" : ""} aria-label="${safeName}">
        </div>
        <p class="service-card-desc">${safeDesc}</p>
        <div class="service-card-footer">
          <span class="badge badge-confirmed">${formatDuration(srv.duration)}</span>
          <span class="service-card-rating"></span>
          <span class="service-card-price">${formatCurrency(srv.price)}</span>
        </div>
      `;
      // Điểm trung bình của dịch vụ (đã tải xong mới hiện; chưa có lượt nào thì "Chưa có đánh giá")
      if (this.ratingsLoaded) card.querySelector(".service-card-rating").replaceChildren(createRatingSummary(this.ratingStats?.[srv.id]));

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
    this.loadRatings();
  }

  /** Điểm trung bình các dịch vụ (đánh giá sao): tải MỘT lần rồi vẽ lại danh sách; lỗi thì thôi, thẻ vẫn dùng bình thường. Chỉ chế độ Supabase. */
  loadRatings() {
    if (this.ratingsRequested || !isRemote()) return;
    const ids = store.services.getAll().filter((s) => !s.isDeleted).map((s) => s.id).slice(0, 100);
    if (ids.length === 0) return;
    this.ratingsRequested = true;
    ratingService.loadStats(ids).then((res) => {
      if (!res.success) return;
      this.ratingStats = res.stats;
      this.ratingsLoaded = true;
      this.renderServicesList();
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

    // Cập nhật lại khung giờ, danh sách thợ khả dụng và thanh tóm tắt
    this.refreshTimeSlots();
    this.renderStaffOptions();
    this.updateSummary();
  }

  /**
   * Render các lựa chọn Kỹ thuật viên (Chuyên viên bất kỳ + thợ có thể làm các dịch vụ được chọn)
   * Tự động mapping theo khung giờ đã chọn ở Bước 2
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

    const { totalDuration } = pricingService.calculateTotals(selectedIds);
    const duration = totalDuration > 0 ? totalDuration : 30;

    // 1. Thẻ "Chuyên viên bất kỳ"
    const anyCard = document.createElement("div");
    // Chỉ sáng khi khách tự bấm chọn: trước đó thẻ này không được trông như đã chọn sẵn
    anyCard.className = `staff-card ${this.state.staffId === "any" && this.state.staffChosen ? "is-selected" : ""}`;
    anyCard.dataset.staffId = "any";
    const anySub = this.state.startTime
      ? `Tự động xếp chuyên viên rảnh lúc ${escapeHtml(this.state.startTime)}`
      : "Ưu tiên khung giờ sớm nhất";
    anyCard.innerHTML = `
      <div class="staff-avatar">⚡</div>
      <strong style="font-size: var(--font-size-sm); display: block; margin-bottom: 2px;">${t("booking.anyStaff")}</strong>
      <span class="text-muted" style="font-size: var(--font-size-xs);">${anySub}</span>
    `;
    anyCard.addEventListener("click", () => this.selectStaff("any"));
    this.dom.staffContainer.appendChild(anyCard);

    // 2. Tính toán trạng thái khả dụng cho từng thợ theo giờ đã chọn ở Bước 2
    const staffWithAvailability = availableStaff.map((stf) => {
      let isAvailable = true;
      let statusText = "";
      let statusType = "none"; // 'available' | 'busy' | 'none'

      if (this.state.startTime && this.state.date) {
        const stfSlots = availabilityEngine.generateSlots({
          date: this.state.date,
          totalDuration: duration,
          staffId: stf.id,
          serviceIds: selectedIds
        });
        const match = stfSlots.find((s) => s.time === this.state.startTime);
        if (match && match.available) {
          isAvailable = true;
          statusType = "available";
          statusText = `✓ Sẵn sàng ca ${escapeHtml(this.state.startTime)}`;
        } else {
          isAvailable = false;
          statusType = "busy";
          const reason = match?.reason;
          if (reason === "OUTSIDE_SHIFT") {
            statusText = `Ngoài ca (${escapeHtml(this.state.startTime)})`;
          } else if (reason === "STAFF_DAY_OFF") {
            statusText = "Nghỉ ngày này";
          } else {
            statusText = `Bận ca ${escapeHtml(this.state.startTime)}`;
          }
        }
      }

      return {
        staff: stf,
        isAvailable,
        statusType,
        statusText
      };
    });

    // Tự động sắp xếp: thợ sẵn sàng xếp lên trước, thợ bận xếp xuống sau
    if (this.state.startTime) {
      staffWithAvailability.sort((a, b) => {
        if (a.isAvailable === b.isAvailable) return 0;
        return a.isAvailable ? -1 : 1;
      });
    }

    // 3. Render các thẻ chuyên viên
    staffWithAvailability.forEach(({ staff: stf, isAvailable, statusType, statusText }) => {
      const isSelected = this.state.staffId === stf.id;
      const initials = (stf.fullName || stf.name || "KTV").split(" ").map((w) => w[0]).join("").slice(-2);
      const photoUrl = escapeHtml(resolveImageUrl(stf.avatarUrl));
      const bioText = escapeHtml(stf.bio || "");
      const safeName = escapeHtml(stf.fullName || stf.name || "Kỹ thuật viên");
      const safePos = escapeHtml(stf.position || "Kỹ thuật viên");
      const safeShift = `${escapeHtml(stf.workingHours?.start || "09:00")} - ${escapeHtml(stf.workingHours?.end || "19:00")}`;

      let slotStatusHtml = "";
      if (statusType === "available") {
        slotStatusHtml = `<div style="font-size: 11px; color: #047857; margin-top: 4px; font-weight: 500;">${statusText}</div>`;
      } else if (statusType === "busy") {
        slotStatusHtml = `<div style="font-size: 11px; color: var(--color-gray-500); margin-top: 4px;">${statusText}</div>`;
      }

      const card = document.createElement("div");
      const busyClass = (this.state.startTime && !isAvailable) ? "is-busy-slot" : "";
      card.className = `staff-card ${isSelected ? "is-selected" : ""} ${busyClass}`.trim();
      card.dataset.staffId = stf.id;
      card.innerHTML = `
        ${photoUrl ? `<div class="staff-photo" style="background-image:url('${photoUrl}')"></div>` : `<div class="staff-avatar">${escapeHtml(initials)}</div>`}
        <strong style="font-size: var(--font-size-sm); display: block; margin-bottom: 2px;">${safeName}</strong>
        <span class="text-muted" style="font-size: var(--font-size-xs);">${safePos}</span>
        ${bioText ? `<p class="staff-bio">${bioText}</p>` : ""}
        <div style="font-size: 11px; color: var(--color-gray-500); margin-top: 4px;">
          Ca làm: ${safeShift}
        </div>
        ${slotStatusHtml}
      `;

      card.addEventListener("click", () => {
        if (this.state.startTime && !isAvailable) {
          toast.info(`Chuyên viên ${safeName} hiện ${statusText.toLowerCase()}. Bạn có thể chọn chuyên viên đang sẵn sàng hoặc đổi giờ hẹn.`);
          return;
        }
        this.selectStaff(stf.id);
      });

      this.dom.staffContainer.appendChild(card);
    });
  }

  /**
   * Chọn / Bỏ chọn một kỹ thuật viên
   * @param {string} staffId 
   */
  selectStaff(staffId) {
    this.state.staffChosen = true; // khách đã chủ động bấm chọn (kể cả thẻ linh hoạt)
    if (this.state.staffId === staffId && staffId !== "any") {
      this.state.staffId = "any";
    } else {
      this.state.staffId = staffId;
    }
    this.dom.staffContainer.querySelectorAll(".staff-card").forEach((card) => {
      card.classList.toggle("is-selected", card.dataset.staffId === this.state.staffId);
    });
    this.refreshTimeSlots();
    this.updateSummary();
  }

  /** Vẽ lịch tháng (tuần bắt đầu Thứ Hai). Ngày trước hôm nay và sau giới hạn đặt trước bị khóa. */
  renderCalendar() {
    const host = this.dom.calendar;
    if (!host) return;
    if (!this.calMonth) {
      this.calMonth = (this.state.date || this.getTodayDateString()).slice(0, 7);
    }
    const min = this.getTodayDateString();
    const max = this.getMaxBookingDate();
    const [y, m] = this.calMonth.split("-").map(Number);
    const pad = (n) => String(n).padStart(2, "0");
    const loc = getLocale() === "en" ? "en-US" : "vi-VN";
    const fmt = (opts, dt) => new Intl.DateTimeFormat(loc, { ...opts, timeZone: "UTC" }).format(dt);
    const first = new Date(Date.UTC(y, m - 1, 1));
    const lead = (first.getUTCDay() + 6) % 7;
    const daysInMonth = new Date(Date.UTC(y, m, 0)).getUTCDate();
    const monthKey = `${y}-${pad(m)}`;
    const weekdays = Array.from({ length: 7 }, (_, i) => `<span class="cal-wd">${fmt({ weekday: "short" }, new Date(Date.UTC(2024, 0, 1 + i)))}</span>`).join("");
    // Ngày không còn giờ nào đặt được (thợ nghỉ, salon nghỉ, kín lịch, thợ không làm dịch vụ đã chọn) bị khóa ngay từ đầu
    const selectedIds = Array.from(this.state.selectedServiceIds);
    const { totalDuration } = pricingService.calculateTotals(selectedIds);
    const duration = totalDuration > 0 ? totalDuration : 30; // chưa chọn dịch vụ: tính theo 30 phút
    const hasSlot = (iso) => availabilityEngine
      .generateSlots({ date: iso, totalDuration: duration, staffId: this.state.staffId, serviceIds: selectedIds })
      .some((s) => s.available);
    let cells = '<span class="cal-blank"></span>'.repeat(lead);
    for (let d = 1; d <= daysInMonth; d++) {
      const iso = `${monthKey}-${pad(d)}`;
      const off = iso < min || iso > max || !hasSlot(iso);
      const cls = `cal-day${iso === this.state.date ? " is-selected" : ""}${iso === min ? " is-today" : ""}`;
      const label = fmt({ weekday: "long", day: "numeric", month: "long", year: "numeric" }, new Date(Date.UTC(y, m - 1, d)));
      cells += `<button type="button" class="${cls}" data-date="${iso}" aria-label="${label}" aria-pressed="${iso === this.state.date}" ${off ? "disabled" : ""}>${d}</button>`;
    }
    cells += '<span class="cal-blank"></span>'.repeat((7 - ((lead + daysInMonth) % 7)) % 7); // đủ hàng cuối để lưới kín viền
    host.innerHTML = `
      <div class="cal-head">
        <button type="button" class="cal-nav" data-cal-nav="-1" aria-label="Tháng trước" ${monthKey <= min.slice(0, 7) ? "disabled" : ""}>&larr;</button>
        <strong class="cal-title">${fmt({ month: "long", year: "numeric" }, first)}</strong>
        <button type="button" class="cal-nav" data-cal-nav="1" aria-label="Tháng sau" ${monthKey >= max.slice(0, 7) ? "disabled" : ""}>&rarr;</button>
      </div>
      <div class="cal-grid">${weekdays}${cells}</div>`;
  }

  /**
   * Khởi tạo ngày chọn (mặc định hôm nay, min = hôm nay)
   */
  initDatePicker() {
    if (!this.dom.dateInput) return;
    this.dom.dateInput.min = this.getTodayDateString();
    this.dom.dateInput.max = this.getMaxBookingDate(); // khớp giới hạn đặt trước của server
    this.dom.dateInput.value = this.state.date;

    // Lịch tháng: bấm ngày thì ghi vào ô ẩn và phát "change" (đi qua đúng đoạn xử lý bên dưới); mũi tên đổi tháng đang xem
    this.dom.calendar = document.getElementById("booking-calendar");
    this.calMonth = this.state.date.slice(0, 7);
    this.dom.calendar?.addEventListener("click", (e) => {
      const nav = e.target.closest("[data-cal-nav]");
      if (nav && !nav.disabled) {
        const [y, m] = this.calMonth.split("-").map(Number);
        const d = new Date(Date.UTC(y, m - 1 + Number(nav.dataset.calNav), 1));
        this.calMonth = d.toISOString().slice(0, 7);
        this.renderCalendar();
        return;
      }
      const day = e.target.closest("[data-date]");
      if (day && !day.disabled) {
        const clickedDate = day.dataset.date;
        if (this.state.date === clickedDate) {
          // Bấm lần 2 vào ngày đang chọn => Bỏ chọn ngày
          this.state.date = null;
          this.state.startTime = null;
          this.state.endTime = null;
          if (this.dom.dateInput) this.dom.dateInput.value = "";
          this.renderCalendar();
          this.refreshTimeSlots();
          this.renderStaffOptions();
          this.updateSummary();
          return;
        }
        this.dom.dateInput.value = clickedDate;
        this.dom.dateInput.dispatchEvent(new Event("change"));
      }
    });
    window.addEventListener("languageChanged", () => this.renderCalendar());
    this.renderCalendar();

    this.dom.dateInput.addEventListener("change", (e) => {
      const picked = e.target.value;
      if (!picked) {
        this.state.date = null;
        this.state.startTime = null;
        this.state.endTime = null;
        this.renderCalendar();
        this.refreshTimeSlots();
        this.renderStaffOptions();
        this.updateSummary();
        return;
      }
      // Người dùng gõ/chọn ngoài khoảng cho phép (quá khứ hoặc quá xa) => đưa về ngày hợp lệ gần nhất
      if (picked < this.dom.dateInput.min) {
        e.target.value = this.dom.dateInput.min;
      } else if (picked > this.dom.dateInput.max) {
        e.target.value = this.dom.dateInput.max;
      }
      this.state.date = e.target.value;
      this.calMonth = this.state.date.slice(0, 7);
      this.renderCalendar();
      this.state.startTime = null; // Đổi ngày thì reset giờ
      if (isRemote()) syncNow(); // lấy khung giờ bận mới nhất
      this.refreshTimeSlots();
      this.renderStaffOptions();
      this.updateSummary();
    });
  }

  /**
   * Làm mới danh sách khung giờ trống (Availability Engine)
   */
  /** Dòng lưu ý "thợ đang kín lịch liên tiếp" dưới lưới giờ và trong thẻ tóm tắt (cùng nội dung, cùng cờ) */
  renderBusyNote() {
    const text = t("booking.busyNote");
    [this.dom.busyNote, this.dom.summaryBusy].forEach((el) => {
      if (!el) return;
      el.textContent = this.state.busyNote ? text : "";
      el.classList.toggle("d-none", !this.state.busyNote);
    });
  }

  refreshTimeSlots() {
    this.renderCalendar(); // đổi dịch vụ, thợ hoặc dữ liệu lịch kín thì ngày khóa cũng tính lại
    if (!this.dom.slotsContainer) return;
    this.dom.slotsContainer.innerHTML = "";
    this.state.busyNote = false; // tính lại ở dưới khi đã biết slot đang chọn
    this.renderBusyNote();

    if (!this.state.date) {
      this.state.startTime = null;
      this.state.endTime = null;
      if (this.dom.slotsNotice) this.dom.slotsNotice.classList.add("d-none");
      this.dom.slotsContainer.innerHTML = `
        <div class="text-muted" style="grid-column: 1 / -1; padding: var(--space-4); text-align: center;">
          Vui lòng chọn ngày hẹn trên lịch để hiển thị các khung giờ còn trống.
        </div>
      `;
      return;
    }

    const selectedIds = Array.from(this.state.selectedServiceIds);
    const { totalDuration } = pricingService.calculateTotals(selectedIds);
    const duration = totalDuration > 0 ? totalDuration : 30;

    if (this.dom.slotsNotice) {
      if (totalDuration === 0) {
        this.dom.slotsNotice.textContent = t("booking.slotsEstimateNotice") || "Khung giờ ước lượng theo ca 30 phút. Quý khách có thể chọn giờ trước hoặc chọn thêm dịch vụ ở Bước 1.";
        this.dom.slotsNotice.classList.remove("d-none");
      } else {
        this.dom.slotsNotice.classList.add("d-none");
      }
    }

    const availableStaff = store.staff.getStaffForServices(selectedIds);
    if (selectedIds.length > 0 && availableStaff.length === 0) {
      this.state.startTime = null;
      this.state.endTime = null;
      this.dom.slotsContainer.innerHTML = `
        <div class="text-muted" style="grid-column: 1 / -1; padding: var(--space-4); text-align: center;">
          Chưa có khung giờ khả dụng do dịch vụ chưa có chuyên viên phụ trách. Vui lòng chọn dịch vụ khác.
        </div>
      `;
      return;
    }

    // Gọi Availability Engine tính toán các khung giờ
    const slots = availabilityEngine.generateSlots({
      date: this.state.date,
      totalDuration: duration,
      staffId: this.state.staffId,
      serviceIds: selectedIds
    });

    if (slots.length === 0) {
      this.state.startTime = null;
      this.state.endTime = null;
      this.dom.slotsContainer.innerHTML = `
        <div class="text-muted" style="grid-column: 1 / -1; padding: var(--space-4); text-align: center;">
          Không có khung giờ nào khả dụng vào ngày đã chọn. Vui lòng chọn ngày hoặc chuyên viên khác.
        </div>
      `;
      return;
    }

    // Tự động kiểm tra lại tính khả dụng của slot đã chọn sau khi đổi dịch vụ hoặc chuyên viên
    if (this.state.startTime) {
      const currentSelectedSlot = slots.find((s) => s.time === this.state.startTime);
      if (!currentSelectedSlot || !currentSelectedSlot.available) {
        this.state.startTime = null;
        this.state.endTime = null;
      } else {
        this.state.endTime = currentSelectedSlot.endTime;
      }
    }

    // Lưu ý thợ đang kín lịch liên tiếp: chỉ khi khung giờ đang chọn thuộc diện đó
    this.state.busyNote = Boolean(this.state.startTime && slots.find((s) => s.time === this.state.startTime)?.crowded);
    this.renderBusyNote();

    slots.forEach((slot) => {
      const isSelected = this.state.startTime === slot.time;
      const isBusy = slot.available && slot.crowded;
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = `time-slot-btn ${isSelected ? "is-selected" : ""}${isBusy ? " is-busy" : ""}`;
      btn.textContent = slot.time;
      btn.title = slot.available
        ? `Thời gian kết thúc dự kiến: ${slot.endTime}${isBusy ? ` — ${t("booking.busyHint")}` : ""}`
        : (slot.reason === "ALREADY_BOOKED" ? "Đã có khách đặt" : "Không khả dụng");

      if (!slot.available) {
        btn.disabled = true;
      } else {
        btn.addEventListener("click", () => {
          if (this.state.startTime === slot.time) {
            // Click lần 2 vào khung giờ đang chọn => Bỏ chọn giờ
            this.state.startTime = null;
            this.state.endTime = null;
          } else {
            this.state.startTime = slot.time;
            this.state.endTime = slot.endTime;

            // Nếu thợ hiện tại đang chọn không rảnh ở khung giờ này, tự động chuyển về "any"
            if (this.state.staffId && this.state.staffId !== "any") {
              const stfSlots = availabilityEngine.generateSlots({
                date: this.state.date,
                totalDuration: duration,
                staffId: this.state.staffId,
                serviceIds: selectedIds
              });
              const match = stfSlots.find((s) => s.time === slot.time);
              if (!match || !match.available) {
                const prevStaff = store.staff.getById(this.state.staffId);
                const staffName = prevStaff ? (prevStaff.fullName || prevStaff.name) : "Chuyên viên";
                this.state.staffId = "any";
                toast.info(`Đã chuyển sang chuyên viên linh hoạt do ${staffName} bận ca ${slot.time}.`);
              }
            }
          }

          this.refreshTimeSlots();
          this.renderStaffOptions();
          this.updateSummary();
        });
      }

      this.dom.slotsContainer.appendChild(btn);
    });
  }

  /**
   * Cập nhật thẻ tóm tắt đơn đặt lịch nổi (Floating Booking Summary) & thanh di động
   */
  updateSummary() {
    const selectedIds = Array.from(this.state.selectedServiceIds);
    const { totalDuration, totalPrice, services } = pricingService.calculateTotals(selectedIds);

    // Cập nhật danh sách dịch vụ đã chọn bên Desktop
    if (this.dom.summaryServicesList) {
      this.dom.summaryServicesList.innerHTML = "";
      if (services.length === 0) {
        this.dom.summaryServicesList.innerHTML = `<p class="text-muted" style="font-size: var(--font-size-xs); padding: 8px 0;">Chưa chọn dịch vụ nào</p>`;
      } else {
        services.forEach((srv) => {
          const item = document.createElement("div");
          item.className = "summary-service-item";
          item.innerHTML = `
            <span>${escapeHtml(srv.name)} (${Number(srv.duration) || 0}p)</span>
            <strong style="color: var(--lux-gold);">${formatCurrency(srv.price)}</strong>
          `;
          this.dom.summaryServicesList.appendChild(item);
        });
      }
    }

    // Voucher: đổi dịch vụ làm đơn không còn đủ điều kiện thì tự bỏ chọn. Mức giảm ở đây chỉ để hiển thị, server tính lại.
    if (this.state.voucherCode && !this.getUsableVoucher(totalPrice)) this.state.voucherCode = null;
    const selectedVoucher = this.getUsableVoucher(totalPrice);
    const discount = selectedVoucher ? computeDiscount(selectedVoucher, totalPrice) : 0;
    this.renderVoucherPicker(totalPrice);
    this.renderPayOptions(totalPrice - discount);

    // Cập nhật tổng thời lượng & giá Desktop (giá hiển thị là giá SAU giảm)
    if (this.dom.summaryDuration) {
      this.dom.summaryDuration.textContent = formatDuration(totalDuration);
    }
    if (this.dom.summaryPrice) {
      this.dom.summaryPrice.textContent = formatCurrency(totalPrice - discount);
    }
    this.dom.summarySubtotalRow?.classList.toggle("d-none", discount <= 0);
    this.dom.summaryDiscountRow?.classList.toggle("d-none", discount <= 0);
    if (discount > 0) {
      if (this.dom.summarySubtotal) this.dom.summarySubtotal.textContent = formatCurrency(totalPrice);
      if (this.dom.summaryDiscount) this.dom.summaryDiscount.textContent = `−${formatCurrency(discount)}`;
      if (this.dom.summaryVoucherCode) this.dom.summaryVoucherCode.textContent = `(${selectedVoucher.code})`;
    }

    // Cập nhật thông tin thợ & ngày giờ Desktop
    if (this.dom.summaryStaff) {
      if (this.state.staffId === "any") {
        this.dom.summaryStaff.textContent = "Chuyên viên linh hoạt";
      } else {
        const staff = store.staff.getById(this.state.staffId);
        this.dom.summaryStaff.textContent = staff ? staff.fullName : "--";
      }
    }

    if (this.dom.summaryDateTime) {
      if (this.state.date && this.state.startTime) {
        this.dom.summaryDateTime.textContent = `${this.state.startTime} - ${this.state.endTime || ""} (${formatDate(this.state.date)})`;
      } else if (this.state.date) {
        this.dom.summaryDateTime.textContent = `${formatDate(this.state.date)} (Chưa chọn giờ)`;
      } else {
        this.dom.summaryDateTime.textContent = "Chưa chọn ngày & giờ";
      }
    }

    // 1. Đồng bộ dữ liệu sang thanh Mobile Sticky Summary Bar
    if (this.dom.mobileSummaryPrice && this.dom.summaryPrice) {
      this.dom.mobileSummaryPrice.textContent = this.dom.summaryPrice.textContent;
    }
    if (this.dom.mobileSummaryDuration && this.dom.summaryDuration) {
      this.dom.mobileSummaryDuration.textContent = `(${this.dom.summaryDuration.textContent})`;
    }

    // 2. Tính toán trạng thái các bước (Step Completion)
    const hasServices = services.length > 0;
    const hasDateTime = !!this.state.date && !!this.state.startTime;
    const nameVal = this.dom.inputName ? this.dom.inputName.value.trim() : "";
    const phoneVal = this.dom.inputPhone ? this.dom.inputPhone.value.trim() : "";
    const hasCustomer = nameVal.length >= 2 && phoneVal.length >= 10;

    // Cập nhật chỉ báo tiến trình 4 bước Luxury
    if (this.dom.progSteps && this.dom.progSteps.length === 4) {
      // Step 1: Dịch vụ
      this.dom.progSteps[0]?.classList.toggle("is-done", hasServices);
      this.dom.progSteps[0]?.classList.toggle("is-active", !hasServices);
      this.dom.progLines[0]?.classList.toggle("is-done", hasServices);

      // Step 2: Thời gian (Ngày & Giờ)
      this.dom.progSteps[1]?.classList.toggle("is-done", hasDateTime);
      this.dom.progSteps[1]?.classList.toggle("is-active", hasServices && !hasDateTime);
      this.dom.progLines[1]?.classList.toggle("is-done", hasServices && hasDateTime);

      // Step 3: Chuyên viên (mặc định đã chọn any hoặc chuyên viên cụ thể)
      this.dom.progSteps[2]?.classList.toggle("is-done", hasServices && hasDateTime);
      this.dom.progSteps[2]?.classList.toggle("is-active", hasServices && hasDateTime && !hasCustomer);
      this.dom.progLines[2]?.classList.toggle("is-done", hasServices && hasDateTime && hasCustomer);

      // Step 4: Thông tin
      this.dom.progSteps[3]?.classList.toggle("is-done", hasCustomer);
      this.dom.progSteps[3]?.classList.toggle("is-active", hasServices && hasDateTime && !hasCustomer);
    }

    // Khóa nút xác nhận tới khi khách đi qua đủ các bước (chuyên viên, thông tin, hình thức thanh toán): xem services/booking-gate.js.
    // Còn thiếu bước nào thì nút hiện tên bước đó và bấm vào sẽ cuộn tới đó (handleActionClick), chưa gửi đặt lịch.
    const nextStep = getNextBookingStep({
      hasServices,
      hasDateTime,
      staffChosen: this.state.staffChosen || this.state.staffId !== "any", // chọn sẵn thợ cụ thể (từ trang đội ngũ) cũng là đã chọn
      infoConfirmed: this.state.infoConfirmed,
      needsProfile: !isRemote() || Boolean(getAccount()), // khách chưa đăng nhập: họ tên/SĐT được điền sau khi đăng nhập
      hasProfile: hasCustomer,
      needsPaymentChoice: this.state.needsPaymentChoice,
      paymentChosen: this.state.paymentOption !== null
    });
    this.currentGate = nextStep;
    const gate = nextStep ? GATE_STEPS[nextStep] : null;

    if (!this.isSubmitting) {
      // Nhãn và trạng thái nút Mobile
      if (this.dom.mobileStepStatus && this.dom.mobileBtnText) {
        this.dom.mobileStepStatus.textContent = gate ? gate.status : "✓ Sẵn sàng đặt lịch";
        this.dom.mobileBtnText.textContent = gate ? gate.label : "Xác nhận đặt lịch";
      }
      if (this.dom.mobileSubmitBtn) {
        this.dom.mobileSubmitBtn.disabled = false;
        this.dom.mobileSubmitBtn.dataset.gate = nextStep || "";
      }
      // Nút Submit Desktop: luôn bấm được; còn thiếu bước thì là nút "đi tới bước đó"
      if (this.dom.submitBtn) {
        this.dom.submitBtn.disabled = false;
        this.dom.submitBtn.dataset.gate = nextStep || "";
        this.dom.submitBtn.textContent = gate ? `${gate.label} ↓` : t("booking.confirmBooking") || "Xác nhận đặt lịch ngay";
      }
    }

    this.scheduleDraftSave();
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
        this.updateSummary();
      });
    }

    if (this.dom.inputPhone) {
      this.dom.inputPhone.addEventListener("input", (e) => {
        this.state.phone = e.target.value;
        this.clearFieldError("phone");
        this.updateSummary();
      });
    }

    if (this.dom.inputEmail) {
      this.dom.inputEmail.addEventListener("input", (e) => {
        this.state.email = e.target.value;
        this.clearFieldError("email");
        this.scheduleDraftSave();
      });
    }

    if (this.dom.inputNotes) {
      this.dom.inputNotes.addEventListener("input", (e) => {
        this.state.notes = e.target.value;
        this.scheduleDraftSave();
      });
    }

    // Chọn / bỏ voucher
    this.dom.voucherSelect?.addEventListener("change", (e) => {
      this.state.voucherCode = e.target.value || null;
      this.updateSummary();
    });

    // Nhập mã voucher (Enter hoặc bấm nút) để thêm vào ví
    this.dom.voucherClaimBtn?.addEventListener("click", () => this.claimVoucherFromInput());
    this.dom.voucherCodeInput?.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        this.claimVoucherFromInput();
      }
    });

    // Chọn hình thức thanh toán để giữ chỗ (cọc theo % hoặc trả đủ)
    document.querySelectorAll('input[name="pay-option"]').forEach((radio) => {
      radio.addEventListener("change", (e) => {
        if (!e.target.checked) return;
        this.state.paymentOption = e.target.value === "full" ? "full" : "deposit";
        this.updateSummary();
      });
    });

    // Submit booking button (Desktop)
    if (this.dom.submitBtn) {
      this.dom.submitBtn.addEventListener("click", () => this.handleActionClick());
    }

    // Mobile Action / Submit button: cùng logic với nút Desktop (còn thiếu bước thì cuộn tới bước đó, đủ rồi mới đặt lịch)
    if (this.dom.mobileSubmitBtn) {
      this.dom.mobileSubmitBtn.addEventListener("click", () => this.handleActionClick());
    }

    // Chỉ việc khách tự tích ô xác nhận mới tính là đã kiểm tra thông tin (không phải cuộn qua hay chạm vào ô)
    this.dom.infoConfirm?.addEventListener("change", (e) => {
      this.state.infoConfirmed = e.target.checked;
      this.updateSummary();
    });

    // Tự động ẩn thanh Mobile Sticky Summary khi bàn phím ảo mở (focus vào form input)
    const formInputs = [this.dom.inputName, this.dom.inputPhone, this.dom.inputEmail, this.dom.inputNotes];
    formInputs.forEach((input) => {
      if (!input) return;
      input.addEventListener("focus", () => {
        if (this.dom.mobileSummaryBar) {
          this.dom.mobileSummaryBar.style.transform = "translateY(140%)";
          this.dom.mobileSummaryBar.style.opacity = "0";
          this.dom.mobileSummaryBar.style.pointerEvents = "none";
        }
      });
      input.addEventListener("blur", () => {
        if (this.dom.mobileSummaryBar) {
          this.dom.mobileSummaryBar.style.transform = "translateY(0)";
          this.dom.mobileSummaryBar.style.opacity = "1";
          this.dom.mobileSummaryBar.style.pointerEvents = "auto";
        }
      });
    });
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
   * Nút xác nhận (Desktop và Mobile): còn thiếu bước thì cuộn tới bước đó, đủ rồi mới gửi đặt lịch.
   * Giữ cả chốt chặn ở handleBookingSubmit để không có đường nào gửi khi chưa đủ bước.
   */
  handleActionClick() {
    if (this.isSubmitting) return;
    if (this.currentGate) {
      this.goToGateStep(this.currentGate);
      return;
    }
    this.handleBookingSubmit();
  }

  /** Cuộn tới bước còn thiếu và nhắc ngắn gọn. Chỉ cuộn: bước chưa được tính là xong cho tới khi khách tự làm */
  goToGateStep(step) {
    const meta = GATE_STEPS[step];
    if (!meta) return;
    const el = document.getElementById(meta.target);
    const reduceMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
    el?.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: step === "payment" ? "center" : "start" });
    toast.info(meta.hint);
    if (step === "customer") {
      const empty = !this.dom.inputName?.value.trim() ? this.dom.inputName : !this.dom.inputPhone?.value.trim() ? this.dom.inputPhone : this.dom.infoConfirm;
      if (empty) setTimeout(() => empty.focus({ preventScroll: true }), 450);
    }
    if (step === "payment" && el) {
      el.classList.add("is-attention");
      setTimeout(() => el.classList.remove("is-attention"), 1800);
    }
    this.updateSummary();
  }

  /**
   * Xử lý xác nhận đặt lịch (Submit Booking) — Kênh xử lý duy nhất & Chống Double Submit
   * Rớt mạng: giữ nguyên bản nháp + khóa chống gửi trùng để khách bấm gửi lại mà không tạo lịch trùng.
   */
  async handleBookingSubmit() {
    // Chống bấm đúp (Double click prevention)
    if (this.isSubmitting) return;

    // Chốt chặn cuối: chưa đi qua đủ các bước thì đưa khách tới bước còn thiếu, không gửi
    if (this.currentGate) {
      this.goToGateStep(this.currentGate);
      return;
    }

    // Đặt lịch BẮT BUỘC đăng nhập (chế độ Supabase). Chưa đăng nhập => mở hộp thoại, giữ bản nháp, chưa gửi.
    if (isRemote() && !(await this.ensureCustomerSession())) return;
    if (this.isSubmitting) return;
    this.isSubmitting = true;

    // 1. Thu thập dữ liệu
    const bookingPayload = {
      serviceIds: Array.from(this.state.selectedServiceIds),
      staffId: this.state.staffId,
      date: this.state.date,
      startTime: this.state.startTime,
      customerName: this.dom.inputName ? this.dom.inputName.value : "",
      phone: this.dom.inputPhone ? this.dom.inputPhone.value : "",
      email: this.dom.inputEmail ? this.dom.inputEmail.value : "",
      notes: this.dom.inputNotes ? this.dom.inputNotes.value : "",
      voucherCode: this.state.voucherCode || "",
      paymentOption: this.state.paymentOption
    };

    // Khóa chống gửi trùng gắn với đúng nội dung đang gửi
    if (!this.state.idempotencyKey) {
      this.state.idempotencyKey = generateIdempotencyKey();
      this.keySignature = this.getBookingSignature();
    }
    bookingPayload.idempotencyKey = this.state.idempotencyKey;
    store.saveBookingDraft(this.buildDraftPayload()); // lưu ngay (không chờ debounce) phòng mất mạng/đóng tab

    // 2. Vô hiệu hóa cả hai nút Submit (Desktop & Mobile) trong khi xử lý
    if (this.dom.submitBtn) {
      this.dom.submitBtn.disabled = true;
      this.dom.submitBtn.textContent = "Đang kiểm tra và xác nhận lịch...";
    }
    if (this.dom.mobileSubmitBtn) {
      this.dom.mobileSubmitBtn.disabled = true;
    }
    if (this.dom.mobileBtnText) {
      this.dom.mobileBtnText.textContent = "Đang xử lý...";
    }

    // 3. Gọi Booking Service xử lý
    let result;
    try {
      result = await bookingService.createBooking(bookingPayload);
    } catch (err) {
      console.error("[BookingPage] Lỗi không mong đợi khi đặt lịch:", err);
      result = { success: false, message: "Có lỗi không mong đợi. Vui lòng thử lại." };
    }

    this.isSubmitting = false;

    // Trả nút về đúng trạng thái theo các bước hiện tại (nhãn, khóa) thay vì gán cứng nhãn "Xác nhận"
    this.updateSummary();

    if (!result.success) {
      if (result.isNetwork) {
        // Giữ nguyên bản nháp; khách bấm lại là gửi lại với CÙNG khóa chống gửi trùng
        this.setOfflineBanner(true, "Chưa gửi được yêu cầu đặt lịch do mất mạng. Thông tin của quý khách vẫn được giữ lại — bấm \"Xác nhận đặt lịch\" lại khi có mạng.");
        toast.error(result.message);
        this.updateSummary();
        return;
      }
      if (result.errors) {
        this.displayValidationErrors(result.errors);
        toast.error("Vui lòng kiểm tra lại thông tin khách hàng.");
      } else if (result.code === "AUTH_REQUIRED") {
        // Phiên đăng nhập hết hạn giữa chừng: đọc lại phiên rồi mở đăng nhập, bản nháp đã được giữ
        toast.error(result.message || "Vui lòng đăng nhập để đặt lịch.");
        await refreshAccount();
        this.ensureCustomerSession();
      } else if (result.message) {
        const fieldByCode = { INVALID_PHONE: "phone", INVALID_NAME: "customerName", INVALID_EMAIL: "email", PHONE_IN_USE: "phone" };
        if (fieldByCode[result.code]) {
          this.displayValidationErrors({ [fieldByCode[result.code]]: result.message });
        }
        toast.error(result.message);
        // Voucher bị từ chối (hết hạn, đã dùng, chưa đủ đơn...): bỏ chọn và nạp lại ví để khách chọn lại
        if (String(result.code || "").startsWith("VOUCHER_")) {
          this.state.voucherCode = null;
          this.state.idempotencyKey = null;
          this.keySignature = null;
          this.loadVouchers();
        }
        // Trùng giờ (người khác vừa đặt) hoặc thợ không còn nhận giờ này: bỏ giờ đã chọn và đưa khách về bước chọn giờ
        if (result.code === "SLOT_TAKEN" || result.code === "STAFF_UNAVAILABLE") {
          this.state.startTime = null;
          this.state.endTime = null;
          document.getElementById("step-datetime")?.scrollIntoView({ behavior: "smooth", block: "start" });
        }
        // Cập nhật lại danh sách slot nếu bị trùng giờ vừa xong
        this.refreshTimeSlots();
      }
      this.updateSummary();
      return;
    }

    // Đặt lịch thành công!
    this.state.idempotencyKey = null;
    this.keySignature = null;
    clearTimeout(this.draftTimer);
    store.clearBookingDraft();
    toast.success(t("booking.bookingSuccess"));
    this.showConfirmationModal(result.appointment, result.bookingCode);
    this.resetBookingForm();
    if (result.appointment?.voucherCode) this.loadVouchers(); // phiếu vừa dùng chuyển sang "Đã dùng"
  }

  /* ---------------- Thanh toán đặt cọc (SePay VietQR) ---------------- */

  /** Khối HTML thanh toán: QR + thông tin chuyển khoản + trạng thái/đếm ngược */
  buildPaymentHtml(apt) {
    const settings = store.getSettings();
    const pay = describePayment(apt);
    const isFull = pay.total > 0 && pay.deposit >= pay.total; // khách chọn trả đủ ngay
    const qrUrl = buildQrUrl({
      bankName: settings.bankName,
      bankAccount: settings.bankAccount,
      amount: pay.deposit,
      content: apt.bookingCode
    });
    const row = (label, valueHtml) => `
      <div style="display: flex; justify-content: space-between; gap: var(--space-3); margin-bottom: 6px;">
        <span style="color: var(--lux-text-muted);">${label}</span>
        <strong style="text-align: right; word-break: break-all;">${valueHtml}</strong>
      </div>`;

    return `
      <div id="pay-box" style="background: var(--lux-surface-card); color: var(--lux-text-primary); border: 1px solid var(--lux-border); border-radius: var(--radius-lg); padding: var(--space-4); margin-bottom: var(--space-4);">
        <h4 style="margin: 0 0 var(--space-2); font-size: var(--font-size-base); color: var(--lux-text-primary);">💳 ${isFull ? "Thanh toán để giữ chỗ" : "Đặt cọc để giữ chỗ"}</h4>
        <p id="pay-status" role="status" style="margin: 0 0 var(--space-3); font-size: var(--font-size-sm); color: var(--lux-text-secondary);"></p>
        <div id="pay-body">
          <div style="text-align: center; margin-bottom: var(--space-3);">
            <img id="pay-qr" src="${escapeHtml(qrUrl)}" alt="Mã QR chuyển khoản đặt cọc" width="220" height="220" style="max-width: 100%; border-radius: var(--radius-md); background: #fff;">
            <p id="pay-qr-fallback" class="d-none text-muted" style="font-size: var(--font-size-xs); color: var(--lux-text-muted);">Không tải được mã QR. Quý khách vui lòng chuyển khoản thủ công theo thông tin bên dưới.</p>
          </div>
          <div style="font-size: var(--font-size-sm);">
            ${row("Ngân hàng", escapeHtml(settings.bankName))}
            ${row("Số tài khoản", escapeHtml(settings.bankAccount))}
            ${settings.bankAccountName ? row("Chủ tài khoản", escapeHtml(settings.bankAccountName)) : ""}
            ${row(isFull ? "Số tiền thanh toán" : "Số tiền cọc",`<span style="color: var(--lux-gold);">${formatCurrency(pay.deposit)}</span>`)}
            ${row("Nội dung chuyển khoản", `<span style="font-family: monospace; letter-spacing: 0.06em;">${escapeHtml(apt.bookingCode)}</span> <button type="button" class="btn btn-sm btn-outline" id="btn-copy-pay-code" style="padding: 0 8px; color: var(--lux-text-primary); border-color: var(--lux-border-subtle);">Sao chép</button>`)}
          </div>
          <p class="text-muted" style="font-size: var(--font-size-xs); margin: var(--space-2) 0 0; color: var(--lux-text-muted);">Vui lòng nhập ĐÚNG nội dung chuyển khoản để hệ thống tự xác nhận lịch hẹn.</p>
        </div>
      </div>`;
  }

  /** Cập nhật dòng trạng thái / ẩn QR theo trạng thái thanh toán hiện tại */
  renderPaymentState(root, apt) {
    const statusEl = root.querySelector("#pay-status");
    const bodyEl = root.querySelector("#pay-body");
    if (!statusEl || !bodyEl) return;
    const pay = describePayment(apt);

    const states = {
      awaiting: {
        text: `Đang chờ thanh toán… Giữ chỗ còn <strong id="pay-countdown">${formatCountdown(pay.msLeft)}</strong>.`,
        showBody: true
      },
      underpaid: {
        text: `Đã nhận ${formatCurrency(pay.paid)}, còn thiếu <strong>${formatCurrency(pay.remaining)}</strong>. Vui lòng chuyển nốt đúng nội dung chuyển khoản.`,
        showBody: true
      },
      deposit_paid: { text: "✅ Đã nhận tiền cọc. Lịch hẹn của quý khách đã được xác nhận.", showBody: false },
      paid: { text: "✅ Đã thanh toán đủ. Lịch hẹn của quý khách đã được xác nhận.", showBody: false },
      expired: { text: "⏱️ Đã hết thời gian giữ chỗ nên lịch hẹn đã được hủy. Quý khách vui lòng đặt lại.", showBody: false },
      cancelled: { text: "Lịch hẹn đã được hủy. Nếu đã chuyển khoản, salon sẽ liên hệ hoàn tiền.", showBody: false }
    };
    const view = states[pay.state];
    if (!view) return;
    statusEl.innerHTML = view.text;
    bodyEl.classList.toggle("d-none", !view.showBody);
  }

  /** Bắt đầu theo dõi thanh toán: đếm ngược mỗi giây + hỏi server mỗi 4 giây */
  startPaymentFlow(backdrop, apt) {
    this.stopPayment();
    let latest = apt;

    this.renderPaymentState(backdrop, latest);

    backdrop.querySelector("#pay-qr")?.addEventListener("error", () => {
      backdrop.querySelector("#pay-qr")?.classList.add("d-none");
      backdrop.querySelector("#pay-qr-fallback")?.classList.remove("d-none");
    });

    backdrop.querySelector("#btn-copy-pay-code")?.addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText(apt.bookingCode);
        toast.success("Đã sao chép nội dung chuyển khoản.");
      } catch (err) {
        toast.info(`Nội dung chuyển khoản: ${apt.bookingCode}`);
      }
    });

    this.countdownTimer = setInterval(() => {
      if (!document.body.contains(backdrop)) {
        this.stopPayment();
        return;
      }
      const pay = describePayment(latest);
      if (pay.state === "awaiting") {
        const el = backdrop.querySelector("#pay-countdown");
        if (el) el.textContent = formatCountdown(pay.msLeft);
      } else {
        // hết giờ ở phía client: hiển thị trạng thái hết hạn ngay (server vẫn là nguồn quyết định)
        this.renderPaymentState(backdrop, latest);
        if (pay.state === "expired") this.stopPayment();
      }
    }, 1000);

    this.stopPaymentWatch = watchPayment({
      code: apt.bookingCode,
      phone: apt.phone,
      onUpdate: (fresh) => {
        if (!document.body.contains(backdrop)) {
          this.stopPayment();
          return;
        }
        latest = fresh;
        this.renderPaymentState(backdrop, latest);
        const { state } = describePayment(latest);
        if (state === "deposit_paid" || state === "paid") {
          toast.success("Đã nhận thanh toán. Lịch hẹn đã được xác nhận!");
          syncNow();
        }
      }
    });
  }

  stopPayment() {
    if (this.countdownTimer) clearInterval(this.countdownTimer);
    this.countdownTimer = null;
    if (this.stopPaymentWatch) this.stopPaymentWatch();
    this.stopPaymentWatch = null;
  }

  /** Mở lại màn hình thanh toán cho một lịch hẹn đang chờ cọc (từ kết quả tra cứu) */
  openPaymentModal(apt) {
    const backdrop = modal.open({
      title: "Thanh toán đặt cọc",
      content: this.buildPaymentHtml(apt),
      actions: [{ label: "Đóng", className: "btn btn-outline" }],
      onClose: () => this.stopPayment()
    });
    this.startPaymentFlow(backdrop, apt);
  }

  /**
   * Hiển thị Modal Popup chi tiết đơn đặt lịch thành công kèm mã Booking Code (và QR đặt cọc nếu cần)
   */
  showConfirmationModal(appointment, bookingCode) {
    const staff = store.staff.getById(appointment.staffId);
    const services = Array.isArray(appointment.servicesSnapshot) && appointment.servicesSnapshot.length > 0
      ? appointment.servicesSnapshot
      : pricingService.calculateTotals(appointment.serviceIds).services;

    const landingHomeUrl = this.getLandingUrl();
    const pay = describePayment(appointment);
    const needsPayment = pay.state === "awaiting" && isPaymentEnabled(store.getSettings());

    const content = `
      <div style="background: var(--lux-surface-card); color: var(--lux-text-primary); border-radius: var(--radius-lg); padding: var(--space-4);">
      <div style="text-align: center; margin-bottom: var(--space-4);">
        <div style="font-size: 3rem; margin-bottom: var(--space-2);">🎉</div>
        <h4 style="font-size: var(--font-size-xl); color: var(--lux-text-primary); margin-bottom: var(--space-1); font-family: 'Noto Serif', serif;">${t("booking.bookingSuccess")}</h4>
        <p class="text-muted" style="font-size: var(--font-size-sm); color: var(--lux-text-muted);">${t("booking.keepCodeNote")}</p>
      </div>

      <div style="background: rgba(197, 168, 128, 0.1); border: 2px dashed var(--lux-gold); border-radius: var(--radius-lg); padding: var(--space-4); text-align: center; margin-bottom: var(--space-4);">
        <span style="font-size: var(--font-size-xs); text-transform: uppercase; letter-spacing: 0.05em; color: var(--lux-text-muted);">${t("booking.bookingCode")}</span>
        <div style="font-size: var(--font-size-3xl); font-weight: bold; color: var(--lux-gold); letter-spacing: 0.08em; margin-top: 4px; font-family: monospace;">
          ${escapeHtml(bookingCode)}
        </div>
      </div>

      ${needsPayment ? this.buildPaymentHtml(appointment) : ""}

      <div style="border-top: 1px solid var(--lux-border); padding-top: var(--space-3); font-size: var(--font-size-sm); color: var(--lux-text-secondary);">
        <div style="display: flex; justify-content: space-between; margin-bottom: 6px;">
          <span style="color: var(--lux-text-muted);">Khách hàng:</span>
          <strong>${escapeHtml(appointment.customerName)} (${escapeHtml(appointment.phone)})</strong>
        </div>
        <div style="display: flex; justify-content: space-between; margin-bottom: 6px;">
          <span style="color: var(--lux-text-muted);">Chuyên viên:</span>
          <strong>${escapeHtml(staff ? (staff.fullName || staff.name) : (appointment.staffName || "Chuyên viên salon"))}</strong>
        </div>
        <div style="display: flex; justify-content: space-between; margin-bottom: 6px;">
          <span style="color: var(--lux-text-muted);">Thời gian:</span>
          <strong>${escapeHtml(appointment.startTime)} - ${escapeHtml(appointment.endTime)} (${escapeHtml(formatDate(appointment.appointmentDate))})</strong>
        </div>
        <div style="display: flex; justify-content: space-between; margin-bottom: 6px;">
          <span style="color: var(--lux-text-muted);">Dịch vụ (${services.length}):</span>
          <span style="text-align: right; max-width: 60%;">${escapeHtml(services.map((s) => s.name).join(", "))}</span>
        </div>
        ${Number(appointment.discountAmount) > 0 ? `
        <div style="display: flex; justify-content: space-between; margin-top: 8px; padding-top: 8px; border-top: 1px dashed var(--lux-border);">
          <span style="color: var(--lux-text-muted);">Tạm tính:</span>
          <span>${formatCurrency(appointment.subtotal)}</span>
        </div>
        <div style="display: flex; justify-content: space-between; margin-bottom: 6px;">
          <span style="color: var(--lux-text-muted);">Voucher ${escapeHtml(appointment.voucherCode || "")}:</span>
          <strong style="color: #16a34a;">−${formatCurrency(appointment.discountAmount)}</strong>
        </div>` : ""}
        <div style="display: flex; justify-content: space-between; margin-top: 8px; padding-top: 8px; border-top: 1px dashed var(--lux-border); font-size: var(--font-size-base);">
          <span>Tổng thanh toán:</span>
          <strong style="color: var(--lux-gold); font-size: 1.15rem;">${formatCurrency(appointment.totalPrice)}</strong>
        </div>
      </div>
      ${needsPayment ? "" : `<p class="text-muted" style="font-size: var(--font-size-xs); margin-top: var(--space-3);">Salon sẽ xác nhận lịch hẹn của quý khách trong thời gian sớm nhất. Thanh toán trực tiếp tại quầy sau khi sử dụng dịch vụ.</p>`}
      </div>
    `;

    const backdrop = modal.open({
      title: "Xác nhận Lịch hẹn",
      content,
      actions: [
        ...(isSameSiteUrl(landingHomeUrl)
          ? []
          : [{
              label: "Về trang chủ",
              className: "btn btn-outline",
              onClick: () => { window.location.href = landingHomeUrl; }
            }]),
        {
          label: "Đặt thêm lịch mới",
          className: "btn btn-luxury-gold",
          onClick: () => {}
        }
      ],
      onClose: () => this.stopPayment()
    });

    if (needsPayment) this.startPaymentFlow(backdrop, appointment);
  }

  initBookingLookup() {
    if (this.isLookupInitialized) return;
    this.isLookupInitialized = true;

    const modalLookup = document.getElementById("modal-booking-lookup");
    const modalCancel = document.getElementById("modal-client-cancel-confirm");
    const btnOpen = document.getElementById("btn-open-lookup");
    const btnCloseLookup = document.getElementById("btn-close-lookup");
    const btnDismissLookup = document.getElementById("btn-dismiss-lookup");
    const btnSubmitLookup = document.getElementById("btn-submit-lookup");
    const inputCode = document.getElementById("lookup-booking-code");
    const inputPhone = document.getElementById("lookup-customer-phone");
    const errLookup = document.getElementById("err-lookup");
    const resultContainer = document.getElementById("lookup-result-container");

    const btnCloseCancel = document.getElementById("btn-close-cancel-confirm");
    const btnBackCancel = document.getElementById("btn-back-cancel-confirm");
    const btnDoCancelConfirm = document.getElementById("btn-do-cancel-confirm");
    const cancelConfirmCode = document.getElementById("cancel-confirm-code");
    const inputCancelReason = document.getElementById("client-cancel-reason");
    const errCancelReason = document.getElementById("err-cancel-reason");

    if (!modalLookup) return;

    const closeLookupModal = () => {
      this.lookupModalA11y?.close();
      modalLookup.classList.add("d-none");
      scrollLockManager.release("client-booking-lookup");
    };

    const closeCancelModal = () => {
      this.cancelModalA11y?.close();
      modalCancel?.classList.add("d-none");
      scrollLockManager.release("client-cancel-confirm");
      this.targetCancelAptId = null;
      this.targetCancelCode = null;
    };

    this.lookupModalA11y = createModalA11y(modalLookup, closeLookupModal);
    if (modalCancel) {
      this.cancelModalA11y = createModalA11y(modalCancel, closeCancelModal);
    }

    // Chế độ Supabase: modal này là "Lịch của tôi" (theo tài khoản). Chế độ local giữ tra cứu mã + SĐT như cũ.
    const remoteMode = isRemote();
    if (remoteMode) {
      document.getElementById("form-booking-lookup")?.classList.add("d-none");
      const titleEl = document.getElementById("modal-lookup-title");
      if (titleEl) {
        titleEl.setAttribute("data-i18n", "booking.myBookingsTitle");
        titleEl.textContent = t("booking.myBookingsTitle") || "Lịch Hẹn Của Tôi";
      }
    }

    const openLookupModal = (opener) => {
      if (errLookup) errLookup.textContent = "";
      if (resultContainer) {
        resultContainer.innerHTML = "";
        resultContainer.classList.add("d-none");
      }
      modalLookup.classList.remove("d-none");
      scrollLockManager.acquire("client-booking-lookup");
      this.lookupModalA11y?.open(opener);
      if (remoteMode) loadMyBookings();
      else inputCode?.focus();
    };

    /** Chưa đăng nhập: hiện lời mời đăng nhập để xem lịch của mình */
    const renderLoginPrompt = () => {
      if (!resultContainer) return;
      resultContainer.innerHTML = `
        <div style="text-align: center; padding: var(--space-4);">
          <p style="font-size: var(--font-size-sm); margin-bottom: var(--space-3);">Vui lòng đăng nhập để xem và quản lý các lịch hẹn của quý khách.</p>
          <button type="button" class="btn btn-luxury-gold" id="btn-lookup-login">Đăng nhập / Tạo tài khoản</button>
        </div>`;
      resultContainer.classList.remove("d-none");
      resultContainer.querySelector("#btn-lookup-login")?.addEventListener("click", async () => {
        closeLookupModal();
        const profile = await this.accountUI?.openAuthModal({ notice: "Đăng nhập để xem và quản lý lịch hẹn của quý khách." });
        if (profile) openLookupModal(btnOpen);
      });
    };

    /** Tải và hiển thị các lịch hẹn của tài khoản đang đăng nhập (chế độ Supabase) */
    const loadMyBookings = async () => {
      if (!resultContainer) return;
      if (!getAccount()) {
        renderLoginPrompt();
        return;
      }
      resultContainer.innerHTML = `<p class="text-muted" style="padding: var(--space-3); font-size: var(--font-size-sm);">Đang tải lịch hẹn của quý khách...</p>`;
      resultContainer.classList.remove("d-none");
      const res = await bookingService.listMyBookings();
      if (!res.success) {
        resultContainer.innerHTML = `<p style="padding: var(--space-3); font-size: var(--font-size-sm); color: var(--color-error);">${escapeHtml(res.message || "Không thể tải lịch hẹn lúc này. Vui lòng thử lại.")}</p>`;
        return;
      }
      if (res.appointments.length === 0) {
        resultContainer.innerHTML = `<p class="text-muted" style="padding: var(--space-3); font-size: var(--font-size-sm);">Quý khách chưa có lịch hẹn nào. Hãy chọn dịch vụ và đặt lịch ngay!</p>`;
        return;
      }
      renderAppointmentCards(res.appointments);
    };

    /** Tải lại kết quả đang hiển thị (sau khi hủy lịch) theo chế độ hiện tại */
    const refreshResults = () => (remoteMode ? loadMyBookings() : executeLookup());

    const openCancelModal = (apt, opener) => {
      this.targetCancelAptId = apt.id;
      this.targetCancelCode = apt.bookingCode;
      if (cancelConfirmCode) cancelConfirmCode.textContent = apt.bookingCode;
      if (inputCancelReason) inputCancelReason.value = "";
      if (errCancelReason) errCancelReason.textContent = "";

      modalCancel?.classList.remove("d-none");
      scrollLockManager.acquire("client-cancel-confirm");
      this.cancelModalA11y?.open(opener);
      inputCancelReason?.focus();
    };

    btnOpen?.addEventListener("click", (e) => openLookupModal(e.currentTarget));
    btnCloseLookup?.addEventListener("click", closeLookupModal);
    btnDismissLookup?.addEventListener("click", closeLookupModal);
    modalLookup.addEventListener("click", (e) => {
      if (e.target === modalLookup) closeLookupModal();
    });

    btnCloseCancel?.addEventListener("click", closeCancelModal);
    btnBackCancel?.addEventListener("click", closeCancelModal);
    modalCancel?.addEventListener("click", (e) => {
      if (e.target === modalCancel) closeCancelModal();
    });

    const executeLookup = async () => {
      if (errLookup) errLookup.textContent = "";
      const code = (inputCode?.value || "").trim().toUpperCase();
      const phone = (inputPhone?.value || "").trim();

      if (!code || !normalizePhone(phone)) {
        if (errLookup) {
          errLookup.textContent = "Vui lòng nhập đầy đủ cả Mã đặt lịch và Số điện thoại.";
        }
        return;
      }

      // QUY TẮC BẢO MẬT: BẮT BUỘC khớp chính xác cả bookingCode và customerPhone (server kiểm tra, có giới hạn số lần thử)
      if (btnSubmitLookup) btnSubmitLookup.disabled = true;
      const res = await bookingService.lookupBooking(code, phone);
      if (btnSubmitLookup) btnSubmitLookup.disabled = false;

      if (!res.success) {
        if (errLookup) errLookup.textContent = res.message || "Không thể tra cứu lúc này. Vui lòng thử lại.";
        return;
      }

      if (!res.appointment) {
        if (errLookup) {
          errLookup.textContent = t("booking.lookupNotFound") || "Không tìm thấy lịch hẹn phù hợp. Vui lòng kiểm tra lại chính xác Mã đặt lịch và Số điện thoại.";
        }
        if (resultContainer) {
          resultContainer.innerHTML = "";
          resultContainer.classList.add("d-none");
        }
        return;
      }

      renderMatchingAppointment(res.appointment);
    };

    /** HTML của một thẻ lịch hẹn (nút Thanh toán / Hủy gắn bằng data-action, xử lý ở renderAppointmentCards) */
    const appointmentCardHtml = (apt) => {
      const staff = apt.staffId ? store.staff.getById(apt.staffId) : null;
      const staffName = staff ? (staff.fullName || staff.name) : (apt.staffName || "Chuyên viên linh hoạt");
      const services = Array.isArray(apt.servicesSnapshot) && apt.servicesSnapshot.length > 0
        ? apt.servicesSnapshot
        : (Array.isArray(apt.services) && apt.services.length > 0
            ? apt.services
            : (Array.isArray(apt.serviceIds)
                ? apt.serviceIds.map((id) => store.services.getById(id)).filter(Boolean)
                : []));

      const statusLabels = {
        pending: "Chờ xác nhận",
        confirmed: "Đã xác nhận",
        checked_in: "Khách đã đến tiệm",
        completed: "Hoàn thành",
        cancelled: "Đã hủy"
      };

      const statusBadgeClasses = {
        pending: "badge-pending",
        confirmed: "badge-confirmed",
        checked_in: "badge-in-progress",
        completed: "badge-completed",
        cancelled: "badge-cancelled"
      };

      const minutesLeft = bookingService.minutesUntilStart(apt);
      const isPast = () => minutesLeft <= 0;

      // Khách không tự hủy hoặc dời lịch (server cũng đã thu hồi quyền): muốn đổi thì liên hệ admin
      const isOpenBooking = apt.status === "pending" || apt.status === "confirmed";
      const canContact = isRemote() && isOpenBooking && !isPast();

      // Thanh toán đặt cọc
      const pay = describePayment(apt);
      const payLabels = {
        awaiting: "Chờ đặt cọc",
        underpaid: `Chưa đủ cọc (đã nhận ${formatCurrency(pay.paid)})`,
        deposit_paid: "Đã đặt cọc",
        paid: "Đã thanh toán đủ",
        expired: "Hết hạn giữ chỗ",
        cancelled: "Đã hủy"
      };
      let payHtml = "";
      if (pay.deposit > 0) {
        const canPayNow = (pay.state === "awaiting" || pay.state === "underpaid") && isPaymentEnabled(store.getSettings());
        payHtml = `
          <div class="d-flex justify-between align-center" style="margin-top: var(--space-2); padding-top: var(--space-2); border-top: 1px solid var(--color-gray-100);">
            <span>💳 Đặt cọc ${formatCurrency(pay.deposit)}:</span>
            <strong>${escapeHtml(payLabels[pay.state] || "")}</strong>
          </div>
          ${canPayNow ? `<div style="margin-top: var(--space-2); text-align: right;"><button type="button" class="btn btn-sm btn-luxury-gold" data-action="pay" data-apt-id="${escapeHtml(apt.id)}">Thanh toán đặt cọc</button></div>` : ""}
        `;
      }

      let actionHtml = "";
      if (canContact) {
        actionHtml = `
          <div style="margin-top: var(--space-4); border-top: 1px dashed var(--color-gray-300); padding-top: var(--space-3);">
            <p style="margin: 0 0 var(--space-2); font-size: var(--font-size-xs); color: var(--color-gray-600);">Muốn hủy hoặc dời lịch? Gửi yêu cầu cho admin để được hỗ trợ (hoàn cọc do salon quyết định).</p>
            <div style="display: flex; justify-content: flex-end;">
              <button type="button" class="btn btn-sm btn-luxury-gold" data-action="contact" data-apt-id="${escapeHtml(apt.id)}">
                ✉ Liên hệ admin
              </button>
            </div>
          </div>
        `;
      } else if (apt.status === "cancelled") {
        actionHtml = `
          <div style="margin-top: var(--space-3); padding: var(--space-2) var(--space-3); background: #FEF2F2; border-radius: var(--radius-sm); font-size: var(--font-size-xs); color: #991B1B;">
            ℹ️ Lịch hẹn này đã bị hủy${apt.cancellationReason ? `: "${escapeHtml(apt.cancellationReason)}"` : "."}
          </div>
        `;
      } else if (isOpenBooking) {
        const tooLateText = isPast()
          ? (t("booking.cancelPastError") || "Không thể hủy lịch hẹn đã diễn ra trong quá khứ.")
          : "Muốn hủy hoặc dời lịch, vui lòng liên hệ hotline của salon để được hỗ trợ.";
        actionHtml = `
          <div style="margin-top: var(--space-3); padding: var(--space-2) var(--space-3); background: var(--color-gray-100); border-radius: var(--radius-sm); font-size: var(--font-size-xs); color: var(--color-gray-600);">
            ℹ️ ${escapeHtml(tooLateText)}
          </div>
        `;
      }

      return `
        <div style="background: #FFFFFF; color: var(--color-charcoal); border: 1px solid var(--color-gold); border-radius: var(--radius-lg); padding: var(--space-4); box-shadow: var(--shadow-sm);">
          <div class="d-flex justify-between align-center" style="margin-bottom: var(--space-3); border-bottom: 1px solid var(--color-gray-200); padding-bottom: var(--space-2);">
            <div>
              <span style="font-size: var(--font-size-xs); color: var(--color-gray-500);">Mã Lịch Hẹn</span>
              <div style="font-weight: bold; color: var(--color-gold-dark, #8A6D3B); font-size: var(--font-size-base);">${escapeHtml(apt.bookingCode)}</div>
            </div>
            <div>
              <span class="badge ${statusBadgeClasses[apt.status] || 'badge-pending'}">
                ${escapeHtml(statusLabels[apt.status] || apt.status)}
              </span>
            </div>
          </div>

          <div style="font-size: var(--font-size-sm); line-height: 1.8; color: var(--color-charcoal);">
            <div>📅 <strong>Thời gian:</strong> ${formatDate(apt.appointmentDate)} (${escapeHtml(apt.startTime)} - ${escapeHtml(apt.endTime)})</div>
            <div>👤 <strong>Kỹ thuật viên:</strong> ${escapeHtml(staffName)}</div>
            <div>👤 <strong>Khách hàng:</strong> ${escapeHtml(apt.customerName)} (${escapeHtml(apt.phone || apt.customerPhone || "")})</div>
            <div style="margin-top: var(--space-2); padding-top: var(--space-2); border-top: 1px solid var(--color-gray-100);">
              <strong>Dịch vụ đã đặt (${services.length}):</strong>
              <ul style="margin: 4px 0 0 var(--space-4); padding: 0; font-size: var(--font-size-xs);">
                ${services.map((s) => `<li>${escapeHtml(s.name)} &bull; ${formatCurrency(s.price)}</li>`).join("")}
              </ul>
            </div>
            ${Number(apt.discountAmount) > 0 ? `<div class="d-flex justify-between align-center" style="margin-top: var(--space-2); font-size: var(--font-size-xs);">
              <span>🎟 Voucher ${escapeHtml(apt.voucherCode || "")}:</span>
              <strong style="color: var(--color-success);">−${formatCurrency(apt.discountAmount)}</strong>
            </div>` : ""}
            <div class="d-flex justify-between align-center" style="margin-top: var(--space-3); padding-top: var(--space-2); border-top: 1px dashed var(--color-gray-300);">
              <span>Tổng thanh toán:</span>
              <strong style="color: var(--color-success); font-size: var(--font-size-base);">${formatCurrency(apt.totalPrice)}</strong>
            </div>
          </div>

          ${payHtml}
          ${actionHtml}
        </div>
      `;

    };

    /** Vẽ một hoặc nhiều thẻ lịch hẹn và gắn nút Thanh toán / Hủy cho từng thẻ */
    const renderAppointmentCards = (appointments) => {
      if (!resultContainer) return;
      resultContainer.innerHTML = appointments
        .map((apt) => `<div style="margin-bottom: var(--space-3);">${appointmentCardHtml(apt)}</div>`)
        .join("");
      resultContainer.classList.remove("d-none");

      const byId = new Map(appointments.map((apt) => [String(apt.id), apt]));
      resultContainer.querySelectorAll('[data-action="pay"]').forEach((btn) => {
        btn.addEventListener("click", () => {
          const apt = byId.get(btn.dataset.aptId);
          if (apt) this.openPaymentModal(apt);
        });
      });
      resultContainer.querySelectorAll('[data-action="contact"]').forEach((btn) => {
        btn.addEventListener("click", () => {
          const apt = byId.get(btn.dataset.aptId);
          if (apt) openSupportModal({ appointmentCode: apt.bookingCode, subject: `Yêu cầu hủy/dời lịch ${apt.bookingCode}` });
        });
      });
    };

    const renderMatchingAppointment = (apt) => renderAppointmentCards([apt]);

    btnSubmitLookup?.addEventListener("click", executeLookup);
    inputCode?.addEventListener("keydown", (e) => {
      if (e.key === "Enter") executeLookup();
    });
    inputPhone?.addEventListener("keydown", (e) => {
      if (e.key === "Enter") executeLookup();
    });

    btnDoCancelConfirm?.addEventListener("click", async () => {
      if (!this.targetCancelAptId) return;
      if (errCancelReason) errCancelReason.textContent = "";

      const reason = (inputCancelReason?.value || "").trim();
      if (!reason) {
        if (errCancelReason) errCancelReason.textContent = "Vui lòng nhập lý do hủy lịch.";
        return;
      }

      const phone = (inputPhone?.value || "").trim();

      // Ủy quyền kiểm tra và thực thi nghiệp vụ hủy lịch cho tầng Service: customerCancelAppointment
      btnDoCancelConfirm.disabled = true;
      const cancelResult = await bookingService.customerCancelAppointment({
        appointmentId: this.targetCancelAptId,
        bookingCode: this.targetCancelCode,
        phone,
        reason
      });
      btnDoCancelConfirm.disabled = false;

      if (cancelResult.success) {
        toast.success(t("booking.cancelSuccess") || cancelResult.message || "Lịch hẹn đã được hủy thành công! Khung giờ đã được giải phóng.");
        closeCancelModal();
        this.refreshTimeSlots();
        refreshResults();
      } else {
        toast.error(cancelResult.message || "Không thể hủy lịch hẹn.");
        if (!cancelResult.isNetwork && /trạng thái|tối thiểu|quá khứ/.test(cancelResult.message || "")) {
          closeCancelModal();
          refreshResults();
        }
      }
    });

    window.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        if (modalCancel && !modalCancel.classList.contains("d-none")) {
          closeCancelModal();
        } else if (modalLookup && !modalLookup.classList.contains("d-none")) {
          closeLookupModal();
        }
      }
    });
  }

  resetBookingForm() {
    this.state.selectedServiceIds.clear();
    this.state.staffId = "any";
    this.state.startTime = null;
    this.state.endTime = null;
    // Xóa cả state (không chỉ ô nhập) để bản nháp không giữ lại tên/SĐT của lần đặt đã hoàn tất
    this.state.customerName = "";
    this.state.phone = "";
    this.state.email = "";
    this.state.notes = "";
    this.state.voucherCode = null;
    this.state.paymentOption = null; // mỗi lần đặt khách tự chọn lại cọc hoặc trả đủ
    this.state.staffChosen = false;
    this.state.infoConfirmed = false;
    if (this.dom.infoConfirm) this.dom.infoConfirm.checked = false;
    this.state.idempotencyKey = null;
    this.keySignature = null;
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

// Khởi chạy Controller. init() được bảo vệ: chỉ gắn sự kiện một lần, các lần gọi sau chỉ vẽ lại giao diện.
const bookingPageController = new BookingPageController();

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", () => bookingPageController.init());
} else {
  bookingPageController.init();
}

// main.js báo dữ liệu đã sẵn sàng (đã nạp seed hoặc đã đồng bộ Supabase lần đầu)
window.addEventListener("salonAppReady", () => bookingPageController.markDataReady());
