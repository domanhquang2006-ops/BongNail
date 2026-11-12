/**
 * Trang tin nhắn (pages/chat.page.js): cổng đăng nhập/vai trò/thiết lập/mở khóa, danh sách, chọn cuộc trò chuyện, ?staff= và ?c=,
 * hỏi lại định kỳ, khóa chat, đổi tài khoản. Các service được giả lập; DOM jsdom thật.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

let remote = true;
let account = null;
const e2ee = { status: vi.fn(), unlockWithPassword: vi.fn(), resetKeys: vi.fn(), lock: vi.fn(), isUnlocked: vi.fn() };
const chat = { lock: vi.fn(), listConversations: vi.fn(), start: vi.fn(), loadMessages: vi.fn(), loadNewer: vi.fn(), send: vi.fn(), markRead: vi.fn() };
const openAuthModal = vi.fn();

vi.mock("../src/core/config.js", async (importOriginal) => ({ ...(await importOriginal()), isRemote: () => remote }));
vi.mock("../src/components/app-header.js", () => ({ mountAppHeader: () => null }));
vi.mock("../src/pages/account.ui.js", () => ({ AccountUI: class { openAuthModal(o) { return openAuthModal(o); } renderHeader() {} } }));
vi.mock("../src/services/account.service.js", () => ({ getAccount: () => account, onAccountChange: () => {}, startAccount: async () => account }));
vi.mock("../src/services/e2ee.service.js", () => ({ e2eeService: e2ee }));
vi.mock("../src/services/chat.service.js", async (importOriginal) => ({ ...(await importOriginal()), chatService: chat }));

const { ChatPage } = await import("../src/pages/chat.page.js");

const tick = () => new Promise((r) => setTimeout(r, 0));
const flush = async () => {
  for (let i = 0; i < 8; i++) await tick();
};
const q = (sel) => document.querySelector(sel);
const customer = { userId: "u-cust", role: "customer", fullName: "Khách IT" };
const staffAcc = { userId: "u-staff", role: "staff", fullName: "Thợ" };

const conv = (id, over = {}) => ({
  id, peerUserId: "p", peerName: `Người ${id}`, peerRole: "staff", peerStaffId: "stf_1", peerAvatar: null, peerPublicKey: "KEY", unread: 0,
  lastMessageAt: new Date().toISOString(), createdAt: new Date().toISOString(), hasMessages: true, preview: { text: `xin chào ${id}`, failed: false, mine: false }, canSend: true, ...over
});
const m = (id, over = {}) => ({ id, mine: false, senderId: "p", createdAt: new Date().toISOString(), text: `tin ${id}`, failed: false, ...over });

let page;
async function start({ acc = customer, status = { success: true, hasKeys: true, unlocked: true }, convs = [conv("c1"), conv("c2", { unread: 3 })], search = "" } = {}) {
  account = acc;
  e2ee.status.mockResolvedValue(status);
  chat.listConversations.mockResolvedValue({ success: true, conversations: convs });
  chat.loadMessages.mockResolvedValue({ success: true, messages: [m(1), m(2)], hasMore: false });
  chat.loadNewer.mockResolvedValue({ success: true, messages: [] });
  chat.markRead.mockResolvedValue({ success: true });
  document.body.innerHTML = '<main id="chat-root"></main>';
  page = new ChatPage(document.getElementById("chat-root"), search);
  page.accountUI = { openAuthModal };
  page.start();
  await page.refresh();
  await flush();
  return page;
}

beforeEach(() => {
  remote = true;
  account = null;
  [...Object.values(e2ee), ...Object.values(chat), openAuthModal].forEach((fn) => fn.mockReset());
  Object.defineProperty(document, "visibilityState", { value: "visible", configurable: true });
});
afterEach(() => {
  page?.stopPolling();
  page = null;
});

describe("cổng", () => {
  it("chế độ demo và tài khoản admin: lời giải thích, không gọi máy chủ", async () => {
    remote = false;
    await start({ acc: null });
    expect(q(".ch-gate").textContent).toContain("chỉ có khi kết nối máy chủ");
    remote = true;
    await start({ acc: { userId: "a", role: "admin" } });
    expect(q(".ch-gate").textContent).toContain("Tài khoản quản trị không dùng chat");
    expect(e2ee.status).not.toHaveBeenCalledTimes(2);
  });

  it("chưa đăng nhập: nút Đăng nhập mở hộp thoại; đăng nhập xong thì chuyển sang bước kế tiếp", async () => {
    await start({ acc: null });
    expect(q(".ch-gate button").textContent).toBe("Đăng nhập");
    openAuthModal.mockImplementation(async () => {
      account = customer;
      return true;
    });
    e2ee.status.mockResolvedValue({ success: true, hasKeys: true, unlocked: true, needsReset: false }); // khóa chat đã được mở ngầm khi đăng nhập
    q(".ch-gate button").click();
    await flush();
    expect(openAuthModal).toHaveBeenCalled();
    expect(q(".ch-layout")).toBeTruthy(); // vào thẳng khung chat, không có bước tạo/nhập mật khẩu chat
  });

  it("đã đăng nhập và khóa đã mở (tự động): vào thẳng khung chat, không có form mật khẩu chat và không có nút Khóa chat", async () => {
    await start();
    expect(q(".ch-layout")).toBeTruthy();
    expect(q(".ch-gate")).toBeNull();
    expect(q(".ch-lock")).toBeNull();
    expect(document.body.textContent).not.toContain("Khóa chat");
    expect(document.body.textContent).not.toContain("Tạo mật khẩu chat");
    expect(e2ee.unlockWithPassword).not.toHaveBeenCalled();
  });

  it("dự phòng (phiên có từ trước hoặc máy chưa có khóa): hỏi MẬT KHẨU ĐĂNG NHẬP; để trống không làm gì; đúng thì vào chat", async () => {
    await start({ status: { success: true, hasKeys: false, unlocked: false, needsReset: false } });
    expect(q(".ch-gate-title").textContent).toBe("Mở khóa chat");
    expect(q(".ch-label").textContent).toBe("Mật khẩu đăng nhập");
    expect(document.querySelectorAll(".ch-input")).toHaveLength(1);
    const submit = () => q(".ch-form").dispatchEvent(new Event("submit", { cancelable: true, bubbles: true }));
    submit();
    await flush();
    expect(e2ee.unlockWithPassword).not.toHaveBeenCalled();
    q(".ch-input").value = "mat-khau-dang-nhap";
    e2ee.unlockWithPassword.mockResolvedValue({ success: true });
    submit();
    await flush();
    expect(e2ee.unlockWithPassword).toHaveBeenCalledWith("mat-khau-dang-nhap");
    expect(q(".ch-layout")).toBeTruthy();
  });

  it("dự phòng: sai mật khẩu báo lỗi, vẫn ở form và hiện đường 'Tạo khóa mới'; lỗi khác không hiện đường đó", async () => {
    await start({ status: { success: true, hasKeys: true, unlocked: false, needsReset: false } });
    const submit = () => q(".ch-form").dispatchEvent(new Event("submit", { cancelable: true, bubbles: true }));
    expect(q(".ch-link").hidden).toBe(true);
    q(".ch-input").value = "sai";
    e2ee.unlockWithPassword.mockResolvedValueOnce({ success: false, code: "WRONG_PASSPHRASE", message: "x" });
    submit();
    await flush();
    expect(q(".ch-error").hidden).toBe(false);
    expect(q(".ch-error").textContent).toBe("Sai mật khẩu.");
    expect(q(".ch-link").hidden).toBe(false);
    expect(q(".ch-layout")).toBeNull();

    q(".ch-input").value = "mat-mang";
    e2ee.unlockWithPassword.mockResolvedValueOnce({ success: false, code: undefined, message: "Mất kết nối mạng. Vui lòng thử lại." });
    submit();
    await flush();
    expect(q(".ch-error").textContent).toBe("Mất kết nối mạng. Vui lòng thử lại.");
    expect(q(".ch-link").hidden).toBe(true);
  });

  it("mật khẩu đăng nhập không mở được khóa cũ (needsReset): hiện cổng Tạo khóa chat mới kèm cảnh báo mất tin cũ; tạo xong thì vào chat", async () => {
    await start({ status: { success: true, hasKeys: true, unlocked: false, needsReset: true } });
    expect(q(".ch-gate-title").textContent).toBe("Tạo khóa chat mới");
    expect(q(".ch-warn").textContent).toContain("tin nhắn cũ sẽ không đọc được");
    q(".ch-input").value = "mat-khau-hien-tai";
    e2ee.resetKeys.mockResolvedValue({ success: true });
    q(".ch-form").dispatchEvent(new Event("submit", { cancelable: true, bubbles: true }));
    await flush();
    expect(e2ee.resetKeys).toHaveBeenCalledWith("mat-khau-hien-tai");
    expect(q(".ch-layout")).toBeTruthy();
  });

  it("từ form hỏi mật khẩu bấm 'Tạo khóa mới' chuyển sang cổng tạo khóa; lỗi khi tạo thì báo và ở lại", async () => {
    await start({ status: { success: true, hasKeys: true, unlocked: false, needsReset: false } });
    q(".ch-input").value = "sai";
    e2ee.unlockWithPassword.mockResolvedValueOnce({ success: false, code: "WRONG_PASSPHRASE", message: "x" });
    q(".ch-form").dispatchEvent(new Event("submit", { cancelable: true, bubbles: true }));
    await flush();
    q(".ch-link").click();
    expect(q(".ch-gate-title").textContent).toBe("Tạo khóa chat mới");
    q(".ch-input").value = "mat-khau";
    e2ee.resetKeys.mockResolvedValue({ success: false, message: "Dữ liệu khóa không hợp lệ." });
    q(".ch-form").dispatchEvent(new Event("submit", { cancelable: true, bubbles: true }));
    await flush();
    expect(q(".ch-error").textContent).toBe("Dữ liệu khóa không hợp lệ.");
    expect(q(".ch-layout")).toBeNull();
  });

  it("không tải được trạng thái khóa: có nút Thử lại", async () => {
    await start({ status: { success: false, message: "mạng" } });
    expect(q(".ch-gate").textContent).toContain("Không tải được tin nhắn");
    e2ee.status.mockResolvedValue({ success: true, hasKeys: true, unlocked: true });
    q(".ch-gate button").click();
    await flush();
    expect(q(".ch-layout")).toBeTruthy();
  });
});

describe("danh sách và khung chat", () => {
  it("danh sách: tên, bản xem trước, số chưa đọc; chưa chọn thì khung chat hiện lời mời chọn", async () => {
    await start();
    const items = document.querySelectorAll(".ch-item");
    expect(items).toHaveLength(2);
    expect(items[0].querySelector(".ch-item-name").textContent).toBe("Người c1");
    expect(items[0].querySelector(".ch-item-preview").textContent).toBe("xin chào c1");
    expect(items[0].querySelector(".ch-badge")).toBeNull();
    expect(items[1].querySelector(".ch-badge").textContent).toBe("3");
    expect(q(".ch-placeholder").textContent).toContain("Chọn một cuộc trò chuyện");
  });

  it("danh sách trống: lời gợi ý theo vai trò; thợ chưa bật chat: bản xem trước báo đang chờ", async () => {
    await start({ convs: [] });
    expect(q(".ch-empty").textContent).toContain("Chưa có cuộc trò chuyện nào");
    expect(q(".ch-empty").textContent).toContain("Nhắn tin");
    await start({ acc: staffAcc, convs: [] });
    expect(q(".ch-empty").textContent).toContain("Khách nhắn cho bạn");
    await start({ convs: [conv("c1", { canSend: false, peerPublicKey: null, preview: null, hasMessages: false })] });
    expect(q(".ch-item-preview").textContent).toBe("Đang chờ bật chat mã hóa");
  });

  it("chọn cuộc trò chuyện: tải tin, hiện trong khung, đánh dấu đã đọc, xóa số chưa đọc, ghi URL", async () => {
    await start();
    q('.ch-item[data-id="c2"]').click();
    await flush();
    expect(chat.loadMessages).toHaveBeenCalledWith(expect.objectContaining({ id: "c2" }));
    expect([...document.querySelectorAll(".ct-bubble")].map((n) => n.textContent)).toEqual(["tin 1", "tin 2"]);
    expect(chat.markRead).toHaveBeenCalledWith("c2");
    expect(q('.ch-item[data-id="c2"] .ch-badge')).toBeNull();
    expect(q(".ch-layout").classList.contains("is-thread")).toBe(true);
    expect(window.location.search).toBe("?c=c2");
  });

  it("tải tin lỗi: hiện lỗi trong khung và Thử lại tải lại", async () => {
    await start();
    chat.loadMessages.mockResolvedValueOnce({ success: false, message: "mạng" });
    q('.ch-item[data-id="c1"]').click();
    await flush();
    expect(q(".ct-status").textContent).toContain("Không tải được tin nhắn");
    q(".ct-retry").click();
    await flush();
    expect(document.querySelectorAll(".ct-bubble")).toHaveLength(2);
  });

  it("nút quay lại (điện thoại) trở về danh sách và xóa ?c= khỏi URL", async () => {
    await start();
    q('.ch-item[data-id="c1"]').click();
    await flush();
    q(".ct-back").click();
    expect(q(".ch-layout").classList.contains("is-thread")).toBe(false);
    expect(q(".ch-placeholder")).toBeTruthy();
    expect(window.location.search).toBe("");
  });

  it("gửi tin trong khung: gọi chat.send với đúng cuộc trò chuyện, tin hiện ở cuối và bản xem trước đổi theo", async () => {
    await start();
    q('.ch-item[data-id="c1"]').click();
    await flush();
    chat.send.mockResolvedValue({ success: true, message: m(3, { mine: true, text: "Mình đến lúc 10h" }) });
    const input = q(".ct-input");
    input.value = "Mình đến lúc 10h";
    input.dispatchEvent(new Event("input", { bubbles: true }));
    q(".ct-form").dispatchEvent(new Event("submit", { cancelable: true, bubbles: true }));
    await flush();
    expect(chat.send).toHaveBeenCalledWith(expect.objectContaining({ id: "c1" }), "Mình đến lúc 10h");
    expect([...document.querySelectorAll(".ct-bubble")].at(-1).textContent).toBe("Mình đến lúc 10h");
    expect(q('.ch-item[data-id="c1"] .ch-item-preview').textContent).toBe("Bạn: Mình đến lúc 10h");
  });

  it("người kia chưa có khóa: khung chat khóa ô nhập kèm lời giải thích; khi họ bật chat, lần hỏi danh sách kế tiếp mở khóa ô nhập", async () => {
    await start({ convs: [conv("c1", { canSend: false, peerPublicKey: null })] });
    q('.ch-item[data-id="c1"]').click();
    await flush();
    expect(q(".ct-input").disabled).toBe(true);
    expect(q(".ct-note").textContent).toContain("Người c1");
    chat.listConversations.mockResolvedValue({ success: true, conversations: [conv("c1")] });
    await page.pollList();
    expect(q(".ct-input").disabled).toBe(false);
    expect(q(".ct-note").hidden).toBe(true);
  });
});

describe("liên kết từ thông báo / hồ sơ thợ", () => {
  it("?c= mở đúng cuộc trò chuyện sau khi mở khóa", async () => {
    await start({ search: "?c=c2" });
    expect(chat.loadMessages).toHaveBeenCalledWith(expect.objectContaining({ id: "c2" }));
    expect(q('.ch-item[data-id="c2"]').getAttribute("aria-current")).toBe("true");
  });

  it("?staff= tạo/lấy cuộc trò chuyện với thợ rồi mở nó; lỗi nghiệp vụ hiện ở danh sách", async () => {
    chat.start.mockResolvedValue({ success: true, conversationId: "c2" });
    await start({ search: "?staff=stf_1" });
    expect(chat.start).toHaveBeenCalledWith("stf_1");
    expect(q('.ch-item[data-id="c2"]').getAttribute("aria-current")).toBe("true");

    chat.start.mockResolvedValue({ success: false, message: "Thợ này chưa nhận tin nhắn.", code: "NOT_AVAILABLE" });
    await start({ search: "?staff=stf_9" });
    expect(q(".ch-notice").hidden).toBe(false);
    expect(q(".ch-notice").textContent).toContain("chưa nhận tin nhắn");
  });

  it("?staff= lỗi: thông báo KHÔNG bị xóa khi hỏi lại danh sách, và màn hình rộng không tự mở cuộc trò chuyện khác", async () => {
    const original = window.matchMedia;
    window.matchMedia = () => ({ matches: true });
    try {
      chat.start.mockResolvedValue({ success: false, message: "Thợ này chưa nhận tin nhắn.", code: "NOT_AVAILABLE" });
      await start({ search: "?staff=stf_9" });
      expect(q(".ch-notice").textContent).toContain("chưa nhận tin nhắn");
      expect(chat.loadMessages).not.toHaveBeenCalled(); // không mở nhầm cuộc trò chuyện đầu tiên
      expect(q('.ch-item[aria-current="true"]')).toBeNull();

      await page.pollList(); // vẽ lại danh sách như chu kỳ hỏi lại thật
      expect(q(".ch-notice").hidden).toBe(false);
      expect(q(".ch-notice").textContent).toContain("chưa nhận tin nhắn");
    } finally {
      window.matchMedia = original;
    }
  });

  it("tài khoản thợ mở ?staff=: bỏ qua tham số, không gọi start và không hiện lỗi", async () => {
    await start({ acc: staffAcc, search: "?staff=stf_1" });
    expect(chat.start).not.toHaveBeenCalled();
    expect(q(".ch-notice").hidden).toBe(true);
  });

  it("?staff= được giữ qua bước hỏi mật khẩu đăng nhập (dự phòng), rồi mới mở cuộc trò chuyện", async () => {
    chat.start.mockResolvedValue({ success: true, conversationId: "c1" });
    await start({ status: { success: true, hasKeys: false, unlocked: false, needsReset: false }, search: "?staff=stf_1" });
    expect(chat.start).not.toHaveBeenCalled();
    e2ee.unlockWithPassword.mockResolvedValue({ success: true });
    q(".ch-input").value = "mat-khau-dang-nhap";
    q(".ch-form").dispatchEvent(new Event("submit", { cancelable: true, bubbles: true }));
    await flush();
    expect(chat.start).toHaveBeenCalledWith("stf_1");
  });
});

describe("hỏi lại định kỳ, đổi tài khoản", () => {
  it("pollThread: chỉ nối tin mới (từ id cuối), đánh dấu đã đọc khi có tin của người kia; tab ẩn thì không hỏi", async () => {
    await start();
    q('.ch-item[data-id="c1"]').click();
    await flush();
    chat.markRead.mockClear();
    chat.loadNewer.mockResolvedValue({ success: true, messages: [m(3, { text: "tin mới" })] });
    await page.pollThread();
    expect(chat.loadNewer).toHaveBeenCalledWith(expect.objectContaining({ id: "c1" }), 2);
    expect([...document.querySelectorAll(".ct-bubble")].map((n) => n.textContent)).toEqual(["tin 1", "tin 2", "tin mới"]);
    expect(chat.markRead).toHaveBeenCalledWith("c1");

    chat.loadNewer.mockClear();
    Object.defineProperty(document, "visibilityState", { value: "hidden", configurable: true });
    await page.pollThread();
    await page.pollList();
    expect(chat.loadNewer).not.toHaveBeenCalled();
  });

  it("pollList: cập nhật số chưa đọc từ máy chủ", async () => {
    await start();
    chat.listConversations.mockResolvedValue({ success: true, conversations: [conv("c1", { unread: 5 }), conv("c2")] });
    await page.pollList();
    expect(q('.ch-item[data-id="c1"] .ch-badge').textContent).toBe("5");
  });

  it("đổi tài khoản: khóa chat và xóa dữ liệu cũ trước khi dựng lại cho người mới", async () => {
    await start();
    expect(q(".ch-layout")).toBeTruthy();
    chat.lock.mockClear();
    account = staffAcc;
    e2ee.status.mockResolvedValue({ success: true, hasKeys: true, unlocked: false });
    await page.refresh();
    await flush();
    expect(chat.lock).toHaveBeenCalled();
    expect(page.conversations).toEqual([]);
    expect(q(".ch-gate-title").textContent).toBe("Mở khóa chat");
  });
});
