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

async function mount(comments = [], hasMore = false, replies = []) {
  loadComments.mockResolvedValue({ success: true, comments, replies, hasMore });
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
    expect(addComment).toHaveBeenCalledWith("p1", "Đẹp quá", null);
    expect(document.querySelector(".cm-item .cm-body").textContent).toBe("Đẹp quá");
    expect(input.value).toBe("");
    expect(document.querySelector(".cm-count").textContent).toBe("0/500");
    expect(onCountChange).toHaveBeenCalledWith(1);
  });

  it("nhấn Enter gửi bình luận, Shift+Enter xuống dòng không gửi", async () => {
    await mount([]);
    const input = document.querySelector(".cm-input");
    addComment.mockResolvedValue({ success: true, comment: comment("c1", { body: "Bình luận Enter", isMine: true, canDelete: true }) });

    // Shift + Enter: không gửi
    input.value = "Dòng 1";
    input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", shiftKey: true, bubbles: true }));
    await flush();
    expect(addComment).not.toHaveBeenCalled();

    // Enter trống: không gửi
    input.value = "   ";
    input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", shiftKey: false, bubbles: true }));
    await flush();
    expect(addComment).not.toHaveBeenCalled();

    // Enter có nội dung: gửi bình luận
    input.value = "Bình luận Enter";
    input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", shiftKey: false, bubbles: true, cancelable: true }));
    await flush();
    expect(addComment).toHaveBeenCalledWith("p1", "Bình luận Enter", null);
    expect(input.value).toBe("");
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

  describe("đích đến từ thông báo (focusCommentId)", () => {
    const mountFocus = async (focusCommentId) => {
      panel = createCommentPanel({ postId: "p1", focusCommentId, isSignedIn: () => signedIn, onRequireLogin, onCountChange });
      document.body.appendChild(panel.root);
      await panel.load();
    };

    it("cuộn tới và tô sáng đúng bình luận (kể cả phản hồi); giữ tô sáng khi danh sách vẽ lại", async () => {
      const scrolled = vi.fn();
      Element.prototype.scrollIntoView = scrolled;
      loadComments.mockResolvedValue({ success: true, comments: [comment("c2"), comment("c1")], replies: [comment("r1", { parentId: "c1" })], hasMore: false });
      await mountFocus("r1");
      const marked = document.querySelectorAll(".is-target");
      expect(marked).toHaveLength(1);
      expect(marked[0].getAttribute("data-comment-id")).toBe("r1");
      expect(scrolled).toHaveBeenCalledTimes(1);

      // gửi một bình luận mới làm danh sách vẽ lại: tô sáng vẫn còn, và không cuộn lại lần nữa
      addComment.mockResolvedValue({ success: true, comment: comment("c9", { isMine: true }) });
      document.querySelector(".cm-input").value = "Cảm ơn";
      document.querySelector(".cm-form").dispatchEvent(new Event("submit", { cancelable: true, bubbles: true }));
      await flush();
      expect(document.querySelector(".cm-list > .cm-item").getAttribute("data-comment-id")).toBe("c9");
      expect(document.querySelector(".is-target").getAttribute("data-comment-id")).toBe("r1");
      expect(scrolled).toHaveBeenCalledTimes(1);
      delete Element.prototype.scrollIntoView;
    });

    it("bình luận chưa có trong trang đầu: nạp thêm trang cũ hơn rồi mới tô sáng; không có thì bỏ qua êm", async () => {
      const page1 = { success: true, comments: [comment("c3", { createdAt: "2026-11-03T00:00:00Z" })], replies: [], hasMore: true };
      const page2 = { success: true, comments: [comment("c1", { createdAt: "2026-11-01T00:00:00Z" })], replies: [], hasMore: false };
      loadComments.mockResolvedValueOnce(page1).mockResolvedValueOnce(page2);
      await mountFocus("c1");
      expect(loadComments).toHaveBeenCalledTimes(2);
      expect(loadComments).toHaveBeenLastCalledWith("p1", "2026-11-03T00:00:00Z");
      expect(document.querySelector(".is-target").getAttribute("data-comment-id")).toBe("c1");

      panel.destroy();
      loadComments.mockReset();
      loadComments.mockResolvedValue({ success: true, comments: [comment("c3")], replies: [], hasMore: false });
      await mountFocus("c_khong_co");
      expect(document.querySelector(".is-target")).toBeNull();
      expect(loadComments).toHaveBeenCalledTimes(1);
    });
  });

  describe("trả lời bình luận", () => {
    const reply = (id, parentId, over = {}) => comment(id, { parentId, replyToName: "Người c1", ...over });
    const submitWith = async (text) => {
      const input = document.querySelector(".cm-input");
      input.value = text;
      document.querySelector(".cm-form").dispatchEvent(new Event("submit", { cancelable: true, bubbles: true }));
      await flush();
    };

    it("phản hồi hiện thụt vào dưới bình luận gốc của nó, kèm @tên người được trả lời; bình luận gốc khác không bị lẫn", async () => {
      await mount([comment("c2"), comment("c1")], false, [reply("r1", "c1"), reply("r2", "c1", { replyToName: "Người r1" })]);
      const roots = document.querySelectorAll(".cm-list > .cm-item");
      expect(roots).toHaveLength(2);
      expect(roots[0].querySelector(".cm-replies")).toBeNull();
      const children = roots[1].querySelectorAll(".cm-replies > .cm-reply");
      expect(children).toHaveLength(2);
      expect(children[0].querySelector(".cm-mention").textContent).toBe("@Người c1");
      expect(children[1].querySelector(".cm-mention").textContent).toBe("@Người r1");
      expect(children[0].querySelector(".cm-body").textContent).toBe("@Người c1 Nội dung r1");
      expect(children[0].querySelector(".cm-replies")).toBeNull(); // không lồng sâu hơn một cấp
    });

    it("bấm Trả lời: hiện thanh 'Đang trả lời <tên>', gửi kèm id bình luận được trả lời, phản hồi nối vào nhóm, thanh tự ẩn, đếm tăng 1", async () => {
      await mount([comment("c1")]);
      document.querySelector(".cm-item .cm-reply-btn").click();
      const bar = document.querySelector(".cm-replying");
      expect(bar.hidden).toBe(false);
      expect(bar.textContent).toContain("Đang trả lời Người c1");
      expect(document.querySelector(".cm-input").placeholder).toBe("Viết phản hồi...");

      addComment.mockResolvedValue({ success: true, comment: reply("r9", "c1", { body: "Cảm ơn", isMine: true, canDelete: true }) });
      await submitWith("Cảm ơn");
      expect(addComment).toHaveBeenCalledWith("p1", "Cảm ơn", "c1");
      const sub = document.querySelectorAll(".cm-list > .cm-item")[0].querySelectorAll(".cm-replies > .cm-reply");
      expect(sub).toHaveLength(1);
      expect(sub[0].querySelector(".cm-body").textContent).toContain("Cảm ơn");
      expect(bar.hidden).toBe(true);
      expect(document.querySelector(".cm-input").placeholder).toBe("Viết bình luận...");
      expect(onCountChange).toHaveBeenCalledWith(1);
    });

    it("trả lời một phản hồi: gửi id của phản hồi đó (máy chủ tự xếp về gốc); Hủy thì lần gửi sau là bình luận gốc", async () => {
      await mount([comment("c1")], false, [reply("r1", "c1")]);
      document.querySelector(".cm-reply .cm-reply-btn").click();
      expect(document.querySelector(".cm-replying").textContent).toContain("Đang trả lời Người r1");
      addComment.mockResolvedValue({ success: true, comment: reply("r2", "c1") });
      await submitWith("lần 1");
      expect(addComment).toHaveBeenLastCalledWith("p1", "lần 1", "r1");

      document.querySelector(".cm-item .cm-reply-btn").click();
      document.querySelector(".cm-replying-cancel").click();
      expect(document.querySelector(".cm-replying").hidden).toBe(true);
      addComment.mockResolvedValue({ success: true, comment: comment("c8") });
      await submitWith("lần 2");
      expect(addComment).toHaveBeenLastCalledWith("p1", "lần 2", null);
      expect(document.querySelector(".cm-list > .cm-item").getAttribute("data-comment-id")).toBe("c8"); // bình luận gốc lên đầu
    });

    it("chưa đăng nhập: bấm Trả lời mở hộp thoại đăng nhập, không hiện thanh trả lời", async () => {
      signedIn = false;
      await mount([comment("c1")]);
      document.querySelector(".cm-reply-btn").click();
      await flush();
      expect(onRequireLogin).toHaveBeenCalledTimes(1);
      expect(document.querySelector(".cm-replying").hidden).toBe(true);
    });

    it("xóa bình luận gốc: cả nhóm phản hồi biến mất và số đếm giảm đúng số máy chủ đã xóa; xóa một phản hồi thì chỉ giảm 1", async () => {
      await mount([comment("c1", { canDelete: true })], false, [reply("r1", "c1", { canDelete: true }), reply("r2", "c1")]);
      deleteComment.mockResolvedValueOnce({ success: true, removed: 1 });
      const delReply = document.querySelector(".cm-reply .cm-del");
      delReply.click();
      delReply.click();
      await flush();
      expect(deleteComment).toHaveBeenLastCalledWith("r1");
      expect(onCountChange).toHaveBeenLastCalledWith(-1);
      expect(document.querySelectorAll(".cm-reply")).toHaveLength(1);

      deleteComment.mockResolvedValueOnce({ success: true, removed: 2 });
      const delRoot = document.querySelector(".cm-list > .cm-item > .cm-actions .cm-del");
      delRoot.click();
      delRoot.click();
      await flush();
      expect(deleteComment).toHaveBeenLastCalledWith("c1");
      expect(onCountChange).toHaveBeenLastCalledWith(-2);
      expect(document.querySelectorAll(".cm-item")).toHaveLength(0);
    });
  });

  it("destroy gỡ bảng khỏi trang", async () => {
    await mount([comment("c1")]);
    panel.destroy();
    expect(document.querySelector(".cm")).toBeNull();
  });
});
