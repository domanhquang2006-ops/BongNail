/**
 * BONG BEAUTY SALON — TRANG TIN NHẮN (/chat, /chat?c=<mã cuộc trò chuyện>, /chat?staff=<mã thợ>)
 * Phạm vi: Tầng Giao diện (Page Controller), chỉ chế độ Supabase (cần tài khoản khách hoặc thợ).
 * Luồng: đăng nhập (khóa chat được mở/tự tạo ngầm bằng chính mật khẩu đăng nhập, xem e2ee.service) -> danh sách cuộc trò chuyện
 * + khung chat. Tin nhắn được mã hóa/giải mã ngay trong trình duyệt (chat.service + e2ee.service); máy chủ chỉ lưu bản mã.
 * Chỉ khi chưa mở được khóa (phiên đăng nhập có từ trước / mật khẩu đã bị đặt lại ngoài app) mới hiện form hỏi mật khẩu hoặc tạo khóa mới.
 * Cập nhật: hỏi lại định kỳ (không Realtime), chỉ khi tab đang hiện; đổi tài khoản thì khóa chat và xóa bản rõ.
 * `?staff=` (từ nút "Nhắn tin" ở hồ sơ thợ) mở/lấy cuộc trò chuyện với thợ đó; `?c=` (từ thông báo) mở đúng cuộc trò chuyện.
 */

import { isRemote } from "../core/config.js";
import { t, translatePage, getLocale } from "../locales/i18n.js";
import { SALON_EVENTS } from "../core/events.js";
import { resolveImageUrl } from "../services/media.service.js";
import { initialsOf } from "../services/social.service.js";
import { chatService, POLL_LIST_MS, POLL_THREAD_MS } from "../services/chat.service.js";
import { e2eeService } from "../services/e2ee.service.js";
import { timeAgo } from "../services/notification.service.js";
import { getAccount, onAccountChange, startAccount } from "../services/account.service.js";
import { ROLES } from "../lib/auth.js";
import { AccountUI } from "./account.ui.js";
import { mountAppHeader } from "../components/app-header.js";
import { createChatThread } from "../components/chat-thread.js";

function node(tag, className, props = {}) {
  const n = document.createElement(tag);
  if (className) n.className = className;
  Object.entries(props).forEach(([k, v]) => (k === "text" ? (n.textContent = v) : n.setAttribute(k, v)));
  return n;
}

export class ChatPage {
  constructor(root, search = window.location.search) {
    this.root = root;
    const params = new URLSearchParams(search);
    this.pending = { conversationId: params.get("c") || "", staffId: params.get("staff") || "" };
    this.userId = null;
    this.startNotice = ""; // lỗi khi mở chat với thợ (?staff=): giữ lại qua các lần vẽ lại danh sách
    this.gate = "loading";
    this.conversations = [];
    this.activeId = "";
    this.thread = null;
    this.hasMoreOlder = false;
    this.timers = { list: null, thread: null };
    this.inflight = { list: false, thread: false };
    this.generation = 0; // tăng khi đổi cuộc trò chuyện hoặc tài khoản: kết quả tải về muộn bị bỏ
    this.accountUI = null;
  }

  start() {
    this.render();
    window.addEventListener(SALON_EVENTS.LANGUAGE_CHANGED, () => this.onLanguageChanged());
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible") {
        this.pollList();
        this.pollThread();
      }
    });
    window.addEventListener("pagehide", () => this.stopPolling());
  }

  /** Đổi ngôn ngữ: dựng lại khung (chữ cố định do t() sinh ra) rồi mở lại cuộc trò chuyện đang xem (bản rõ có sẵn trong bộ nhớ) */
  onLanguageChanged() {
    const id = this.activeId;
    this.layout = null;
    this.thread?.destroy();
    this.thread = null;
    this.render();
    if (this.gate === "ready" && id) this.select(id);
  }

  /* ---------------------------------------------------------------- trạng thái */

  /** Xác định cổng (đăng nhập / vai trò / thiết lập / mở khóa / sẵn sàng) rồi vẽ lại. Gọi khi mở trang và khi đổi tài khoản. */
  async refresh() {
    const profile = getAccount();
    const nextUser = profile?.userId || null;
    if (nextUser !== this.userId) {
      this.userId = nextUser;
      this.resetSession();
    }
    if (!isRemote()) return this.setGate("demo");
    if (!profile) return this.setGate("login");
    if (profile.role === ROLES.ADMIN) return this.setGate("role");
    this.setGate("loading");
    const res = await e2eeService.status();
    if (this.userId !== (getAccount()?.userId || null)) return; // đổi tài khoản trong lúc chờ
    if (!res.success) return this.setGate("error");
    if (res.unlocked) return this.enterReady();
    // Chưa mở được khóa: mật khẩu đăng nhập không mở được khóa cũ -> đề nghị tạo khóa mới; còn lại (phiên có từ trước, máy chưa có khóa) -> hỏi mật khẩu
    return this.setGate(res.needsReset ? "reset" : "unlock");
  }

  resetSession() {
    this.generation++;
    this.stopPolling();
    chatService.lock();
    this.conversations = [];
    this.activeId = "";
    this.startNotice = "";
    this.thread?.destroy();
    this.thread = null;
  }

  setGate(gate) {
    this.gate = gate;
    this.stopPolling();
    this.render();
  }

  async enterReady() {
    this.gate = "ready";
    this.render();
    await this.loadList();
    await this.openPending();
    this.startPolling();
  }

  /** `?staff=` -> mở/lấy cuộc trò chuyện với thợ; `?c=` -> mở đúng cuộc trò chuyện; xong thì dọn tham số khỏi URL */
  async openPending() {
    const { staffId, conversationId } = this.pending;
    this.pending = { conversationId: "", staffId: "" };
    let target = conversationId;
    let startFailed = false;
    if (staffId && getAccount()?.role === ROLES.CUSTOMER) {
      const res = await chatService.start(staffId);
      if (res.success) {
        target = res.conversationId;
        await this.loadList();
      } else {
        // Giữ thông báo (renderList sẽ không xóa) và không tự mở cuộc trò chuyện của thợ khác
        startFailed = true;
        this.startNotice = res.message || t("chat.start.failed");
        this.renderList();
      }
    }
    if (target && this.conversations.some((c) => c.id === target)) await this.select(target);
    else if (!target && !startFailed && window.matchMedia?.("(min-width: 860px)").matches && this.conversations.length) await this.select(this.conversations[0].id);
  }

  /* ---------------------------------------------------------------- hỏi lại định kỳ */

  startPolling() {
    this.stopPolling();
    this.timers.list = setInterval(() => this.pollList(), POLL_LIST_MS);
    this.timers.thread = setInterval(() => this.pollThread(), POLL_THREAD_MS);
  }

  stopPolling() {
    clearInterval(this.timers.list);
    clearInterval(this.timers.thread);
    this.timers = { list: null, thread: null };
  }

  async pollList() {
    if (this.gate !== "ready" || document.visibilityState !== "visible" || this.inflight.list) return;
    this.inflight.list = true;
    try {
      await this.loadList();
    } finally {
      this.inflight.list = false;
    }
  }

  async pollThread() {
    const conv = this.activeConv();
    if (!conv || !this.thread || document.visibilityState !== "visible" || this.inflight.thread) return;
    this.inflight.thread = true;
    const mine = this.generation;
    try {
      const res = await chatService.loadNewer(conv, this.thread.lastId() ?? 0);
      if (mine !== this.generation || !res.success || !res.messages.length) return;
      this.thread.append(res.messages);
      if (res.messages.some((m) => !m.mine)) this.markActiveRead();
    } finally {
      this.inflight.thread = false;
    }
  }

  /* ---------------------------------------------------------------- dữ liệu */

  activeConv() {
    return this.conversations.find((c) => c.id === this.activeId) || null;
  }

  async loadList() {
    const mine = this.generation;
    const res = await chatService.listConversations();
    if (mine !== this.generation) return;
    if (res.success) {
      this.conversations = res.conversations;
      const active = this.activeConv();
      if (active && this.thread) this.thread.setCanSend(active.canSend, this.waitingNote(active));
    }
    this.renderList(res.success ? "" : res.message);
  }

  async select(id) {
    const mine = ++this.generation;
    this.activeId = id;
    const conv = this.activeConv();
    this.renderList();
    this.mountThread(conv);
    this.syncUrl();
    const res = await chatService.loadMessages(conv);
    if (mine !== this.generation) return;
    if (!res.success) return this.thread.setLoadFailed(() => this.select(id));
    this.hasMoreOlder = res.hasMore;
    this.thread.setMessages(res.messages, res.hasMore);
    this.markActiveRead();
    this.thread.focus();
  }

  async loadOlder() {
    const conv = this.activeConv();
    const first = this.thread?.firstId();
    if (!conv || first == null) return;
    const mine = this.generation;
    const res = await chatService.loadMessages(conv, { before: first });
    if (mine !== this.generation || !res.success) return;
    this.thread.prepend(res.messages, res.hasMore);
  }

  async markActiveRead() {
    const conv = this.activeConv();
    if (!conv) return;
    await chatService.markRead(conv.id);
    conv.unread = 0;
    this.renderList();
  }

  syncUrl() {
    try {
      history.replaceState(null, "", this.activeId ? `/chat?c=${encodeURIComponent(this.activeId)}` : "/chat");
    } catch {
      /* môi trường không cho đổi URL: bỏ qua */
    }
  }

  waitingNote(conv) {
    return conv.canSend ? "" : t("chat.thread.waitingPeer", { name: conv.peerName });
  }

  /* ---------------------------------------------------------------- vẽ giao diện */

  render() {
    document.title = `${t("chat.title")} — BongBeauty`;
    if (this.gate === "ready") {
      if (!this.layout) this.buildLayout();
      this.renderList();
      return translatePage(this.root);
    }
    this.layout = null;
    this.thread?.destroy();
    this.thread = null;
    this.root.textContent = "";
    this.root.append(node("h1", "sh-title", { text: t("chat.title") }), this.gateCard());
    translatePage(this.root);
  }

  gateCard() {
    const card = node("div", "sh-card ch-gate");
    const say = (key, extra = "") => card.append(node("p", `sh-muted ${extra}`.trim(), { text: t(key) }));
    switch (this.gate) {
      case "demo":
        say("chat.demoNo");
        break;
      case "role":
        say("chat.adminNo");
        break;
      case "login": {
        say("chat.loginNeeded");
        const btn = node("button", "sh-pill", { type: "button", text: t("chat.login") });
        btn.addEventListener("click", async () => {
          const ok = await this.accountUI?.openAuthModal({ notice: t("chat.loginNeeded") });
          if (ok) this.refresh();
        });
        card.append(btn);
        break;
      }
      case "error": {
        say("chat.loadFailed");
        const btn = node("button", "sh-pill", { type: "button", text: t("chat.thread.retry") });
        btn.addEventListener("click", () => this.refresh());
        card.append(btn);
        break;
      }
      case "unlock":
        this.buildUnlockForm(card);
        break;
      case "reset":
        this.buildResetForm(card);
        break;
      default:
        card.append(node("div", "sh-skeleton", { style: "height:96px" }));
    }
    return card;
  }

  field(label, type, autocomplete) {
    const wrap = node("label", "ch-field");
    const input = node("input", "ch-input", { type, autocomplete, required: "" });
    wrap.append(node("span", "ch-label", { text: label }), input);
    return { wrap, input };
  }

  /** Dự phòng: nhập mật khẩu đăng nhập để mở khóa chat (phiên đăng nhập có từ trước, hoặc máy này chưa có khóa). */
  buildUnlockForm(card) {
    card.append(node("h2", "ch-gate-title", { text: t("chat.unlock.title") }), node("p", "sh-muted", { text: t("chat.unlock.intro") }));
    const form = node("form", "ch-form", { novalidate: "" });
    const a = this.field(t("chat.unlock.password"), "password", "current-password");
    const err = node("p", "ch-error", { role: "alert" });
    err.hidden = true;
    const forgot = node("button", "ch-link", { type: "button", text: t("chat.unlock.forgot") });
    forgot.hidden = true;
    forgot.addEventListener("click", () => this.setGate("reset"));
    const submit = node("button", "sh-pill", { type: "submit", text: t("chat.unlock.submit") });
    form.append(a.wrap, err, submit, forgot);
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      if (!a.input.value) return;
      err.hidden = true;
      submit.disabled = true;
      submit.textContent = t("chat.unlock.working");
      const res = await e2eeService.unlockWithPassword(a.input.value);
      if (res.success) return this.enterReady();
      submit.disabled = false;
      submit.textContent = t("chat.unlock.submit");
      if (res.authRequired) return this.refresh();
      const wrong = res.code === "WRONG_PASSPHRASE";
      err.textContent = wrong ? t("chat.unlock.wrong") : res.message;
      err.hidden = false;
      forgot.hidden = !wrong; // sai mật khẩu: có thể mật khẩu đã bị đặt lại -> cho đường tạo khóa mới
      a.input.select();
    });
    card.append(form);
    setTimeout(() => a.input.focus(), 0);
  }

  /** Khóa cũ không mở được (thường vì mật khẩu bị đặt lại ngoài app): tạo khóa mới, tin cũ sẽ không đọc được nữa. */
  buildResetForm(card) {
    card.append(node("h2", "ch-gate-title", { text: t("chat.reset.title") }), node("p", "sh-muted", { text: t("chat.reset.intro") }), node("p", "ch-warn", { text: t("chat.reset.warn") }));
    const form = node("form", "ch-form", { novalidate: "" });
    const a = this.field(t("chat.reset.password"), "password", "current-password");
    const err = node("p", "ch-error", { role: "alert" });
    err.hidden = true;
    const submit = node("button", "sh-pill", { type: "submit", text: t("chat.reset.submit") });
    form.append(a.wrap, err, submit);
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      if (!a.input.value) return;
      err.hidden = true;
      submit.disabled = true;
      submit.textContent = t("chat.reset.working");
      const res = await e2eeService.resetKeys(a.input.value);
      if (res.success) return this.enterReady();
      submit.disabled = false;
      submit.textContent = t("chat.reset.submit");
      if (res.authRequired) return this.refresh();
      err.textContent = res.message;
      err.hidden = false;
    });
    card.append(form);
    setTimeout(() => a.input.focus(), 0);
  }

  buildLayout() {
    this.root.textContent = "";
    const head = node("div", "ch-top");
    head.append(node("h1", "sh-title", { text: t("chat.title") }));
    const layout = node("div", "ch-layout");
    const aside = node("aside", "ch-list sh-card", { "aria-label": t("chat.list.title") });
    const notice = node("p", "ch-notice", { role: "status" });
    notice.hidden = true;
    const list = node("ul", "ch-items");
    const empty = node("p", "ch-empty sh-muted");
    aside.append(notice, list, empty);
    const pane = node("div", "ch-pane sh-card");
    pane.append(node("p", "ch-placeholder sh-muted", { text: t("chat.thread.select") }));
    layout.append(aside, pane);
    this.root.append(head, node("p", "ch-e2ee", { text: t("chat.e2eeNote") }), layout);
    this.layout = { layout, list, empty, notice, pane };
    if (this.activeId) this.mountThread(this.activeConv());
  }

  showListNotice(message) {
    if (!this.layout) return;
    this.layout.notice.textContent = message || "";
    this.layout.notice.hidden = !message;
  }

  renderList(errorMessage = "") {
    if (!this.layout) return;
    const { list, empty, layout } = this.layout;
    this.showListNotice(errorMessage || this.startNotice);
    list.textContent = "";
    this.conversations.forEach((c) => list.appendChild(this.itemNode(c)));
    empty.textContent = this.conversations.length ? "" : `${t("chat.list.empty")} ${getAccount()?.role === ROLES.STAFF ? t("chat.list.emptyStaff") : t("chat.list.emptyCustomer")}`;
    layout.classList.toggle("is-thread", Boolean(this.activeId));
  }

  itemNode(c) {
    const li = node("li", "ch-item-wrap");
    const btn = node("button", `ch-item${c.id === this.activeId ? " is-active" : ""}`, { type: "button", "data-id": c.id });
    if (c.id === this.activeId) btn.setAttribute("aria-current", "true");
    const avatar = node("span", "ch-avatar", { "aria-hidden": "true" });
    const url = resolveImageUrl(c.peerAvatar);
    if (url) avatar.style.backgroundImage = `url(${JSON.stringify(url)})`;
    else avatar.textContent = initialsOf(c.peerName);
    const body = node("span", "ch-item-body");
    const line = node("span", "ch-item-line");
    line.append(node("span", "ch-item-name", { text: c.peerName }), node("span", "ch-item-time", { text: c.lastMessageAt ? timeAgo(c.lastMessageAt, Date.now(), getLocale()) : "" }));
    let preview = t("chat.list.noMessages");
    if (!c.canSend) preview = t("chat.list.waiting");
    else if (c.preview) preview = c.preview.failed ? t("chat.list.cannotRead") : `${c.preview.mine ? t("chat.list.you") : ""}${c.preview.text}`;
    body.append(line, node("span", "ch-item-preview", { text: preview }));
    btn.append(avatar, body);
    if (c.unread > 0) btn.append(node("span", "ch-badge", { text: c.unread > 99 ? "99+" : String(c.unread), "aria-label": t("chat.list.unread", { n: c.unread }) }));
    btn.addEventListener("click", () => this.select(c.id));
    li.append(btn);
    return li;
  }

  mountThread(conv) {
    if (!this.layout || !conv) return;
    this.thread?.destroy();
    this.thread = createChatThread({
      initials: initialsOf,
      onBack: () => {
        this.generation++;
        this.activeId = "";
        this.thread?.destroy();
        this.thread = null;
        this.layout.pane.textContent = "";
        this.layout.pane.append(node("p", "ch-placeholder sh-muted", { text: t("chat.thread.select") }));
        this.syncUrl();
        this.renderList();
      },
      onLoadOlder: () => this.loadOlder(),
      onSend: async (text) => {
        const current = this.activeConv();
        if (!current) return { success: false, message: t("chat.thread.sendFailed") };
        const res = await chatService.send(current, text);
        if (res.success) {
          current.lastMessageAt = res.message.createdAt;
          current.hasMessages = true;
          current.preview = { text: res.message.text, failed: false, mine: true };
          this.renderList();
        }
        return res;
      }
    });
    this.thread.show(conv);
    this.thread.setCanSend(conv.canSend, this.waitingNote(conv));
    this.layout.pane.textContent = "";
    this.layout.pane.append(this.thread.root);
  }
}

/* ---------------------------------------------------------------- khởi chạy */

function boot() {
  mountAppHeader({ active: "chat" });
  const root = document.getElementById("chat-root");
  if (!root) return;
  const page = new ChatPage(root);
  const area = document.getElementById("account-area");
  if (!isRemote()) {
    area?.remove();
  } else {
    page.accountUI = new AccountUI({
      mountEl: area,
      onOpenMyBookings: () => window.location.assign("/me"),
      onOpenVouchers: () => window.location.assign("/me#vouchers"),
      onLoggedOut: () => page.refresh()
    });
    page.accountUI.renderHeader();
    onAccountChange((profile) => {
      page.accountUI.renderHeader(profile);
      page.refresh();
    });
    startAccount().then(() => page.refresh());
  }
  page.start();
  if (!isRemote()) page.refresh();
}

if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
else boot();
