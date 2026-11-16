/**
 * Báo cáo doanh thu (services/revenue-report.service.js, admin/components/revenue-chart.js, statistics.filterAppointmentsByRange):
 * chọn khoảng, nhóm mặc định, tính báo cáo ở chế độ demo, biểu đồ SVG và file Excel (đọc lại bằng ExcelJS bản Node).
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import ExcelJS from "exceljs";

const remoteApi = { revenueReport: vi.fn() };
let remote = true;
vi.mock("../src/core/config.js", async (importOriginal) => ({ ...(await importOriginal()), isRemote: () => remote }));
vi.mock("../src/repositories/remote.repository.js", async (importOriginal) => ({ ...(await importOriginal()), remoteApi }));

const svc = await import("../src/services/revenue-report.service.js");
const { buildRevenueChartSvg, niceMax, shortMoney } = await import("../src/admin/components/revenue-chart.js");
const { statisticsService } = await import("../src/services/statistics.service.js");

beforeEach(() => {
  remote = true;
  remoteApi.revenueReport.mockReset();
});

describe("resolveRange / validateRange / defaultGroup", () => {
  it("các lựa chọn nhanh theo lịch (tuần bắt đầu thứ Hai, tháng và năm đủ ngày)", () => {
    // 2026-11-18 là thứ Tư
    expect(svc.resolveRange("today", "2026-11-18")).toEqual({ from: "2026-11-18", to: "2026-11-18" });
    expect(svc.resolveRange("week", "2026-11-18")).toEqual({ from: "2026-11-16", to: "2026-11-22" });
    expect(svc.resolveRange("week", "2026-11-22")).toEqual({ from: "2026-11-16", to: "2026-11-22" }); // Chủ nhật vẫn thuộc tuần đó
    expect(svc.resolveRange("month", "2026-02-10")).toEqual({ from: "2026-02-01", to: "2026-02-28" });
    expect(svc.resolveRange("month", "2028-02-10")).toEqual({ from: "2028-02-01", to: "2028-02-29" }); // năm nhuận
    expect(svc.resolveRange("year", "2026-11-18")).toEqual({ from: "2026-01-01", to: "2026-12-31" });
    expect(svc.resolveRange("all", "2026-11-18")).toEqual({ from: null, to: null });
    expect(svc.resolveRange("custom", "2026-11-18", { from: "2022-03-25", to: "2022-03-27" })).toEqual({ from: "2022-03-25", to: "2022-03-27" });
  });

  it("kiểm tra khoảng: đủ hai đầu, ngày có thật, thứ tự, tối đa 10 năm; toàn thời gian hợp lệ", () => {
    expect(svc.validateRange({ from: "2022-03-25", to: "2022-03-27" })).toBe("");
    expect(svc.validateRange({ from: null, to: null })).toBe("");
    expect(svc.validateRange({ from: "2022-03-25", to: null })).toMatch(/đủ/);
    expect(svc.validateRange({ from: "2022-02-30", to: "2022-03-01" })).toMatch(/không hợp lệ/);
    expect(svc.validateRange({ from: "2022-03-28", to: "2022-03-27" })).toMatch(/trước/);
    expect(svc.validateRange({ from: "2010-01-01", to: "2026-01-01" })).toMatch(/10 năm/);
  });

  it("resolveView: Ngày = một tháng theo ngày, Tháng = một năm theo tháng, Năm = mọi năm, Tùy chọn = từ–đến", () => {
    expect(svc.resolveView("day", "2026-11-16")).toEqual({ from: "2026-11-01", to: "2026-11-30", group: "day" });
    expect(svc.resolveView("day", "2026-11-16", { month: "2028-02" })).toEqual({ from: "2028-02-01", to: "2028-02-29", group: "day" }); // năm nhuận
    expect(svc.resolveView("day", "2026-11-16", { month: "2026-13" })).toEqual({ from: "2026-11-01", to: "2026-11-30", group: "day" }); // mốc sai: dùng tháng hiện tại
    expect(svc.resolveView("month", "2026-11-16")).toEqual({ from: "2026-01-01", to: "2026-12-31", group: "month" });
    expect(svc.resolveView("month", "2026-11-16", { year: "2025" })).toEqual({ from: "2025-01-01", to: "2025-12-31", group: "month" });
    expect(svc.resolveView("month", "2026-11-16", { year: "25" })).toEqual({ from: "2026-01-01", to: "2026-12-31", group: "month" }); // năm sai: dùng năm hiện tại
    expect(svc.resolveView("year", "2026-11-16")).toEqual({ from: null, to: null, group: "year" });
    expect(svc.resolveView("custom", "2026-11-16", { custom: { from: "2022-03-25", to: "2022-03-27" } })).toEqual({ from: "2022-03-25", to: "2022-03-27", group: "day" });
    expect(svc.resolveView("custom", "2026-11-16", { custom: { from: "2020-01-01", to: "2026-12-31" } }).group).toBe("year");
    expect(Object.keys(svc.VIEW_MODES)).toEqual(["day", "month", "year", "custom"]);
  });

  it("nhóm mặc định theo độ dài khoảng", () => {
    expect(svc.defaultGroup({ from: "2022-03-25", to: "2022-03-27" })).toBe("day");
    expect(svc.defaultGroup({ from: "2026-01-01", to: "2026-12-31" })).toBe("month");
    expect(svc.defaultGroup({ from: "2020-01-01", to: "2026-12-31" })).toBe("year");
    expect(svc.defaultGroup({ from: null, to: null })).toBe("month");
  });

  it("nhãn và tên file", () => {
    expect(svc.formatPeriod("2022-03-25")).toBe("25/03/2022");
    expect(svc.formatPeriod("2022-03")).toBe("03/2022");
    expect(svc.formatPeriod("2022")).toBe("2022");
    expect(svc.describeRange({ from: "2022-03-25", to: "2022-03-27" })).toBe("25/03/2022 – 27/03/2022");
    expect(svc.describeRange({ from: null, to: null })).toBe("Toàn thời gian");
    expect(svc.reportFileName({ from: "2022-03-25", to: "2022-03-27" })).toBe("doanh-thu_2022-03-25_2022-03-27.xlsx");
    expect(svc.reportFileName({ from: "2022-03-25", to: "2022-03-25" })).toBe("doanh-thu_2022-03-25.xlsx");
    expect(svc.reportFileName({ from: null, to: null })).toBe("doanh-thu_toan-thoi-gian.xlsx");
  });
});

const staffMap = new Map([["s1", { id: "s1", fullName: "Thu Hà" }]]);
const servicesMap = new Map([["sv1", { id: "sv1", name: "Gội đầu", price: 250000 }]]);
const apts = [
  { id: "a1", bookingCode: "BB1", appointmentDate: "2022-03-25", status: "completed", totalPrice: 300000, paidAmount: 300000, paymentStatus: "paid", staffId: "s1", customerName: "An", servicesSnapshot: [{ name: "Gel", price: 300000 }] },
  { id: "a2", bookingCode: "BB2", appointmentDate: "2022-03-26", status: "cancelled", totalPrice: 150000, paidAmount: 50000, refundStatus: "required", staffId: "s1", serviceIds: ["sv1"] },
  { id: "a3", bookingCode: "BB3", appointmentDate: "2022-03-27", status: "confirmed", totalPrice: 200000, paidAmount: 0, paymentStatus: "unpaid", staffId: null, serviceIds: ["sv1"] },
  { id: "a4", bookingCode: "BB4", appointmentDate: "2022-04-02", status: "completed", totalPrice: 100000, paidAmount: 100000, staffId: "s1", serviceIds: ["sv1"] },
  { id: "a5", bookingCode: "BB5", appointmentDate: "2022-03-26", status: "completed", totalPrice: 90000, isDeleted: true }
];

describe("buildLocalReport (chế độ demo, theo ngày hẹn)", () => {
  const r = svc.buildLocalReport(apts, { from: "2022-03-25", to: "2022-03-27", group: "day", staffMap, servicesMap });

  it("tổng: thực thu, cần hoàn tách riêng, hoàn thành, còn phải thu, số lịch; bỏ lịch đã xóa và ngoài khoảng", () => {
    expect(r.summary).toMatchObject({
      collected: 300000, manual: 300000, refundDue: 50000, paymentCount: 1,
      completedValue: 300000, completedCount: 1, bookings: 2, cancelled: 1, outstanding: 200000
    });
    expect(r.source).toBe("local");
  });

  it("theo kỳ (ngày) và gộp theo tháng/năm", () => {
    expect(r.rows.map((x) => x.period)).toEqual(["2022-03-25", "2022-03-26", "2022-03-27"]);
    expect(r.rows[1]).toMatchObject({ collected: 0, refundDue: 50000, cancelled: 1 });
    const m = svc.buildLocalReport(apts, { from: "2022-03-01", to: "2022-04-30", group: "month", staffMap, servicesMap });
    expect(m.rows.map((x) => [x.period, x.collected])).toEqual([["2022-03", 300000], ["2022-04", 100000]]);
    const y = svc.buildLocalReport(apts, { from: null, to: null, group: "year", staffMap, servicesMap });
    expect(y.rows).toHaveLength(1);
    expect(y.rows[0]).toMatchObject({ period: "2022", collected: 400000 });
  });

  it("theo thợ (kể cả chưa xếp thợ) và theo dịch vụ hoàn thành (ưu tiên giá trong ảnh chụp lúc đặt)", () => {
    expect(r.byStaff.find((s) => s.staffId === "s1")).toMatchObject({ staffName: "Thu Hà", collected: 300000, completedValue: 300000 });
    expect(r.byStaff.find((s) => s.staffId === null)).toMatchObject({ staffName: "Chưa xếp thợ", bookings: 1 });
    expect(r.byService).toEqual([{ name: "Gel", count: 1, value: 300000 }]);
  });

  it("chi tiết có cả khoản của lịch cần hoàn (đánh dấu) và không lộ lịch đã xóa", () => {
    expect(r.details.map((d) => d.bookingCode).sort()).toEqual(["BB1", "BB2"]);
    expect(r.details.find((d) => d.bookingCode === "BB2").refundStatus).toBe("required");
  });
});

describe("revenueReportService.load", () => {
  it("máy chủ: gọi RPC với khoảng và nhóm, gắn nguồn 'server'", async () => {
    remoteApi.revenueReport.mockResolvedValue({ from: "2022-03-25", to: "2022-03-27", group: "day", summary: {}, rows: [] });
    const res = await svc.revenueReportService.load({ from: "2022-03-25", to: "2022-03-27", group: "day" });
    expect(remoteApi.revenueReport).toHaveBeenCalledWith({ from: "2022-03-25", to: "2022-03-27", group: "day" });
    expect(res.success).toBe(true);
    expect(res.report.source).toBe("server");
  });

  it("chặn ở client khoảng sai/nhóm sai (không gọi server); lỗi server được trả kèm thông báo", async () => {
    expect((await svc.revenueReportService.load({ from: "2022-03-28", to: "2022-03-27", group: "day" })).success).toBe(false);
    expect((await svc.revenueReportService.load({ from: null, to: null, group: "week" })).success).toBe(false);
    expect(remoteApi.revenueReport).not.toHaveBeenCalled();
    remoteApi.revenueReport.mockRejectedValue({ code: "42501", message: "Không có quyền." });
    const res = await svc.revenueReportService.load({ from: null, to: null, group: "month" });
    expect(res.success).toBe(false);
    expect(res.message).toBeTruthy();
  });

  it("demo: tính từ lịch hẹn, không gọi server", async () => {
    remote = false;
    const res = await svc.revenueReportService.load({ from: "2022-03-25", to: "2022-03-27", group: "day", appointments: apts, staffMap, servicesMap });
    expect(res.report.summary.collected).toBe(300000);
    expect(remoteApi.revenueReport).not.toHaveBeenCalled();
  });
});

describe("statistics.filterAppointmentsByRange", () => {
  it("gồm cả hai đầu, null = không giới hạn, bỏ lịch đã xóa", () => {
    expect(statisticsService.filterAppointmentsByRange(apts, "2022-03-26", "2022-03-27").map((a) => a.id)).toEqual(["a2", "a3"]);
    expect(statisticsService.filterAppointmentsByRange(apts, null, "2022-03-25").map((a) => a.id)).toEqual(["a1"]);
    expect(statisticsService.filterAppointmentsByRange(apts, null, null)).toHaveLength(4);
  });
});

describe("biểu đồ", () => {
  it("niceMax và rút gọn số trục", () => {
    expect(niceMax(0)).toBe(400000);
    expect(niceMax(730000)).toBe(800000); // vạch 200k, 400k, 600k, 800k
    expect(niceMax(1200000)).toBe(2000000); // vạch 500k...
    expect(niceMax(3900000)).toBe(4000000); // vạch 1tr, 2tr, 3tr, 4tr
    expect(niceMax(4000000)).toBe(4000000);
    expect(niceMax(4000001)).toBe(8000000);
    expect(shortMoney(1200000)).toBe("1,2tr");
    expect(shortMoney(45000)).toBe("45k");
    expect(shortMoney(2500000000)).toBe("2,5tỷ");
  });

  it("SVG có đủ cột cho mỗi kỳ, nhãn truy cập được, escape ký tự đặc biệt; rỗng khi không có dữ liệu", () => {
    expect(buildRevenueChartSvg([])).toBe("");
    const svg = buildRevenueChartSvg([
      { period: "2022-03-25", collected: 100000, completedValue: 300000 },
      { period: "2022-03-26", collected: 0, completedValue: 0 }
    ]);
    expect(svg.startsWith("<svg")).toBe(true);
    expect((svg.match(/rv-bar--collected/g) || []).length).toBe(2);
    expect((svg.match(/rv-bar--value/g) || []).length).toBe(2);
    expect(svg).toContain('role="img"');
    expect(svg).toContain("25/03/2022");
    expect(svg).not.toMatch(/NaN|undefined/);
  });
});

describe("file Excel", () => {
  const report = {
    ...svc.buildLocalReport(apts, { from: "2022-03-25", to: "2022-03-27", group: "day", staffMap, servicesMap }),
    source: "server"
  };

  it("dựng được workbook 4 sheet, ghi ra .xlsx và đọc lại đúng số liệu", async () => {
    const wb = svc.buildRevenueWorkbook(ExcelJS, report, { generatedAt: new Date("2026-11-16T05:00:00Z") });
    const buffer = await wb.xlsx.writeBuffer();
    expect(buffer.byteLength).toBeGreaterThan(2000);

    const back = new ExcelJS.Workbook();
    await back.xlsx.load(buffer);
    expect(back.worksheets.map((s) => s.name)).toEqual(["Tổng hợp", "Theo thợ", "Theo dịch vụ", "Chi tiết"]);

    const s1 = back.getWorksheet("Tổng hợp");
    expect(s1.getCell("A1").value).toMatch(/BÁO CÁO DOANH THU/);
    expect(s1.getCell("A2").value).toContain("25/03/2022 – 27/03/2022");
    // Hàng "Thực thu" (số, không phải chuỗi)
    const labels = {};
    s1.eachRow((row) => {
      labels[String(row.getCell(1).value).trim()] = row.getCell(2).value;
    });
    expect(labels["Thực thu"]).toBe(300000);
    expect(labels["Cần hoàn tiền (không tính vào doanh thu)"]).toBe(50000);
    expect(labels["Giá trị dịch vụ hoàn thành"]).toBe(300000);

    // Bảng theo ngày: 3 dòng + dòng tổng dùng công thức SUM
    let totalRow;
    s1.eachRow((row) => {
      if (row.getCell(1).value === "Tổng") totalRow = row;
    });
    expect(totalRow.getCell(2).value.formula).toMatch(/^SUM\(B\d+:B\d+\)$/);
    expect(s1.getCell(`A${totalRow.number - 3}`).value).toBe("25/03/2022");

    const s4 = back.getWorksheet("Chi tiết");
    expect(s4.rowCount).toBe(3); // tiêu đề + 2 khoản
    expect(s4.getCell("C2").value).toBeTruthy();
    expect(s4.getCell("A2").value instanceof Date).toBe(true);
    expect(s4.getCell("K2").numFmt).toContain("₫");
  });

  it("báo cáo rỗng vẫn xuất được file hợp lệ", async () => {
    const empty = svc.buildLocalReport([], { from: null, to: null, group: "month" });
    const wb = svc.buildRevenueWorkbook(ExcelJS, empty);
    const buffer = await wb.xlsx.writeBuffer();
    const back = new ExcelJS.Workbook();
    await back.xlsx.load(buffer);
    expect(back.worksheets).toHaveLength(4);
    expect(back.getWorksheet("Tổng hợp").getCell("A2").value).toContain("Toàn thời gian");
  });
});
