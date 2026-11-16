/**
 * BONG BEAUTY SALON — REVENUE CHART (biểu đồ cột doanh thu theo kỳ, vẽ SVG thuần, không thư viện)
 * Phạm vi: Tầng Giao diện (UI Component) của Admin. Hàm thuần trả chuỗi SVG để dễ kiểm thử.
 * Hai cột mỗi kỳ: "Thực thu" (vàng) và "Giá trị hoàn thành" (xám). Màu lấy từ biến CSS của trang (dùng được cả giao diện sáng và tối).
 */

import { formatPeriod } from "../../services/revenue-report.service.js";

const W = 720;
const H = 260;
const PAD = { top: 16, right: 12, bottom: 34, left: 64 };

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const vnd = (n) => `${Math.round(Number(n) || 0).toLocaleString("vi-VN")} ₫`;

/** Rút gọn số trục: 1.200.000 -> "1,2tr", 45.000 -> "45k" */
export function shortMoney(n) {
  const v = Number(n) || 0;
  if (v >= 1e9) return `${+(v / 1e9).toFixed(1)}tỷ`.replace(".", ",");
  if (v >= 1e6) return `${+(v / 1e6).toFixed(1)}tr`.replace(".", ",");
  if (v >= 1e3) return `${Math.round(v / 1e3)}k`;
  return String(Math.round(v));
}

/**
 * Đỉnh trục Y = 4 bước "đẹp" (1, 2, 2,5, 5 × 10^n) để 4 vạch chia luôn là số tròn (vd 1tr, 2tr, 3tr, 4tr).
 * Không có dữ liệu thì dùng 400k để trục không toàn số 0.
 */
export function niceMax(value) {
  const v = Number(value) || 0;
  if (v <= 0) return 400000;
  const raw = v / 4;
  const exp = Math.pow(10, Math.floor(Math.log10(raw)));
  const frac = raw / exp;
  const step = [1, 2, 2.5, 5, 10].find((s) => frac <= s) * exp;
  return step * 4;
}

/**
 * @param {Array<{ period: string, collected: number, completedValue: number }>} rows
 * @returns {string} Chuỗi SVG; rỗng nếu chưa có dữ liệu
 */
export function buildRevenueChartSvg(rows = []) {
  if (!Array.isArray(rows) || rows.length === 0) return "";
  const plotW = W - PAD.left - PAD.right;
  const plotH = H - PAD.top - PAD.bottom;
  const max = niceMax(Math.max(...rows.map((r) => Math.max(Number(r.collected) || 0, Number(r.completedValue) || 0))));
  const slot = plotW / rows.length;
  const barW = Math.max(1, Math.min(22, slot * 0.36));
  const gap = Math.min(2, barW * 0.2);
  const y = (v) => PAD.top + plotH - (Math.max(0, Number(v) || 0) / max) * plotH;
  const labelEvery = Math.max(1, Math.ceil(rows.length / 10));

  const grid = [0, 1, 2, 3, 4]
    .map((i) => {
      const val = (max / 4) * i;
      const gy = y(val);
      return `<line class="rv-grid" x1="${PAD.left}" x2="${W - PAD.right}" y1="${gy}" y2="${gy}"/><text class="rv-axis" x="${PAD.left - 8}" y="${gy + 4}" text-anchor="end">${esc(shortMoney(val))}</text>`;
    })
    .join("");

  const bars = rows
    .map((r, i) => {
      const cx = PAD.left + slot * i + slot / 2;
      const c = Number(r.collected) || 0;
      const v = Number(r.completedValue) || 0;
      const tip = `${formatPeriod(r.period)}: thực thu ${vnd(c)}, hoàn thành ${vnd(v)}`;
      const label = i % labelEvery === 0 ? `<text class="rv-axis" x="${cx}" y="${H - 12}" text-anchor="middle">${esc(formatPeriod(r.period))}</text>` : "";
      return `<g><title>${esc(tip)}</title>
        <rect class="rv-bar rv-bar--collected" x="${cx - barW - gap / 2}" y="${y(c)}" width="${barW}" height="${Math.max(0, PAD.top + plotH - y(c))}" rx="2"/>
        <rect class="rv-bar rv-bar--value" x="${cx + gap / 2}" y="${y(v)}" width="${barW}" height="${Math.max(0, PAD.top + plotH - y(v))}" rx="2"/>${label}</g>`;
    })
    .join("");

  const totalCollected = rows.reduce((s, r) => s + (Number(r.collected) || 0), 0);
  const aria = `Biểu đồ cột doanh thu ${rows.length} kỳ, tổng thực thu ${vnd(totalCollected)}`;
  return `<svg class="rv-chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(aria)}" preserveAspectRatio="xMidYMid meet">${grid}${bars}</svg>`;
}
