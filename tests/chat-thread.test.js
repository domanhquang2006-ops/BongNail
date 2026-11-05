/**
 * Khung chat (components/chat-thread.js): hiển thị tin, ngày, tin lỗi giải mã, gửi bằng Enter, lỗi gửi, trạng thái chưa gửi được,
 * nạp tin cũ/mới, chống XSS. onSend/onLoadOlder được giả lập; DOM jsdom thật.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { createChatThread } from "../src/components/chat-thread.js";

const msg = (id, over = {}) => ({ id, mine: false, senderId: "u2", createdAt: `2026-11-05T0${Math.min(id, 9)}:00:00Z`, text: `tin ${id}`, failed: false, ...over });
const tick = () => new Promise((r) => setTimeout(r, 0));
const flush = async () => {
  for (let i = 0; i < 4; i++) await tick();
};

let thread;
const onSend = vi.fn();
const onLoadOlder = vi.fn();
const onBack = vi.fn();
const conv = { peerName: "Thu Hà", peerRole: "staff" };

const q = (sel) => document.querySelector(sel);
const texts = () => [...document.querySelectorAll(".ct-bubble")].map((n) => n.textContent);

function mount(opts = {}) {
  thread = createChatThread({ onSend, onLoadOlder, onBack: opts.noBack ? undefined : onBack, initials: (n) => n.slice(0, 2).toUpperCase() });
  document.body.appendChild(thread.root);
  thread.show(conv);
  return thread;
}
function type(text) {
  const input = q(".ct-input");
  input.value = text;
  input.dispatchEvent(new Event("input", { bubbles: true }));
  return input;
}
const press = (input, key, extra = {}) => input.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true, ...extra }));

beforeEach(() => {
  document.body.innerHTML = "";
  [onSend, onLoadOlder, onBack].forEach((fn) => fn.mockReset());
  onLoadOlder.mockResolvedValue(undefined);
});
afterEach(() => thread?.destroy());

describe("hiển thị", () => {
  it("show(): tên, vai trò, chữ cái đầu; đang tải; chưa có tin thì nhắn lời chào", () => {
    mount();
    expect(q(".ct-name").textContent).toBe("Thu Hà");
    expect(q(".ct-sub").textContent).toBe("Chuyên viên");
    expect(q(".ct-avatar").textContent).toBe("TH");
    expect(q(".ct-status").textContent).toContain("Đang tải");
    thread.setMessages([], false);
    expect(q(".ct-status").textContent).toContain("Chưa có tin nhắn");
    expect(q(".ct-older").hidden).toBe(true);
  });

  it("setMessages: bong bóng đúng phía (mine/theirs), có giờ, tách ngày; 'Xem tin cũ hơn' theo hasMore", () => {
    mount();
    thread.setMessages([msg(1, { createdAt: "2026-11-04T09:00:00Z" }), msg(2, { mine: true, createdAt: "2026-11-05T09:00:00Z" }), msg(3, { createdAt: "2026-11-05T10:00:00Z" })], true);
    const items = [...document.querySelectorAll(".ct-msg")];
    expect(items.map((li) => li.classList.contains("is-mine"))).toEqual([false, true, false]);
    expect(document.querySelectorAll(".ct-day")).toHaveLength(2);
    expect(items[0].querySelector(".ct-time").textContent).toMatch(/\d{2}:\d{2}/);
    expect(q(".ct-older").hidden).toBe(false);
    expect(thread.firstId()).toBe(1);
    expect(thread.lastId()).toBe(3);
  });

  it("tin giải mã lỗi hiện lời báo thay cho nội dung; nội dung HTML hiện như chữ, không tạo phần tử", () => {
    mount();
    thread.setMessages([msg(1, { failed: true, text: "" }), msg(2, { text: "<img src=x onerror=alert(1)><b>đậm</b>" })], false);
    expect(q(".ct-msg.is-failed .ct-bubble").textContent).toBe("Không giải mã được tin nhắn này.");
    expect(document.querySelector(".ct-bubble img")).toBeNull();
    expect(document.querySelector(".ct-bubble b")).toBeNull();
    expect(texts()[1]).toBe("<img src=x onerror=alert(1)><b>đậm</b>");
  });

  it("append: bỏ qua tin đã có, thêm tin mới; prepend: chèn tin cũ lên đầu đúng thứ tự", () => {
    mount();
    thread.setMessages([msg(3), msg(4)], true);
    thread.append([msg(4), msg(5)]);
    expect(texts()).toEqual(["tin 3", "tin 4", "tin 5"]);
    thread.prepend([msg(1), msg(2)], false);
    expect(texts()).toEqual(["tin 1", "tin 2", "tin 3", "tin 4", "tin 5"]);
    expect(q(".ct-older").hidden).toBe(true);
    expect(thread.firstId()).toBe(1);
    expect(thread.lastId()).toBe(5);
  });

  it("nút 'Xem tin cũ hơn' gọi onLoadOlder; nút quay lại gọi onBack; không truyền onBack thì ẩn nút", async () => {
    mount();
    thread.setMessages([msg(2)], true);
    q(".ct-older").click();
    await flush();
    expect(onLoadOlder).toHaveBeenCalledTimes(1);
    q(".ct-back").click();
    expect(onBack).toHaveBeenCalled();
    thread.destroy();
    mount({ noBack: true });
    expect(q(".ct-back").hidden).toBe(true);
  });

  it("load lỗi: hiện 'Không tải được' và nút Thử lại gọi lại", () => {
    mount();
    const retry = vi.fn();
    thread.setLoadFailed(retry);
    expect(q(".ct-status").textContent).toContain("Không tải được tin nhắn");
    q(".ct-retry").click();
    expect(retry).toHaveBeenCalledTimes(1);
  });
});

describe("gửi tin", () => {
  it("Enter gửi, ô nhập được xóa, tin mới hiện ở cuối; Shift+Enter không gửi", async () => {
    mount();
    thread.setMessages([msg(1)], false);
    onSend.mockResolvedValue({ success: true, message: msg(2, { mine: true, text: "xin chào" }) });
    const input = type("xin chào");
    press(input, "Enter", { shiftKey: true });
    await flush();
    expect(onSend).not.toHaveBeenCalled();
    press(input, "Enter");
    await flush();
    expect(onSend).toHaveBeenCalledWith("xin chào");
    expect(input.value).toBe("");
    expect(texts()).toEqual(["tin 1", "xin chào"]);
  });

  it("nút Gửi: tin rỗng/khoảng trắng bị chặn ngay ở giao diện, không gọi onSend", async () => {
    mount();
    type("   ");
    q(".ct-form").dispatchEvent(new Event("submit", { cancelable: true, bubbles: true }));
    await flush();
    expect(onSend).not.toHaveBeenCalled();
    expect(q(".ct-error").hidden).toBe(false);
    expect(q(".ct-error").textContent).toMatch(/nhập nội dung/);
  });

  it("gửi lỗi: giữ nguyên nội dung và hiện lời báo; gõ tiếp thì lời báo biến mất; đang gửi thì khóa nút (không gửi đôi)", async () => {
    mount();
    let resolve;
    onSend.mockReturnValueOnce(new Promise((r) => (resolve = r)));
    const input = type("nhanh quá");
    q(".ct-form").dispatchEvent(new Event("submit", { cancelable: true, bubbles: true }));
    expect(q(".ct-send").disabled).toBe(true);
    expect(q(".ct-send").textContent).toBe("Đang gửi...");
    q(".ct-form").dispatchEvent(new Event("submit", { cancelable: true, bubbles: true })); // bấm lần hai khi đang gửi
    resolve({ success: false, message: "Bạn gửi quá nhanh." });
    await flush();
    expect(onSend).toHaveBeenCalledTimes(1);
    expect(input.value).toBe("nhanh quá");
    expect(q(".ct-error").textContent).toBe("Bạn gửi quá nhanh.");
    expect(q(".ct-send").disabled).toBe(false);
    type("nhanh quá nha");
    expect(q(".ct-error").hidden).toBe(true);
  });

  it("chưa gửi được (đang chờ người kia bật chat): ô nhập và nút bị khóa, hiện lời giải thích; có thể mở lại", async () => {
    mount();
    thread.setCanSend(false, "Đang chờ Thu Hà bật chat mã hóa.");
    expect(q(".ct-input").disabled).toBe(true);
    expect(q(".ct-send").disabled).toBe(true);
    expect(q(".ct-note").hidden).toBe(false);
    expect(q(".ct-note").textContent).toContain("Thu Hà");
    q(".ct-form").dispatchEvent(new Event("submit", { cancelable: true, bubbles: true }));
    await flush();
    expect(onSend).not.toHaveBeenCalled();
    thread.setCanSend(true);
    expect(q(".ct-input").disabled).toBe(false);
    expect(q(".ct-note").hidden).toBe(true);
  });

  it("đếm ký tự chỉ hiện khi gần giới hạn 4000", () => {
    mount();
    type("ngắn");
    expect(q(".ct-count").textContent).toBe("");
    type("x".repeat(3300));
    expect(q(".ct-count").textContent).toBe("3300/4000");
  });
});
