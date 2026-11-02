/**
 * Toast: thông báo thường và nút hành động tùy chọn (dùng cho "Bắt đầu lại" của bản nháp đặt lịch).
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { toast } from "../src/components/toast.js";

beforeEach(() => {
  document.body.innerHTML = "";
  toast.init();
});

describe("toast", () => {
  it("hiện nội dung và không có nút hành động khi không truyền options", () => {
    toast.show("Xin chào", "info", 100000);
    expect(document.querySelector(".toast span").textContent).toBe("Xin chào");
    expect(document.querySelector(".toast-action")).toBeNull();
  });

  it("có nút hành động: bấm gọi onAction và đóng toast", () => {
    vi.useFakeTimers();
    const onAction = vi.fn();
    toast.show("Đã khôi phục", "info", 100000, { actionLabel: "Bắt đầu lại", onAction });
    const btn = document.querySelector(".toast-action");
    expect(btn.textContent).toBe("Bắt đầu lại");
    btn.click();
    expect(onAction).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(300);
    expect(document.querySelector(".toast")).toBeNull();
    vi.useRealTimers();
  });

  it("thiếu onAction thì không vẽ nút", () => {
    toast.show("x", "info", 100000, { actionLabel: "Bấm" });
    expect(document.querySelector(".toast-action")).toBeNull();
  });
});
