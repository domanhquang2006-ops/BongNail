/**
 * Liên hệ admin / thư của admin (services/support.service.js) và bài đăng của khách
 * (social.service: createCustomerPost, postReviewLabel; media.service: customerPostPath). remote.repository được giả lập.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";

const remoteApi = {
  supportSend: vi.fn(),
  supportMyThreads: vi.fn(),
  supportMarkRead: vi.fn(),
  supportAdminThreads: vi.fn(),
  supportAdminThread: vi.fn(),
  supportAdminReply: vi.fn(),
  supportAdminSetStatus: vi.fn(),
  adminSendMessage: vi.fn(),
  adminSentMessages: vi.fn(),
  customerCreatePost: vi.fn(),
  myPostableServices: vi.fn(),
  myCustomerPosts: vi.fn(),
  customerDeletePost: vi.fn()
};
let remote = true;

vi.mock("../src/core/config.js", async (importOriginal) => ({ ...(await importOriginal()), isRemote: () => remote }));
vi.mock("../src/repositories/remote.repository.js", async (importOriginal) => ({ ...(await importOriginal()), remoteApi }));

const { supportService, supportAdminService, SUPPORT_LIMITS } = await import("../src/services/support.service.js");
const { socialService, postReviewLabel } = await import("../src/services/social.service.js");
const { customerPostPath } = await import("../src/services/media.service.js");

beforeEach(() => {
  remote = true;
  Object.values(remoteApi).forEach((fn) => fn.mockReset());
});

describe("supportService.send", () => {
  it("cuộc mới: cắt khoảng trắng, chuẩn hóa mã lịch hẹn chữ hoa, gọi server", async () => {
    remoteApi.supportSend.mockResolvedValue({ threadId: "sup_1" });
    const res = await supportService.send({ subject: "  Xin dời lịch ", body: "  Dời sang chiều ạ ", appointmentCode: " bc3rmqw " });
    expect(res).toEqual({ success: true, threadId: "sup_1" });
    expect(remoteApi.supportSend).toHaveBeenCalledWith({ threadId: null, subject: "Xin dời lịch", body: "Dời sang chiều ạ", appointmentCode: "BC3RMQW" });
  });

  it("trả lời trong cuộc cũ không cần tiêu đề", async () => {
    remoteApi.supportSend.mockResolvedValue({ threadId: "sup_9" });
    expect((await supportService.send({ threadId: "sup_9", body: "Cảm ơn tiệm" })).success).toBe(true);
  });

  it("chặn ở client: nội dung rỗng/quá dài, cuộc mới thiếu tiêu đề; không gọi server", async () => {
    expect((await supportService.send({ subject: "x", body: "   " })).code).toBe("INVALID_BODY");
    expect((await supportService.send({ subject: "x", body: "a".repeat(SUPPORT_LIMITS.body + 1) })).code).toBe("INVALID_BODY");
    expect((await supportService.send({ subject: "  ", body: "nội dung" })).code).toBe("INVALID_SUBJECT");
    expect(remoteApi.supportSend).not.toHaveBeenCalled();
  });

  it("lỗi từ server (bị giới hạn tốc độ) được trả về kèm mã", async () => {
    remoteApi.supportSend.mockRejectedValue({ code: "P0001", message: "Bạn gửi quá nhanh.", details: "RATE_LIMITED" });
    const res = await supportService.send({ subject: "x", body: "y" });
    expect(res).toMatchObject({ success: false, code: "RATE_LIMITED" });
  });

  it("chế độ demo (không Supabase): hộp thư rỗng, không gọi server", async () => {
    remote = false;
    expect(await supportService.myThreads()).toEqual({ success: true, threads: [] });
    expect(remoteApi.supportMyThreads).not.toHaveBeenCalled();
  });
});

describe("supportAdminService.sendMessage", () => {
  it("gửi theo email: kiểm tra định dạng, cắt khoảng trắng, trả số người nhận", async () => {
    remoteApi.adminSendMessage.mockResolvedValue(1);
    const res = await supportAdminService.sendMessage({ audience: "email", email: " a@b.vn ", title: " Nghỉ lễ ", body: " Nghỉ ngày 2/9 " });
    expect(res).toEqual({ success: true, recipients: 1 });
    expect(remoteApi.adminSendMessage).toHaveBeenCalledWith({ audience: "email", email: "a@b.vn", title: "Nghỉ lễ", body: "Nghỉ ngày 2/9" });
  });

  it("đối tượng không phải email thì không gửi email đi", async () => {
    remoteApi.adminSendMessage.mockResolvedValue(25);
    await supportAdminService.sendMessage({ audience: "customer", email: "bo-qua@x.vn", title: "t", body: "b" });
    expect(remoteApi.adminSendMessage.mock.calls[0][0].email).toBeNull();
  });

  it("chặn ở client: đối tượng sai, email sai, tiêu đề/nội dung rỗng hoặc quá dài", async () => {
    const base = { audience: "all", email: "", title: "t", body: "b" };
    expect((await supportAdminService.sendMessage({ ...base, audience: "admin" })).code).toBe("INVALID_AUDIENCE");
    expect((await supportAdminService.sendMessage({ ...base, audience: "email", email: "khong-hop-le" })).code).toBe("INVALID_EMAIL");
    expect((await supportAdminService.sendMessage({ ...base, title: " " })).code).toBe("INVALID_TITLE");
    expect((await supportAdminService.sendMessage({ ...base, title: "t".repeat(SUPPORT_LIMITS.adminTitle + 1) })).code).toBe("INVALID_TITLE");
    expect((await supportAdminService.sendMessage({ ...base, body: "b".repeat(SUPPORT_LIMITS.adminBody + 1) })).code).toBe("INVALID_BODY");
    expect(remoteApi.adminSendMessage).not.toHaveBeenCalled();
  });

  it("trả lời: nội dung rỗng bị chặn, hợp lệ thì gọi server", async () => {
    expect((await supportAdminService.reply("sup_1", "  ")).code).toBe("INVALID_BODY");
    remoteApi.supportAdminReply.mockResolvedValue({});
    expect((await supportAdminService.reply("sup_1", " Đã xử lý ")).success).toBe(true);
    expect(remoteApi.supportAdminReply).toHaveBeenCalledWith("sup_1", "Đã xử lý");
  });
});

describe("bài đăng của khách", () => {
  it("postReviewLabel: sao, dịch vụ, tên gọi; bài của thợ (không tên người đăng) thì rỗng; nửa sao hiện ½", () => {
    expect(postReviewLabel({ authorName: "Quang", serviceName: "Gội đầu", halfStars: 9 })).toBe("★★★★½ · Gội đầu · bởi Quang");
    expect(postReviewLabel({ authorName: "Mai", serviceName: "Sơn gel", halfStars: 10 })).toBe("★★★★★ · Sơn gel · bởi Mai");
    expect(postReviewLabel({ authorName: "Lan", serviceName: "", halfStars: 0 })).toBe("bởi Lan");
    expect(postReviewLabel({ authorName: "", serviceName: "x", halfStars: 5 })).toBe("");
    expect(postReviewLabel(null)).toBe("");
  });

  it("customerPostPath: thư mục riêng của tài khoản, từ chối mã không hợp lệ", () => {
    const uid = "123e4567-e89b-12d3-a456-426614174000";
    expect(customerPostPath(uid, 1700)).toBe(`customers/${uid}/posts/1700.webp`);
    expect(() => customerPostPath("../staff/stf_001")).toThrow();
    expect(() => customerPostPath("")).toThrow();
  });

  it("createCustomerPost: thiếu ảnh hoặc sai số sao bị chặn trước khi tải ảnh lên", async () => {
    const base = { userId: "123e4567-e89b-12d3-a456-426614174000", appointmentId: "apt1", serviceId: "srv1", caption: "ok" };
    expect((await socialService.createCustomerPost({ ...base, file: null, halfStars: 8 })).code).toBe("INVALID_IMAGE");
    const file = new File(["x"], "a.png", { type: "image/png" });
    for (const halfStars of [0, 11, 3.5, null, "abc"]) {
      expect((await socialService.createCustomerPost({ ...base, file, halfStars })).code, String(halfStars)).toBe("INVALID_RATING");
    }
    expect(remoteApi.customerCreatePost).not.toHaveBeenCalled();
  });

  it("danh sách đăng được và bài của tôi: lỗi mạng trả danh sách rỗng kèm thông báo; demo trả rỗng", async () => {
    remoteApi.myPostableServices.mockResolvedValue([{ appointmentId: "a", serviceId: "s" }]);
    expect((await socialService.postableServices()).items).toHaveLength(1);
    remoteApi.myCustomerPosts.mockRejectedValue({ code: "P0001", message: "Vui lòng đăng nhập.", details: "AUTH_REQUIRED" });
    const mine = await socialService.myCustomerPosts();
    expect(mine).toMatchObject({ success: false, posts: [], code: "AUTH_REQUIRED" });
    remote = false;
    expect(await socialService.postableServices()).toEqual({ success: true, items: [] });
  });
});
