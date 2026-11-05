/**
 * Tim và bình luận (services/interaction.service.js): kiểm đầu vào, ánh xạ số liệu, dịch lỗi, "cần đăng nhập".
 */
import { describe, it, expect, vi, beforeEach } from "vitest";

let remote = true;
const postStats = vi.fn();
const togglePostLike = vi.fn();
const listPostComments = vi.fn();
const addPostComment = vi.fn();
const deletePostComment = vi.fn();
const reportComment = vi.fn();

vi.mock("../src/core/config.js", async (importOriginal) => ({ ...(await importOriginal()), isRemote: () => remote }));
vi.mock("../src/repositories/remote.repository.js", async (importOriginal) => ({
  ...(await importOriginal()),
  remoteApi: {
    postStats: (...a) => postStats(...a),
    togglePostLike: (...a) => togglePostLike(...a),
    listPostComments: (...a) => listPostComments(...a),
    addPostComment: (...a) => addPostComment(...a),
    deletePostComment: (...a) => deletePostComment(...a),
    reportComment: (...a) => reportComment(...a)
  }
}));

const { interactionService, validateComment, COMMENT_MAX, COMMENT_PAGE } = await import("../src/services/interaction.service.js");

beforeEach(() => {
  remote = true;
  [postStats, togglePostLike, listPostComments, addPostComment, deletePostComment, reportComment].forEach((fn) => fn.mockReset());
});

describe("validateComment", () => {
  it("từ chối rỗng, chỉ khoảng trắng và quá dài; chấp nhận đúng giới hạn", () => {
    expect(validateComment("")).toMatch(/nhập nội dung/);
    expect(validateComment("   ")).toMatch(/nhập nội dung/);
    expect(validateComment(undefined)).toMatch(/nhập nội dung/);
    expect(validateComment("x".repeat(COMMENT_MAX + 1))).toMatch(/tối đa 500/);
    expect(validateComment("x".repeat(COMMENT_MAX))).toBe("");
    expect(validateComment("  Đẹp quá  ")).toBe("");
  });
});

describe("loadStats", () => {
  it("gom số liệu thành { [postId]: {...} }; không có bài hoặc chế độ demo thì không gọi máy chủ", async () => {
    postStats.mockResolvedValue([
      { postId: "p1", likeCount: 3, commentCount: 1, likedByMe: true },
      { postId: "p2", likeCount: 0, commentCount: 0, likedByMe: false }
    ]);
    const res = await interactionService.loadStats(["p1", "p2"]);
    expect(postStats).toHaveBeenCalledWith(["p1", "p2"]);
    expect(res).toEqual({ success: true, stats: { p1: { likeCount: 3, commentCount: 1, likedByMe: true }, p2: { likeCount: 0, commentCount: 0, likedByMe: false } } });

    postStats.mockClear();
    expect(await interactionService.loadStats([])).toEqual({ success: true, stats: {} });
    remote = false;
    expect(await interactionService.loadStats(["p1"])).toEqual({ success: true, stats: {} });
    expect(postStats).not.toHaveBeenCalled();
  });

  it("lỗi mạng trả thông báo tiếng Việt và isNetwork", async () => {
    postStats.mockRejectedValue(new TypeError("Failed to fetch"));
    const res = await interactionService.loadStats(["p1"]);
    expect(res).toMatchObject({ success: false, isNetwork: true });
    expect(res.message).toMatch(/Mất kết nối mạng/);
  });
});

describe("toggleLike", () => {
  it("trả liked và likeCount của máy chủ", async () => {
    togglePostLike.mockResolvedValue({ liked: true, likeCount: 4 });
    expect(await interactionService.toggleLike("p1")).toEqual({ success: true, liked: true, likeCount: 4 });
    expect(togglePostLike).toHaveBeenCalledWith("p1");
  });

  it("chưa đăng nhập: authRequired để giao diện mở hộp thoại đăng nhập", async () => {
    togglePostLike.mockRejectedValue({ code: "P0001", message: "Vui lòng đăng nhập.", details: "AUTH_REQUIRED" });
    const res = await interactionService.toggleLike("p1");
    expect(res).toMatchObject({ success: false, authRequired: true, code: "AUTH_REQUIRED" });
  });
});

describe("bình luận", () => {
  it("loadComments: truyền mốc phân trang và số lượng mỗi trang; demo trả rỗng", async () => {
    listPostComments.mockResolvedValue({ comments: [{ id: "c1" }], replies: [{ id: "r1", parentId: "c1" }], hasMore: true });
    const res = await interactionService.loadComments("p1", "2026-11-01T00:00:00Z");
    expect(listPostComments).toHaveBeenCalledWith("p1", "2026-11-01T00:00:00Z", COMMENT_PAGE);
    expect(res).toEqual({ success: true, comments: [{ id: "c1" }], replies: [{ id: "r1", parentId: "c1" }], hasMore: true });
    remote = false;
    expect(await interactionService.loadComments("p1")).toEqual({ success: true, comments: [], replies: [], hasMore: false });
  });

  it("loadComments: máy chủ cũ không trả replies thì coi như rỗng", async () => {
    listPostComments.mockResolvedValue({ comments: [{ id: "c1" }], hasMore: false });
    expect((await interactionService.loadComments("p1")).replies).toEqual([]);
  });

  it("addComment: không gọi máy chủ khi nội dung sai; gửi nội dung đã cắt khoảng trắng; dịch lỗi giới hạn tần suất", async () => {
    expect(await interactionService.addComment("p1", "   ")).toMatchObject({ success: false, code: "INVALID_COMMENT" });
    expect(addPostComment).not.toHaveBeenCalled();

    addPostComment.mockResolvedValueOnce({ id: "c9", body: "Đẹp quá" });
    expect(await interactionService.addComment("p1", "  Đẹp quá  ")).toEqual({ success: true, comment: { id: "c9", body: "Đẹp quá" } });
    expect(addPostComment).toHaveBeenCalledWith("p1", "Đẹp quá", null);

    addPostComment.mockResolvedValueOnce({ id: "c10", parentId: "c1" });
    await interactionService.addComment("p1", "Cảm ơn", "c1");
    expect(addPostComment).toHaveBeenLastCalledWith("p1", "Cảm ơn", "c1");

    addPostComment.mockRejectedValueOnce({ code: "P0001", message: "Bình luận cần trả lời không còn tồn tại.", details: "INVALID_PARENT" });
    expect(await interactionService.addComment("p1", "x", "c_da_xoa")).toMatchObject({ success: false, code: "INVALID_PARENT" });

    addPostComment.mockRejectedValueOnce({ code: "P0001", message: "Bạn bình luận quá nhanh. Vui lòng đợi một chút rồi thử lại.", details: "RATE_LIMITED" });
    const limited = await interactionService.addComment("p1", "lần nữa");
    expect(limited).toMatchObject({ success: false, code: "RATE_LIMITED", authRequired: false });
    expect(limited.message).toMatch(/quá nhanh/);
  });

  it("xóa và báo cáo: thành công, lỗi quyền được trả lại; lý do báo cáo bị cắt còn 200 ký tự", async () => {
    deletePostComment.mockResolvedValueOnce({ id: "c1", removed: 3 });
    expect(await interactionService.deleteComment("c1")).toEqual({ success: true, removed: 3 }); // xóa gốc kèm 2 phản hồi
    deletePostComment.mockResolvedValueOnce({ id: "c5" });
    expect(await interactionService.deleteComment("c5")).toEqual({ success: true, removed: 1 }); // máy chủ cũ không trả removed
    deletePostComment.mockRejectedValueOnce({ code: "42501", message: "Bạn không có quyền xóa bình luận này.", details: null });
    expect((await interactionService.deleteComment("c2")).success).toBe(false);

    reportComment.mockResolvedValue({ reported: true });
    expect(await interactionService.reportComment("c1", "  " + "x".repeat(300) + "  ")).toEqual({ success: true });
    expect(reportComment.mock.calls[0][1]).toHaveLength(200);
  });
});
