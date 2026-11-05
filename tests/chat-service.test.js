// @vitest-environment node
/**
 * Chat service (services/chat.service.js): mã hóa/giải mã thật giữa hai người qua một "máy chủ" trong bộ nhớ.
 * Kiểm tra: máy chủ chỉ giữ bản mã, AAD ràng buộc người gửi và cuộc trò chuyện, bản rõ bị xóa khi khóa chat, ánh xạ lỗi.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";

let remote = true;
let sessionUser = "cust";
const keys = new Map(); // userId -> { publicKey, wrapped }
const messages = []; // tin do máy chủ giữ: { id, conversationId, senderId, payload, createdAt }
const calls = [];
let sendError = null;
let listError = null;
let nextId = 1;
const CONV = { id: "cnv_1", customer: "cust", staff: "stf" };

const row = (m, me) => ({ id: m.id, senderId: m.senderId, payload: m.payload, createdAt: m.createdAt, mine: m.senderId === me });

vi.mock("../src/core/config.js", async (importOriginal) => ({ ...(await importOriginal()), isRemote: () => remote }));
vi.mock("../src/lib/auth.js", () => ({ getSession: async () => (sessionUser ? { user: { id: sessionUser } } : null) }));
vi.mock("../src/repositories/remote.repository.js", async (importOriginal) => ({
  ...(await importOriginal()),
  remoteApi: {
    publishMyKeys: async (publicKey, wrapped) => {
      keys.set(sessionUser, { publicKey, wrapped });
      return { publicKey, keyVersion: 1 };
    },
    getMyKeys: async () => (keys.has(sessionUser) ? { ...keys.get(sessionUser), keyVersion: 1 } : null),
    getPublicKey: async (id) => keys.get(id)?.publicKey ?? null,
    startConversation: async (staffId) => {
      calls.push(["start", staffId]);
      if (staffId === "stf_none") throw { code: "P0001", message: "Thợ này chưa nhận tin nhắn.", details: "NOT_AVAILABLE" };
      return { id: CONV.id };
    },
    listMyConversations: async () => {
      if (listError) throw listError;
      const peer = sessionUser === CONV.customer ? CONV.staff : CONV.customer;
      const last = messages.at(-1) || null;
      return [
        {
          id: CONV.id, peerUserId: peer, peerName: sessionUser === CONV.customer ? "Thu Hà" : "Khách IT", peerRole: sessionUser === CONV.customer ? "staff" : "customer",
          peerStaffId: sessionUser === CONV.customer ? "stf_1" : null, peerAvatar: null, peerPublicKey: keys.get(peer)?.publicKey ?? null,
          createdAt: "2026-11-05T01:00:00Z", lastMessageAt: last?.createdAt ?? null, unread: 2, lastMessage: last ? row(last, sessionUser) : null
        }
      ];
    },
    listChatMessages: async (id, opts) => {
      calls.push(["list", id, opts]);
      if (opts.after != null) return { messages: messages.filter((m) => m.id > opts.after).map((m) => row(m, sessionUser)), hasMore: false };
      const upper = opts.before ?? Infinity;
      const page = messages.filter((m) => m.id < upper).slice(-opts.limit);
      return { messages: page.map((m) => row(m, sessionUser)), hasMore: messages.filter((m) => m.id < upper).length > opts.limit };
    },
    sendChatMessage: async (id, payload) => {
      if (sendError) throw sendError;
      const m = { id: nextId++, conversationId: id, senderId: sessionUser, payload, createdAt: new Date(Date.UTC(2026, 10, 5, 2, nextId)).toISOString() };
      messages.push(m);
      return row(m, sessionUser);
    },
    markConversationRead: async (id, upTo) => {
      calls.push(["read", id, upTo]);
      return { readUpTo: 1 };
    }
  }
}));

const { chatService, validateMessage, aadOf, CHAT_MAX, PAGE_SIZE } = await import("../src/services/chat.service.js");
const { e2eeService } = await import("../src/services/e2ee.service.js");

const as = (user) => {
  chatService.lock();
  sessionUser = user;
};

async function setupBoth() {
  as("stf");
  expect((await e2eeService.unlockWithPassword("mat khau cua tho dai")).success).toBe(true);
  as("cust");
  expect((await e2eeService.unlockWithPassword("mat khau cua khach dai")).success).toBe(true);
}
const asUnlocked = async (user, pass) => {
  as(user);
  expect((await e2eeService.unlockWithPassword(pass)).success).toBe(true);
};
const conv = async (user) => (await chatService.listConversations()).conversations.find((c) => c.id === CONV.id);

beforeEach(() => {
  remote = true;
  sessionUser = "cust";
  keys.clear();
  messages.length = 0;
  calls.length = 0;
  nextId = 1;
  sendError = null;
  listError = null;
  chatService.lock();
});

describe("validateMessage", () => {
  it("từ chối rỗng, chỉ khoảng trắng và quá dài; chấp nhận đúng giới hạn", () => {
    expect(validateMessage("")).toMatch(/nhập nội dung/);
    expect(validateMessage("   ")).toMatch(/nhập nội dung/);
    expect(validateMessage(undefined)).toMatch(/nhập nội dung/);
    expect(validateMessage("x".repeat(CHAT_MAX + 1))).toMatch(/tối đa 4000/);
    expect(validateMessage("x".repeat(CHAT_MAX))).toBe("");
  });
  it("AAD ghép mã cuộc trò chuyện và người gửi", () => {
    expect(aadOf("cnv_1", "u1")).toBe("cnv_1|u1");
  });
});

describe("gửi và nhận mã hóa đầu cuối", () => {
  it("khách gửi, máy chủ chỉ giữ bản mã, thợ mở khóa và đọc đúng; tin của mình hiện mine=true", async () => {
    await setupBoth();
    const c = await conv();
    expect(c).toMatchObject({ peerName: "Thu Hà", peerRole: "staff", canSend: true });

    const secret = "Mai 10h tôi đến nhé 💅\nCảm ơn!";
    const sent = await chatService.send(c, `  ${secret}  `);
    expect(sent.success, JSON.stringify(sent)).toBe(true);
    expect(sent.message).toMatchObject({ mine: true, text: secret, failed: false });

    expect(JSON.stringify(messages)).not.toContain("Mai 10h");
    expect(messages[0].payload).toMatchObject({ v: 1 });

    await asUnlocked("stf", "mat khau cua tho dai");
    const sc = await conv();
    expect(sc).toMatchObject({ peerName: "Khách IT", peerRole: "customer", canSend: true });
    expect(sc.preview).toEqual({ text: secret, failed: false, mine: false });
    const loaded = await chatService.loadMessages(sc);
    expect(loaded.messages).toHaveLength(1);
    expect(loaded.messages[0]).toMatchObject({ mine: false, text: secret, failed: false, senderId: "cust" });
  }, 40000);

  it("khóa chat xóa bản rõ: sau lock() danh sách không còn preview, tin không giải mã được cho tới khi mở khóa lại", async () => {
    await setupBoth();
    const c = await conv();
    await chatService.send(c, "bí mật");
    expect((await conv()).preview.text).toBe("bí mật");

    chatService.lock();
    expect((await conv()).preview).toBeNull(); // đã khóa: không đọc được
    const locked = await chatService.loadMessages(c);
    expect(locked.messages[0]).toMatchObject({ failed: true, text: "" });

    expect((await e2eeService.unlockWithPassword("mat khau cua khach dai")).success).toBe(true);
    expect((await chatService.loadMessages(c)).messages[0]).toMatchObject({ failed: false, text: "bí mật" });
  }, 40000);

  it("AAD ràng buộc người gửi: tin bị tráo senderId không giải mã được (failed), không ném lỗi", async () => {
    await setupBoth();
    const c = await conv();
    await chatService.send(c, "tin thật");
    messages[0].senderId = "stf"; // kẻ tấn công/ lỗi: đổi người gửi
    chatService.lock(); // xóa bản rõ đã nhớ của tin vừa gửi, buộc giải mã lại từ bản mã
    await e2eeService.unlockWithPassword("mat khau cua khach dai");
    const res = await chatService.loadMessages(c);
    expect(res.success).toBe(true);
    expect(res.messages[0]).toMatchObject({ failed: true, text: "" });
  }, 40000);

  it("bản mã bị sửa 1 ký tự: failed=true", async () => {
    await setupBoth();
    const c = await conv();
    await chatService.send(c, "nguyên vẹn");
    const ct = messages[0].payload.ct;
    messages[0].payload = { ...messages[0].payload, ct: (ct[0] === "A" ? "B" : "A") + ct.slice(1) };
    chatService.lock();
    await e2eeService.unlockWithPassword("mat khau cua khach dai");
    expect((await chatService.loadMessages(c)).messages[0].failed).toBe(true);
  }, 40000);

  it("đã khóa chat thì không gửi được (LOCKED); người kia chưa có khóa thì PEER_NO_KEYS; tin sai thì không gọi máy chủ", async () => {
    await setupBoth();
    const c = await conv();
    chatService.lock();
    expect(await chatService.send(c, "xin chào")).toMatchObject({ success: false, code: "LOCKED" });
    await e2eeService.unlockWithPassword("mat khau cua khach dai");
    expect(await chatService.send({ ...c, peerPublicKey: null }, "xin chào")).toMatchObject({ success: false, code: "PEER_NO_KEYS" });
    expect(await chatService.send(c, "  ")).toMatchObject({ success: false, code: "INVALID_MESSAGE" });
    expect(messages).toHaveLength(0);
  }, 40000);

  it("danh sách: người kia chưa thiết lập khóa -> canSend=false", async () => {
    as("cust");
    await e2eeService.unlockWithPassword("mat khau cua khach dai");
    const c = await conv();
    expect(c).toMatchObject({ canSend: false, peerPublicKey: null });
  }, 20000);
});

describe("phân trang, hỏi lại định kỳ, đánh dấu đã đọc", () => {
  it("loadMessages truyền mốc 'before' và số lượng mỗi trang; loadNewer truyền 'after'; markRead gọi đúng cuộc", async () => {
    await setupBoth();
    const c = await conv();
    await chatService.send(c, "một");
    await chatService.send(c, "hai");
    await chatService.loadMessages(c, { before: 2 });
    expect(calls.find((x) => x[0] === "list")[2]).toEqual({ before: 2, limit: PAGE_SIZE });
    const newer = await chatService.loadNewer(c, 1);
    expect(calls.at(-1)).toEqual(["list", CONV.id, { after: 1, limit: 100 }]);
    expect(newer.messages.map((m) => m.text)).toEqual(["hai"]);
    expect(await chatService.markRead(CONV.id)).toEqual({ success: true });
    expect(calls.at(-1)).toEqual(["read", CONV.id, null]);
  }, 40000);
});

describe("lỗi và chế độ demo", () => {
  it("start: trả mã cuộc trò chuyện; lỗi nghiệp vụ trả message và code của máy chủ", async () => {
    expect(await chatService.start("stf_1")).toEqual({ success: true, conversationId: CONV.id });
    expect(await chatService.start("stf_none")).toMatchObject({ success: false, code: "NOT_AVAILABLE", message: "Thợ này chưa nhận tin nhắn." });
  });

  it("gửi bị máy chủ từ chối: trả code và message của máy chủ, authRequired=false; chưa đăng nhập: authRequired=true", async () => {
    await setupBoth();
    const c = await conv();
    sendError = { code: "P0001", message: "Bạn gửi quá nhanh. Vui lòng đợi một chút rồi thử lại.", details: "RATE_LIMITED" };
    const limited = await chatService.send(c, "hi");
    expect(limited).toMatchObject({ success: false, code: "RATE_LIMITED", authRequired: false });
    expect(limited.message).toMatch(/quá nhanh/);
    sendError = { code: "P0001", message: "Vui lòng đăng nhập.", details: "AUTH_REQUIRED" };
    expect(await chatService.send(c, "hi")).toMatchObject({ success: false, authRequired: true });
    expect(messages).toHaveLength(0);
  }, 40000);

  it("đổi tài khoản giữa chừng: dùng khóa của người trước bị từ chối (LOCKED), không gửi gì", async () => {
    await setupBoth();
    const c = await conv();
    sessionUser = "someone-else";
    expect(await chatService.send(c, "hi")).toMatchObject({ success: false, code: "LOCKED" });
    expect(messages).toHaveLength(0);
  }, 40000);

  it("lỗi mạng khi tải danh sách -> isNetwork và message tiếng Việt; demo trả rỗng không gọi máy chủ", async () => {
    listError = new TypeError("Failed to fetch");
    expect(await chatService.listConversations()).toMatchObject({ success: false, isNetwork: true, message: expect.stringMatching(/Mất kết nối mạng/) });
    listError = null;
    remote = false;
    expect(await chatService.listConversations()).toEqual({ success: true, conversations: [] });
  });
});
