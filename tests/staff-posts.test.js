/**
 * Cổng nhân viên: thanh tab mới (Hôm nay · Lịch · Bài đăng · Hồ sơ) và tab Bài đăng (đăng ảnh thành quả, xóa bài).
 * Truy vấn Supabase và Storage được giả lập; DOM, toast, service thật.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";

let account = null;
const fetchAssignedAppointments = vi.fn();
const fetchStaffPosts = vi.fn();
const fetchStaffStats = vi.fn();
const staffCreatePost = vi.fn();
const staffDeletePost = vi.fn();
const compressToWebp = vi.fn();
const uploadMedia = vi.fn();

vi.mock("../src/core/config.js", async (importOriginal) => ({ ...(await importOriginal()), isRemote: () => true }));
vi.mock("../src/services/account.service.js", () => ({
  getAccount: () => account,
  getAccountStatus: () => "ready",
  startAccount: vi.fn().mockResolvedValue(null),
  onAccountChange: vi.fn(),
  loginWithPassword: vi.fn(),
  logout: vi.fn(),
  refreshAccount: vi.fn()
}));
vi.mock("../src/repositories/remote.repository.js", async (importOriginal) => ({
  ...(await importOriginal()),
  fetchAssignedAppointments: (...a) => fetchAssignedAppointments(...a),
  fetchStaffPosts: (...a) => fetchStaffPosts(...a),
  fetchStaffStats: (...a) => fetchStaffStats(...a),
  remoteApi: {
    staffCreatePost: (...a) => staffCreatePost(...a),
    staffDeletePost: (...a) => staffDeletePost(...a)
  }
}));
vi.mock("../src/services/media.service.js", async (importOriginal) => ({
  ...(await importOriginal()),
  compressToWebp: (...a) => compressToWebp(...a),
  uploadMedia: (...a) => uploadMedia(...a)
}));

const { StaffPortal } = await import("../src/staff/portal.js");

const staffProfile = { role: "staff", staffId: "stf_001", fullName: "Thợ Ánh", email: "anh@example.com" };
const post = (id, caption = "") => ({ id, staffId: "stf_001", imagePath: `staff/stf_001/posts/${id}.webp`, caption, createdAt: "2026-11-01T00:00:00Z" });

const tick = () => new Promise((r) => setTimeout(r, 0));
const flush = async () => {
  for (let i = 0; i < 8; i++) await tick();
};

let root;
async function start() {
  root = document.createElement("div");
  document.body.innerHTML = "";
  document.body.appendChild(root);
  const portal = new StaffPortal({ root, pollMs: 1e9, navigate: vi.fn() });
  await portal.start();
  await flush();
  return portal;
}

function choose(input, file) {
  Object.defineProperty(input, "files", { value: [file], configurable: true });
  input.dispatchEvent(new Event("change", { bubbles: true }));
}

beforeEach(() => {
  account = staffProfile;
  [fetchAssignedAppointments, fetchStaffPosts, fetchStaffStats, staffCreatePost, staffDeletePost, compressToWebp, uploadMedia].forEach((fn) => fn.mockReset());
  fetchAssignedAppointments.mockResolvedValue([]);
  fetchStaffPosts.mockResolvedValue([post("pst_1", "Nail gel"), post("pst_2")]);
  fetchStaffStats.mockResolvedValue({ stf_001: { postCount: 2, followerCount: 0 } });
  compressToWebp.mockResolvedValue({ size: 10 });
  uploadMedia.mockResolvedValue({ success: true });
  global.URL.createObjectURL = vi.fn(() => "blob:preview");
});

describe("khung cổng nhân viên", () => {
  it("thanh đầu có logo về trang khách, nhãn Nhân viên và liên kết hồ sơ công khai đúng thợ", async () => {
    await start();
    expect(root.querySelector(".app-header .ah-logo").getAttribute("href")).toBe("/booking.html");
    expect(root.querySelector("#sp-role-pill").textContent).toBe("Nhân viên");
    expect(root.querySelector("#sp-public-link").getAttribute("href")).toBe("/team?s=stf_001");
    expect(root.querySelector("#sp-chat-link").getAttribute("href")).toBe("/chat");
  });

  it("thanh tab có 4 mục; Lịch chọn tab phụ gần nhất; tab phụ Sắp tới/Lịch sử vẫn bấm được", async () => {
    await start();
    const tabs = [...root.querySelectorAll(".sh-tab")].map((b) => b.getAttribute("data-tab"));
    expect(tabs).toEqual(["today", "schedule", "posts", "profile"]);
    expect(root.querySelector('.sh-tab[data-tab="today"]').getAttribute("aria-selected")).toBe("true");
    expect(root.querySelector(".sp-seg").classList.contains("sp-hidden")).toBe(true);

    root.querySelector('.sh-tab[data-tab="schedule"]').click();
    expect(root.querySelector('.sh-tab[data-tab="schedule"]').getAttribute("aria-selected")).toBe("true");
    expect(root.querySelector(".sp-seg").classList.contains("sp-hidden")).toBe(false);
    expect(root.querySelector('.sp-seg-btn[data-tab="upcoming"]').classList.contains("is-active")).toBe(true);

    root.querySelector('.sp-seg-btn[data-tab="history"]').click();
    root.querySelector('.sh-tab[data-tab="today"]').click();
    root.querySelector('.sh-tab[data-tab="schedule"]').click();
    expect(root.querySelector('.sp-seg-btn[data-tab="history"]').classList.contains("is-active")).toBe(true); // nhớ tab phụ lần trước
  });
});

describe("tab Bài đăng", () => {
  it("mở tab mới tải bài của chính thợ và vẽ lưới; chỉ tải một lần", async () => {
    await start();
    expect(fetchStaffPosts).not.toHaveBeenCalled();
    root.querySelector('.sh-tab[data-tab="posts"]').click();
    await flush();
    expect(fetchStaffPosts).toHaveBeenCalledWith("stf_001");
    expect(root.querySelectorAll(".sp-post")).toHaveLength(2);
    expect(root.querySelector(".sp-post figcaption").textContent).toBe("Nail gel");
    root.querySelector('.sh-tab[data-tab="today"]').click();
    root.querySelector('.sh-tab[data-tab="posts"]').click();
    await flush();
    expect(fetchStaffPosts).toHaveBeenCalledTimes(1);
  });

  it("đăng bài: bắt buộc chọn ảnh; ảnh sai loại báo lỗi; ảnh hợp lệ -> nén, tải lên, RPC, bài mới lên đầu lưới", async () => {
    staffCreatePost.mockResolvedValue({ id: "pst_new", staffId: "stf_001", imagePath: "staff/stf_001/posts/9.webp", caption: "Mới", createdAt: "2026-11-03T00:00:00Z" });
    await start();
    root.querySelector('.sh-tab[data-tab="posts"]').click();
    await flush();

    root.querySelector("#sp-post-form").dispatchEvent(new Event("submit", { cancelable: true, bubbles: true }));
    await flush();
    expect(root.querySelector("#sp-post-error").textContent).toMatch(/chọn một ảnh/);
    expect(staffCreatePost).not.toHaveBeenCalled();

    const input = root.querySelector("#sp-post-file");
    choose(input, { type: "application/pdf", size: 100, name: "x.pdf" });
    expect(root.querySelector("#sp-post-error").textContent).toMatch(/JPG, PNG hoặc WebP/);

    choose(input, { type: "image/jpeg", size: 5000, name: "a.jpg" });
    expect(root.querySelector("#sp-post-error").classList.contains("sp-hidden")).toBe(true);
    expect(root.querySelector("#sp-post-preview").classList.contains("sp-hidden")).toBe(false);
    root.querySelector("#sp-post-caption").value = "Mới";
    root.querySelector("#sp-post-form").dispatchEvent(new Event("submit", { cancelable: true, bubbles: true }));
    await flush();

    expect(uploadMedia.mock.calls[0][0]).toMatch(/^staff\/stf_001\/posts\/\d+\.webp$/);
    expect(staffCreatePost).toHaveBeenCalledWith(uploadMedia.mock.calls[0][0], "Mới");
    const tiles = root.querySelectorAll(".sp-post");
    expect(tiles).toHaveLength(3);
    expect(tiles[0].getAttribute("data-post-id")).toBe("pst_new");
    expect(root.querySelector("#sp-post-caption").value).toBe("");
  });

  it("server từ chối: hiện lỗi dưới nút và không thêm bài", async () => {
    staffCreatePost.mockRejectedValue({ code: "P0001", message: "Đã đạt tối đa 60 bài.", details: "TOO_MANY_POSTS" });
    await start();
    root.querySelector('.sh-tab[data-tab="posts"]').click();
    await flush();
    choose(root.querySelector("#sp-post-file"), { type: "image/png", size: 5000, name: "a.png" });
    root.querySelector("#sp-post-form").dispatchEvent(new Event("submit", { cancelable: true, bubbles: true }));
    await flush();
    expect(root.querySelector("#sp-post-error").textContent).toMatch(/60 bài/);
    expect(root.querySelectorAll(".sp-post")).toHaveLength(2);
    expect(root.querySelector("#sp-post-submit").disabled).toBe(false);
  });

  it("xóa bài cần bấm hai lần; lần hai gọi server và bỏ bài khỏi lưới; lỗi thì giữ bài", async () => {
    staffDeletePost.mockResolvedValueOnce({ id: "pst_1" });
    await start();
    root.querySelector('.sh-tab[data-tab="posts"]').click();
    await flush();

    const del = root.querySelector('.sp-post[data-post-id="pst_1"] .sp-post-del');
    del.click();
    expect(del.textContent).toBe("Bấm lại để xóa");
    expect(staffDeletePost).not.toHaveBeenCalled();
    del.click();
    await flush();
    expect(staffDeletePost).toHaveBeenCalledWith("pst_1");
    expect(root.querySelectorAll(".sp-post")).toHaveLength(1);

    staffDeletePost.mockRejectedValueOnce({ code: "P0001", message: "Không tìm thấy bài đăng.", details: "NOT_FOUND" });
    const del2 = root.querySelector(".sp-post-del");
    del2.click();
    del2.click();
    await flush();
    expect(root.querySelectorAll(".sp-post")).toHaveLength(1);
    expect(root.querySelector(".sp-post-del").disabled).toBe(false);
  });

  it("lỗi tải bài đăng: hiện thông báo và nút Thử lại", async () => {
    fetchStaffPosts.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    await start();
    root.querySelector('.sh-tab[data-tab="posts"]').click();
    await flush();
    expect(root.querySelector("#sp-posts").textContent).toContain("Mất kết nối mạng");
    root.querySelector("#sp-posts-retry").click();
    await flush();
    expect(root.querySelectorAll(".sp-post")).toHaveLength(2);
  });
});
