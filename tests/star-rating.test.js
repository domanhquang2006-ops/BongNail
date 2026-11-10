/**
 * Đánh giá sao (components/star-rating.js): ô nhập bước nửa sao (bấm nửa trái/phải, bàn phím, đọc màn hình), vẽ sao đầy/nửa/rỗng,
 * chip điểm trung bình "★ 4,7 (12)". DOM jsdom thật.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { createStarInput, createRatingSummary } from "../src/components/star-rating.js";

beforeEach(() => {
  document.body.innerHTML = "";
});

/** jsdom không có bố cục: giả lập ô rộng 100px bắt đầu từ x = 0 để bấm theo tọa độ */
function mountInput(options) {
  const input = createStarInput({ label: "Đánh giá Gội đầu", ...options });
  document.body.appendChild(input.root);
  input.root.getBoundingClientRect = () => ({ left: 0, width: 100, top: 0, height: 28 });
  return input;
}
const clickAt = (root, x) => root.dispatchEvent(new MouseEvent("click", { bubbles: true, clientX: x }));
const key = (root, k) => root.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true, cancelable: true }));
const clipWidths = (root) => [...root.querySelectorAll("clipPath rect")].map((r) => r.getAttribute("width"));

describe("ô nhập sao", () => {
  it("là một thanh trượt có nhãn, giá trị 0,5 đến 5; chưa đánh giá thì hiện 5 sao rỗng và đọc 'Chưa đánh giá'", () => {
    const { root } = mountInput();
    expect(root.getAttribute("role")).toBe("slider");
    expect(root.getAttribute("aria-label")).toBe("Đánh giá Gội đầu");
    expect(root.getAttribute("aria-valuemin")).toBe("0.5");
    expect(root.getAttribute("aria-valuemax")).toBe("5");
    expect(root.getAttribute("aria-valuenow")).toBe("0");
    expect(root.getAttribute("aria-valuetext")).toBe("Chưa đánh giá");
    expect(root.querySelectorAll(".sr-star")).toHaveLength(5);
    expect(root.querySelectorAll(".sr-star-on")).toHaveLength(0);
    expect(root.tabIndex).toBe(0);
  });

  it("vẽ đúng sao đầy và nửa sao: 3 nửa sao = 1,5 sao (một đầy, một nửa), 9 = 4,5 sao", () => {
    const { root, setValue } = mountInput({ value: 3 });
    expect(root.querySelectorAll(".sr-star-on")).toHaveLength(2);
    expect(clipWidths(root)).toEqual(["24", "12"]);
    expect(root.getAttribute("aria-valuenow")).toBe("1.5");
    expect(root.getAttribute("aria-valuetext")).toBe("1,5 trên 5 sao");

    setValue(9);
    expect(root.querySelectorAll(".sr-star-on")).toHaveLength(5);
    expect(clipWidths(root)).toEqual(["24", "24", "24", "24", "12"]);
    expect(root.getAttribute("aria-valuetext")).toBe("4,5 trên 5 sao");

    setValue(10);
    expect(clipWidths(root)).toEqual(["24", "24", "24", "24", "24"]);
  });

  it("bấm theo tọa độ: mỗi nửa ngôi sao là một mức (10 vùng bằng nhau)", () => {
    const onChange = vi.fn();
    const { root } = mountInput({ onChange });
    clickAt(root, 5); // nửa trái sao 1
    clickAt(root, 15); // nửa phải sao 1
    clickAt(root, 25); // nửa trái sao 2
    clickAt(root, 99); // nửa phải sao 5
    expect(onChange.mock.calls.map((c) => c[0])).toEqual([1, 2, 3, 10]);
    expect(root.getAttribute("aria-valuenow")).toBe("5");
  });

  it("bấm lại đúng mức hiện tại thì không báo thay đổi", () => {
    const onChange = vi.fn();
    const { root } = mountInput({ value: 4, onChange });
    clickAt(root, 35); // vùng thứ 4 = mức 4
    expect(onChange).not.toHaveBeenCalled();
  });

  it("bàn phím: mũi tên ±0,5 sao, Home về 0,5, End về 5; không vượt giới hạn", () => {
    const onChange = vi.fn();
    const { root } = mountInput({ value: 8, onChange });
    key(root, "ArrowRight");
    key(root, "ArrowRight");
    key(root, "ArrowRight"); // đã 10, không tăng nữa
    key(root, "Home");
    key(root, "ArrowLeft"); // đã 1, không giảm nữa
    key(root, "End");
    expect(onChange.mock.calls.map((c) => c[0])).toEqual([9, 10, 1, 10]);
  });

  it("khóa (disabled): không bấm được, không dùng được phím, báo cho trình đọc màn hình, không nhận tab", () => {
    const onChange = vi.fn();
    const { root, setDisabled } = mountInput({ value: 6, disabled: true, onChange });
    clickAt(root, 95);
    key(root, "ArrowRight");
    expect(onChange).not.toHaveBeenCalled();
    expect(root.getAttribute("aria-disabled")).toBe("true");
    expect(root.tabIndex).toBe(-1);
    expect(root.classList.contains("is-disabled")).toBe(true);

    setDisabled(false);
    expect(root.tabIndex).toBe(0);
    clickAt(root, 95);
    expect(onChange).toHaveBeenCalledWith(10);
  });
});

describe("chip điểm trung bình", () => {
  it("hiện sao, điểm một chữ số thập phân theo ngôn ngữ và số lượt; có nhãn đọc màn hình", () => {
    const el = createRatingSummary({ count: 12, average: 4.7 });
    expect(el.querySelector("strong").textContent).toBe("4,7");
    expect(el.querySelector(".sr-count").textContent).toBe("(12)");
    expect(el.querySelectorAll(".sr-star-on")).toHaveLength(1);
    expect(el.getAttribute("aria-label")).toBe("Điểm trung bình 4,7 trên 5, 12 lượt đánh giá");
  });

  it("5 sao tròn vẫn hiện 5,0; chưa có lượt nào (hoặc thiếu dữ liệu) hiện 'Chưa có đánh giá'", () => {
    expect(createRatingSummary({ count: 3, average: 5 }).querySelector("strong").textContent).toBe("5,0");
    for (const stat of [undefined, null, { count: 0, average: 0 }]) {
      const empty = createRatingSummary(stat);
      expect(empty.textContent).toBe("Chưa có đánh giá");
      expect(empty.classList.contains("is-empty")).toBe(true);
      expect(empty.querySelector(".sr-star")).toBeNull();
    }
  });
});
