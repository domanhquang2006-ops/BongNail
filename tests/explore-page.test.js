/**
 * Trang Khám phá (pages/explore.page.js): bảng tin kiểu mạng xã hội một cột — hàng thợ, thẻ bài, số tim và bình luận vá tại chỗ,
 * khung bình luận mở ngay tại chỗ (không chuyển trang), "Xem thêm" theo mốc thời gian, thả tim cần đăng nhập, cột phải,
 * lỗi/trống/demo, không vẽ lại thừa. Dịch vụ và store được giả lập; DOM jsdom thật.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

let remote = true;
let account = null;
const STAFF = [
  { id: "stf_001", fullName: "Nguyễn Thị Ánh", position: "Chuyên viên Nail", status: "active", isDeleted: false, avatarUrl: "" },
  { id: "stf_002", fullName: "Lê Hoàng Yến", position: "Nail Master", status: "inactive", isDeleted: false, avatarUrl: "" }
];
const SERVICES = [
  { id: "srv_1", name: "Gội đầu", status: "active", isDeleted: false },
  { id: "srv_2", name: "Sơn gel", status: "active", isDeleted: false },
  { id: "srv_3", name: "Làm da", status: "active", isDeleted: false }
];
const loadFeed = vi.fn();
const loadStats = vi.fn();
const toggleLike = vi.fn();
const loadComments = vi.fn();
const addComment = vi.fn();
const ratingStats = vi.fn();

vi.mock("../src/core/config.js", async (importOriginal) => ({ ...(await importOriginal()), isRemote: () => remote }));
vi.mock("../src/core/store.js", () => ({ store: { staff: { getAll: () => STAFF }, services: { getAll: () => SERVICES } } }));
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
  interactionService: {
    loadStats: (...a) => loadStats(...a),
    toggleLike: (...a) => toggleLike(...a),
    loadComments: (...a) => loadComments(...a),
    addComment: (...a) => addComment(...a),
    deleteComment: vi.fn(),
    reportComment: vi.fn()
  }
}));
vi.mock("../src/services/rating.service.js", async (importOriginal) => ({
  ...(await importOriginal()),
  ratingService: { loadStats: (...a) => ratingStats(...a) }
}));

const { ExplorePage } = await import("../src/pages/explore.page.js");
const { closeCommentSheet } = await import("../src/components/comment-sheet.js");

const tick = () => new Promise((r) => setTimeout(r, 0));
const flush = async () => {
  for (let i = 0; i < 6; i++) await tick();
};
const post = (id, over = {}) => ({ id, staffId: "stf_001", imagePath: `assets/images/${id}.jpg`, caption: `Chú thích ${id}`, createdAt: `2026-11-0${id.slice(-1)}T05:00:00Z`, ...over });
const STATS = { p3: { likeCount: 3, commentCount: 2, likedByMe: true }, p2: { likeCount: 0, commentCount: 0, likedByMe: false } };
const comment = (id, over = {}) => ({ id, postId: "p3", authorName: `Người ${id}`, body: `Nội dung ${id}`, createdAt: new Date().toISOString(), isMine: false, canDelete: false, ...over });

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
  [loadFeed, loadStats, toggleLike, loadComments, addComment, ratingStats].forEach((fn) => fn.mockReset());
  loadStats.mockResolvedValue({ success: true, stats: STATS });
  loadComments.mockResolvedValue({ success: true, comments: [comment("c1")], replies: [], hasMore: false });
  ratingStats.mockResolvedValue({ success: true, stats: {} });
});

afterEach(() => closeCommentSheet());

describe("bảng tin Khám phá", () => {
  it("trước khi tải xong hiện khung chờ; sau đó hiện bài mới nhất trước kèm tên thợ, chức danh, ảnh, chú thích, thời gian", async () => {
    let resolveFeed;
    loadFeed.mockReturnValueOnce(new Promise((r) => (resolveFeed = r)));
    const page = mount();
    const done = page.start();
    expect(document.querySelectorAll(".ex-post .sh-skeleton").length).toBeGreaterThan(0);
    resolveFeed({ success: true, posts: [post("p3"), post("p2")], hasMore: false });
    await done;
    await flush();
    const cards = document.querySelectorAll(".ex-post");
    expect(cards).toHaveLength(2);
    expect(cards[0].getAttribute("data-post-id")).toBe("p3");
    expect(cards[0].querySelector(".ex-name").textContent).toBe("Nguyễn Thị Ánh");
    expect(cards[0].querySelector(".ex-pos").textContent).toBe("Chuyên viên Nail");
    expect(cards[0].querySelector(".ex-cap").textContent).toContain("Chú thích p3");
    expect(cards[0].querySelector(".ex-photo img").getAttribute("src")).toBe("/assets/images/p3.jpg");
    expect(cards[0].querySelector("time.ex-date").getAttribute("datetime")).toBe("2026-11-03T05:00:00Z");
    expect(document.querySelector(".sh-skeleton")).toBeNull();
    expect(document.querySelector("h1.ex-sr").textContent).toBe("Khám phá");
  });

  it("tên thợ dẫn tới hồ sơ; ảnh và nút bình luận KHÔNG chuyển trang; bài của thợ đã ẩn không hiện", async () => {
    await started([post("p3"), post("p2", { staffId: "stf_002" })]);
    expect(document.querySelectorAll(".ex-post")).toHaveLength(1);
    const card = document.querySelector(".ex-post");
    expect(card.querySelector(".ex-author").getAttribute("href")).toBe("/team?s=stf_001");
    expect(card.querySelector(".ex-photo a")).toBeNull();
    expect(card.querySelector('a[href*="post="]')).toBeNull();
    expect(card.querySelectorAll("[data-open-comments]")).toHaveLength(2);
    card.querySelectorAll("[data-open-comments]").forEach((el) => expect(el.tagName).toBe("BUTTON"));
  });

  it("hàng thợ: chỉ thợ đang hoạt động, mỗi người dẫn tới hồ sơ", async () => {
    await started();
    const stories = document.querySelectorAll(".ex-story");
    expect(stories).toHaveLength(1);
    expect(stories[0].getAttribute("href")).toBe("/team?s=stf_001");
    expect(stories[0].querySelector(".ex-story-name").textContent).toBe("Ánh");
    expect(document.querySelector("nav.ex-stories").getAttribute("aria-label")).toBe("Đội ngũ BongBeauty");
  });

  it("số tim và bình luận về sau: trước đó hiện –, khi về chỉ đổi chữ, ảnh không bị tạo lại; chưa ai thả tim thì mời người đầu tiên", async () => {
    let resolveStats;
    loadStats.mockReturnValueOnce(new Promise((r) => (resolveStats = r)));
    loadFeed.mockResolvedValueOnce({ success: true, posts: [post("p3"), post("p2")], hasMore: false });
    const page = mount();
    page.start(); // không đợi: start() chờ số liệu, mà số liệu đang bị giữ lại để xem trạng thái "–"
    await flush();
    const img = document.querySelector(".ex-photo img");
    expect(document.querySelector("[data-likes]").textContent).toBe("–");
    expect(document.querySelector("[data-cm-label]").textContent).toBe("Xem bình luận");

    resolveStats({ success: true, stats: STATS });
    await flush();
    expect(loadStats).toHaveBeenCalledWith(["p3", "p2"]);
    const [first, second] = [...document.querySelectorAll(".ex-post")];
    expect(first.querySelector("[data-likes]").textContent).toBe("3 lượt thích");
    expect(first.querySelector("[data-cm-label]").textContent).toBe("Xem 2 bình luận");
    expect(first.querySelector("[data-like]").getAttribute("aria-pressed")).toBe("true");
    expect(second.querySelector("[data-likes]").textContent).toBe("Hãy là người đầu tiên thả tim");
    expect(second.querySelector("[data-cm-label]").textContent).toBe("Thêm bình luận...");
    expect(document.querySelector(".ex-photo img")).toBe(img);
  });

  it("vẽ lại khi nội dung không đổi thì bỏ qua (ảnh giữ nguyên); nội dung đổi thì vẫn vẽ lại", async () => {
    const page = await started();
    const img = document.querySelector(".ex-photo img");
    page.render();
    page.render();
    expect(document.querySelector(".ex-photo img")).toBe(img);
    page.posts = [post("p3", { caption: "Đã sửa" }), post("p2")];
    page.render();
    expect(document.querySelector(".ex-cap").textContent).toContain("Đã sửa");
  });

  it("chú thích dài gập lại kèm nút 'xem thêm'; bấm thì mở rộng và nút biến mất; chú thích ngắn không có nút", async () => {
    await started([post("p3", { caption: "x".repeat(200) }), post("p2")]);
    const [long, short] = [...document.querySelectorAll(".ex-post")];
    expect(long.querySelector(".ex-cap").classList.contains("is-clamped")).toBe(true);
    expect(short.querySelector("[data-expand]")).toBeNull();
    long.querySelector("[data-expand]").click();
    expect(long.querySelector(".ex-cap").classList.contains("is-clamped")).toBe(false);
    expect(long.querySelector("[data-expand]")).toBeNull();
  });
});

describe("khung bình luận mở ngay tại chỗ", () => {
  it("bấm 'Xem bình luận' hoặc nút bình luận mở khung ngay trên trang (không đổi địa chỉ), tải đúng bài, tiêu đề có tên thợ", async () => {
    await started();
    const before = window.location.href;
    document.querySelector('.ex-post[data-post-id="p3"] .ex-ico[data-open-comments]').click();
    await flush();
    const sheet = document.querySelector(".cs");
    expect(sheet).toBeTruthy();
    expect(sheet.getAttribute("role")).toBe("dialog");
    expect(sheet.getAttribute("aria-modal")).toBe("true");
    expect(sheet.querySelector(".cs-title").textContent).toBe("Bình luận bài của Nguyễn Thị Ánh");
    expect(loadComments).toHaveBeenCalledWith("p3");
    expect(sheet.querySelector(".cm-body").textContent).toBe("Nội dung c1");
    expect(window.location.href).toBe(before);
    expect(document.querySelectorAll(".ex-post")).toHaveLength(2); // bảng tin vẫn nguyên phía sau
  });

  it("đóng bằng nút Đóng, bấm nền mờ hoặc Esc; đóng xong gỡ khung, trả tiêu điểm về nút đã mở", async () => {
    await started();
    const opener = document.querySelector('[data-cm-label="p3"]');
    for (const close of [(s) => s.querySelector(".cs-close").click(), (s) => s.querySelector(".cs-backdrop").click(), () => window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }))]) {
      opener.click();
      await flush();
      const sheet = document.querySelector(".cs");
      expect(sheet).toBeTruthy();
      close(sheet);
      expect(document.querySelector(".cs")).toBeNull();
      expect(document.activeElement).toBe(opener);
    }
  });

  it("chỉ một khung tại một thời điểm: mở bài khác thì khung cũ được thay", async () => {
    await started();
    document.querySelector('[data-cm-label="p3"]').click();
    await flush();
    document.querySelector('[data-cm-label="p2"]').click();
    await flush();
    expect(document.querySelectorAll(".cs")).toHaveLength(1);
    expect(loadComments).toHaveBeenLastCalledWith("p2");
  });

  it("gửi bình luận trong khung: số bình luận trên thẻ tăng ngay (Xem 3 bình luận) mà không vẽ lại ảnh", async () => {
    account = { role: "customer", userId: "u1" };
    await started();
    const img = document.querySelector(".ex-photo img");
    document.querySelector('[data-cm-label="p3"]').click();
    await flush();
    addComment.mockResolvedValue({ success: true, comment: comment("c9", { body: "Đẹp quá", isMine: true, canDelete: true }) });
    document.querySelector(".cs .cm-input").value = "Đẹp quá";
    document.querySelector(".cs .cm-form").dispatchEvent(new Event("submit", { cancelable: true, bubbles: true }));
    await flush();
    expect(addComment).toHaveBeenCalledWith("p3", "Đẹp quá", null);
    expect(document.querySelector('[data-cm-label="p3"]').textContent).toBe("Xem 3 bình luận");
    expect(document.querySelector(".ex-photo img")).toBe(img);
  });

  it("chưa đăng nhập: chạm vào ô nhập mở hộp thoại đăng nhập kèm lời nhắc bình luận; đăng nhập xong thì nạp lại bảng bình luận", async () => {
    const page = await started();
    document.querySelector('[data-cm-label="p3"]').click();
    await flush();
    page.accountUI.openAuthModal.mockImplementation(async () => {
      account = { role: "customer", userId: "u1" };
      return account;
    });
    loadComments.mockClear();
    document.querySelector(".cs .cm-input").dispatchEvent(new Event("focus"));
    await flush();
    expect(page.accountUI.openAuthModal).toHaveBeenCalledWith({ notice: "Đăng nhập để bình luận." });
    expect(loadComments).toHaveBeenCalledTimes(1); // nạp lại sau khi đăng nhập
  });
});

describe("Xem thêm (phân trang theo mốc thời gian)", () => {
  it("còn trang sau thì có nút; bấm nạp trang cũ hơn từ mốc của bài cuối, nối vào cuối, ảnh cũ không bị tạo lại; hết thì mất nút", async () => {
    await started([post("p3"), post("p2")], true);
    const img = document.querySelector(".ex-photo img");
    expect(document.querySelector("[data-more]").textContent).toBe("Xem thêm");

    loadFeed.mockResolvedValueOnce({ success: true, posts: [post("p1")], hasMore: false });
    loadStats.mockResolvedValueOnce({ success: true, stats: { p1: { likeCount: 1, commentCount: 0, likedByMe: false } } });
    document.querySelector("[data-more]").click();
    await flush();
    expect(loadFeed).toHaveBeenLastCalledWith("2026-11-02T05:00:00Z");
    expect([...document.querySelectorAll(".ex-post")].map((c) => c.getAttribute("data-post-id"))).toEqual(["p3", "p2", "p1"]);
    expect(document.querySelector(".ex-photo img")).toBe(img);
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
    expect(document.querySelectorAll(".ex-post")).toHaveLength(2);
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

  it("đã đăng nhập: bấm tim đổi ngay (dòng 'N lượt thích' và màu tim) rồi lấy số từ máy chủ; máy chủ từ chối thì hoàn lại", async () => {
    account = { role: "customer", userId: "u1" };
    await started();
    const card = document.querySelectorAll(".ex-post")[1]; // p2: 0 tim, chưa thích
    const btn = card.querySelector("[data-like]");
    toggleLike.mockResolvedValueOnce({ success: true, liked: true, likeCount: 1 });
    btn.click();
    await flush();
    expect(toggleLike).toHaveBeenCalledWith("p2");
    expect(card.querySelector("[data-likes]").textContent).toBe("1 lượt thích");
    expect(btn.getAttribute("aria-pressed")).toBe("true");
    expect(btn.classList.contains("is-on")).toBe(true);

    toggleLike.mockResolvedValueOnce({ success: false, message: "lỗi" });
    btn.click();
    await flush();
    expect(card.querySelector("[data-likes]").textContent).toBe("1 lượt thích"); // hoàn lại về trạng thái trước lần bấm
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

describe("cột phải", () => {
  it("luôn có nút Đặt lịch dẫn tới trang đặt lịch", async () => {
    await started();
    const cta = document.querySelector(".ex-rail .ex-cta a");
    expect(cta.getAttribute("href")).toBe("/booking.html");
    expect(cta.textContent).toBe("Đặt lịch ngay");
  });

  it("dịch vụ được yêu thích: xếp theo điểm giảm dần, tối đa 3, chỉ dịch vụ đã có đánh giá; chưa có ai đánh giá thì không hiện mục này", async () => {
    await started();
    expect(document.querySelector("#ex-top").innerHTML.trim()).toBe(""); // chưa có đánh giá nào

    ratingStats.mockClear();
    ratingStats.mockResolvedValue({
      success: true,
      stats: { srv_1: { count: 3, average: 4.3 }, srv_2: { count: 1, average: 5 }, srv_9: { count: 7, average: 5 } }
    });
    const page = mount();
    loadFeed.mockResolvedValueOnce({ success: true, posts: [post("p3")], hasMore: false });
    await page.start();
    await flush();
    const rows = [...document.querySelectorAll("#ex-top .ex-top-row")];
    expect(rows.map((r) => r.querySelector(".ex-top-name").textContent)).toEqual(["Sơn gel", "Gội đầu"]); // srv_3 chưa có lượt; srv_9 không có trong danh mục
    expect(rows[0].querySelector("strong").textContent).toBe("5,0");
    expect(rows[1].querySelector("strong").textContent).toBe("4,3");
    expect(ratingStats).toHaveBeenCalledTimes(1);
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
    expect(document.querySelectorAll(".ex-post")).toHaveLength(1);
  });

  it("chưa có bài nào: hiện lời nhắn trống; chế độ demo hiện lời nhắn cần máy chủ, không gọi máy chủ, không có nút tim", async () => {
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
    expect(document.querySelector(".ex-stories")).toBeNull();
  });

  it("nội dung bài chứa HTML hiện như chữ, không tạo phần tử", async () => {
    await started([post("p3", { caption: "<img src=x onerror=alert(1)>" })]);
    expect(document.querySelector(".ex-cap img")).toBeNull();
    expect(document.querySelector(".ex-cap").textContent).toContain("<img src=x onerror=alert(1)>");
  });
});
