/**
 * Trang Khám phá (pages/explore.page.js): bảng tin theo kiểu Facebook — đầu thẻ (tên, thời gian, công khai, "···"), nội dung chữ TRÊN ảnh,
 * thanh Thích · Bình luận · Chia sẻ, bình luận mở ngay dưới bài (không chuyển trang), số liệu vá tại chỗ, "Xem thêm" theo mốc thời gian,
 * thả tim cần đăng nhập, menu "···", chia sẻ/sao chép liên kết, cột phải, lỗi/trống/demo, không vẽ lại thừa.
 * Dịch vụ và store được giả lập; DOM jsdom thật.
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
const { toast } = await import("../src/components/toast.js");

const tick = () => new Promise((r) => setTimeout(r, 0));
const flush = async () => {
  for (let i = 0; i < 6; i++) await tick();
};
const post = (id, over = {}) => ({ id, staffId: "stf_001", imagePath: `assets/images/${id}.jpg`, caption: `Chú thích ${id}`, createdAt: `2026-11-0${id.slice(-1)}T05:00:00Z`, ...over });
const STATS = { p3: { likeCount: 3, commentCount: 2, likedByMe: true }, p2: { likeCount: 0, commentCount: 0, likedByMe: false } };
const comment = (id, over = {}) => ({ id, postId: "p3", authorName: `Người ${id}`, body: `Nội dung ${id}`, createdAt: new Date().toISOString(), isMine: false, canDelete: false, ...over });
const card = (id) => document.querySelector(`.ex-post[data-post-id="${id}"]`);
const host = (id) => card(id).querySelector(".ex-comments");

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

afterEach(() => {
  vi.restoreAllMocks();
  delete window.matchMedia;
  delete navigator.share;
  delete navigator.clipboard;
});

describe("thẻ bài kiểu Facebook", () => {
  it("trước khi tải xong hiện khung chờ; sau đó hiện bài mới nhất trước", async () => {
    let resolveFeed;
    loadFeed.mockReturnValueOnce(new Promise((r) => (resolveFeed = r)));
    const page = mount();
    const done = page.start();
    expect(document.querySelectorAll(".ex-post .sh-skeleton").length).toBeGreaterThan(0);
    resolveFeed({ success: true, posts: [post("p3"), post("p2")], hasMore: false });
    await done;
    await flush();
    expect([...document.querySelectorAll(".ex-post")].map((c) => c.getAttribute("data-post-id"))).toEqual(["p3", "p2"]);
    expect(document.querySelector(".sh-skeleton")).toBeNull();
    expect(document.querySelector("h1.ex-sr").textContent).toBe("Khám phá");
  });

  it("thứ tự trong thẻ: đầu thẻ, NỘI DUNG CHỮ, ảnh, số liệu, thanh hành động, bình luận (chữ nằm trên ảnh)", async () => {
    await started();
    const c = card("p3");
    const order = [".ex-post-head", ".ex-text", ".ex-photo", ".ex-counts", ".ex-actions", ".ex-comments"].map((s) => c.querySelector(s));
    order.forEach((el) => expect(el, "thiếu phần tử").toBeTruthy());
    for (let i = 0; i < order.length - 1; i++) {
      expect(order[i].compareDocumentPosition(order[i + 1]) & Node.DOCUMENT_POSITION_FOLLOWING, `phần ${i} phải đứng trước phần ${i + 1}`).toBeTruthy();
    }
    expect(c.querySelector(".ex-cap").textContent).toBe("Chú thích p3");
    expect(c.querySelector(".ex-photo img").getAttribute("src")).toBe("/assets/images/p3.jpg");
    expect(c.querySelector(".ex-photo a")).toBeNull(); // ảnh không phải liên kết: bấm vào không chuyển trang
  });

  it("đầu thẻ: tên đậm dẫn tới hồ sơ, 'x trước · công khai', nút '···' có nhãn; bài của thợ đã ẩn không hiện", async () => {
    await started([post("p3"), post("p2", { staffId: "stf_002" })]);
    expect(document.querySelectorAll(".ex-post")).toHaveLength(1);
    const c = card("p3");
    expect(c.querySelector(".ex-author").getAttribute("href")).toBe("/team?s=stf_001");
    expect(c.querySelector(".ex-name").textContent).toBe("Nguyễn Thị Ánh");
    expect(c.querySelector(".ex-meta time").getAttribute("datetime")).toBe("2026-11-03T05:00:00Z");
    expect(c.querySelector(".ex-public").getAttribute("aria-label")).toBe("Công khai");
    expect(c.querySelector(".ex-dots").getAttribute("aria-label")).toBe("Thêm tùy chọn");
    expect(c.querySelector(".ex-dots").getAttribute("aria-haspopup")).toBe("menu");
    expect(c.querySelector('a[href*="post="]')).toBeNull();
  });

  it("thanh hành động có đúng ba nút theo thứ tự: Thích, Bình luận, Chia sẻ", async () => {
    await started();
    const labels = [...card("p3").querySelectorAll(".ex-actions .ex-act")].map((b) => b.textContent.trim());
    expect(labels).toEqual(["Thích", "Bình luận", "Chia sẻ"]);
  });

  it("số liệu về sau: trước đó ẩn, khi về hiện '♥ 3' và '2 bình luận'; bài chưa có gì thì ẩn cả hai; ảnh không bị tạo lại", async () => {
    let resolveStats;
    loadStats.mockReturnValueOnce(new Promise((r) => (resolveStats = r)));
    loadFeed.mockResolvedValueOnce({ success: true, posts: [post("p3"), post("p2")], hasMore: false });
    const page = mount();
    page.start(); // không đợi: start() chờ số liệu, mà số liệu đang bị giữ lại để xem trạng thái chờ
    await flush();
    const img = card("p3").querySelector(".ex-photo img");
    expect(card("p3").querySelector("[data-likes]").hidden).toBe(true);
    expect(card("p3").querySelector("[data-cm-count]").hidden).toBe(true);

    resolveStats({ success: true, stats: STATS });
    await flush();
    expect(loadStats).toHaveBeenCalledWith(["p3", "p2"]);
    const likes = card("p3").querySelector("[data-likes]");
    expect(likes.hidden).toBe(false);
    expect(likes.textContent.trim()).toBe("3");
    expect(card("p3").querySelector("[data-cm-count]").hidden).toBe(false);
    expect(card("p3").querySelector("[data-cm-count]").textContent).toBe("2 bình luận");
    expect(card("p3").querySelector("[data-like]").getAttribute("aria-pressed")).toBe("true");
    expect(card("p2").querySelector("[data-likes]").hidden).toBe(true);
    expect(card("p2").querySelector("[data-cm-count]").hidden).toBe(true);
    expect(card("p3").querySelector(".ex-photo img")).toBe(img);
  });

  it("vẽ lại khi nội dung không đổi thì bỏ qua (kể cả khi đang mở bình luận); nội dung đổi thì vẫn vẽ lại và giữ bình luận đang mở", async () => {
    const page = await started();
    card("p3").querySelector(".ex-act[data-toggle-comments]").click();
    await flush();
    const img = card("p3").querySelector(".ex-photo img");
    const panel = card("p3").querySelector(".cm");
    page.render();
    page.render();
    expect(card("p3").querySelector(".ex-photo img")).toBe(img);
    expect(host("p3").contains(panel)).toBe(true);
    expect(host("p3").hidden).toBe(false);

    page.posts = [post("p3", { caption: "Đã sửa" }), post("p2")];
    page.render();
    expect(card("p3").querySelector(".ex-cap").textContent).toBe("Đã sửa");
    expect(host("p3").hidden).toBe(false); // bình luận đang mở vẫn mở
    expect(host("p3").querySelector(".cm")).toBe(panel);
  });

  it("nội dung dài gập lại kèm 'Xem thêm'; bấm thì mở rộng và nút biến mất; nội dung ngắn không có nút", async () => {
    await started([post("p3", { caption: "x".repeat(200) }), post("p2")]);
    expect(card("p3").querySelector(".ex-cap").classList.contains("is-clamped")).toBe(true);
    expect(card("p3").querySelector("[data-expand]").textContent).toBe("Xem thêm");
    expect(card("p2").querySelector("[data-expand]")).toBeNull();
    card("p3").querySelector("[data-expand]").click();
    expect(card("p3").querySelector(".ex-cap").classList.contains("is-clamped")).toBe(false);
    expect(card("p3").querySelector("[data-expand]")).toBeNull();
  });
});

describe("menu '···'", () => {
  it("bấm mở menu có 'Xem trang của thợ' và 'Sao chép liên kết bài đăng'; bấm ra ngoài hoặc Esc đóng; mở menu khác thì menu cũ đóng", async () => {
    await started();
    const dots = (id) => card(id).querySelector(".ex-dots");
    const list = (id) => card(id).querySelector(".ex-menu-list");
    expect(list("p3").hidden).toBe(true);
    dots("p3").click();
    expect(list("p3").hidden).toBe(false);
    expect(dots("p3").getAttribute("aria-expanded")).toBe("true");
    expect(list("p3").querySelector("a").getAttribute("href")).toBe("/team?s=stf_001");
    expect(list("p3").querySelector("a").textContent).toBe("Xem trang của thợ");
    expect(list("p3").querySelector("[data-copy-link]").textContent).toBe("Sao chép liên kết bài đăng");

    dots("p2").click();
    expect(list("p3").hidden).toBe(true);
    expect(list("p2").hidden).toBe(false);

    document.body.click();
    expect(list("p2").hidden).toBe(true);
    expect(dots("p2").getAttribute("aria-expanded")).toBe("false");

    dots("p3").click();
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    expect(list("p3").hidden).toBe(true);
  });

  it("'Sao chép liên kết bài đăng' chép địa chỉ mở đúng bài, báo đã sao chép và đóng menu", async () => {
    const writeText = vi.fn().mockResolvedValue();
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    const ok = vi.spyOn(toast, "success").mockImplementation(() => {});
    await started();
    card("p3").querySelector(".ex-dots").click();
    card("p3").querySelector("[data-copy-link]").click();
    await flush();
    expect(writeText).toHaveBeenCalledWith(`${window.location.origin}/team?s=stf_001&post=p3`);
    expect(ok).toHaveBeenCalledWith("Đã sao chép liên kết.");
    expect(card("p3").querySelector(".ex-menu-list").hidden).toBe(true);
  });
});

describe("Chia sẻ", () => {
  it("máy tính (con trỏ chuột): sao chép liên kết bài, không gọi hộp chia sẻ của hệ điều hành", async () => {
    const writeText = vi.fn().mockResolvedValue();
    const share = vi.fn();
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    navigator.share = share;
    window.matchMedia = () => ({ matches: false });
    const ok = vi.spyOn(toast, "success").mockImplementation(() => {});
    await started();
    card("p3").querySelector("[data-share]").click();
    await flush();
    expect(share).not.toHaveBeenCalled();
    expect(writeText).toHaveBeenCalledWith(`${window.location.origin}/team?s=stf_001&post=p3`);
    expect(ok).toHaveBeenCalled();
  });

  it("điện thoại (cảm ứng): mở hộp chia sẻ của hệ điều hành với tiêu đề và địa chỉ bài; người dùng đóng hộp thì không sao chép", async () => {
    const writeText = vi.fn().mockResolvedValue();
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    const share = vi.fn().mockResolvedValue();
    navigator.share = share;
    window.matchMedia = () => ({ matches: true });
    await started();
    card("p3").querySelector("[data-share]").click();
    await flush();
    expect(share).toHaveBeenCalledWith({ title: "Bài đăng của Nguyễn Thị Ánh trên BongBeauty", url: `${window.location.origin}/team?s=stf_001&post=p3` });
    expect(writeText).not.toHaveBeenCalled();

    share.mockRejectedValueOnce(Object.assign(new Error("hủy"), { name: "AbortError" }));
    card("p3").querySelector("[data-share]").click();
    await flush();
    expect(writeText).not.toHaveBeenCalled();
  });

  it("hộp chia sẻ lỗi bất ngờ thì quay về sao chép liên kết; không sao chép được thì báo lỗi", async () => {
    window.matchMedia = () => ({ matches: true });
    navigator.share = vi.fn().mockRejectedValue(new Error("không hỗ trợ"));
    const writeText = vi.fn().mockRejectedValue(new Error("bị chặn"));
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    document.execCommand = vi.fn().mockReturnValue(false);
    const err = vi.spyOn(toast, "error").mockImplementation(() => {});
    await started();
    card("p3").querySelector("[data-share]").click();
    await flush();
    expect(writeText).toHaveBeenCalled();
    expect(err).toHaveBeenCalledWith("Không sao chép được liên kết.");
  });
});

describe("bình luận mở ngay dưới bài", () => {
  it("bấm 'Bình luận' mở bình luận ngay trong thẻ (không đổi địa chỉ), tải đúng bài; bấm lại thì ẩn, bấm nữa hiện lại mà không tải lại", async () => {
    await started();
    const before = window.location.href;
    const btn = card("p3").querySelector(".ex-act[data-toggle-comments]");
    expect(host("p3").hidden).toBe(true);
    btn.click();
    await flush();
    expect(host("p3").hidden).toBe(false);
    expect(btn.getAttribute("aria-expanded")).toBe("true");
    expect(loadComments).toHaveBeenCalledWith("p3");
    expect(host("p3").querySelector(".cm-body").textContent).toBe("Nội dung c1");
    expect(window.location.href).toBe(before);
    expect(document.querySelectorAll(".ex-post")).toHaveLength(2);
    expect(host("p2").hidden).toBe(true); // bài khác không bị ảnh hưởng

    btn.click();
    expect(host("p3").hidden).toBe(true);
    expect(btn.getAttribute("aria-expanded")).toBe("false");
    btn.click();
    expect(host("p3").hidden).toBe(false);
    expect(loadComments).toHaveBeenCalledTimes(1);
  });

  it("bấm '2 bình luận' (dòng số liệu) cũng mở bình luận của đúng bài", async () => {
    await started();
    card("p3").querySelector("[data-cm-count]").click();
    await flush();
    expect(host("p3").hidden).toBe(false);
    expect(loadComments).toHaveBeenCalledWith("p3");
  });

  it("gửi bình luận: số 'N bình luận' tăng ngay (3 bình luận) mà không vẽ lại ảnh", async () => {
    account = { role: "customer", userId: "u1" };
    await started();
    const img = card("p3").querySelector(".ex-photo img");
    card("p3").querySelector(".ex-act[data-toggle-comments]").click();
    await flush();
    addComment.mockResolvedValue({ success: true, comment: comment("c9", { body: "Đẹp quá", isMine: true, canDelete: true }) });
    host("p3").querySelector(".cm-input").value = "Đẹp quá";
    host("p3").querySelector(".cm-form").dispatchEvent(new Event("submit", { cancelable: true, bubbles: true }));
    await flush();
    expect(addComment).toHaveBeenCalledWith("p3", "Đẹp quá", null);
    expect(card("p3").querySelector("[data-cm-count]").textContent).toBe("3 bình luận");
    expect(card("p3").querySelector(".ex-photo img")).toBe(img);
  });

  it("chưa đăng nhập: chạm vào ô nhập mở hộp thoại đăng nhập kèm lời nhắc bình luận; đăng nhập xong thì nạp lại bình luận", async () => {
    const page = await started();
    card("p3").querySelector(".ex-act[data-toggle-comments]").click();
    await flush();
    page.accountUI.openAuthModal.mockImplementation(async () => {
      account = { role: "customer", userId: "u1" };
      return account;
    });
    loadComments.mockClear();
    host("p3").querySelector(".cm-input").dispatchEvent(new Event("focus"));
    await flush();
    expect(page.accountUI.openAuthModal).toHaveBeenCalledWith({ notice: "Đăng nhập để bình luận." });
    expect(loadComments).toHaveBeenCalledTimes(1);
  });
});

describe("Xem thêm (phân trang theo mốc thời gian)", () => {
  it("còn trang sau thì có nút; bấm nạp trang cũ hơn từ mốc của bài cuối, nối vào cuối, ảnh cũ không bị tạo lại; hết thì mất nút", async () => {
    await started([post("p3"), post("p2")], true);
    const img = card("p3").querySelector(".ex-photo img");
    expect(document.querySelector("[data-more]").textContent).toBe("Xem thêm");

    loadFeed.mockResolvedValueOnce({ success: true, posts: [post("p1")], hasMore: false });
    loadStats.mockResolvedValueOnce({ success: true, stats: { p1: { likeCount: 1, commentCount: 0, likedByMe: false } } });
    document.querySelector("[data-more]").click();
    await flush();
    expect(loadFeed).toHaveBeenLastCalledWith("2026-11-02T05:00:00Z");
    expect([...document.querySelectorAll(".ex-post")].map((c) => c.getAttribute("data-post-id"))).toEqual(["p3", "p2", "p1"]);
    expect(card("p3").querySelector(".ex-photo img")).toBe(img);
    expect(loadStats).toHaveBeenLastCalledWith(["p1"]); // chỉ tải số liệu cho bài mới
    expect(card("p1").querySelector("[data-likes]").hidden).toBe(false);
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

  it("đã đăng nhập: bấm Thích đổi ngay (màu tim và dòng '♥ N') rồi lấy số từ máy chủ; máy chủ từ chối thì hoàn lại", async () => {
    account = { role: "customer", userId: "u1" };
    await started();
    const btn = card("p2").querySelector("[data-like]"); // p2: 0 tim, chưa thích
    expect(card("p2").querySelector("[data-likes]").hidden).toBe(true);
    toggleLike.mockResolvedValueOnce({ success: true, liked: true, likeCount: 1 });
    btn.click();
    await flush();
    expect(toggleLike).toHaveBeenCalledWith("p2");
    expect(card("p2").querySelector("[data-likes]").hidden).toBe(false);
    expect(card("p2").querySelector("[data-likes]").textContent.trim()).toBe("1");
    expect(btn.getAttribute("aria-pressed")).toBe("true");
    expect(btn.classList.contains("is-on")).toBe(true);

    toggleLike.mockResolvedValueOnce({ success: false, message: "lỗi" });
    btn.click();
    await flush();
    expect(card("p2").querySelector("[data-likes]").textContent.trim()).toBe("1"); // hoàn lại về trạng thái trước lần bấm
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
  it("đội ngũ (chỉ thợ đang hoạt động, dẫn tới hồ sơ) và nút Đặt lịch luôn có", async () => {
    await started();
    const contacts = document.querySelectorAll(".ex-rail .ex-contact");
    expect(contacts).toHaveLength(1);
    expect(contacts[0].getAttribute("href")).toBe("/team?s=stf_001");
    expect(contacts[0].querySelector(".ex-contact-name").textContent).toBe("Nguyễn Thị Ánh");
    const cta = document.querySelector(".ex-rail .ex-cta a");
    expect(cta.getAttribute("href")).toBe("/booking.html");
    expect(cta.textContent).toBe("Đặt lịch ngay");
  });

  it("dịch vụ được yêu thích: xếp theo điểm giảm dần, tối đa 3, chỉ dịch vụ đã có đánh giá; chưa có ai đánh giá thì không hiện mục này", async () => {
    await started();
    expect(document.querySelector("#ex-top").innerHTML.trim()).toBe("");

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

  it("chưa có bài nào: hiện lời nhắn trống; chế độ demo hiện lời nhắn cần máy chủ, không có tim, bình luận, đội ngũ", async () => {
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
    expect(document.querySelector(".ex-contacts")).toBeNull();
  });

  it("nội dung bài chứa HTML hiện như chữ, không tạo phần tử", async () => {
    await started([post("p3", { caption: "<img src=x onerror=alert(1)>" })]);
    expect(document.querySelector(".ex-cap img")).toBeNull();
    expect(document.querySelector(".ex-cap").textContent).toBe("<img src=x onerror=alert(1)>");
  });
});
