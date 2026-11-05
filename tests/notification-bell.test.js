/**
 * Chuông thông báo (components/notification-bell.js): số chưa đọc, danh sách, trạng thái trống/lỗi, đánh dấu đã đọc,
 * link an toàn, chống XSS, mở/đóng bằng bàn phím, hủy đăng ký.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

const fetchNotifications = vi.fn();
const fetchUnreadCount = vi.fn();
const markNotificationsRead = vi.fn();

vi.mock("../src/core/config.js", async (importOriginal) => ({ ...(await importOriginal()), isRemote: () => true }));
vi.mock("../src/repositories/remote.repository.js", async (importOriginal) => ({
  ...(await importOriginal()),
  fetchNotifications: (...a) => fetchNotifications(...a),
  fetchUnreadCount: (...a) => fetchUnreadCount(...a),
  remoteApi: { markNotificationsRead: (...a) => markNotificationsRead(...a) }
}));

const { createNotificationBell } = await import("../src/components/notification-bell.js");
const { notificationService } = await import("../src/services/notification.service.js");

const item = (id, over = {}) => ({ id, kind: "booking_new", title: `Tiêu đề ${id}`, body: `Nội dung ${id}`, link: "/me", read: false, createdAt: new Date().toISOString(), ...over });
const tick = () => new Promise((r) => setTimeout(r, 0));
const flush = async () => {
  for (let i = 0; i < 6; i++) await tick();
};

let bell;
async function mount(items, unread = items.filter((i) => !i.read).length) {
  fetchNotifications.mockResolvedValue(items);
  fetchUnreadCount.mockResolvedValue(unread);
  bell = createNotificationBell();
  document.body.appendChild(bell.root);
  await flush();
  return bell;
}

beforeEach(() => {
  notificationService._reset();
  document.body.innerHTML = "";
  [fetchNotifications, fetchUnreadCount, markNotificationsRead].forEach((fn) => fn.mockReset());
  markNotificationsRead.mockResolvedValue(1);
});

afterEach(() => {
  bell?.destroy();
  bell = null;
  notificationService._reset();
});

describe("chuông thông báo", () => {
  it("hiện số chưa đọc trên chuông, nhãn đọc màn hình kèm số; 99+ khi quá lớn; ẩn khi bằng 0", async () => {
    await mount([item(2), item(1, { read: true })], 1);
    const badge = document.querySelector(".nb-badge");
    expect(badge.hidden).toBe(false);
    expect(badge.textContent).toBe("1");
    expect(document.querySelector(".nb-btn").getAttribute("aria-label")).toBe("Thông báo, 1 chưa đọc");

    bell.destroy();
    notificationService._reset();
    await mount([item(3)], 150);
    expect(document.querySelector(".nb-badge").textContent).toBe("99+");

    bell.destroy();
    notificationService._reset();
    await mount([item(4, { read: true })], 0);
    expect(document.querySelector(".nb-badge").hidden).toBe(true);
    expect(document.querySelector(".nb-btn").getAttribute("aria-label")).toBe("Thông báo");
    expect(document.querySelector(".nb-markall").hidden).toBe(true);
  });

  it("mở bảng: liệt kê thông báo mới nhất trước, dòng chưa đọc có dấu, link đúng", async () => {
    await mount([item(2, { link: "/staff/" }), item(1, { read: true, link: "/me" })]);
    const panel = document.querySelector(".nb-panel");
    expect(panel.hidden).toBe(true);
    document.querySelector(".nb-btn").click();
    expect(panel.hidden).toBe(false);
    expect(document.querySelector(".nb-btn").getAttribute("aria-expanded")).toBe("true");

    const rows = [...document.querySelectorAll(".nb-item")];
    expect(rows).toHaveLength(2);
    expect(rows[0].classList.contains("is-unread")).toBe(true);
    expect(rows[1].classList.contains("is-unread")).toBe(false);
    expect(rows[0].getAttribute("href")).toBe("/staff/");
    expect(rows[0].querySelector(".nb-item-title").textContent).toBe("Tiêu đề 2");
    expect(rows[0].querySelector(".nb-item-text").textContent).toBe("Nội dung 2");
    expect(rows[0].querySelector(".nb-time").textContent).toBe("vừa xong");
  });

  it("bấm một thông báo chưa đọc thì đánh dấu đã đọc; thông báo đã đọc thì không gọi server", async () => {
    await mount([item(2), item(1, { read: true })]);
    document.querySelector(".nb-btn").click();
    const rows = [...document.querySelectorAll(".nb-item")];
    rows[1].addEventListener("click", (e) => e.preventDefault());
    rows[1].click();
    expect(markNotificationsRead).not.toHaveBeenCalled();

    rows[0].addEventListener("click", (e) => e.preventDefault());
    rows[0].click();
    await flush();
    expect(markNotificationsRead).toHaveBeenCalledWith([2]);
    expect(document.querySelector(".nb-badge").hidden).toBe(true);
  });

  it("'Đánh dấu đã đọc' xử lý tất cả", async () => {
    await mount([item(3), item(2), item(1, { read: true })]);
    document.querySelector(".nb-btn").click();
    document.querySelector(".nb-markall").click();
    await flush();
    expect(markNotificationsRead).toHaveBeenCalledWith(null);
    expect(document.querySelectorAll(".nb-item.is-unread")).toHaveLength(0);
    expect(document.querySelector(".nb-badge").hidden).toBe(true);
  });

  it("trống: có lời nhắn; lỗi tải: có nút Thử lại tải lại dữ liệu", async () => {
    await mount([], 0);
    document.querySelector(".nb-btn").click();
    expect(document.querySelector(".nb-empty").textContent).toBe("Chưa có thông báo nào.");

    bell.destroy();
    notificationService._reset();
    fetchNotifications.mockRejectedValue(new Error("mạng"));
    fetchUnreadCount.mockRejectedValue(new Error("mạng"));
    bell = createNotificationBell();
    document.body.appendChild(bell.root);
    await flush();
    expect(document.querySelector(".nb-empty").textContent).toBe("Không tải được thông báo.");
    fetchNotifications.mockResolvedValue([item(1)]);
    fetchUnreadCount.mockResolvedValue(1);
    document.querySelector(".nb-retry").click();
    await flush();
    expect(document.querySelectorAll(".nb-item")).toHaveLength(1);
  });

  it("link ngoài hoặc nguy hiểm không thành liên kết; nội dung HTML được hiện như chữ", async () => {
    await mount([item(2, { link: "https://evil.example", title: "<img src=x onerror=alert(1)>", body: "<b>đậm</b>" }), item(1, { link: "javascript:alert(1)" })]);
    document.querySelector(".nb-btn").click();
    const rows = [...document.querySelectorAll(".nb-item")];
    expect(rows.every((r) => r.tagName === "DIV")).toBe(true);
    expect(rows[0].querySelector("img")).toBeNull();
    expect(rows[0].querySelector(".nb-item-title").textContent).toBe("<img src=x onerror=alert(1)>");
    expect(rows[0].querySelector("b")).toBeNull();
  });

  describe("đến đúng bài/bình luận", () => {
    const postNote = (id, staff = "stf_001", over = {}) =>
      item(id, { kind: "post_comment", link: `/team?s=${staff}`, data: { postId: "p1", commentId: "c1" }, ...over });
    afterEach(() => window.history.pushState(null, "", "/"));

    it("thông báo về bài đăng có link trỏ thẳng tới bài và bình luận", async () => {
      await mount([postNote(1)]);
      document.querySelector(".nb-btn").click();
      expect(document.querySelector(".nb-item").getAttribute("href")).toBe("/team?s=stf_001&post=p1&comment=c1");
    });

    it("đang ở đúng trang thợ đó: chặn tải lại, đổi địa chỉ, báo cho trang qua sự kiện và đóng bảng; vẫn đánh dấu đã đọc", async () => {
      window.history.pushState(null, "", "/team?s=stf_001");
      await mount([postNote(1)]);
      document.querySelector(".nb-btn").click();
      const received = vi.fn();
      window.addEventListener("bb:notify-open", (e) => received(e.detail), { once: true });
      const row = document.querySelector(".nb-item");
      const ev = new MouseEvent("click", { bubbles: true, cancelable: true });
      row.dispatchEvent(ev);
      await flush();
      expect(ev.defaultPrevented).toBe(true);
      expect(window.location.search).toBe("?s=stf_001&post=p1&comment=c1");
      expect(received).toHaveBeenCalledWith({ postId: "p1", commentId: "c1" });
      expect(document.querySelector(".nb-panel").hidden).toBe(true);
      expect(markNotificationsRead).toHaveBeenCalledWith([1]);
    });

    it("trang thợ khác hoặc trang khác: để trình duyệt chuyển trang bình thường", async () => {
      window.history.pushState(null, "", "/team?s=stf_002");
      await mount([postNote(1, "stf_001"), item(2, { link: "/me" })]);
      document.querySelector(".nb-btn").click();
      const events = vi.fn();
      window.addEventListener("bb:notify-open", events, { once: true });
      for (const row of document.querySelectorAll(".nb-item")) {
        const ev = new MouseEvent("click", { bubbles: true, cancelable: true });
        row.addEventListener("click", (e) => e.preventDefault()); // jsdom không điều hướng; chỉ chặn để khỏi báo lỗi
        row.dispatchEvent(ev);
      }
      expect(events).not.toHaveBeenCalled();
      expect(window.location.search).toBe("?s=stf_002");
    });
  });

  it("Escape và bấm ra ngoài đóng bảng; bấm trong bảng không đóng", async () => {
    await mount([item(1)]);
    const btn = document.querySelector(".nb-btn");
    const panel = document.querySelector(".nb-panel");
    btn.click();
    expect(panel.hidden).toBe(false);
    panel.click();
    expect(panel.hidden).toBe(false);
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    expect(panel.hidden).toBe(true);
    expect(btn.getAttribute("aria-expanded")).toBe("false");

    btn.click();
    document.body.click();
    expect(panel.hidden).toBe(true);
  });

  it("destroy gỡ khỏi trang và dừng đăng ký (không còn tải lại)", async () => {
    await mount([item(1)]);
    const calls = fetchNotifications.mock.calls.length;
    bell.destroy();
    expect(document.querySelector(".nb")).toBeNull();
    await notificationService.refresh();
    expect(fetchNotifications.mock.calls.length).toBe(calls);
    bell = null;
  });
});
