/**
 * Hồ sơ công khai (services/social.service.js): kiểm tra đầu vào, ảnh xem trước, luồng đăng bài (nén -> tải lên -> RPC),
 * theo dõi/bỏ theo dõi. Supabase và Storage được giả lập; không cần mạng.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";

const staffCreatePost = vi.fn();
const staffDeletePost = vi.fn();
const followStaff = vi.fn();
const unfollowStaff = vi.fn();
const fetchStaffPosts = vi.fn();
const fetchRecentPosts = vi.fn();
const fetchFeedPosts = vi.fn();
const fetchStaffStats = vi.fn();
const fetchMyFollows = vi.fn();
const compressToWebp = vi.fn();
const uploadMedia = vi.fn();
let remote = true;

vi.mock("../src/core/config.js", async (importOriginal) => ({
  ...(await importOriginal()),
  isRemote: () => remote
}));
vi.mock("../src/repositories/remote.repository.js", async (importOriginal) => ({
  ...(await importOriginal()),
  fetchStaffPosts: (...a) => fetchStaffPosts(...a),
  fetchRecentPosts: (...a) => fetchRecentPosts(...a),
  fetchFeedPosts: (...a) => fetchFeedPosts(...a),
  fetchStaffStats: (...a) => fetchStaffStats(...a),
  fetchMyFollows: (...a) => fetchMyFollows(...a),
  remoteApi: {
    staffCreatePost: (...a) => staffCreatePost(...a),
    staffDeletePost: (...a) => staffDeletePost(...a),
    followStaff: (...a) => followStaff(...a),
    unfollowStaff: (...a) => unfollowStaff(...a)
  }
}));
vi.mock("../src/services/media.service.js", async (importOriginal) => ({
  ...(await importOriginal()),
  compressToWebp: (...a) => compressToWebp(...a),
  uploadMedia: (...a) => uploadMedia(...a)
}));

const { socialService, validateCaption, initialsOf, latestPostByStaff, postImageUrl, CAPTION_MAX, FEED_PAGE } = await import("../src/services/social.service.js");
const { staffPostPath } = await import("../src/services/media.service.js");

const img = (over = {}) => ({ type: "image/jpeg", size: 2000, ...over });

beforeEach(() => {
  remote = true;
  [staffCreatePost, staffDeletePost, followStaff, unfollowStaff, fetchStaffPosts, fetchRecentPosts, fetchFeedPosts, fetchStaffStats, fetchMyFollows, compressToWebp, uploadMedia].forEach((fn) => fn.mockReset());
  compressToWebp.mockResolvedValue({ size: 10 });
  uploadMedia.mockResolvedValue({ success: true });
});

describe("tiện ích", () => {
  it("validateCaption: tối đa 300 ký tự (sau khi cắt khoảng trắng)", () => {
    expect(validateCaption("")).toBe("");
    expect(validateCaption("a".repeat(CAPTION_MAX))).toBe("");
    expect(validateCaption(`  ${"a".repeat(CAPTION_MAX)}  `)).toBe("");
    expect(validateCaption("a".repeat(CAPTION_MAX + 1))).toMatch(/300/);
  });

  it("initialsOf: hai chữ cái cuối của tên, rơi về ? khi rỗng", () => {
    expect(initialsOf("Nguyễn Thị Ánh")).toBe("TÁ");
    expect(initialsOf("Hà")).toBe("H");
    expect(initialsOf("")).toBe("?");
  });

  it("latestPostByStaff: lấy bài đầu tiên (mới nhất) của mỗi thợ", () => {
    const posts = [
      { id: "p3", staffId: "a" },
      { id: "p2", staffId: "b" },
      { id: "p1", staffId: "a" }
    ];
    const map = latestPostByStaff(posts);
    expect(map.get("a").id).toBe("p3");
    expect(map.get("b").id).toBe("p2");
    expect(map.size).toBe(2);
  });

  it("staffPostPath: nằm trong thư mục posts của đúng thợ; mã thợ sai thì ném lỗi", () => {
    expect(staffPostPath("stf_001", 123)).toBe("staff/stf_001/posts/123.webp");
    expect(() => staffPostPath("../x")).toThrow(/không hợp lệ/);
    expect(() => staffPostPath("")).toThrow();
  });

  it("postImageUrl: file tĩnh assets/ và đường dẫn bucket đều ra URL hiển thị được", () => {
    expect(postImageUrl({ imagePath: "assets/images/a.jpg" })).toBe("/assets/images/a.jpg");
    expect(postImageUrl({ imagePath: "https://x.test/a.jpg" })).toBe("https://x.test/a.jpg");
    expect(postImageUrl(null)).toBe("");
  });
});

describe("createPost", () => {
  it("ảnh sai loại hoặc chú thích quá dài: không nén, không tải lên, không gọi server", async () => {
    const bad = await socialService.createPost("stf_001", img({ type: "application/pdf" }), "x");
    expect(bad.success).toBe(false);
    const long = await socialService.createPost("stf_001", img(), "a".repeat(CAPTION_MAX + 1));
    expect(long.message).toMatch(/300/);
    expect(compressToWebp).not.toHaveBeenCalled();
    expect(uploadMedia).not.toHaveBeenCalled();
    expect(staffCreatePost).not.toHaveBeenCalled();
  });

  it("thành công: nén -> tải lên staff/<id>/posts/ -> gọi RPC với cùng đường dẫn và chú thích đã cắt khoảng trắng", async () => {
    staffCreatePost.mockResolvedValue({ id: "pst_1", staffId: "stf_001", imagePath: "staff/stf_001/posts/1.webp", caption: "Nail gel", createdAt: "2026-11-03T00:00:00Z" });
    const res = await socialService.createPost("stf_001", img(), "  Nail gel  ");
    expect(res.success).toBe(true);
    expect(res.post.id).toBe("pst_1");
    const path = uploadMedia.mock.calls[0][0];
    expect(path).toMatch(/^staff\/stf_001\/posts\/\d+\.webp$/);
    expect(staffCreatePost).toHaveBeenCalledWith(path, "Nail gel");
  });

  it("tải ảnh lên lỗi thì không tạo bài; RPC lỗi thì báo thông điệp của server", async () => {
    uploadMedia.mockResolvedValue({ success: false, message: "Không tải được ảnh lên." });
    const up = await socialService.createPost("stf_001", img(), "");
    expect(up.success).toBe(false);
    expect(staffCreatePost).not.toHaveBeenCalled();

    uploadMedia.mockResolvedValue({ success: true });
    staffCreatePost.mockRejectedValue({ code: "P0001", message: "Đã đạt tối đa 60 bài.", details: "TOO_MANY_POSTS" });
    const over = await socialService.createPost("stf_001", img(), "");
    expect(over.success).toBe(false);
    expect(over.message).toMatch(/60 bài/);
  });

  it("mã thợ không hợp lệ: trả lỗi, không tải lên", async () => {
    const res = await socialService.createPost("../x", img(), "");
    expect(res.success).toBe(false);
    expect(uploadMedia).not.toHaveBeenCalled();
  });
});

describe("tải dữ liệu công khai", () => {
  it("loadProfile: bài đăng + số liệu của thợ; chế độ demo trả rỗng", async () => {
    fetchStaffPosts.mockResolvedValue([{ id: "p1" }]);
    fetchStaffStats.mockResolvedValue({ stf_001: { postCount: 1, followerCount: 3 } });
    const res = await socialService.loadProfile("stf_001");
    expect(res).toMatchObject({ success: true, posts: [{ id: "p1" }], stats: { postCount: 1, followerCount: 3 } });
    expect(fetchStaffStats).toHaveBeenCalledWith(["stf_001"]);

    remote = false;
    expect(await socialService.loadProfile("stf_001")).toMatchObject({ success: true, posts: [] });
  });

  it("loadProfile: lỗi mạng trả success=false; loadDirectory nuốt lỗi để danh sách vẫn hiện", async () => {
    fetchStaffPosts.mockRejectedValue(new TypeError("Failed to fetch"));
    expect((await socialService.loadProfile("stf_001")).success).toBe(false);

    fetchStaffStats.mockRejectedValue(new Error("x"));
    fetchRecentPosts.mockResolvedValue([]);
    const dir = await socialService.loadDirectory(["stf_001"]);
    expect(dir.stats).toEqual({});
    expect(dir.previews.size).toBe(0);
  });

  it("loadFeed: truyền mốc phân trang và cỡ trang; trả bài và hasMore; lỗi mạng trả success=false; demo trả rỗng", async () => {
    fetchFeedPosts.mockResolvedValue({ posts: [{ id: "p1" }], hasMore: true });
    const res = await socialService.loadFeed("2026-11-02T05:00:00Z");
    expect(fetchFeedPosts).toHaveBeenCalledWith("2026-11-02T05:00:00Z", FEED_PAGE);
    expect(res).toEqual({ success: true, posts: [{ id: "p1" }], hasMore: true });
    await socialService.loadFeed();
    expect(fetchFeedPosts).toHaveBeenLastCalledWith(null, FEED_PAGE);

    fetchFeedPosts.mockRejectedValue(new TypeError("Failed to fetch"));
    expect((await socialService.loadFeed()).success).toBe(false);

    remote = false;
    fetchFeedPosts.mockClear();
    expect(await socialService.loadFeed()).toEqual({ success: true, posts: [], hasMore: false });
    expect(fetchFeedPosts).not.toHaveBeenCalled();
  });

  it("myFollows: chưa đăng nhập hoặc lỗi thì trả rỗng", async () => {
    fetchMyFollows.mockRejectedValue(new Error("401"));
    expect(await socialService.myFollows()).toEqual([]);
    fetchMyFollows.mockResolvedValue(["stf_001"]);
    expect(await socialService.myFollows()).toEqual(["stf_001"]);
  });
});

describe("theo dõi", () => {
  it("follow/unfollow gọi đúng RPC; lỗi AUTH_REQUIRED được báo lại", async () => {
    followStaff.mockResolvedValue({});
    unfollowStaff.mockResolvedValue({});
    expect((await socialService.follow("stf_001")).success).toBe(true);
    expect(followStaff).toHaveBeenCalledWith("stf_001");
    expect((await socialService.unfollow("stf_001")).success).toBe(true);

    followStaff.mockRejectedValue({ code: "42501", message: "Cần đăng nhập để theo dõi.", details: "AUTH_REQUIRED" });
    const res = await socialService.follow("stf_001");
    expect(res).toMatchObject({ success: false, code: "AUTH_REQUIRED" });
  });
});
