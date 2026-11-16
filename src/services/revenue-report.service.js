/**
 * BONG BEAUTY SALON — REVENUE REPORT SERVICE (báo cáo doanh thu cho Admin)
 * Phạm vi: Tầng Dịch vụ. Gồm: chọn khoảng thời gian, nạp báo cáo (server: RPC revenue_report; demo: tính từ lịch hẹn trong store),
 *          và xuất file Excel (.xlsx) nhiều sheet.
 *
 * Định nghĩa (khớp migration 20261116000005_revenue_report.sql):
 *   - Thực thu     = tiền thật nhận theo NGÀY THU (SePay, tiền mặt, ghi tay) của lịch không thuộc diện hoàn tiền.
 *   - Cần hoàn     = tiền đã nhận của lịch đang cần hoàn (refund_status = required); không tính vào doanh thu.
 *   - Hoàn thành   = tổng tiền lịch đã completed theo NGÀY HẸN.
 *   - Còn phải thu = phần chưa thu của lịch chưa hủy trong khoảng.
 * Chế độ demo (không Supabase) không có sổ thu tiền, nên tính theo ngày hẹn và gom vào "Ghi tay/khác".
 * Ngày luôn là chuỗi "YYYY-MM-DD" theo giờ salon.
 */

import { isRemote } from "../core/config.js";
import { remoteApi, toRemoteError } from "../repositories/remote.repository.js";

export const MAX_RANGE_DAYS = 3660;
export const PRESETS = ["today", "week", "month", "year", "all", "custom"];
export const PRESET_LABELS = { today: "Hôm nay", week: "Tuần này", month: "Tháng này", year: "Năm nay", all: "Toàn thời gian", custom: "Tùy chọn" };
export const GROUP_LABELS = { day: "Ngày", month: "Tháng", year: "Năm" };
export const METHOD_LABELS = { sepay_transfer: "Chuyển khoản SePay", cash: "Tiền mặt", manual: "Ghi tay / khác" };
export const STATUS_LABELS = { pending: "Chờ xác nhận", confirmed: "Đã xác nhận", checked_in: "Đã đến tiệm", completed: "Hoàn thành", cancelled: "Đã hủy" };

/* ---------------------------------------------------------------- ngày tháng (chuỗi YYYY-MM-DD, không phụ thuộc múi giờ máy) */

const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Chuỗi ngày hợp lệ (có thật trên lịch)? */
export function isValidDate(str) {
  const m = DATE_RE.exec(String(str || ""));
  if (!m) return false;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return d.getUTCFullYear() === Number(m[1]) && d.getUTCMonth() === Number(m[2]) - 1 && d.getUTCDate() === Number(m[3]);
}

const toUTC = (str) => {
  const m = DATE_RE.exec(str);
  return Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
};
const fromUTC = (ms) => new Date(ms).toISOString().slice(0, 10);

export function addDays(dateStr, days) {
  return fromUTC(toUTC(dateStr) + days * 86400000);
}

/** Số ngày giữa hai ngày (bao gồm cả hai đầu) */
export function daysInRange(from, to) {
  return Math.round((toUTC(to) - toUTC(from)) / 86400000) + 1;
}

const lastDayOfMonth = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate();

/**
 * Khoảng thời gian theo lựa chọn nhanh.
 * @param {"today"|"week"|"month"|"year"|"all"|"custom"} preset
 * @param {string} today Ngày hôm nay theo giờ salon
 * @param {{ from?: string, to?: string }} [custom]
 * @returns {{ from: string|null, to: string|null }} all => cả hai null (không giới hạn)
 */
export function resolveRange(preset, today, custom = {}) {
  const [y, m] = today.split("-").map(Number);
  switch (preset) {
    case "today":
      return { from: today, to: today };
    case "week": {
      const dow = (new Date(toUTC(today)).getUTCDay() + 6) % 7; // thứ Hai = 0
      const monday = addDays(today, -dow);
      return { from: monday, to: addDays(monday, 6) };
    }
    case "month":
      return { from: `${y}-${String(m).padStart(2, "0")}-01`, to: `${y}-${String(m).padStart(2, "0")}-${String(lastDayOfMonth(y, m)).padStart(2, "0")}` };
    case "year":
      return { from: `${y}-01-01`, to: `${y}-12-31` };
    case "custom":
      return { from: custom.from || null, to: custom.to || null };
    case "all":
    default:
      return { from: null, to: null };
  }
}

/** Lỗi của khoảng tùy chọn ("" nếu hợp lệ). Cả hai đầu null = toàn thời gian. */
export function validateRange({ from, to }) {
  if (from == null && to == null) return "";
  if (!from || !to) return "Vui lòng chọn đủ ngày bắt đầu và ngày kết thúc.";
  if (!isValidDate(from) || !isValidDate(to)) return "Ngày không hợp lệ.";
  if (from > to) return "Ngày bắt đầu phải trước hoặc bằng ngày kết thúc.";
  if (daysInRange(from, to) > MAX_RANGE_DAYS) return "Khoảng thời gian tối đa 10 năm. Hãy chọn Toàn thời gian hoặc thu hẹp lại.";
  return "";
}

/** Nhóm mặc định theo độ dài khoảng: ≤ 62 ngày theo ngày, ≤ 800 ngày theo tháng, dài hơn theo năm; toàn thời gian theo tháng */
export function defaultGroup(range) {
  if (!range.from || !range.to) return "month";
  const days = daysInRange(range.from, range.to);
  return days <= 62 ? "day" : days <= 800 ? "month" : "year";
}

export const VIEW_MODES = { day: "Ngày", month: "Tháng", year: "Năm", custom: "Tùy chọn" };

/**
 * Khoảng và cách gộp theo kiểu xem admin chọn.
 *   day:    một tháng, mỗi cột một ngày
 *   month:  một năm, mỗi cột một tháng
 *   year:   mọi năm (toàn thời gian), mỗi cột một năm
 *   custom: từ ngày – đến ngày, cách gộp tự chọn theo độ dài khoảng (defaultGroup)
 * @param {"day"|"month"|"year"|"custom"} mode
 * @param {string} today Ngày hôm nay (YYYY-MM-DD) theo giờ salon
 * @param {{ month?: string, year?: string, custom?: { from?: string, to?: string } }} [pick]
 * @returns {{ from: string|null, to: string|null, group: "day"|"month"|"year" }}
 */
export function resolveView(mode, today, pick = {}) {
  if (mode === "year") return { from: null, to: null, group: "year" };
  if (mode === "month") {
    const y = /^\d{4}$/.test(pick.year || "") ? pick.year : today.slice(0, 4);
    return { from: `${y}-01-01`, to: `${y}-12-31`, group: "month" };
  }
  if (mode === "custom") {
    const range = { from: pick.custom?.from || null, to: pick.custom?.to || null };
    return { ...range, group: defaultGroup(range) };
  }
  const ym = /^\d{4}-(0[1-9]|1[0-2])$/.test(pick.month || "") ? pick.month : today.slice(0, 7);
  const [y, m] = ym.split("-").map(Number);
  return { from: `${ym}-01`, to: `${ym}-${String(lastDayOfMonth(y, m)).padStart(2, "0")}`, group: "day" };
}

/** "2022-03-25" -> "25/03/2022", "2022-03" -> "03/2022", "2022" -> "2022" */
export function formatPeriod(period) {
  const p = String(period || "");
  if (DATE_RE.test(p)) return `${p.slice(8, 10)}/${p.slice(5, 7)}/${p.slice(0, 4)}`;
  if (/^\d{4}-\d{2}$/.test(p)) return `${p.slice(5, 7)}/${p.slice(0, 4)}`;
  return p;
}

/** Nhãn khoảng để hiển thị: "25/03/2022 – 27/03/2022", "Toàn thời gian" */
export function describeRange({ from, to }) {
  if (!from && !to) return "Toàn thời gian";
  return from === to ? formatPeriod(from) : `${formatPeriod(from)} – ${formatPeriod(to)}`;
}

/** Tên file xuất: doanh-thu_2022-03-25_2022-03-27.xlsx */
export function reportFileName({ from, to }) {
  if (!from && !to) return "doanh-thu_toan-thoi-gian.xlsx";
  return from === to ? `doanh-thu_${from}.xlsx` : `doanh-thu_${from}_${to}.xlsx`;
}

/* ---------------------------------------------------------------- tính báo cáo ở client (chế độ demo, và để kiểm chứng định nghĩa) */

const periodKey = (date, group) => (group === "day" ? date : group === "month" ? date.slice(0, 7) : date.slice(0, 4));
const money = (v) => Number(v) || 0;
const isRefundCase = (apt) => apt.refundStatus === "required" || apt.refundStatus === "refunded" || apt.paymentStatus === "refunded";

/** Tiền đã nhận của một lịch (dữ liệu cũ chưa có paidAmount thì lấy tổng tiền nếu đã thanh toán đủ) */
function paidOf(apt) {
  if (apt.paidAmount !== undefined && apt.paidAmount !== null) return money(apt.paidAmount);
  return apt.paymentStatus === "paid" ? money(apt.totalPrice) : 0;
}

function serviceLines(apt, servicesMap) {
  if (Array.isArray(apt.servicesSnapshot) && apt.servicesSnapshot.length) {
    return apt.servicesSnapshot.map((s) => ({ name: s.name || s.serviceName || "Dịch vụ", price: money(s.price) }));
  }
  const ids = Array.isArray(apt.serviceIds) ? apt.serviceIds : [];
  return ids.map((id) => {
    const s = servicesMap?.get?.(id);
    return { name: s?.name || id, price: money(s?.price) };
  });
}

/**
 * Báo cáo từ danh sách lịch hẹn (không có sổ thu tiền: tính theo NGÀY HẸN).
 * Trả cùng cấu trúc với RPC revenue_report.
 */
export function buildLocalReport(appointments = [], { from = null, to = null, group = "day", staffMap = new Map(), servicesMap = new Map() } = {}) {
  const inRange = (appointments || []).filter(
    (a) => a && !a.isDeleted && a.appointmentDate && (!from || a.appointmentDate >= from) && (!to || a.appointmentDate <= to)
  );
  const rows = new Map();
  const row = (period) => {
    if (!rows.has(period)) {
      rows.set(period, { period, collected: 0, sepay: 0, cash: 0, manual: 0, refundDue: 0, paymentCount: 0, completedValue: 0, completedCount: 0, bookings: 0, cancelled: 0 });
    }
    return rows.get(period);
  };
  const summary = { collected: 0, sepay: 0, cash: 0, manual: 0, refundDue: 0, paymentCount: 0, completedValue: 0, completedCount: 0, bookings: 0, cancelled: 0, outstanding: 0 };
  const staff = new Map();
  const staffRow = (id) => {
    const key = id || "";
    if (!staff.has(key)) {
      const st = id ? staffMap.get?.(id) : null;
      staff.set(key, { staffId: id || null, staffName: id ? st?.fullName || st?.name || id : "Chưa xếp thợ", collected: 0, completedValue: 0, completedCount: 0, bookings: 0 });
    }
    return staff.get(key);
  };
  const services = new Map();
  const details = [];

  for (const apt of inRange) {
    const r = row(periodKey(apt.appointmentDate, group));
    const sr = staffRow(apt.staffId);
    const total = money(apt.totalPrice);
    const paid = paidOf(apt);
    const cancelled = apt.status === "cancelled";

    if (cancelled) {
      r.cancelled += 1;
      summary.cancelled += 1;
    } else {
      r.bookings += 1;
      summary.bookings += 1;
      sr.bookings += 1;
      if (!isRefundCase(apt)) summary.outstanding += Math.max(total - paid, 0);
    }
    if (apt.status === "completed") {
      r.completedValue += total;
      r.completedCount += 1;
      summary.completedValue += total;
      summary.completedCount += 1;
      sr.completedValue += total;
      sr.completedCount += 1;
      for (const line of serviceLines(apt, servicesMap)) {
        const s = services.get(line.name) || { name: line.name, count: 0, value: 0 };
        s.count += 1;
        s.value += line.price;
        services.set(line.name, s);
      }
    }
    if (paid > 0) {
      const refundCase = isRefundCase(apt);
      if (apt.refundStatus === "required") {
        r.refundDue += paid;
        summary.refundDue += paid;
      } else if (!refundCase) {
        r.collected += paid;
        r.manual += paid;
        r.paymentCount += 1;
        summary.collected += paid;
        summary.manual += paid;
        summary.paymentCount += 1;
        sr.collected += paid;
      }
      details.push({
        paidAt: `${apt.appointmentDate}T00:00:00`,
        paidDay: apt.appointmentDate,
        bookingCode: apt.bookingCode || apt.id,
        customerName: apt.customerName || "",
        phone: apt.phone || apt.customerPhone || "",
        services: serviceLines(apt, servicesMap).map((l) => l.name).join(", "),
        staffName: apt.staffId ? staffMap.get?.(apt.staffId)?.fullName || staffMap.get?.(apt.staffId)?.name || "" : "",
        appointmentDate: apt.appointmentDate,
        status: apt.status,
        totalPrice: total,
        amount: paid,
        method: "manual",
        refundStatus: apt.refundStatus || "none"
      });
    }
  }

  return {
    from,
    to,
    group,
    source: "local",
    summary,
    rows: [...rows.values()].sort((a, b) => a.period.localeCompare(b.period)),
    byStaff: [...staff.values()].sort((a, b) => b.collected - a.collected || b.completedValue - a.completedValue),
    byService: [...services.values()].sort((a, b) => b.value - a.value || b.count - a.count).slice(0, 50),
    details: details.sort((a, b) => b.paidDay.localeCompare(a.paidDay)).slice(0, 5000),
    truncated: details.length > 5000
  };
}

/* ---------------------------------------------------------------- nạp báo cáo */

export const revenueReportService = {
  isRemote: () => isRemote(),

  /**
   * @param {{ from: string|null, to: string|null, group: "day"|"month"|"year", appointments?: object[], staffMap?: Map, servicesMap?: Map }} opts
   * @returns {Promise<{ success: boolean, report?: object, message?: string }>}
   */
  async load({ from, to, group, appointments = [], staffMap, servicesMap }) {
    const rangeError = validateRange({ from, to });
    if (rangeError) return { success: false, message: rangeError };
    if (!Object.hasOwn(GROUP_LABELS, group)) return { success: false, message: "Nhóm báo cáo không hợp lệ." };
    if (!isRemote()) return { success: true, report: buildLocalReport(appointments, { from, to, group, staffMap, servicesMap }) };
    try {
      const report = await remoteApi.revenueReport({ from, to, group });
      return { success: true, report: { ...report, source: "server" } };
    } catch (err) {
      const e = toRemoteError(err);
      return { success: false, message: e.message, isNetwork: e.isNetwork };
    }
  }
};

/* ---------------------------------------------------------------- xuất Excel */

const MONEY_FMT = '#,##0 "₫"';
const SALON_TZ = "Asia/Ho_Chi_Minh";

const dateCell = (str) => (isValidDate(str) ? new Date(toUTC(str)) : str || "");
const timeText = (iso) => {
  const d = new Date(iso);
  if (!Number.isFinite(d.getTime()) || String(iso).length <= 10) return "";
  return new Intl.DateTimeFormat("vi-VN", { timeZone: SALON_TZ, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(d);
};

function styleHeader(sheet, rowNumber) {
  const row = sheet.getRow(rowNumber);
  row.font = { bold: true, color: { argb: "FFFFFFFF" } };
  row.alignment = { vertical: "middle", horizontal: "center", wrapText: true };
  row.height = 28;
  row.eachCell((cell) => {
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF2B2B2B" } };
    cell.border = { bottom: { style: "thin", color: { argb: "FFC9A25C" } } };
  });
}

function addTotalRow(sheet, label, firstDataRow, lastDataRow, sumColumns, columnCount) {
  const total = sheet.addRow([]);
  total.getCell(1).value = label;
  for (const col of sumColumns) {
    const letter = sheet.getColumn(col).letter;
    const value = lastDataRow >= firstDataRow
      ? { formula: `SUM(${letter}${firstDataRow}:${letter}${lastDataRow})`, result: 0 }
      : 0;
    total.getCell(col).value = value;
  }
  total.font = { bold: true };
  for (let c = 1; c <= columnCount; c += 1) {
    total.getCell(c).border = { top: { style: "thin" } };
    total.getCell(c).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFFEF3C7" } };
  }
  return total;
}

/**
 * Dựng workbook (ExcelJS truyền vào để kiểm thử bằng bản Node; trình duyệt dùng bản tải lười).
 * Sheet: Tổng hợp (tổng + theo kỳ), Theo thợ, Theo dịch vụ, Chi tiết khoản thu.
 */
export function buildRevenueWorkbook(ExcelJS, report, { generatedAt = new Date() } = {}) {
  const wb = new ExcelJS.Workbook();
  wb.creator = "BongBeauty";
  wb.created = generatedAt;
  const range = { from: report.from || null, to: report.to || null };
  const sum = report.summary || {};

  // 1. Tổng hợp
  const s1 = wb.addWorksheet("Tổng hợp", { views: [{ state: "frozen", ySplit: 0 }] });
  s1.addRow(["BÁO CÁO DOANH THU – BONGBEAUTY"]).font = { bold: true, size: 15 };
  s1.addRow([`Khoảng thời gian: ${describeRange(range)}`]);
  s1.addRow([`Nhóm theo: ${GROUP_LABELS[report.group] || report.group}   |   Xuất lúc: ${new Intl.DateTimeFormat("vi-VN", { timeZone: SALON_TZ, dateStyle: "short", timeStyle: "short" }).format(generatedAt)}`]);
  if (report.source === "local") s1.addRow(["Chế độ demo: tính theo ngày hẹn (không có sổ thu tiền)."]).font = { italic: true, color: { argb: "FF92400E" } };
  s1.addRow([]);
  const kpis = [
    ["Thực thu", sum.collected],
    ["   Chuyển khoản SePay", sum.sepay],
    ["   Tiền mặt", sum.cash],
    ["   Ghi tay / khác", sum.manual],
    ["Giá trị dịch vụ hoàn thành", sum.completedValue],
    ["Còn phải thu (lịch chưa hủy)", sum.outstanding],
    ["Cần hoàn tiền (không tính vào doanh thu)", sum.refundDue]
  ];
  for (const [label, value] of kpis) {
    const r = s1.addRow([label, money(value)]);
    r.getCell(2).numFmt = MONEY_FMT;
    if (!label.startsWith(" ")) r.getCell(1).font = { bold: true };
  }
  const counts = s1.addRow(["Số lịch (chưa hủy) / hoàn thành / đã hủy", `${money(sum.bookings)} / ${money(sum.completedCount)} / ${money(sum.cancelled)}`]);
  counts.getCell(1).font = { bold: true };
  s1.addRow([]);
  const head1 = s1.addRow([
    GROUP_LABELS[report.group] ? `Kỳ (theo ${GROUP_LABELS[report.group].toLowerCase()})` : "Kỳ",
    "Thực thu", "Chuyển khoản SePay", "Tiền mặt", "Ghi tay / khác", "Cần hoàn", "Giá trị hoàn thành", "Lịch hoàn thành", "Lịch chưa hủy", "Lịch đã hủy"
  ]);
  styleHeader(s1, head1.number);
  const first = head1.number + 1;
  for (const r of report.rows || []) {
    const row = s1.addRow([
      formatPeriod(r.period), money(r.collected), money(r.sepay), money(r.cash), money(r.manual), money(r.refundDue),
      money(r.completedValue), money(r.completedCount), money(r.bookings), money(r.cancelled)
    ]);
    for (const c of [2, 3, 4, 5, 6, 7]) row.getCell(c).numFmt = MONEY_FMT;
  }
  const last = first + (report.rows || []).length - 1;
  const total1 = addTotalRow(s1, "Tổng", first, last, [2, 3, 4, 5, 6, 7, 8, 9, 10], 10);
  [2, 3, 4, 5, 6, 7].forEach((c) => (total1.getCell(c).numFmt = MONEY_FMT));
  s1.columns = [{ width: 38 }, { width: 18 }, { width: 20 }, { width: 16 }, { width: 18 }, { width: 16 }, { width: 20 }, { width: 16 }, { width: 16 }, { width: 14 }];

  // 2. Theo thợ
  const s2 = wb.addWorksheet("Theo thợ");
  styleHeader(s2, s2.addRow(["Thợ", "Thực thu", "Giá trị hoàn thành", "Lịch hoàn thành", "Lịch chưa hủy"]).number);
  for (const st of report.byStaff || []) {
    const row = s2.addRow([st.staffName, money(st.collected), money(st.completedValue), money(st.completedCount), money(st.bookings)]);
    row.getCell(2).numFmt = MONEY_FMT;
    row.getCell(3).numFmt = MONEY_FMT;
  }
  const t2 = addTotalRow(s2, "Tổng", 2, 1 + (report.byStaff || []).length, [2, 3, 4, 5], 5);
  t2.getCell(2).numFmt = MONEY_FMT;
  t2.getCell(3).numFmt = MONEY_FMT;
  s2.columns = [{ width: 32 }, { width: 18 }, { width: 22 }, { width: 18 }, { width: 18 }];

  // 3. Theo dịch vụ
  const s3 = wb.addWorksheet("Theo dịch vụ");
  styleHeader(s3, s3.addRow(["Dịch vụ (lịch hoàn thành)", "Lượt", "Giá trị"]).number);
  for (const sv of report.byService || []) {
    const row = s3.addRow([sv.name, money(sv.count), money(sv.value)]);
    row.getCell(3).numFmt = MONEY_FMT;
  }
  const t3 = addTotalRow(s3, "Tổng", 2, 1 + (report.byService || []).length, [2, 3], 3);
  t3.getCell(3).numFmt = MONEY_FMT;
  s3.columns = [{ width: 46 }, { width: 10 }, { width: 20 }];

  // 4. Chi tiết khoản thu
  const s4 = wb.addWorksheet("Chi tiết", { views: [{ state: "frozen", ySplit: 1 }] });
  styleHeader(s4, s4.addRow(["Ngày thu", "Giờ thu", "Mã lịch", "Khách hàng", "SĐT", "Dịch vụ", "Thợ", "Ngày hẹn", "Trạng thái", "Tổng tiền lịch", "Số tiền thu", "Hình thức", "Ghi chú"]).number);
  for (const d of report.details || []) {
    const row = s4.addRow([
      dateCell(d.paidDay), timeText(d.paidAt), d.bookingCode, d.customerName, d.phone, d.services, d.staffName, dateCell(d.appointmentDate),
      STATUS_LABELS[d.status] || d.status, money(d.totalPrice), money(d.amount), METHOD_LABELS[d.method] || d.method,
      d.refundStatus === "required" ? "Cần hoàn tiền (không tính doanh thu)" : d.refundStatus === "refunded" ? "Đã hoàn tiền" : ""
    ]);
    row.getCell(1).numFmt = "dd/mm/yyyy";
    row.getCell(8).numFmt = "dd/mm/yyyy";
    row.getCell(10).numFmt = MONEY_FMT;
    row.getCell(11).numFmt = MONEY_FMT;
  }
  if (report.truncated) s4.addRow(["", "", "", "", "", "Chỉ hiển thị 5000 khoản mới nhất của khoảng đã chọn."]).font = { italic: true };
  s4.columns = [{ width: 12 }, { width: 9 }, { width: 14 }, { width: 24 }, { width: 14 }, { width: 36 }, { width: 22 }, { width: 12 }, { width: 14 }, { width: 16 }, { width: 16 }, { width: 22 }, { width: 34 }];
  s4.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: 13 } };

  return wb;
}

/** Tải ExcelJS (bản trình duyệt, chỉ khi bấm xuất để không làm nặng trang) */
async function loadExcelJS() {
  const mod = await import("exceljs/dist/exceljs.min.js");
  return mod.default || mod;
}

function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

/**
 * Xuất báo cáo ra .xlsx và tải về.
 * @returns {Promise<{ success: boolean, filename?: string, message?: string }>}
 */
export async function exportRevenueXlsx(report) {
  try {
    const ExcelJS = await loadExcelJS();
    const wb = buildRevenueWorkbook(ExcelJS, report);
    const buffer = await wb.xlsx.writeBuffer();
    const filename = reportFileName({ from: report.from, to: report.to });
    downloadBlob(new Blob([buffer], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }), filename);
    return { success: true, filename };
  } catch (err) {
    return { success: false, message: "Không xuất được file Excel lúc này. Vui lòng thử lại." };
  }
}
