/**
 * BONG BEAUTY SALON — STAR RATING (hiển thị và nhập số sao, bước nửa sao)
 * Phạm vi: Tầng Giao diện (UI Component), dùng ở Trang của tôi (nhập) và thẻ dịch vụ ở trang đặt lịch (hiển thị điểm).
 * Giá trị là half_stars, số nguyên 1..10 (1 = 0,5 sao ... 10 = 5 sao); 0 hoặc null nghĩa là chưa đánh giá.
 * Ô nhập là MỘT phần tử role="slider" (0,5..5, bước 0,5): chạm nửa trái hoặc nửa phải một ngôi sao để chọn, phím mũi tên chỉnh ±0,5,
 * Home/End về 0,5 hoặc 5. Dựng bằng DOM API (không dùng innerHTML với dữ liệu ngoài).
 */

import { t } from "../locales/i18n.js";
import { formatAverage } from "../services/rating.service.js";

const STAR_PATH = "M12 2.5l2.9 6.1 6.6.8-4.9 4.6 1.3 6.6L12 17.3 6.1 20.6l1.3-6.6L2.5 9.4l6.6-.8z";
const SVG_NS = "http://www.w3.org/2000/svg";

/** Một ngôi sao SVG tô đầy `fill` (0, 0.5 hoặc 1) bằng cách cắt nửa trái */
function starSvg(fill, uid) {
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("class", "sr-star");
  const outline = document.createElementNS(SVG_NS, "path");
  outline.setAttribute("d", STAR_PATH);
  outline.setAttribute("class", "sr-star-bg");
  svg.appendChild(outline);
  if (fill > 0) {
    const clip = document.createElementNS(SVG_NS, "clipPath");
    clip.setAttribute("id", uid);
    const rect = document.createElementNS(SVG_NS, "rect");
    rect.setAttribute("x", "0");
    rect.setAttribute("y", "0");
    rect.setAttribute("width", fill >= 1 ? "24" : "12");
    rect.setAttribute("height", "24");
    clip.appendChild(rect);
    const on = document.createElementNS(SVG_NS, "path");
    on.setAttribute("d", STAR_PATH);
    on.setAttribute("class", "sr-star-on");
    on.setAttribute("clip-path", `url(#${uid})`);
    svg.append(clip, on);
  }
  return svg;
}

let seq = 0;

/** Năm ngôi sao hiển thị cho half_stars (0 = tất cả rỗng) */
function starsRow(halfStars) {
  const row = document.createElement("span");
  row.className = "sr-stars";
  for (let i = 0; i < 5; i++) {
    const fill = Math.max(0, Math.min(2, halfStars - i * 2)) / 2;
    row.appendChild(starSvg(fill, `sr-${(seq += 1)}`));
  }
  return row;
}

/**
 * Điểm trung bình dạng chip: "★ 4,7 (12)" hoặc "Chưa có đánh giá" khi chưa có lượt nào.
 * @param {{ count: number, average: number }|undefined} stat
 */
export function createRatingSummary(stat) {
  const root = document.createElement("span");
  root.className = "sr-summary";
  if (!stat || !stat.count) {
    root.classList.add("is-empty");
    root.textContent = t("rating.none");
    return root;
  }
  const star = starSvg(1, `sr-${(seq += 1)}`);
  const avg = formatAverage(stat.average);
  root.setAttribute("aria-label", t("rating.summaryLabel", { avg, n: stat.count }));
  root.append(star);
  const value = document.createElement("strong");
  value.textContent = avg;
  const count = document.createElement("span");
  count.className = "sr-count";
  count.textContent = `(${stat.count})`;
  root.append(value, count);
  return root;
}

/**
 * Ô nhập sao.
 * @param {{ value?: number, label: string, disabled?: boolean, onChange?: (halfStars: number) => (Promise<void>|void) }} options
 * @returns {{ root: HTMLElement, setValue: (halfStars: number) => void, setDisabled: (disabled: boolean) => void }}
 */
export function createStarInput({ value = 0, label, disabled = false, onChange = () => {} }) {
  const root = document.createElement("span");
  root.className = "sr-input";
  root.setAttribute("role", "slider");
  root.setAttribute("aria-label", label);
  root.setAttribute("aria-valuemin", "0.5");
  root.setAttribute("aria-valuemax", "5");
  root.tabIndex = disabled ? -1 : 0;

  let current = value || 0;
  let off = disabled;

  function paint() {
    root.replaceChildren(starsRow(current));
    root.setAttribute("aria-valuenow", current ? String(current / 2) : "0");
    root.setAttribute("aria-valuetext", current ? t("rating.valueText", { n: formatAverage(current / 2) }) : t("rating.notRated"));
    root.setAttribute("aria-disabled", String(off));
    root.classList.toggle("is-disabled", off);
    root.tabIndex = off ? -1 : 0;
  }

  function commit(next) {
    const clamped = Math.max(1, Math.min(10, next));
    if (off || clamped === current) return;
    current = clamped;
    paint();
    onChange(clamped);
  }

  root.addEventListener("click", (e) => {
    if (off) return;
    const rect = root.getBoundingClientRect();
    if (!rect.width) return;
    // 10 vùng bằng nhau: mỗi nửa ngôi sao là một mức
    const ratio = Math.min(0.999, Math.max(0, (e.clientX - rect.left) / rect.width));
    commit(Math.floor(ratio * 10) + 1);
  });

  root.addEventListener("keydown", (e) => {
    if (off) return;
    const step = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key];
    if (step) {
      e.preventDefault();
      commit((current || 0) + step);
    } else if (e.key === "Home") {
      e.preventDefault();
      commit(1);
    } else if (e.key === "End") {
      e.preventDefault();
      commit(10);
    }
  });

  paint();
  return {
    root,
    setValue(next) {
      current = next || 0;
      paint();
    },
    setDisabled(next) {
      off = Boolean(next);
      paint();
    }
  };
}
