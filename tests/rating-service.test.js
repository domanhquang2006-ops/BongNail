/**
 * Đánh giá sao (services/rating.service.js): kiểm đầu vào, ánh xạ điểm trung bình và đánh giá của mình, dịch lỗi, định dạng điểm.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";

let remote = true;
const serviceRatingStats = vi.fn();
const myServiceRatings = vi.fn();
const rateService = vi.fn();

vi.mock("../src/core/config.js", async (importOriginal) => ({ ...(await importOriginal()), isRemote: () => remote }));
vi.mock("../src/repositories/remote.repository.js", async (importOriginal) => ({
  ...(await importOriginal()),
  remoteApi: {
    serviceRatingStats: (...a) => serviceRatingStats(...a),
    myServiceRatings: (...a) => myServiceRatings(...a),
    rateService: (...a) => rateService(...a)
  }
}));

const { ratingService, isValidHalfStars, formatAverage, starsOf } = await import("../src/services/rating.service.js");

beforeEach(() => {
  remote = true;
  [serviceRatingStats, myServiceRatings, rateService].forEach((fn) => fn.mockReset());
});

describe("tiện ích", () => {
  it("half_stars hợp lệ là số nguyên từ 1 đến 10; starsOf đổi ra số sao", () => {
    [1, 2, 9, 10].forEach((v) => expect(isValidHalfStars(v)).toBe(true));
    [0, 11, -1, 1.5, "5", null, undefined, NaN].forEach((v) => expect(isValidHalfStars(v)).toBe(false));
    expect(starsOf(7)).toBe(3.5);
  });

  it("điểm trung bình luôn một chữ số thập phân, dấu phẩy ở tiếng Việt và dấu chấm ở tiếng Anh", () => {
    expect(formatAverage(4.7, "vi")).toBe("4,7");
    expect(formatAverage(5, "vi")).toBe("5,0");
    expect(formatAverage(4.25, "en")).toBe("4.3");
    expect(formatAverage(3.5, "en")).toBe("3.5");
    expect(formatAverage(undefined, "vi")).toBe("0,0");
  });
});

describe("loadStats", () => {
  it("gom điểm thành { [dịch vụ]: { count, average } }; không có mã hoặc chế độ demo thì không gọi máy chủ", async () => {
    serviceRatingStats.mockResolvedValue([
      { serviceId: "srv_1", count: 12, average: 4.7 },
      { serviceId: "srv_2", count: 1, average: 3.5 }
    ]);
    const res = await ratingService.loadStats(["srv_1", "srv_2", "srv_3"]);
    expect(serviceRatingStats).toHaveBeenCalledWith(["srv_1", "srv_2", "srv_3"]);
    expect(res).toEqual({ success: true, stats: { srv_1: { count: 12, average: 4.7 }, srv_2: { count: 1, average: 3.5 } } });

    serviceRatingStats.mockClear();
    expect(await ratingService.loadStats([])).toEqual({ success: true, stats: {} });
    remote = false;
    expect(await ratingService.loadStats(["srv_1"])).toEqual({ success: true, stats: {} });
    expect(serviceRatingStats).not.toHaveBeenCalled();
  });

  it("lỗi mạng trả thông báo tiếng Việt", async () => {
    serviceRatingStats.mockRejectedValue(new TypeError("Failed to fetch"));
    const res = await ratingService.loadStats(["srv_1"]);
    expect(res).toMatchObject({ success: false, isNetwork: true });
    expect(res.message).toMatch(/Mất kết nối mạng/);
  });
});

describe("loadMine", () => {
  it("gom đánh giá của mình theo lịch hẹn rồi theo dịch vụ", async () => {
    myServiceRatings.mockResolvedValue([
      { appointmentId: "a1", serviceId: "srv_1", halfStars: 9, locked: false },
      { appointmentId: "a1", serviceId: "srv_2", halfStars: 6, locked: true },
      { appointmentId: "a2", serviceId: "srv_1", halfStars: 10 }
    ]);
    const res = await ratingService.loadMine(["a1", "a2"]);
    expect(res.ratings).toEqual({
      a1: { srv_1: { halfStars: 9, locked: false }, srv_2: { halfStars: 6, locked: true } },
      a2: { srv_1: { halfStars: 10, locked: false } }
    });
    expect(await ratingService.loadMine([])).toEqual({ success: true, ratings: {} });
  });
});

describe("rate", () => {
  it("không gọi máy chủ khi điểm sai; gửi đúng tham số và trả điểm trung bình mới", async () => {
    for (const bad of [0, 11, 2.5, null]) {
      expect(await ratingService.rate("a1", "srv_1", bad)).toMatchObject({ success: false, code: "INVALID_RATING" });
    }
    expect(rateService).not.toHaveBeenCalled();

    rateService.mockResolvedValue({ halfStars: 9, count: 5, average: 4.3 });
    expect(await ratingService.rate("a1", "srv_1", 9)).toEqual({ success: true, halfStars: 9, count: 5, average: 4.3 });
    expect(rateService).toHaveBeenCalledWith("a1", "srv_1", 9);
  });

  it("dịch lỗi: quá 30 ngày (LOCKED), chưa đăng nhập, lịch chưa hoàn thành", async () => {
    rateService.mockRejectedValueOnce({ code: "P0001", message: "Đã quá 30 ngày, không thể sửa đánh giá.", details: "LOCKED" });
    expect(await ratingService.rate("a1", "srv_1", 8)).toMatchObject({ success: false, locked: true, code: "LOCKED" });

    rateService.mockRejectedValueOnce({ code: "P0001", message: "Vui lòng đăng nhập.", details: "AUTH_REQUIRED" });
    expect(await ratingService.rate("a1", "srv_1", 8)).toMatchObject({ success: false, authRequired: true });

    rateService.mockRejectedValueOnce({ code: "P0001", message: "Chỉ đánh giá được sau khi dịch vụ hoàn thành.", details: "NOT_COMPLETED" });
    const res = await ratingService.rate("a1", "srv_1", 8);
    expect(res).toMatchObject({ success: false, code: "NOT_COMPLETED", locked: false });
    expect(res.message).toMatch(/hoàn thành/);
  });
});
