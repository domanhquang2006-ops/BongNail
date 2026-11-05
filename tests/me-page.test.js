/**
 * Trang của tôi (pages/me.page.js): đăng nhập, bốn mục (lịch hẹn, voucher, đang theo dõi, thông tin), bỏ theo dõi.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";

let account = null;
let remote = true;
const fetchMyAppointments = vi.fn();
const loadWallet = vi.fn();
const myFollows = vi.fn();
const unfollow = vi.fn();

vi.mock("../src/core/config.js", async (importOriginal) => ({ ...(await importOriginal()), isRemote: () => remote }));
vi.mock("../src/core/store.js", () => ({
  store: {
    staff: { getAll: () => [{ id: "stf_001", fullName: "Nguyễn Thị Ánh", position: "Nail", status: "active", avatarUrl: "" }] },
    services: { getAll: () => [{ id: "srv_1", name: "Gội đầu" }] },
    categories: { getAll: () => [{ id: "c1" }] }
  }
}));
vi.mock("../src/services/account.service.js", () => ({
  getAccount: () => account,
  getAccountStatus: () => "ready",
  refreshAccount: vi.fn(),
  onAccountChange: vi.fn(),
  startAccount: vi.fn().mockResolvedValue(null)
}));
vi.mock("../src/repositories/remote.repository.js", async (importOriginal) => ({
  ...(await importOriginal()),
  fetchMyAppointments: (...a) => fetchMyAppointments(...a)
}));
vi.mock("../src/services/voucher.service.js", async (importOriginal) => ({
  ...(await importOriginal()),
  voucherService: { loadWallet: (...a) => loadWallet(...a) }
}));
vi.mock("../src/services/social.service.js", async (importOriginal) => ({
  ...(await importOriginal()),
  socialService: { myFollows: (...a) => myFollows(...a), unfollow: (...a) => unfollow(...a) }
}));

const { MePage } = await import("../src/pages/me.page.js");

const tick = () => new Promise((r) => setTimeout(r, 0));
const flush = async () => {
  for (let i = 0; i < 6; i++) await tick();
};
const customer = (over = {}) => ({ role: "customer", userId: "u1", fullName: "Nguyễn Mai", phone: "0911222333", email: "mai@example.com", customerId: "cus_1", ...over });
const apt = (over = {}) => ({
  id: "a1", bookingCode: "BB7K3QX2", status: "pending", appointmentDate: "2026-11-10", startTime: "09:00", endTime: "10:00",
  totalPrice: 250000, depositAmount: 75000, paidAmount: 0, paymentStatus: "unpaid", paymentExpiresAt: new Date(Date.now() + 600000).toISOString(),
  staffId: "stf_001", serviceIds: ["srv_1"], ...over
});

function mount(hash = "") {
  document.body.innerHTML = '<main id="me-root"></main>';
  const page = new MePage(document.getElementById("me-root"), hash);
  page.accountUI = { openAuthModal: vi.fn(), openAccountModal: vi.fn() };
  return page;
}

beforeEach(() => {
  account = null;
  remote = true;
  [fetchMyAppointments, loadWallet, myFollows, unfollow].forEach((fn) => fn.mockReset());
  fetchMyAppointments.mockResolvedValue([]);
  loadWallet.mockResolvedValue({ success: true, vouchers: [] });
  myFollows.mockResolvedValue([]);
});

describe("chưa đăng nhập", () => {
  it("hiện lời mời đăng nhập; bấm nút mở hộp thoại, đăng nhập xong thì nạp lại", async () => {
    const page = mount();
    page.render();
    expect(document.body.textContent).toContain("Đăng nhập để xem lịch hẹn");
    page.accountUI.openAuthModal.mockImplementation(async () => {
      account = customer();
      return account;
    });
    page.start();
    document.querySelector("[data-login]").click();
    await flush();
    expect(page.accountUI.openAuthModal).toHaveBeenCalled();
    expect(document.querySelector(".me-name").textContent).toBe("Nguyễn Mai");
  });

  it("chế độ demo: không có nút đăng nhập, chỉ có liên kết đặt lịch", () => {
    remote = false;
    const page = mount();
    page.render();
    expect(document.querySelector("[data-login]")).toBeNull();
    expect(document.querySelector('a[href="/booking.html"]')).toBeTruthy();
  });
});

describe("đã đăng nhập", () => {
  it("lịch của tôi: mã, ngày giờ, dịch vụ, thợ, trạng thái và tiền cọc còn thiếu", async () => {
    account = customer();
    fetchMyAppointments.mockResolvedValue([apt(), apt({ id: "a2", bookingCode: "BB9PAIDA", status: "confirmed", paymentStatus: "partially_paid", paidAmount: 75000 })]);
    const page = mount();
    page.render();
    await page.ensureTabData();
    page.render();
    expect(fetchMyAppointments).toHaveBeenCalledWith("cus_1");
    const items = document.querySelectorAll(".me-item");
    expect(items).toHaveLength(2);
    expect(items[0].textContent).toContain("BB7K3QX2");
    expect(items[0].textContent).toContain("Chờ xác nhận");
    expect(items[0].textContent).toContain("Gội đầu");
    expect(items[0].textContent).toContain("Nguyễn Thị Ánh");
    expect(items[0].textContent).toContain("Chờ cọc");
    expect(items[1].textContent).toContain("Đã cọc");
    expect(items[0].querySelector('a[href="/booking.html?open=bookings"]')).toBeTruthy();
  });

  it("chưa có hồ sơ khách (customerId rỗng) hoặc chưa có lịch: thông báo trống và nút đặt lịch", async () => {
    account = customer({ customerId: null });
    const page = mount();
    page.render();
    await page.ensureTabData();
    page.render();
    expect(fetchMyAppointments).not.toHaveBeenCalled();
    expect(document.querySelector(".sh-empty").textContent).toContain("chưa có lịch hẹn");
    expect(document.querySelector('.sh-empty a[href="/booking.html"]')).toBeTruthy();
  });

  it("lỗi tải: hiện thông báo và nút Thử lại nạp lại", async () => {
    account = customer();
    fetchMyAppointments.mockRejectedValueOnce(new Error("x"));
    const page = mount();
    page.start();
    await page.ensureTabData();
    await flush();
    expect(document.querySelector("[data-retry]")).toBeTruthy();
    fetchMyAppointments.mockResolvedValue([apt()]);
    document.querySelector("[data-retry]").click();
    await flush();
    expect(document.querySelectorAll(".me-item")).toHaveLength(1);
  });

  it("chuyển mục: voucher dùng được hiện thẻ có mã; đang theo dõi có liên kết hồ sơ và bỏ theo dõi", async () => {
    account = customer();
    loadWallet.mockResolvedValue({ success: true, vouchers: [{ code: "WELCOME10", name: "Chào mừng", state: "usable", discountType: "percent", discountValue: 10, maxDiscount: 50000, minOrder: 0 }] });
    myFollows.mockResolvedValue(["stf_001"]);
    unfollow.mockResolvedValue({ success: true });
    const page = mount();
    page.start();
    page.render();

    document.querySelector('[data-tab="vouchers"]').click();
    await flush();
    expect(document.querySelector(".me-voucher-code").textContent).toBe("WELCOME10");
    expect(document.querySelector('[data-tab="vouchers"]').getAttribute("aria-selected")).toBe("true");

    document.querySelector('[data-tab="following"]').click();
    await flush();
    expect(document.querySelector('.me-follow-link').getAttribute("href")).toBe("/team?s=stf_001");
    document.querySelector("[data-unfollow]").click();
    await flush();
    expect(unfollow).toHaveBeenCalledWith("stf_001");
    expect(document.querySelector(".sh-empty").textContent).toContain("chưa theo dõi");
  });

  it("mục Thông tin: hiện họ tên, SĐT, email và mở hộp thoại chỉnh sửa; admin thấy nút vào quản trị", async () => {
    account = customer({ role: "admin" });
    const page = mount("#info");
    page.start();
    page.render();
    expect(document.body.textContent).toContain("0911222333");
    expect(document.querySelector('a[href="/admin"]')).toBeTruthy();
    document.querySelector("[data-edit]").click();
    expect(page.accountUI.openAccountModal).toHaveBeenCalled();
  });

  it("hash #vouchers mở thẳng mục Voucher", () => {
    account = customer();
    const page = mount("#vouchers");
    expect(page.tab).toBe("vouchers");
    expect(mount("#bậy").tab).toBe("bookings");
  });
});
