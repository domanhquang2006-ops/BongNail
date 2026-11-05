/**
 * Thông báo trong app (services/notification.service.js): lọc link, thời gian tương đối, polling dùng chung,
 * đánh dấu đã đọc (hiện ngay, lỗi thì tải lại), xóa trạng thái khi không còn ai đăng ký.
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

const { notificationService, safeLink, notificationTarget, timeAgo, POLL_MS, LIST_LIMIT } = await import("../src/services/notification.service.js");

const item = (id, over = {}) => ({ id, kind: "booking_new", title: `Tiêu đề ${id}`, body: "", link: "/me", read: false, createdAt: "2026-11-04T01:00:00Z", ...over });
const tick = () => new Promise((r) => setTimeout(r, 0));
const flush = async () => {
  for (let i = 0; i < 6; i++) await tick();
};

beforeEach(() => {
  notificationService._reset();
  [fetchNotifications, fetchUnreadCount, markNotificationsRead].forEach((fn) => fn.mockReset());
  fetchNotifications.mockResolvedValue([item(2), item(1, { read: true })]);
  fetchUnreadCount.mockResolvedValue(1);
  markNotificationsRead.mockResolvedValue(1);
});

afterEach(() => {
  notificationService._reset();
  vi.useRealTimers();
});

describe("safeLink", () => {
  it("chỉ nhận đường dẫn nội bộ", () => {
    ["/me", "/team?s=stf_001", "/staff/", "/admin/appointments", "/me#vouchers"].forEach((ok) => expect(safeLink(ok)).toBe(ok));
    ["//evil.com", "https://evil.com", "javascript:alert(1)", "", null, undefined, "/ a b", "/\\evil", "me"].forEach((bad) => expect(safeLink(bad)).toBe(""));
  });
});

describe("notificationTarget", () => {
  it("thông báo về bài đăng trỏ thẳng tới bài và bình luận; không có commentId thì chỉ trỏ tới bài", () => {
    expect(notificationTarget({ link: "/team?s=stf_001", data: { postId: "p1", commentId: "c1" } })).toBe("/team?s=stf_001&post=p1&comment=c1");
    expect(notificationTarget({ link: "/team?s=stf_001", data: { postId: "p1" } })).toBe("/team?s=stf_001&post=p1");
    expect(notificationTarget({ link: "/team?s=stf_001", data: { postId: "p1", commentId: "c1", parentId: "c0" } })).toBe("/team?s=stf_001&post=p1&comment=c1");
  });

  it("không có postId, link không phải trang thợ hoặc link không an toàn thì giữ nguyên (hoặc rỗng)", () => {
    expect(notificationTarget({ link: "/team?s=stf_001", data: { k: "x" } })).toBe("/team?s=stf_001");
    expect(notificationTarget({ link: "/team?s=stf_001" })).toBe("/team?s=stf_001");
    expect(notificationTarget({ link: "/me", data: { postId: "p1" } })).toBe("/me");
    expect(notificationTarget({ link: "/chat?c=abc", data: { conversationId: "abc" } })).toBe("/chat?c=abc");
    expect(notificationTarget({ link: "https://evil.example/team?s=x", data: { postId: "p1" } })).toBe("");
    expect(notificationTarget({ link: "/team", data: { postId: "p1" } })).toBe("/team");
    expect(notificationTarget(null)).toBe("");
  });

  it("mã bài chứa ký tự đặc biệt được mã hóa trong đường dẫn", () => {
    expect(notificationTarget({ link: "/team?s=stf_001", data: { postId: "a&b=1" } })).toBe("/team?s=stf_001&post=a%26b%3D1");
  });
});

describe("timeAgo", () => {
  const now = Date.parse("2026-11-04T10:00:00Z");
  it("tiếng Việt và tiếng Anh theo khoảng cách", () => {
    expect(timeAgo("2026-11-04T09:59:50Z", now, "vi")).toBe("vừa xong");
    expect(timeAgo("2026-11-04T09:59:50Z", now, "en")).toBe("just now");
    expect(timeAgo("2026-11-04T09:55:00Z", now, "vi")).toContain("5 phút");
    expect(timeAgo("2026-11-04T07:00:00Z", now, "vi")).toContain("3 giờ");
    expect(timeAgo("2026-11-02T10:00:00Z", now, "en")).toBe("2 days ago");
  });
  it("thời gian sai trả chuỗi rỗng", () => {
    expect(timeAgo("không phải ngày", now, "vi")).toBe("");
    expect(timeAgo(undefined, now, "vi")).toBe("");
  });
});

describe("subscribe và polling", () => {
  it("gọi ngay với trạng thái rỗng, rồi nhận danh sách và số chưa đọc; tải đúng giới hạn", async () => {
    const seen = [];
    notificationService.subscribe((s) => seen.push(s));
    expect(seen[0]).toMatchObject({ loaded: false, unread: 0, items: [] });
    await flush();
    const last = seen.at(-1);
    expect(last).toMatchObject({ loaded: true, error: false, unread: 1 });
    expect(last.items.map((i) => i.id)).toEqual([2, 1]);
    expect(fetchNotifications).toHaveBeenCalledWith(LIST_LIMIT);
  });

  it("nhiều chuông cùng trang dùng chung một lần tải", async () => {
    notificationService.subscribe(() => {});
    notificationService.subscribe(() => {});
    await flush();
    expect(fetchNotifications).toHaveBeenCalledTimes(1);
  });

  it("lỗi mạng: loaded=true, error=true và giữ danh sách cũ", async () => {
    const seen = [];
    notificationService.subscribe((s) => seen.push(s));
    await flush();
    fetchNotifications.mockRejectedValueOnce(new Error("mạng"));
    await notificationService.refresh();
    const last = seen.at(-1);
    expect(last).toMatchObject({ loaded: true, error: true });
    expect(last.items).toHaveLength(2);
  });

  it("hỏi lại theo chu kỳ khi tab hiện, bỏ qua khi tab ẩn; ngừng khi hủy đăng ký", async () => {
    vi.useFakeTimers();
    const off = notificationService.subscribe(() => {});
    await vi.advanceTimersByTimeAsync(10);
    expect(fetchNotifications).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(POLL_MS);
    expect(fetchNotifications).toHaveBeenCalledTimes(2);

    const hidden = vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
    await vi.advanceTimersByTimeAsync(POLL_MS);
    expect(fetchNotifications).toHaveBeenCalledTimes(2);
    hidden.mockRestore();

    off();
    await vi.advanceTimersByTimeAsync(POLL_MS * 2);
    expect(fetchNotifications).toHaveBeenCalledTimes(2);
  });

  it("hủy đăng ký cuối cùng xóa dữ liệu; kết quả tải muộn của người cũ không lọt sang người mới", async () => {
    let release;
    fetchNotifications.mockImplementationOnce(() => new Promise((resolve) => (release = () => resolve([item(9)]))));
    const first = vi.fn();
    const off = notificationService.subscribe(first);
    off(); // đăng xuất trong lúc đang tải
    release();
    await flush();

    const second = [];
    fetchNotifications.mockResolvedValue([item(5)]);
    notificationService.subscribe((s) => second.push(s));
    expect(second[0]).toMatchObject({ loaded: false, items: [], unread: 0 });
    await flush();
    expect(second.at(-1).items.map((i) => i.id)).toEqual([5]);
  });
});

describe("đánh dấu đã đọc", () => {
  it("markRead: hiện ngay, giảm số chưa đọc, gọi server đúng id; dòng đã đọc không làm gì", async () => {
    const seen = [];
    notificationService.subscribe((s) => seen.push(s));
    await flush();

    await notificationService.markRead([2]);
    expect(markNotificationsRead).toHaveBeenCalledWith([2]);
    expect(seen.at(-1).unread).toBe(0);
    expect(seen.at(-1).items.find((i) => i.id === 2).read).toBe(true);

    markNotificationsRead.mockClear();
    await notificationService.markRead([1]); // đã đọc từ trước
    expect(markNotificationsRead).not.toHaveBeenCalled();
  });

  it("lần tải đã bắt đầu trước khi đánh dấu (còn dữ liệu cũ) không ghi đè kết quả vừa đánh dấu", async () => {
    const seen = [];
    notificationService.subscribe((s) => seen.push(s));
    await flush();

    let release;
    fetchNotifications.mockImplementationOnce(() => new Promise((resolve) => (release = () => resolve([item(2), item(1, { read: true })]))));
    const stale = notificationService.refresh(); // dữ liệu cũ vẫn ghi dòng 2 là chưa đọc
    await tick();
    await notificationService.markRead([2]);
    release();
    await stale;
    expect(seen.at(-1).unread).toBe(0);
    expect(seen.at(-1).items.find((i) => i.id === 2).read).toBe(true);
  });

  it("server lỗi: tải lại để đúng thực tế", async () => {
    notificationService.subscribe(() => {});
    await flush();
    markNotificationsRead.mockRejectedValueOnce(new Error("mạng"));
    await notificationService.markRead([2]);
    expect(fetchNotifications.mock.calls.length).toBeGreaterThanOrEqual(2);
  });

  it("markAllRead: gọi server với null và xóa số chưa đọc; không còn gì chưa đọc thì không gọi", async () => {
    const seen = [];
    notificationService.subscribe((s) => seen.push(s));
    await flush();
    await notificationService.markAllRead();
    expect(markNotificationsRead).toHaveBeenCalledWith(null);
    expect(seen.at(-1).unread).toBe(0);
    expect(seen.at(-1).items.every((i) => i.read)).toBe(true);

    markNotificationsRead.mockClear();
    await notificationService.markAllRead();
    expect(markNotificationsRead).not.toHaveBeenCalled();
  });
});
