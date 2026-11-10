/**
 * Khung bình luận (components/comment-sheet.js): mở ngay trên trang, đóng bằng nút/nền/Esc, trả tiêu điểm, một khung một lúc,
 * đăng nhập rồi nạp lại, số đếm báo ngược lên trang. interaction.service được giả lập; DOM jsdom thật.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

const loadComments = vi.fn();
const addComment = vi.fn();

vi.mock("../src/services/interaction.service.js", async (importOriginal) => ({
  ...(await importOriginal()),
  interactionService: { loadComments: (...a) => loadComments(...a), addComment: (...a) => addComment(...a), deleteComment: vi.fn(), reportComment: vi.fn() }
}));

const { openCommentSheet, closeCommentSheet } = await import("../src/components/comment-sheet.js");

const tick = () => new Promise((r) => setTimeout(r, 0));
const flush = async () => {
  for (let i = 0; i < 6; i++) await tick();
};
const comment = (id, over = {}) => ({ id, postId: "p1", authorName: `Người ${id}`, body: `Nội dung ${id}`, createdAt: new Date().toISOString(), isMine: false, canDelete: false, ...over });

let signedIn;
const onRequireLogin = vi.fn();
const onCountChange = vi.fn();
const onClosed = vi.fn();

function open(over = {}) {
  const opener = document.createElement("button");
  opener.textContent = "mở";
  document.body.appendChild(opener);
  const sheet = openCommentSheet({ postId: "p1", title: "Bình luận bài của Ánh", opener, isSignedIn: () => signedIn, onRequireLogin, onCountChange, onClosed, ...over });
  return { sheet, opener };
}

beforeEach(() => {
  document.body.innerHTML = "";
  document.body.style.overflow = "";
  signedIn = true;
  [loadComments, addComment, onRequireLogin, onCountChange, onClosed].forEach((fn) => fn.mockReset());
  loadComments.mockResolvedValue({ success: true, comments: [comment("c1")], replies: [], hasMore: false });
});

afterEach(() => closeCommentSheet());

describe("khung bình luận", () => {
  it("mở thành hộp thoại có tiêu đề, nút Đóng có nhãn, tải bình luận của đúng bài, khóa cuộn trang", async () => {
    open();
    await flush();
    const root = document.querySelector(".cs");
    expect(root.getAttribute("role")).toBe("dialog");
    expect(root.getAttribute("aria-modal")).toBe("true");
    expect(root.getAttribute("aria-label")).toBe("Bình luận bài của Ánh");
    expect(root.querySelector(".cs-title").textContent).toBe("Bình luận bài của Ánh");
    expect(root.querySelector(".cs-close").getAttribute("aria-label")).toBe("Đóng");
    expect(loadComments).toHaveBeenCalledWith("p1");
    expect(root.querySelector(".cm-body").textContent).toBe("Nội dung c1");
    expect(document.body.style.overflow).toBe("hidden");
  });

  it("không có tiêu đề thì dùng 'Bình luận'", async () => {
    open({ title: undefined });
    await flush();
    expect(document.querySelector(".cs-title").textContent).toBe("Bình luận");
  });

  it("đóng bằng nút, nền mờ hoặc Esc: gỡ khung, mở lại cuộn trang, trả tiêu điểm về nút đã mở và báo onClosed một lần", async () => {
    for (const close of [(s) => s.root.querySelector(".cs-close").click(), (s) => s.root.querySelector(".cs-backdrop").click(), () => window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }))]) {
      onClosed.mockClear();
      const { sheet, opener } = open();
      await flush();
      close(sheet);
      expect(document.querySelector(".cs")).toBeNull();
      expect(document.body.style.overflow).toBe("");
      expect(document.activeElement).toBe(opener);
      expect(onClosed).toHaveBeenCalledTimes(1);
      sheet.close(); // gọi lại không làm gì thêm
      expect(onClosed).toHaveBeenCalledTimes(1);
    }
  });

  it("mỗi lúc chỉ một khung: mở khung mới thì khung cũ bị đóng", async () => {
    const first = open({ postId: "p1" });
    await flush();
    open({ postId: "p2" });
    await flush();
    expect(document.querySelectorAll(".cs")).toHaveLength(1);
    expect(loadComments).toHaveBeenLastCalledWith("p2");
    expect(first.sheet.root.isConnected).toBe(false);
  });

  it("gửi bình luận: báo số đếm tăng 1 lên trang và bình luận mới hiện đầu danh sách", async () => {
    open();
    await flush();
    addComment.mockResolvedValue({ success: true, comment: comment("c9", { body: "Đẹp quá", isMine: true, canDelete: true }) });
    document.querySelector(".cs .cm-input").value = "Đẹp quá";
    document.querySelector(".cs .cm-form").dispatchEvent(new Event("submit", { cancelable: true, bubbles: true }));
    await flush();
    expect(onCountChange).toHaveBeenCalledWith(1);
    expect(document.querySelector(".cs .cm-list > .cm-item .cm-body").textContent).toBe("Đẹp quá");
  });

  it("chưa đăng nhập: chạm vào ô nhập gọi onRequireLogin; đăng nhập xong (trả true) thì nạp lại bảng, không thì giữ nguyên", async () => {
    signedIn = false;
    open();
    await flush();
    loadComments.mockClear();
    onRequireLogin.mockResolvedValueOnce(false);
    document.querySelector(".cs .cm-input").dispatchEvent(new Event("focus"));
    await flush();
    expect(onRequireLogin).toHaveBeenCalledTimes(1);
    expect(loadComments).not.toHaveBeenCalled();

    onRequireLogin.mockResolvedValueOnce(true);
    document.querySelector(".cs .cm-input").dispatchEvent(new Event("focus"));
    await flush();
    expect(loadComments).toHaveBeenCalledTimes(1);
  });

  it("focusCommentId: cuộn tới và tô sáng bình luận đó", async () => {
    Element.prototype.scrollIntoView = vi.fn();
    loadComments.mockResolvedValue({ success: true, comments: [comment("c2"), comment("c1")], replies: [], hasMore: false });
    open({ focusCommentId: "c1" });
    await flush();
    expect(document.querySelector(".cs .is-target").getAttribute("data-comment-id")).toBe("c1");
    delete Element.prototype.scrollIntoView;
  });
});
