/**
 * Bảng bình luận (components/comment-panel.js): danh sách, gửi, xóa và báo cáo hai bước, phân trang, chưa đăng nhập, XSS.
 * interaction.service được giả lập; DOM jsdom thật.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

const loadComments = vi.fn();
const addComment = vi.fn();
const deleteComment = vi.fn();
const reportComment = vi.fn();

vi.mock("../src/services/interaction.service.js", async (importOriginal) => ({
  ...(await importOriginal()),
  interactionService: {
    loadComments: (...a) => loadComments(...a),
    addComment: (...a) => addComment(...a),
    deleteComment: (...a) => deleteComment(...a),
    reportComment: (...a) => reportComment(...a)
  }
}));

const { createCommentPanel } = await import("../src/components/comment-panel.js");

const comment = (id, over = {}) => ({ id, postId: "p1", authorName: `Người ${id}`, body: `Nội dung ${id}`, createdAt: new Date().toISOString(), isMine: false, canDelete: false, ...over });
const tick = () => new Promise((r) => setTimeout(r, 0));
const flush = async () => {
  for (let i = 0; i < 6; i++) await tick();
};

let panel;
let signedIn;
const onRequireLogin = vi.fn();
const onCountChange = vi.fn();

async function mount(comments = [], hasMore = false) {
  loadComments.mockResolvedValue({ success: true, comments, hasMore });
  panel = createCommentPanel({ postId: "p1", isSignedIn: () => signedIn, onRequireLogin, onCountChange });
  document.body.appendChild(panel.root);
  await panel.load();
  return panel;
}

beforeEach(() => {
  document.body.innerHTML = "";
  signedIn = true;
  [loadComments, addComment, deleteComment, reportComment, onRequireLogin, onCountChange].forEach((fn) => fn.mockReset());
});

afterEach(() => {
  panel?.destroy();
  panel = null;
});

describe("bảng bình luận", () => {
  it("hiện từng bình luận (tên, nội dung, thời gian); trống thì có lời nhắn; lỗi tải có nút Thử lại", async () => {
    await mount([comment("c2"), comment("c1")]);
    const items = document.querySelectorAll(".cm-item");
    expect(items).toHaveLength(2);
    expect(items[0].querySelector(".cm-author").textContent).toBe("Người c2");
    expect(items[0].querySelector(".cm-body").textContent).toBe("Nội dung c2");
    expect(items[0].querySelector(".cm-time").textContent).toBe("vừa xong");

    panel.destroy();
    await mount([]);
    expect(document.querySelector(".cm-empty").textContent).toContain("Chưa có bình luận");

    panel.destroy();
    loadComments.mockResolvedValueOnce({ success: false, message: "mạng" });
    panel = createCommentPanel({ postId: "p1", isSignedIn: () => signedIn, onRequireLogin, onCountChange });
    document.body.appendChild(panel.root);
    await panel.load();
    expect(document.querySelector(".cm-empty").textContent).toContain("Không tải được bình luận");
    loadComments.mockResolvedValue({ success: true, comments: [comment("c1")], hasMore: false });
    document.querySelector(".cm-empty .cm-act").click();
    await flush();
    expect(document.querySelectorAll(".cm-item")).toHaveLength(1);
  });

  it("nội dung HTML trong bình luận và tên hiện như chữ, không tạo phần tử", async () => {
    await mount([comment("c1", { authorName: "<b>Hack</b>", body: "<img src=x onerror=alert(1)>" })]);
    expect(document.querySelector(".cm-body img")).toBeNull();
    expect(document.querySelector(".cm-author b")).toBeNull();
    expect(document.querySelector(".cm-body").textContent).toBe("<img src=x onerror=alert(1)>");
  });

  it("'Xem thêm' nạp trang cũ hơn từ mốc của bình luận cuối và nối vào danh sách", async () => {
    await mount([comment("c3", { createdAt: "2026-11-03T00:00:00Z" }), comment("c2", { createdAt: "2026-11-02T00:00:00Z" })], true);
    const more = document.querySelector(".cm-more");
    expect(more.hidden).toBe(false);
    loadComments.mockResolvedValueOnce({ success: true, comments: [comment("c1")], hasMore: false });
    more.click();
    await flush();
    expect(loadComments).toHaveBeenLastCalledWith("p1", "2026-11-02T00:00:00Z");
    expect(document.querySelectorAll(".cm-item")).toHaveLength(3);
    expect(more.hidden).toBe(true);
  });

  it("gửi bình luận: lên đầu danh sách, xóa ô nhập, báo số đếm tăng 1; đếm ký tự khi gõ", async () => {
    await mount([comment("c1")]);
    const input = document.querySelector(".cm-input");
    input.value = "Đẹp quá";
    input.dispatchEvent(new Event("input", { bubbles: true }));
    expect(document.querySelector(".cm-count").textContent).toBe("7/500");
    addComment.mockResolvedValue({ success: true, comment: comment("c9", { body: "Đẹp quá", isMine: true, canDelete: true }) });
    document.querySelector(".cm-form").dispatchEvent(new Event("submit", { cancelable: true, bubbles: true }));
    await flush();
    expect(addComment).toHaveBeenCalledWith("p1", "Đẹp quá");
    expect(document.querySelector(".cm-item .cm-body").textContent).toBe("Đẹp quá");
    expect(input.value).toBe("");
    expect(document.querySelector(".cm-count").textContent).toBe("0/500");
    expect(onCountChange).toHaveBeenCalledWith(1);
  });

  it("gửi lỗi: hiện lời báo dưới ô nhập và giữ nội dung; lỗi cần đăng nhập thì mở hộp thoại đăng nhập", async () => {
    await mount([]);
    const input = document.querySelector(".cm-input");
    input.value = "nhanh quá";
    addComment.mockResolvedValueOnce({ success: false, message: "Bạn bình luận quá nhanh.", code: "RATE_LIMITED" });
    document.querySelector(".cm-form").dispatchEvent(new Event("submit", { cancelable: true, bubbles: true }));
    await flush();
    expect(document.querySelector(".cm-error").hidden).toBe(false);
    expect(document.querySelector(".cm-error").textContent).toBe("Bạn bình luận quá nhanh.");
    expect(input.value).toBe("nhanh quá");
    expect(onCountChange).not.toHaveBeenCalled();

    addComment.mockResolvedValueOnce({ success: false, message: "đăng nhập", authRequired: true });
    document.querySelector(".cm-form").dispatchEvent(new Event("submit", { cancelable: true, bubbles: true }));
    await flush();
    expect(onRequireLogin).toHaveBeenCalledTimes(1);
  });

  it("chưa đăng nhập: chạm vào ô nhập hoặc gửi thì mở hộp thoại đăng nhập, không gọi máy chủ", async () => {
    signedIn = false;
    await mount([comment("c1")]);
    document.querySelector(".cm-input").dispatchEvent(new Event("focus"));
    await flush();
    expect(onRequireLogin).toHaveBeenCalledTimes(1);
    document.querySelector(".cm-form").dispatchEvent(new Event("submit", { cancelable: true, bubbles: true }));
    await flush();
    expect(onRequireLogin).toHaveBeenCalledTimes(2);
    expect(addComment).not.toHaveBeenCalled();
    expect(document.querySelector(".cm-report")).toBeNull(); // khách vãng lai không thấy nút Báo cáo
  });

  it("Xóa chỉ hiện khi máy chủ cho phép (canDelete); cần bấm hai lần; xóa xong bỏ khỏi danh sách và báo số đếm giảm 1", async () => {
    await mount([comment("c2", { canDelete: true }), comment("c1", { canDelete: false })]);
    const items = document.querySelectorAll(".cm-item");
    expect(items[0].querySelector(".cm-del")).toBeTruthy();
    expect(items[1].querySelector(".cm-del")).toBeNull();

    deleteComment.mockResolvedValue({ success: true });
    const del = items[0].querySelector(".cm-del");
    del.click();
    expect(del.textContent).toBe("Bấm lại để xóa");
    expect(deleteComment).not.toHaveBeenCalled();
    del.click();
    await flush();
    expect(deleteComment).toHaveBeenCalledWith("c2");
    expect(document.querySelectorAll(".cm-item")).toHaveLength(1);
    expect(onCountChange).toHaveBeenCalledWith(-1);
  });

  it("Báo cáo: có ở bình luận của người khác khi đã đăng nhập, không có ở bình luận của mình; hai bước; xong thì hiện 'Đã gửi báo cáo'", async () => {
    await mount([comment("c2", { isMine: true, canDelete: true }), comment("c1")]);
    const items = document.querySelectorAll(".cm-item");
    expect(items[0].querySelector(".cm-report")).toBeNull();
    const report = items[1].querySelector(".cm-report");
    expect(report).toBeTruthy();
    reportComment.mockResolvedValue({ success: true });
    report.click();
    expect(reportComment).not.toHaveBeenCalled();
    report.click();
    await flush();
    expect(reportComment).toHaveBeenCalledWith("c1");
    expect(items[1].querySelector(".cm-reported").textContent).toBe("Đã gửi báo cáo.");
    expect(items[1].querySelector(".cm-report")).toBeNull();
  });

  it("destroy gỡ bảng khỏi trang", async () => {
    await mount([comment("c1")]);
    panel.destroy();
    expect(document.querySelector(".cm")).toBeNull();
  });
});
