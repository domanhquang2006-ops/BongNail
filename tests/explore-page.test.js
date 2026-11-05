/**
 * Trang Khám phá (pages/explore.page.js): bảng tin bài của thợ — khung chờ, thẻ bài, số tim/bình luận vá tại chỗ,
 * "Xem thêm" theo mốc thời gian, thả tim cần đăng nhập, lỗi/trống/demo, không vẽ lại thừa.
 * Dịch vụ và store được giả lập; DOM jsdom thật.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";

let remote = true;
let account = null;
const STAFF = [
  { id: "stf_001", fullName: "Nguyễn Thị Ánh", position: "Chuyên viên Nail", status: "active", isDeleted: false, avatarUrl: "" },
  { id: "stf_002", fullName: "Lê Hoàng Yến", position: "Nail Master", status: "inactive", isDeleted: false, avatarUrl: "" }
];
const loadFeed = vi.fn();
const loadStats = vi.fn();
const toggleLike = vi.fn();

vi.mock("../src/core/config.js", async (importOriginal) => ({ ...(await importOriginal()), isRemote: () => remote }));
vi.mock("../src/core/store.js", () => ({ store: { staff: { getAll: () => STAFF } } }));
vi.mock("../src/services/account.service.js", () => ({
  getAccount: () => account,
  getAccountStatus: () => "ready",
  refreshAccount: vi.fn(),
  onAccountChange: vi.fn(),
  startAccount: vi.fn().mockResolvedValue(null)
}));
vi.mock("../src/services/social.service.js", async (importOriginal) => ({
  ...(await importOriginal()),
  socialService: { loadFeed: (...a) => loadFeed(...a) }
}));
vi.mock("../src/services/interaction.service.js", async (importOriginal) => ({
  ...(await importOriginal()),
  interactionService: { loadStats: (...a) => loadStats(...a), toggleLike: (...a) => toggleLike(...a) }
}));

const { ExplorePage } = await import("../src/pages/explore.page.js");

const tick = () => new Promise((r) => setTimeout(r, 0));
const flush = async () => {
  for (let i = 0; i < 6; i++) await tick();
};
const post = (id, over = {}) => ({ id, staffId: "stf_001", imagePath: `assets/images/${id}.jpg`, caption: `Chú thích ${id}`, createdAt: `2026-11-0${id.slice(-1)}T05:00:00Z`, ...over });
const STATS = { p3: { likeCount: 3, commentCount: 2, likedByMe: true }, p2: { likeCount: 0, commentCount: 0, likedByMe: false } };

function mount() {
  document.body.innerHTML = '<main id="explore-root"></main>';
  const page = new ExplorePage(document.getElementById("explore-root"));
  page.accountUI = { openAuthModal: vi.fn() };
  return page;
}

async function started(posts = [post("p3"), post("p2")], hasMore = false) {
  loadFeed.mockResolvedValueOnce({ success: true, posts, hasMore });
  const page = mount();
  await page.start();
  await flush();
  return page;
}

beforeEach(() => {
  remote = true;
  account = null;
  [loadFeed, loadStats, toggleLike].forEach((fn) => fn.mockReset());
  loadStats.mockResolvedValue({ success: true, stats: STATS });
});

describe("bảng tin Khám phá", () => {
  it("trước khi tải xong hiện khung chờ; sau đó hiện thẻ bài mới nhất trước kèm tên thợ, ảnh, chú thích", async () => {
    let resolveFeed;
    loadFeed.mockReturnValueOnce(new Promise((r) => (resolveFeed = r)));
    const page = mount();
    const started = page.start();
    expect(document.querySelectorAll(".ex-card .sh-skeleton").length).toBeGreaterThan(0);
    resolveFeed({ success: true, posts: [post("p3"), post("p2")], hasMore: false });
    await started;
    await flush();
    const cards = document.querySelectorAll(".ex-card");
    expect(cards).toHaveLength(2);
    expect(cards[0].getAttribute("data-post-id")).toBe("p3");
    expect(cards[0].querySelector(".ex-name").textContent).toBe("Nguyễn Thị Ánh");
    expect(cards[0].querySelector(".ex-pos").textContent).toBe("Chuyên viên Nail");
    expect(cards[0].querySelector(".ex-cap").textContent).toBe("Chú thích p3");
    expect(cards[0].querySelector(".ex-media img").getAttribute("src")).toBe("/assets/images/p3.jpg");
    expect(document.querySelector(".sh-skeleton")).toBeNull();
  });

  it("liên kết: tên thợ sang hồ sơ, ảnh và số bình luận sang đúng bài (deep link); bài của thợ đã ẩn không hiện", async () => {
    await started([post("p3"), post("p2", { staffId: "stf_002" })]);
    expect(document.querySelectorAll(".ex-card")).toHaveLength(1);
    const card = document.querySelector(".ex-card");
    expect(card.querySelector(".ex-author").getAttribute("href")).toBe("/team?s=stf_001");
    expect(card.querySelector(".ex-media").getAttribute("href")).toBe("/team?s=stf_001&post=p3");
    expect(card.querySelector("[data-comments]").getAttribute("href")).toBe("/team?s=stf_001&post=p3");
  });

  it("số tim và bình luận về sau: trước đó hiện –, khi về chỉ đổi con số, ảnh không bị tạo lại", async () => {
    let resolveStats;
    loadStats.mockReturnValueOnce(new Promise((r) => (resolveStats = r)));
    loadFeed.mockResolvedValueOnce({ success: true, posts: [post("p3"), post("p2")], hasMore: false });
    const page = mount();
    page.start(); // không đợi: start() chờ số liệu, mà số liệu đang bị giữ lại để xem trạng thái "–"
    await flush();
    const img = document.querySelector(".ex-media img");
    expect(document.querySelector("[data-like] span").textContent).toBe("–");
    expect(document.querySelector("[data-comments] span").textContent).toBe("–");
    expect(page.statsChain).toBeTruthy();

    resolveStats({ success: true, stats: STATS });
    await flush();
    expect(loadStats).toHaveBeenCalledWith(["p3", "p2"]);
    expect(document.querySelector("[data-like] span").textContent).toBe("3");
    expect(document.querySelector("[data-comments] span").textContent).toBe("2");
    expect(document.querySelector("[data-like]").getAttribute("aria-pressed")).toBe("true");
    expect(document.querySelector(".ex-media img")).toBe(img);
  });

  it("vẽ lại khi nội dung không đổi thì bỏ qua (ảnh giữ nguyên); nội dung đổi thì vẫn vẽ lại", async () => {
    const page = await started();
    const img = document.querySelector(".ex-media img");
    page.render();
    page.render();
    expect(document.querySelector(".ex-media img")).toBe(img);
    page.posts = [post("p3", { caption: "Đã sửa chú thích" }), post("p2")];
    page.render();
    expect(document.querySelector(".ex-cap").textContent).toBe("Đã sửa chú thích");
  });
});

describe("Xem thêm (phân trang theo mốc thời gian)", () => {
  it("còn trang sau thì có nút; bấm nạp trang cũ hơn từ mốc của bài cuối, nối vào cuối, ảnh cũ không bị tạo lại; hết thì mất nút", async () => {
    await started([post("p3"), post("p2")], true);
    const img = document.querySelector(".ex-media img");
    expect(document.querySelector("[data-more]").textContent).toBe("Xem thêm");

    loadFeed.mockResolvedValueOnce({ success: true, posts: [post("p1")], hasMore: false });
    loadStats.mockResolvedValueOnce({ success: true, stats: { p1: { likeCount: 1, commentCount: 0, likedByMe: false } } });
    document.querySelector("[data-more]").click();
    await flush();
    expect(loadFeed).toHaveBeenLastCalledWith("2026-11-02T05:00:00Z");
    expect([...document.querySelectorAll(".ex-card")].map((c) => c.getAttribute("data-post-id"))).toEqual(["p3", "p2", "p1"]);
    expect(document.querySelector(".ex-media img")).toBe(img);
    expect(loadStats).toHaveBeenLastCalledWith(["p1"]); // chỉ tải số liệu cho bài mới
    expect(document.querySelector("[data-more]")).toBeNull();
  });

  it("nạp thêm lỗi: báo lỗi, giữ nút để thử lại và giữ các bài đã có", async () => {
    await started([post("p3"), post("p2")], true);
    loadFeed.mockResolvedValueOnce({ success: false, message: "mạng" });
    document.querySelector("[data-more]").click();
    await flush();
    expect(document.querySelector(".ex-note").textContent).toBe("Không tải được bảng tin.");
    expect(document.querySelector("[data-more]").disabled).toBe(false);
    expect(document.querySelectorAll(".ex-card")).toHaveLength(2);
  });
});

describe("thả tim", () => {
  it("chưa đăng nhập: mở hộp thoại đăng nhập, không gọi máy chủ; khách đóng hộp thoại thì dừng", async () => {
    const page = await started();
    page.accountUI.openAuthModal.mockResolvedValue(null);
    document.querySelector("[data-like]").click();
    await flush();
    expect(page.accountUI.openAuthModal).toHaveBeenCalledTimes(1);
    expect(toggleLike).not.toHaveBeenCalled();
  });

  it("đã đăng nhập: bấm tim đổi ngay rồi lấy số từ máy chủ; máy chủ từ chối thì hoàn lại", async () => {
    account = { role: "customer", userId: "u1" };
    await started();
    const btn = document.querySelectorAll("[data-like]")[1]; // p2: 0 tim, chưa thích
    toggleLike.mockResolvedValueOnce({ success: true, liked: true, likeCount: 1 });
    btn.click();
    await flush();
    expect(toggleLike).toHaveBeenCalledWith("p2");
    expect(btn.querySelector("span").textContent).toBe("1");
    expect(btn.getAttribute("aria-pressed")).toBe("true");

    toggleLike.mockResolvedValueOnce({ success: false, message: "lỗi" });
    btn.click();
    await flush();
    expect(btn.querySelector("span").textContent).toBe("1"); // hoàn lại về trạng thái trước lần bấm
    expect(btn.getAttribute("aria-pressed")).toBe("true");
  });

  it("số liệu chỉ tải lại khi đổi người dùng (đăng nhập/đăng xuất), không tải lại khi cùng người", async () => {
    const page = await started();
    expect(loadStats).toHaveBeenCalledTimes(1);
    await page.ensureStats();
    expect(loadStats).toHaveBeenCalledTimes(1);
    account = { role: "customer", userId: "u1" };
    await page.ensureStats();
    expect(loadStats).toHaveBeenCalledTimes(2);
    expect(loadStats).toHaveBeenLastCalledWith(["p3", "p2"]);
  });
});

describe("trạng thái đặc biệt", () => {
  it("lỗi tải trang đầu: có nút Thử lại tải lại bảng tin", async () => {
    loadFeed.mockResolvedValueOnce({ success: false, message: "mạng" });
    const page = mount();
    await page.start();
    await flush();
    expect(document.querySelector(".sh-empty").textContent).toContain("Không tải được bảng tin.");
    loadFeed.mockResolvedValueOnce({ success: true, posts: [post("p3")], hasMore: false });
    document.querySelector("[data-retry]").click();
    await flush();
    expect(document.querySelectorAll(".ex-card")).toHaveLength(1);
  });

  it("chưa có bài nào: hiện lời nhắn trống; chế độ demo hiện lời nhắn cần máy chủ và không gọi máy chủ", async () => {
    await started([]);
    expect(document.querySelector(".sh-empty").textContent).toBe("Chưa có bài đăng nào.");

    remote = false;
    loadFeed.mockClear();
    loadFeed.mockResolvedValueOnce({ success: true, posts: [], hasMore: false });
    const demo = mount();
    await demo.start();
    await flush();
    expect(document.querySelector(".sh-empty").textContent).toBe("Bảng tin cần kết nối máy chủ.");
    expect(document.querySelector("[data-like]")).toBeNull();
  });

  it("nội dung bài chứa HTML hiện như chữ, không tạo phần tử", async () => {
    await started([post("p3", { caption: "<img src=x onerror=alert(1)>" })]);
    expect(document.querySelector(".ex-cap img")).toBeNull();
    expect(document.querySelector(".ex-cap").textContent).toBe("<img src=x onerror=alert(1)>");
  });
});
