/**
 * Trang Đội ngũ và hồ sơ công khai (pages/team.page.js): danh sách, hồ sơ, nút Đặt với, theo dõi (cần đăng nhập).
 * store, dịch vụ xã hội, tài khoản và availability được giả lập; DOM jsdom thật.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";

let account = null;
let remote = true;
const STAFF = [
  { id: "stf_001", fullName: "Nguyễn Thị Ánh", position: "Chuyên viên Nail", status: "active", assignedServiceIds: ["srv_1", "srv_2"], workingHours: { start: "09:00", end: "18:00" }, breakTime: { start: "12:00", end: "13:00" }, daysOff: [], bio: "Thích móng tối giản.", avatarUrl: "" },
  { id: "stf_002", fullName: "Trần Thu Hà", position: "Da liễu", status: "active", assignedServiceIds: ["srv_1"], daysOff: [], bio: "", avatarUrl: "assets/images/a.jpg" },
  { id: "stf_off", fullName: "Đang ẩn", status: "inactive", assignedServiceIds: [] },
  { id: "stf_del", fullName: "Đã xóa", status: "active", isDeleted: true, assignedServiceIds: [] }
];
const SERVICES = [
  { id: "srv_1", name: "Gội đầu", price: 250000, duration: 60 },
  { id: "srv_2", name: "Làm móng gel", price: 320000, duration: 75 }
];
const loadProfile = vi.fn();
const loadDirectory = vi.fn();
const myFollows = vi.fn();
const chatReadyStaff = vi.fn();
const follow = vi.fn();
const unfollow = vi.fn();
const generateSlots = vi.fn();
const loadStats = vi.fn();
const toggleLike = vi.fn();
const loadComments = vi.fn();

vi.mock("../src/core/config.js", async (importOriginal) => ({ ...(await importOriginal()), isRemote: () => remote }));
vi.mock("../src/core/store.js", () => ({
  store: {
    staff: { getAll: () => STAFF },
    services: { getAll: () => SERVICES },
    categories: { getAll: () => [{ id: "c1" }] },
    appointments: { getAll: () => [] },
    getSettings: () => ({})
  }
}));
vi.mock("../src/services/availability.service.js", () => ({ availabilityEngine: { generateSlots: (...a) => generateSlots(...a) } }));
vi.mock("../src/services/account.service.js", () => ({
  getAccount: () => account,
  getAccountStatus: () => "ready",
  refreshAccount: vi.fn(),
  onAccountChange: vi.fn(),
  startAccount: vi.fn().mockResolvedValue(null)
}));
vi.mock("../src/services/social.service.js", async (importOriginal) => ({
  ...(await importOriginal()),
  socialService: {
    loadProfile: (...a) => loadProfile(...a),
    loadDirectory: (...a) => loadDirectory(...a),
    myFollows: (...a) => myFollows(...a),
    chatReadyStaff: (...a) => chatReadyStaff(...a),
    follow: (...a) => follow(...a),
    unfollow: (...a) => unfollow(...a)
  }
}));

vi.mock("../src/services/interaction.service.js", async (importOriginal) => ({
  ...(await importOriginal()),
  interactionService: {
    loadStats: (...a) => loadStats(...a),
    toggleLike: (...a) => toggleLike(...a),
    loadComments: (...a) => loadComments(...a),
    addComment: vi.fn(),
    deleteComment: vi.fn(),
    reportComment: vi.fn()
  }
}));

const { TeamPage } = await import("../src/pages/team.page.js");

const tick = () => new Promise((r) => setTimeout(r, 0));
const flush = async () => {
  for (let i = 0; i < 6; i++) await tick();
};

function mount(search) {
  document.body.innerHTML = '<main id="team-root"></main><div id="account-area"></div>';
  const page = new TeamPage(document.getElementById("team-root"), search);
  page.accountUI = { openAuthModal: vi.fn() };
  return page;
}

beforeEach(() => {
  account = null;
  remote = true;
  [loadProfile, loadDirectory, myFollows, follow, unfollow, generateSlots, loadStats, toggleLike, loadComments, chatReadyStaff].forEach((fn) => fn.mockReset());
  chatReadyStaff.mockResolvedValue(null); // chưa biết thợ nào nhận tin: giữ nút Nhắn tin như cũ
  loadStats.mockResolvedValue({ success: true, stats: {} });
  loadComments.mockResolvedValue({ success: true, comments: [], hasMore: false });
  myFollows.mockResolvedValue([]);
  generateSlots.mockReturnValue([{ available: true }, { available: true }, { available: false }]);
  loadDirectory.mockResolvedValue({ stats: {}, previews: new Map() });
  loadProfile.mockResolvedValue({ success: true, posts: [], stats: { postCount: 0, followerCount: 0 } });
});

describe("danh sách đội ngũ", () => {
  it("chỉ hiện thợ đang hoạt động và chưa xóa, mỗi thẻ trỏ tới hồ sơ công khai", () => {
    const page = mount("");
    page.render();
    const links = [...document.querySelectorAll(".tm-card")].map((a) => a.getAttribute("href"));
    expect(links.sort()).toEqual(["/team?s=stf_001", "/team?s=stf_002"]);
    expect(document.body.textContent).not.toContain("Đang ẩn");
    expect(document.body.textContent).not.toContain("Đã xóa");
    expect(document.querySelector(".tm-card .sh-chip").textContent).toBeTruthy();
  });

  it("hiện số bài và số người theo dõi khi đã tải xong số liệu công khai", () => {
    const page = mount("");
    page.directory = { stats: { stf_001: { postCount: 4, followerCount: 12 } }, previews: new Map() };
    page.render();
    const card = document.querySelector('.tm-card[href="/team?s=stf_001"]');
    expect(card.textContent).toContain("4 bài");
    expect(card.textContent).toContain("12 theo dõi");
  });
});

describe("hồ sơ công khai", () => {
  it("có tên, giới thiệu, dịch vụ, giờ làm, 7 ô giờ trống và nút Đặt với trỏ trang đặt lịch với thợ chọn sẵn", () => {
    const page = mount("?s=stf_001");
    page.profile = { loaded: true, posts: [], stats: { postCount: 0, followerCount: 3 }, error: false };
    page.render();
    expect(document.querySelector(".tm-name").textContent).toBe("Nguyễn Thị Ánh");
    expect(document.querySelector(".tm-bio").textContent).toBe("Thích móng tối giản.");
    expect(document.querySelectorAll(".tm-service")).toHaveLength(2);
    expect(document.querySelector(".tm-hours").textContent).toContain("09:00 - 18:00");
    expect(document.querySelector(".tm-hours").textContent).toContain("12:00 - 13:00");
    expect(document.querySelectorAll(".tm-day")).toHaveLength(7);
    expect(document.querySelectorAll(".tm-day.is-free").length).toBeGreaterThan(0);
    const book = document.querySelector(".tm-hero-actions a.sh-pill");
    expect(book.getAttribute("href")).toBe("/booking.html?staff=stf_001");
    expect(book.textContent).toBe("Đặt với Ánh");
    expect(document.querySelector(".tm-stats").textContent).toContain("3 theo dõi");
    // slot tính theo dịch vụ ngắn nhất của thợ (60 phút) và đúng mã thợ
    expect(generateSlots.mock.calls[0][0]).toMatchObject({ staffId: "stf_001", totalDuration: 60 });
  });

  it("ngày nghỉ cố định hiện 'Nghỉ' và không tính khung giờ", () => {
    STAFF[0].daysOff = [0, 1, 2, 3, 4, 5, 6];
    try {
      const page = mount("?s=stf_001");
      page.render();
      expect(document.querySelectorAll(".tm-day.is-off")).toHaveLength(7);
      expect(generateSlots).not.toHaveBeenCalled();
    } finally {
      STAFF[0].daysOff = [];
    }
  });

  it("lưới tác phẩm: có ảnh thì hiện từng ô; chưa có thì hiện thông báo trống; lỗi thì báo lỗi", () => {
    const page = mount("?s=stf_001");
    page.profile = { loaded: true, posts: [{ id: "p1", imagePath: "assets/images/a.jpg", caption: "Nail hồng" }, { id: "p2", imagePath: "assets/images/b.jpg", caption: "" }], stats: { postCount: 2, followerCount: 0 }, error: false };
    page.render();
    expect(document.querySelectorAll(".tm-post")).toHaveLength(2);
    expect(document.querySelector(".tm-post img").getAttribute("src")).toBe("/assets/images/a.jpg");

    page.profile = { loaded: true, posts: [], stats: { postCount: 0, followerCount: 0 }, error: false };
    page.render();
    expect(document.querySelector(".tm-section .sh-empty").textContent).toContain("Chưa có tác phẩm");

    page.profile = { loaded: true, posts: [], stats: { postCount: 0, followerCount: 0 }, error: true };
    page.render();
    expect(document.body.textContent).toContain("Không tải được dữ liệu");
  });

  it("mỗi bài hiện chú thích và ngày đăng dưới ảnh; bài không chú thích không có đoạn trống; ảnh bìa hồ sơ không dùng ảnh bài", () => {
    const page = mount("?s=stf_001");
    page.profile = {
      loaded: true,
      posts: [
        { id: "p1", imagePath: "assets/images/a.jpg", caption: "Nail hồng", createdAt: "2026-11-03T05:00:00Z" },
        { id: "p2", imagePath: "assets/images/b.jpg", caption: "", createdAt: "" }
      ],
      stats: { postCount: 2, followerCount: 0 },
      error: false
    };
    page.render();
    const cards = document.querySelectorAll(".tm-post-card");
    expect(cards).toHaveLength(2);
    expect(cards[0].querySelector(".tm-post-cap").textContent).toBe("Nail hồng");
    expect(cards[0].querySelector(".tm-post-date").textContent).toBe("3/11/2026");
    expect(cards[1].querySelector(".tm-post-cap")).toBeNull();
    expect(cards[1].querySelector(".tm-post-date")).toBeNull();
    expect(document.querySelector(".tm-hero .tm-cover").getAttribute("style")).toBeNull();
  });

  it("thợ không tồn tại, đang ẩn hoặc đã xóa: báo không tìm thấy", () => {
    ["stf_nope", "stf_off", "stf_del"].forEach((id) => {
      const page = mount(`?s=${id}`);
      page.render();
      expect(document.querySelector(".sh-empty").textContent).toContain("Không tìm thấy");
      expect(document.querySelector(".tm-back").getAttribute("href")).toBe("/team");
    });
  });

  it("nút Nhắn tin: khách và người chưa đăng nhập thấy, trỏ /chat?staff=; thợ, admin và chế độ demo không thấy", () => {
    const link = () => document.querySelector("[data-message]");
    const page = mount("?s=stf_001");
    page.render();
    expect(link().getAttribute("href")).toBe("/chat?staff=stf_001");
    expect(link().textContent).toBe("Nhắn tin");
    account = { role: "customer", userId: "u1" };
    page.render();
    expect(link()).toBeTruthy();
    for (const other of [{ role: "staff", staffId: "stf_002" }, { role: "admin", userId: "a1" }, { role: "staff", staffId: "stf_001" }]) {
      account = other;
      page.render();
      expect(link(), JSON.stringify(other)).toBeNull();
    }
    account = null;
    remote = false;
    page.render();
    expect(link()).toBeNull();
  });

  it("thợ chưa có tài khoản nhận tin: nút Nhắn tin mờ, không bấm được và có lý do; thợ nhận được vẫn có liên kết", async () => {
    chatReadyStaff.mockResolvedValue(["stf_001"]);

    const ready = mount("?s=stf_001");
    ready.render();
    await ready.loadSocial();
    expect(document.querySelector("[data-message]").getAttribute("href")).toBe("/chat?staff=stf_001");
    expect(document.querySelector("[data-message-off]")).toBeNull();

    const notReady = mount("?s=stf_002");
    notReady.render();
    await notReady.loadSocial();
    const off = document.querySelector("[data-message-off]");
    expect(off).toBeTruthy();
    expect(off.tagName).toBe("SPAN"); // không phải liên kết nên không điều hướng được
    expect(off.getAttribute("aria-disabled")).toBe("true");
    expect(off.textContent).toBe("Chưa nhận tin nhắn");
    expect(off.getAttribute("title")).toContain("chưa có tài khoản");
    expect(document.querySelector("[data-message]")).toBeNull();
  });

  it("không tải được danh sách thợ nhận tin: giữ nút Nhắn tin như cũ (máy chủ vẫn kiểm tra)", async () => {
    chatReadyStaff.mockResolvedValue(null);
    const page = mount("?s=stf_002");
    page.render();
    await page.loadSocial();
    expect(document.querySelector("[data-message]")).toBeTruthy();
    expect(document.querySelector("[data-message-off]")).toBeNull();
  });

  it("chế độ demo (không Supabase): không có nút theo dõi, không có mục tác phẩm", () => {
    remote = false;
    const page = mount("?s=stf_001");
    page.render();
    expect(document.querySelector("[data-follow]")).toBeNull();
    expect(document.body.textContent).not.toContain("Tác phẩm");
  });
});

describe("theo dõi", () => {
  it("chưa đăng nhập: mở hộp thoại đăng nhập kèm lời nhắc; không gọi follow nếu khách đóng hộp thoại", async () => {
    const page = mount("?s=stf_001");
    page.render();
    page.accountUI.openAuthModal.mockResolvedValue(null);
    await page.toggleFollow("stf_001");
    expect(page.accountUI.openAuthModal).toHaveBeenCalledWith({ notice: "Đăng nhập để theo dõi Nguyễn Thị Ánh." });
    expect(follow).not.toHaveBeenCalled();
  });

  it("đã đăng nhập: theo dõi rồi bỏ theo dõi, số người theo dõi đổi theo", async () => {
    account = { role: "customer", userId: "u1" };
    follow.mockResolvedValue({ success: true });
    unfollow.mockResolvedValue({ success: true });
    const page = mount("?s=stf_001");
    page.profile = { loaded: true, posts: [], stats: { postCount: 0, followerCount: 5 }, error: false };
    page.render();
    expect(document.querySelector("[data-follow]").textContent).toBe("Theo dõi");

    await page.toggleFollow("stf_001");
    expect(follow).toHaveBeenCalledWith("stf_001");
    expect(document.querySelector("[data-follow]").textContent).toBe("Đang theo dõi");
    expect(document.querySelector(".tm-stats").textContent).toContain("6 theo dõi");

    await page.toggleFollow("stf_001");
    expect(unfollow).toHaveBeenCalledWith("stf_001");
    expect(document.querySelector("[data-follow]").textContent).toBe("Theo dõi");
    expect(document.querySelector(".tm-stats").textContent).toContain("5 theo dõi");
  });

  it("server từ chối: giữ nguyên trạng thái và hiện thông báo; thợ xem hồ sơ của chính mình không có nút theo dõi", async () => {
    account = { role: "customer", userId: "u1" };
    follow.mockResolvedValue({ success: false, message: "Không theo dõi được." });
    const page = mount("?s=stf_001");
    page.render();
    await page.toggleFollow("stf_001");
    expect(document.querySelector("[data-follow]").textContent).toBe("Theo dõi");
    expect(document.getElementById("tm-follow-note").textContent).toBe("Không theo dõi được.");

    account = { role: "staff", staffId: "stf_001" };
    page.render();
    expect(document.querySelector("[data-follow]")).toBeNull();
  });
});

describe("tải dữ liệu xã hội", () => {
  it("hồ sơ: nạp bài đăng + danh sách đang theo dõi, rồi vẽ lại", async () => {
    myFollows.mockResolvedValue(["stf_001"]);
    loadProfile.mockResolvedValue({ success: true, posts: [{ id: "p1", imagePath: "assets/images/a.jpg", caption: "x" }], stats: { postCount: 1, followerCount: 1 } });
    account = { role: "customer", userId: "u1" };
    const page = mount("?s=stf_001");
    page.start();
    await flush();
    expect(document.querySelectorAll(".tm-post")).toHaveLength(1);
    expect(document.querySelector("[data-follow]").textContent).toBe("Đang theo dõi");
    expect(loadProfile).toHaveBeenCalledWith("stf_001");
  });

  it("danh sách: nạp số liệu cho đúng các thợ đang hoạt động", async () => {
    const page = mount("");
    page.start();
    await flush();
    expect(loadDirectory.mock.calls[0][0].sort()).toEqual(["stf_001", "stf_002"]);
  });
});

describe("tim và bình luận bài đăng", () => {
  const POSTS = [
    { id: "p1", imagePath: "assets/images/a.jpg", caption: "Nail hồng", createdAt: "2026-11-03T05:00:00Z" },
    { id: "p2", imagePath: "assets/images/b.jpg", caption: "", createdAt: "2026-11-02T05:00:00Z" }
  ];
  const STATS = { p1: { likeCount: 3, commentCount: 2, likedByMe: true }, p2: { likeCount: 0, commentCount: 0, likedByMe: false } };

  async function profileWithPosts() {
    loadProfile.mockResolvedValue({ success: true, posts: POSTS, stats: { postCount: 2, followerCount: 0 } });
    loadStats.mockResolvedValue({ success: true, stats: STATS });
    const page = mount("?s=stf_001");
    page.start();
    await flush();
    return page;
  }

  it("mỗi bài hiện số tim và số bình luận lấy từ máy chủ; bài đã thích có trạng thái bật", async () => {
    await profileWithPosts();
    expect(loadStats).toHaveBeenCalledWith(["p1", "p2"]);
    const [first, second] = document.querySelectorAll(".tm-post-card");
    expect(first.querySelector("[data-like] span").textContent).toBe("3");
    expect(first.querySelector("[data-comments] span").textContent).toBe("2");
    expect(first.querySelector("[data-like]").classList.contains("is-on")).toBe(true);
    expect(first.querySelector("[data-like]").getAttribute("aria-pressed")).toBe("true");
    expect(second.querySelector("[data-like]").classList.contains("is-on")).toBe(false);
  });

  it("chế độ demo không có nút tim và bình luận", () => {
    remote = false;
    const page = mount("?s=stf_001");
    page.profile = { loaded: true, posts: POSTS, stats: { postCount: 2, followerCount: 0 }, error: false };
    page.render();
    expect(document.querySelector(".tm-post-actions")).toBeNull();
  });

  it("đã đăng nhập: bấm tim đổi ngay rồi lấy số từ máy chủ; máy chủ từ chối thì hoàn lại", async () => {
    account = { role: "customer", userId: "u1" };
    const page = await profileWithPosts();
    toggleLike.mockResolvedValueOnce({ success: true, liked: true, likeCount: 1 });
    await page.toggleLike("p2");
    expect(toggleLike).toHaveBeenCalledWith("p2");
    const like2 = () => document.querySelectorAll(".tm-post-card")[1].querySelector("[data-like]");
    expect(like2().classList.contains("is-on")).toBe(true);
    expect(like2().querySelector("span").textContent).toBe("1");

    toggleLike.mockResolvedValueOnce({ success: false, message: "lỗi" });
    await page.toggleLike("p1");
    const like1 = document.querySelector("[data-like]");
    expect(like1.classList.contains("is-on")).toBe(true); // vẫn đang thích như trước
    expect(like1.querySelector("span").textContent).toBe("3");
  });

  it("chưa đăng nhập: bấm tim mở hộp thoại đăng nhập có tên thợ, chưa gọi máy chủ; hủy hộp thoại thì dừng", async () => {
    const page = await profileWithPosts();
    page.accountUI.openAuthModal.mockResolvedValue(null);
    await page.toggleLike("p1");
    expect(page.accountUI.openAuthModal).toHaveBeenCalledWith({ notice: expect.stringContaining("Nguyễn Thị Ánh") });
    expect(toggleLike).not.toHaveBeenCalled();
  });

  it("bấm nút bình luận mở khung xem ảnh có ảnh, chú thích, nút tim và bảng bình luận đã tải; đóng thì gỡ bảng", async () => {
    await profileWithPosts();
    loadComments.mockResolvedValue({ success: true, comments: [{ id: "c1", postId: "p1", authorName: "Mai", body: "Đẹp quá", createdAt: new Date().toISOString(), isMine: false, canDelete: false }], hasMore: false });
    document.querySelector("[data-comments]").click();
    await flush();
    const box = document.getElementById("tm-lightbox");
    expect(box.hidden).toBe(false);
    expect(document.getElementById("tm-lightbox-img").getAttribute("src")).toBe("/assets/images/a.jpg");
    expect(document.getElementById("tm-lightbox-caption").textContent).toBe("Nail hồng");
    expect(document.getElementById("tm-lightbox-like").textContent).toBe("3");
    expect(loadComments).toHaveBeenCalledWith("p1");
    expect(box.querySelector(".cm-body").textContent).toBe("Đẹp quá");

    box.querySelector("[data-close-lightbox]").click();
    expect(box.hidden).toBe(true);
    expect(box.querySelector(".cm")).toBeNull();
  });

  it("thả tim chỉ đổi nút tim: ảnh và các khối khác của trang giữ nguyên (không vẽ lại cả trang)", async () => {
    account = { role: "customer", userId: "u1" };
    const page = await profileWithPosts();
    const img = document.querySelector(".tm-post img");
    const hero = document.querySelector(".tm-hero");
    const week = document.querySelector(".tm-week");
    toggleLike.mockResolvedValueOnce({ success: true, liked: true, likeCount: 1 });
    await page.toggleLike("p2");
    expect(document.querySelectorAll(".tm-post-card")[1].querySelector("[data-like] span").textContent).toBe("1");
    expect(document.querySelector(".tm-post img")).toBe(img);
    expect(document.querySelector(".tm-hero")).toBe(hero);
    expect(document.querySelector(".tm-week")).toBe(week);
  });

  it("số tim về sau: trước đó hiện – thay vì số 0 giả, khi về chỉ đổi con số, ảnh không bị thay", async () => {
    let resolveStats;
    loadStats.mockReturnValue(new Promise((r) => (resolveStats = r)));
    loadProfile.mockResolvedValue({ success: true, posts: POSTS, stats: { postCount: 2, followerCount: 0 } });
    const page = mount("?s=stf_001");
    page.start();
    await flush();
    const img = document.querySelector(".tm-post img");
    expect(img).toBeTruthy();
    expect(document.querySelector("[data-like] span").textContent).toBe("–");
    expect(document.querySelector("[data-comments] span").textContent).toBe("–");

    resolveStats({ success: true, stats: STATS });
    await flush();
    expect(document.querySelector("[data-like] span").textContent).toBe("3");
    expect(document.querySelector("[data-comments] span").textContent).toBe("2");
    expect(document.querySelector(".tm-post img")).toBe(img);
  });

  it("vẽ lại khi nội dung không đổi thì bỏ qua (ảnh giữ nguyên); nội dung đổi thì vẫn vẽ lại", async () => {
    account = { role: "customer", userId: "u1" };
    const page = await profileWithPosts();
    const img = document.querySelector(".tm-post img");
    page.render();
    page.render();
    expect(document.querySelector(".tm-post img")).toBe(img);

    page.follows = new Set(["stf_001"]);
    page.render();
    expect(document.querySelector('[data-follow="stf_001"]').getAttribute("aria-pressed")).toBe("true");
    expect(document.querySelector(".tm-post img")).not.toBe(img);
  });

  it("đích đến từ thông báo (?post=&comment=): hồ sơ tải xong thì tự mở khung ảnh đúng bài và tô sáng đúng bình luận", async () => {
    loadProfile.mockResolvedValue({ success: true, posts: POSTS, stats: { postCount: 2, followerCount: 0 } });
    loadStats.mockResolvedValue({ success: true, stats: STATS });
    const mk = (id) => ({ id, postId: "p2", authorName: `Người ${id}`, body: `Nội dung ${id}`, createdAt: new Date().toISOString(), isMine: false, canDelete: false });
    loadComments.mockResolvedValue({ success: true, comments: [mk("c9"), mk("c8")], replies: [], hasMore: false });
    const page = mount("?s=stf_001&post=p2&comment=c8");
    page.start();
    await flush();
    const box = document.getElementById("tm-lightbox");
    expect(box.hidden).toBe(false);
    expect(document.getElementById("tm-lightbox-img").getAttribute("src")).toBe("/assets/images/b.jpg");
    expect(loadComments).toHaveBeenCalledWith("p2");
    const marked = box.querySelectorAll(".cm-item.is-target");
    expect(marked).toHaveLength(1);
    expect(marked[0].getAttribute("data-comment-id")).toBe("c8");
  });

  it("đích đến là bài không còn: ở lại hồ sơ, không mở khung ảnh, báo ngắn", async () => {
    loadProfile.mockResolvedValue({ success: true, posts: POSTS, stats: { postCount: 2, followerCount: 0 } });
    const page = mount("?s=stf_001&post=p_da_xoa");
    page.start();
    await flush();
    expect(document.getElementById("tm-lightbox")).toBeNull();
    expect(document.getElementById("tm-follow-note").textContent).toBe("Bài đăng này không còn nữa.");
    expect(document.querySelectorAll(".tm-post-card")).toHaveLength(2);
  });

  it("bấm thông báo khi đang ở đúng trang (sự kiện bb:notify-open): mở khung ảnh đúng bài, không cần tải lại trang", async () => {
    const page = await profileWithPosts();
    expect(document.getElementById("tm-lightbox")).toBeNull();
    const img = document.querySelector(".tm-post img");
    window.dispatchEvent(new CustomEvent("bb:notify-open", { detail: { postId: "p1", commentId: null } }));
    await flush();
    expect(document.getElementById("tm-lightbox").hidden).toBe(false);
    expect(document.getElementById("tm-lightbox-img").getAttribute("src")).toBe("/assets/images/a.jpg");
    expect(document.querySelector(".tm-post img")).toBe(img); // trang không bị vẽ lại
    page.closeLightbox();
  });

  it("danh sách theo dõi và hồ sơ công khai được tải song song (cả hai cùng được gọi khi chưa cái nào xong)", async () => {
    let doneFollows;
    let doneProfile;
    myFollows.mockReturnValue(new Promise((r) => (doneFollows = r)));
    loadProfile.mockReturnValue(new Promise((r) => (doneProfile = r)));
    const page = mount("?s=stf_001");
    page.start();
    await flush();
    expect(myFollows).toHaveBeenCalledTimes(1);
    expect(loadProfile).toHaveBeenCalledTimes(1);

    doneFollows([]);
    doneProfile({ success: true, posts: POSTS, stats: { postCount: 2, followerCount: 5 } });
    await flush();
    expect(document.querySelector(".tm-stats").textContent).toContain("5 theo dõi");
    expect(document.querySelectorAll(".tm-post-card")).toHaveLength(2);
  });

  it("số tim của cùng một người dùng chỉ hỏi máy chủ một lần; đăng nhập (đổi người dùng) thì hỏi lại", async () => {
    const page = await profileWithPosts();
    expect(loadStats).toHaveBeenCalledTimes(1);
    await page.loadPostStats();
    await page.refreshFollows();
    expect(loadStats).toHaveBeenCalledTimes(1);

    account = { role: "customer", userId: "u1" };
    await page.loadPostStats();
    expect(loadStats).toHaveBeenCalledTimes(2);
  });

  it("theo dõi thợ chỉ đổi khối nút và số người theo dõi; ảnh và giới thiệu giữ nguyên", async () => {
    account = { role: "customer", userId: "u1" };
    const page = await profileWithPosts();
    const img = document.querySelector(".tm-post img");
    const bio = document.querySelector(".tm-bio");
    follow.mockResolvedValue({ success: true });
    await page.toggleFollow("stf_001");
    expect(follow).toHaveBeenCalledWith("stf_001");
    expect(document.querySelector("[data-follow]").getAttribute("aria-pressed")).toBe("true");
    expect(document.querySelector(".tm-stats").textContent).toContain("1 theo dõi");
    expect(document.querySelector(".tm-post img")).toBe(img);
    expect(document.querySelector(".tm-bio")).toBe(bio);
  });

  it("khung xem ảnh có hai vùng: ảnh ở .tm-lb-media, chú thích + tim + bình luận ở .tm-lb-side", async () => {
    await profileWithPosts();
    document.querySelector("[data-post]").click();
    await flush();
    const box = document.getElementById("tm-lightbox");
    expect(box.querySelector(".tm-lb-media #tm-lightbox-img")).toBeTruthy();
    const side = box.querySelector(".tm-lb-side");
    expect(side.querySelector("#tm-lightbox-caption")).toBeTruthy();
    expect(side.querySelector("#tm-lightbox-like")).toBeTruthy();
    expect(side.querySelector("#tm-lightbox-comments")).toBeTruthy();
  });

  it("bấm ảnh mở lớp xem ảnh lớn; Esc đóng lớp đó trước, Esc lần hai mới đóng khung ảnh", async () => {
    const page = await profileWithPosts(); // gọi onEscape của đúng trang này (phím Esc thật gắn vào document, các test trước để lại nhiều trang)
    document.querySelector("[data-post]").click();
    await flush();
    document.getElementById("tm-lightbox-img").click();
    const zoom = document.getElementById("tm-zoom");
    expect(zoom.hidden).toBe(false);
    expect(document.getElementById("tm-zoom-img").getAttribute("src")).toBe("/assets/images/a.jpg");

    page.onEscape();
    expect(zoom.hidden).toBe(true);
    expect(document.getElementById("tm-lightbox").hidden).toBe(false);

    page.onEscape();
    expect(document.getElementById("tm-lightbox").hidden).toBe(true);
  });

  it("bấm vào lớp xem ảnh lớn thì đóng nó, khung ảnh vẫn mở; đóng khung ảnh cũng đóng luôn lớp phóng to", async () => {
    await profileWithPosts();
    document.querySelector("[data-post]").click();
    await flush();
    document.getElementById("tm-lightbox-img").click();
    document.getElementById("tm-zoom").click();
    expect(document.getElementById("tm-zoom").hidden).toBe(true);
    expect(document.getElementById("tm-lightbox").hidden).toBe(false);

    document.getElementById("tm-lightbox-img").click();
    document.querySelector("[data-close-lightbox]").click();
    expect(document.getElementById("tm-zoom").hidden).toBe(true);
    expect(document.getElementById("tm-lightbox").hidden).toBe(true);
  });

  it("khung xem ảnh không bị đóng khi số tim đổi (trang vẽ lại)", async () => {
    account = { role: "customer", userId: "u1" };
    const page = await profileWithPosts();
    document.querySelector("[data-post]").click();
    toggleLike.mockResolvedValue({ success: true, liked: false, likeCount: 2 });
    document.getElementById("tm-lightbox-like").click();
    await flush();
    expect(document.getElementById("tm-lightbox").hidden).toBe(false);
    expect(document.getElementById("tm-lightbox-like").textContent).toBe("2");
    expect(page.lightboxIndex).toBe(0);
  });
});
