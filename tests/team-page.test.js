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
const follow = vi.fn();
const unfollow = vi.fn();
const generateSlots = vi.fn();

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
  onAccountChange: vi.fn(),
  startAccount: vi.fn().mockResolvedValue(null)
}));
vi.mock("../src/services/social.service.js", async (importOriginal) => ({
  ...(await importOriginal()),
  socialService: {
    loadProfile: (...a) => loadProfile(...a),
    loadDirectory: (...a) => loadDirectory(...a),
    myFollows: (...a) => myFollows(...a),
    follow: (...a) => follow(...a),
    unfollow: (...a) => unfollow(...a)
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
  [loadProfile, loadDirectory, myFollows, follow, unfollow, generateSlots].forEach((fn) => fn.mockReset());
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
