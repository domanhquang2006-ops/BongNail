/**
 * Luồng đặt/xem/hủy lịch ở chế độ Supabase (bookingService): bắt buộc đăng nhập, không còn tra cứu bằng mã + SĐT.
 * remoteApi và trạng thái tài khoản được giả lập, không gọi mạng.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";

const remoteApi = {
  createBooking: vi.fn(),
  getMyBooking: vi.fn(),
  cancelMyBooking: vi.fn()
};
const fetchMyAppointments = vi.fn();
let account = { role: "customer", customerId: "cus_1" };

vi.mock("../src/core/config.js", async (importOriginal) => ({
  ...(await importOriginal()),
  isRemote: () => true
}));
vi.mock("../src/core/sync.service.js", () => ({ syncNow: vi.fn().mockResolvedValue(true) }));
vi.mock("../src/services/account.service.js", () => ({ getAccount: () => account }));
vi.mock("../src/repositories/remote.repository.js", async (importOriginal) => ({
  ...(await importOriginal()),
  remoteApi,
  fetchMyAppointments
}));

const { bookingService } = await import("../src/services/booking.service.js");

const validBooking = {
  serviceIds: ["srv_001"],
  staffId: "any",
  date: "2099-01-05",
  startTime: "10:00",
  customerName: "Nguyễn Mai",
  phone: "0911222333"
};

beforeEach(() => {
  Object.values(remoteApi).forEach((fn) => fn.mockReset());
  fetchMyAppointments.mockReset();
  account = { role: "customer", customerId: "cus_1" };
});

describe("createBooking (Supabase)", () => {
  it("chưa đăng nhập: lỗi AUTH_REQUIRED của server được chuyển lên để giao diện mở hộp thoại đăng nhập", async () => {
    remoteApi.createBooking.mockRejectedValue({ code: "P0001", message: "Vui lòng đăng nhập để đặt lịch.", details: "AUTH_REQUIRED" });
    const res = await bookingService.createBooking(validBooking);
    expect(res.success).toBe(false);
    expect(res.code).toBe("AUTH_REQUIRED");
    expect(res.isNetwork).toBeUndefined();
  });

  it("gửi đúng dữ liệu đặt lịch, thành công trả về mã đặt lịch", async () => {
    remoteApi.createBooking.mockResolvedValue({ id: "apt_1", bookingCode: "BB7K3QX2" });
    const res = await bookingService.createBooking({ ...validBooking, idempotencyKey: "k1" });
    expect(res).toMatchObject({ success: true, bookingCode: "BB7K3QX2" });
    expect(remoteApi.createBooking.mock.calls[0][0]).toMatchObject({ customerName: "Nguyễn Mai", idempotencyKey: "k1", skipDeposit: false });
  });
});

describe("xem lịch theo tài khoản", () => {
  it("lookupBooking dùng get_my_booking, chỉ cần mã (chuẩn hóa chữ hoa), không cần SĐT", async () => {
    remoteApi.getMyBooking.mockResolvedValue({ id: "apt_1", bookingCode: "BB7K3QX2" });
    const res = await bookingService.lookupBooking("  bb7k3qx2 ");
    expect(remoteApi.getMyBooking).toHaveBeenCalledWith("BB7K3QX2");
    expect(res).toMatchObject({ success: true, appointment: { bookingCode: "BB7K3QX2" } });
  });

  it("không phải lịch của mình: server trả null => appointment null (không lộ lịch người khác)", async () => {
    remoteApi.getMyBooking.mockResolvedValue(null);
    expect(await bookingService.lookupBooking("BB7K3QX2")).toMatchObject({ success: true, appointment: null });
  });

  it("chưa đăng nhập: báo lỗi kèm mã AUTH_REQUIRED", async () => {
    remoteApi.getMyBooking.mockRejectedValue({ code: "P0001", message: "Vui lòng đăng nhập.", details: "AUTH_REQUIRED" });
    expect(await bookingService.lookupBooking("BB7K3QX2")).toMatchObject({ success: false, code: "AUTH_REQUIRED" });
  });

  it("thiếu mã thì không gọi server", async () => {
    expect((await bookingService.lookupBooking("  ")).success).toBe(false);
    expect(remoteApi.getMyBooking).not.toHaveBeenCalled();
  });

  it("listMyBookings lọc theo hồ sơ khách của tài khoản đang đăng nhập", async () => {
    fetchMyAppointments.mockResolvedValue([{ id: "apt_1" }]);
    const res = await bookingService.listMyBookings();
    expect(fetchMyAppointments).toHaveBeenCalledWith("cus_1");
    expect(res).toEqual({ success: true, appointments: [{ id: "apt_1" }] });
  });

  it("listMyBookings: lỗi mạng giữ cờ isNetwork", async () => {
    fetchMyAppointments.mockRejectedValue(new TypeError("Failed to fetch"));
    expect(await bookingService.listMyBookings()).toMatchObject({ success: false, isNetwork: true, appointments: [] });
  });
});

describe("khách tự hủy lịch (Supabase)", () => {
  it("gọi cancel_my_booking(mã, lý do) — không còn gửi SĐT", async () => {
    remoteApi.cancelMyBooking.mockResolvedValue({ id: "apt_1", status: "cancelled" });
    const res = await bookingService.customerCancelAppointment({ bookingCode: "BB7K3QX2", phone: "0911222333", reason: " bận việc " });
    expect(remoteApi.cancelMyBooking).toHaveBeenCalledWith("BB7K3QX2", "bận việc");
    expect(res.success).toBe(true);
  });

  it("bắt buộc có lý do, không gọi server khi thiếu", async () => {
    const res = await bookingService.customerCancelAppointment({ bookingCode: "BB7K3QX2", reason: "  " });
    expect(res.success).toBe(false);
    expect(remoteApi.cancelMyBooking).not.toHaveBeenCalled();
  });

  it("server từ chối (quá hạn hủy) => hiện đúng thông điệp nghiệp vụ", async () => {
    remoteApi.cancelMyBooking.mockRejectedValue({ code: "P0001", message: "Chỉ được tự hủy trước giờ hẹn tối thiểu 2 giờ. Vui lòng liên hệ hotline.", details: "TOO_LATE" });
    const res = await bookingService.customerCancelAppointment({ bookingCode: "BB7K3QX2", reason: "bận" });
    expect(res.success).toBe(false);
    expect(res.message).toMatch(/tối thiểu 2 giờ/);
  });
});
