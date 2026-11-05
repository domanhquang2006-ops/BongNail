/**
 * Tích hợp — TIM VÀ BÌNH LUẬN bài đăng: quyền đọc/ghi, bài ẩn, chống spam, xóa đúng quyền, báo cáo, thông báo đúng người.
 * Biến môi trường: IT_URL, IT_KEY (token khách), IT_STAFF_KEY và IT_STAFF2_KEY (token hai tài khoản được cấp quyền thợ),
 * IT_ADMIN_KEY, IT_STAFF_EMAIL, IT_STAFF2_EMAIL, IT_ANON_KEY, IT_SERVICE_KEY. Test tự cấp và thu hồi quyền thợ, tự dọn bài và bình luận.
 */
import { describe, it, expect, beforeAll, afterAll } from "vitest";

const URL_ = process.env.IT_URL;
const CUSTOMER_KEY = process.env.IT_KEY;
const STAFF1_KEY = process.env.IT_STAFF_KEY;
const STAFF2_KEY = process.env.IT_STAFF2_KEY;
const ADMIN_KEY = process.env.IT_ADMIN_KEY;
const ANON_KEY = process.env.IT_ANON_KEY;
const SERVICE_KEY = process.env.IT_SERVICE_KEY;
const uidOf = (token) => JSON.parse(Buffer.from(String(token).split(".")[1], "base64url").toString()).sub;
const CUSTOMER_UID = uidOf(CUSTOMER_KEY);

async function rest(path, { method = "GET", apiKey = SERVICE_KEY, body } = {}) {
  const res = await fetch(`${URL_}/rest/v1/${path}`, {
    method,
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}`, apikey: ANON_KEY, Prefer: "return=representation" },
    body: body ? JSON.stringify(body) : undefined
  });
  return { status: res.status, json: await res.json().catch(() => null) };
}
const rpc = (name, args, apiKey = SERVICE_KEY) => rest(`rpc/${name}`, { method: "POST", apiKey, body: args });
const kinds = (rows) => rows.map((r) => r.kind);
const lastId = async () => (await rest("notifications?select=id&order=id.desc&limit=1")).json[0]?.id ?? 0;
const notesFor = async (apiKey, since) => (await rest(`notifications?select=*&id=gt.${since}&order=id.asc`, { apiKey })).json;

let staff1; // thợ chủ bài (tài khoản STAFF1)
let staff2; // thợ khác (tài khoản STAFF2)
let postId;
let otherCustomerKey; // khách thứ hai: dùng token thợ 2 trước khi được cấp quyền? Không: dùng tài khoản admin-không; xem beforeAll
const createdPosts = [];
const stamp = Date.now();

/** Cho phép bình luận lại ngay: lùi thời điểm các bình luận của một người để không dính giới hạn 10 giây */
async function backdate(userId, seconds = 120) {
  await rest(`post_comments?user_id=eq.${userId}`, { method: "PATCH", body: { created_at: new Date(Date.now() - seconds * 1000).toISOString() } });
}
async function comment(apiKey, body, post = postId) {
  return rpc("add_post_comment", { p_post_id: post, p_body: body }, apiKey);
}

beforeAll(async () => {
  const staffRows = (await rest("staff?select=id&status=eq.active&is_deleted=eq.false")).json;
  const taken = new Set((await rest("user_profiles?select=staff_id&staff_id=not.is.null")).json.map((r) => r.staff_id));
  const free = staffRows.map((s) => s.id).filter((id) => !taken.has(id));
  expect(free.length, "cần ít nhất hai thợ đang hoạt động chưa gắn tài khoản").toBeGreaterThanOrEqual(2);
  [staff1, staff2] = free;
  for (const [email, sid] of [[process.env.IT_STAFF_EMAIL, staff1], [process.env.IT_STAFF2_EMAIL, staff2]]) {
    await rpc("admin_set_role", { p_email: email, p_role: "customer", p_staff_id: null }, ADMIN_KEY);
    const grant = await rpc("admin_set_role", { p_email: email, p_role: "staff", p_staff_id: sid }, ADMIN_KEY);
    expect(grant.status, JSON.stringify(grant.json)).toBe(200);
  }
  const post = await rpc("staff_create_post", { p_image_path: `staff/${staff1}/posts/it-${stamp}.webp`, p_caption: "Bài thử tương tác" }, STAFF1_KEY);
  expect(post.status, JSON.stringify(post.json)).toBe(200);
  postId = post.json.id;
  createdPosts.push(postId);
  otherCustomerKey = STAFF2_KEY; // thợ 2 cũng là một người dùng đã đăng nhập khác khách: dùng làm "người khác" khi cần
});

afterAll(async () => {
  for (const id of createdPosts) await rest(`staff_posts?id=eq.${id}`, { method: "DELETE" });
  for (const email of [process.env.IT_STAFF_EMAIL, process.env.IT_STAFF2_EMAIL]) {
    await rpc("admin_set_role", { p_email: email, p_role: "customer", p_staff_id: null }, ADMIN_KEY);
  }
});

describe("TƯƠNG TÁC — quyền truy cập", () => {
  it("anon xem được số liệu và bình luận nhưng không tim, không bình luận, không xóa, không báo cáo; không đọc bảng trực tiếp", async () => {
    const stats = await rpc("post_stats", { p_post_ids: [postId] }, ANON_KEY);
    expect(stats.status).toBe(200);
    expect(stats.json[0]).toMatchObject({ postId, likeCount: 0, commentCount: 0, likedByMe: false });
    const list = await rpc("list_post_comments", { p_post_id: postId }, ANON_KEY);
    expect(list.status).toBe(200);
    expect(list.json).toMatchObject({ comments: [], hasMore: false });

    for (const [name, args] of [["toggle_post_like", { p_post_id: postId }], ["add_post_comment", { p_post_id: postId, p_body: "x" }], ["delete_post_comment", { p_comment_id: "cmt_x" }], ["report_comment", { p_comment_id: "cmt_x" }]]) {
      const res = await rpc(name, args, ANON_KEY);
      expect(res.status, name).toBeGreaterThanOrEqual(400);
    }
    for (const table of ["post_likes", "post_comments", "comment_reports"]) {
      for (const key of [ANON_KEY, CUSTOMER_KEY]) {
        const res = await rest(`${table}?select=*`, { apiKey: key });
        expect(res.status === 200 ? res.json : [], `${table}`).toEqual([]);
      }
      const write = await rest(table, { method: "POST", apiKey: CUSTOMER_KEY, body: { post_id: postId } });
      expect(write.status, `${table} ghi trực tiếp`).toBeGreaterThanOrEqual(400);
    }
  });

  it("bài của thợ đã ẩn hoặc bài đã xóa: không tim, không bình luận, không có trong số liệu", async () => {
    await rest(`staff?id=eq.${staff1}`, { method: "PATCH", body: { status: "inactive" } });
    const like = await rpc("toggle_post_like", { p_post_id: postId }, CUSTOMER_KEY);
    expect(like.json.details).toBe("NOT_FOUND");
    expect((await comment(CUSTOMER_KEY, "ẩn")).json.details).toBe("NOT_FOUND");
    expect((await rpc("post_stats", { p_post_ids: [postId] }, ANON_KEY)).json).toEqual([]);
    expect((await rpc("list_post_comments", { p_post_id: postId }, ANON_KEY)).json.details).toBe("NOT_FOUND");
    await rest(`staff?id=eq.${staff1}`, { method: "PATCH", body: { status: "active" } });
    expect((await rpc("toggle_post_like", { p_post_id: "pst_khong_co" }, CUSTOMER_KEY)).json.details).toBe("NOT_FOUND");
  });
});

describe("TƯƠNG TÁC — tim", () => {
  it("bấm tim rồi bỏ tim; số liệu và likedByMe đúng cho từng người; thợ chủ bài chỉ nhận một thông báo chưa đọc", async () => {
    const since = await lastId();
    const on = await rpc("toggle_post_like", { p_post_id: postId }, CUSTOMER_KEY);
    expect(on.status, JSON.stringify(on.json)).toBe(200);
    expect(on.json).toEqual({ liked: true, likeCount: 1 });
    const second = await rpc("toggle_post_like", { p_post_id: postId }, otherCustomerKey);
    expect(second.json).toEqual({ liked: true, likeCount: 2 });

    const mine = (await rpc("post_stats", { p_post_ids: [postId] }, CUSTOMER_KEY)).json[0];
    expect(mine).toMatchObject({ likeCount: 2, likedByMe: true });
    expect((await rpc("post_stats", { p_post_ids: [postId] }, ANON_KEY)).json[0]).toMatchObject({ likeCount: 2, likedByMe: false });

    const owner = await notesFor(STAFF1_KEY, since);
    expect(kinds(owner)).toEqual(["post_liked"]); // hai lượt tim, một thông báo chưa đọc
    expect(owner[0].link).toBe(`/team?s=${staff1}`);
    expect(await notesFor(CUSTOMER_KEY, since)).toEqual([]);

    const off = await rpc("toggle_post_like", { p_post_id: postId }, CUSTOMER_KEY);
    expect(off.json).toEqual({ liked: false, likeCount: 1 });
    await rest(`post_likes?post_id=eq.${postId}`, { method: "DELETE" });
  });

  it("thợ chủ bài tự tim bài của mình không tự nhận thông báo", async () => {
    const since = await lastId();
    expect((await rpc("toggle_post_like", { p_post_id: postId }, STAFF1_KEY)).json.liked).toBe(true);
    expect(await notesFor(STAFF1_KEY, since)).toEqual([]);
    await rest(`post_likes?post_id=eq.${postId}`, { method: "DELETE" });
  });
});

describe("TƯƠNG TÁC — bình luận", () => {
  it("đăng bình luận: cắt khoảng trắng, từ chối rỗng và quá dài, tên tác giả lấy từ hồ sơ, thợ chủ bài được báo", async () => {
    const since = await lastId();
    const ok = await comment(CUSTOMER_KEY, "   Đẹp quá, em đặt lịch được không?   ");
    expect(ok.status, JSON.stringify(ok.json)).toBe(200);
    expect(ok.json).toMatchObject({ body: "Đẹp quá, em đặt lịch được không?", isMine: true, canDelete: true, postId });
    expect(ok.json.authorName.length).toBeGreaterThan(0);

    for (const bad of ["", "    ", "x".repeat(501)]) {
      await backdate(CUSTOMER_UID);
      const res = await comment(CUSTOMER_KEY, bad);
      expect(res.status).toBe(400);
      expect(res.json.details).toBe("INVALID_COMMENT");
    }

    const note = (await notesFor(STAFF1_KEY, since)).find((n) => n.kind === "post_comment");
    expect(note).toBeTruthy();
    expect(note.body).toContain("Đẹp quá, em đặt lịch được không?");
    expect(await notesFor(CUSTOMER_KEY, since)).toEqual([]);
    await rest(`post_comments?post_id=eq.${postId}`, { method: "DELETE" });
  });

  it("chống spam: 10 giây giữa hai bình luận, 30 mỗi giờ, trùng nội dung trong 1 phút", async () => {
    await rest(`post_comments?post_id=eq.${postId}`, { method: "DELETE" });
    expect((await comment(CUSTOMER_KEY, "lần 1")).status).toBe(200);
    const fast = await comment(CUSTOMER_KEY, "lần 2 ngay sau đó");
    expect(fast.status).toBe(400);
    expect(fast.json.details).toBe("RATE_LIMITED");

    await backdate(CUSTOMER_UID, 20);
    const dup = await comment(CUSTOMER_KEY, "lần 1");
    expect(dup.json.details).toBe("DUPLICATE");
    expect((await comment(CUSTOMER_KEY, "một nội dung khác")).status).toBe(200);

    // đã đủ 30 bình luận trong một giờ
    await rest(`post_comments?user_id=eq.${CUSTOMER_UID}`, { method: "DELETE" });
    const rows = Array.from({ length: 30 }, (_, i) => ({ post_id: postId, user_id: CUSTOMER_UID, author_name: "Khách IT", body: `đầy ${i}`, created_at: new Date(Date.now() - 600000 - i * 1000).toISOString() }));
    expect((await rest("post_comments", { method: "POST", body: rows })).status).toBe(201);
    const hourly = await comment(CUSTOMER_KEY, "bình luận thứ 31");
    expect(hourly.json.details).toBe("RATE_LIMITED");
    await rest(`post_comments?post_id=eq.${postId}`, { method: "DELETE" });
  });

  it("danh sách: mới nhất trước, phân trang bằng hasMore và p_before, isMine/canDelete theo từng người xem", async () => {
    await rest(`post_comments?post_id=eq.${postId}`, { method: "DELETE" });
    const base = Date.now() - 600000;
    const rows = [0, 1, 2].map((i) => ({ post_id: postId, user_id: CUSTOMER_UID, author_name: "Khách IT", body: `bình luận ${i}`, created_at: new Date(base + i * 1000).toISOString() }));
    await rest("post_comments", { method: "POST", body: rows });

    const page1 = (await rpc("list_post_comments", { p_post_id: postId, p_limit: 2 }, ANON_KEY)).json;
    expect(page1.comments.map((c) => c.body)).toEqual(["bình luận 2", "bình luận 1"]);
    expect(page1.hasMore).toBe(true);
    expect(page1.comments.every((c) => c.isMine === false && c.canDelete === false)).toBe(true);
    const page2 = (await rpc("list_post_comments", { p_post_id: postId, p_limit: 2, p_before: page1.comments.at(-1).createdAt }, ANON_KEY)).json;
    expect(page2.comments.map((c) => c.body)).toEqual(["bình luận 0"]);
    expect(page2.hasMore).toBe(false);

    const asAuthor = (await rpc("list_post_comments", { p_post_id: postId }, CUSTOMER_KEY)).json.comments;
    expect(asAuthor.every((c) => c.isMine && c.canDelete)).toBe(true);
    const asOwner = (await rpc("list_post_comments", { p_post_id: postId }, STAFF1_KEY)).json.comments;
    expect(asOwner.every((c) => !c.isMine && c.canDelete)).toBe(true);
    const asOtherStaff = (await rpc("list_post_comments", { p_post_id: postId }, STAFF2_KEY)).json.comments;
    expect(asOtherStaff.every((c) => !c.isMine && !c.canDelete)).toBe(true);
    const asAdmin = (await rpc("list_post_comments", { p_post_id: postId }, ADMIN_KEY)).json.comments;
    expect(asAdmin.every((c) => c.canDelete)).toBe(true);
    expect((await rpc("post_stats", { p_post_ids: [postId] }, ANON_KEY)).json[0].commentCount).toBe(3);
    await rest(`post_comments?post_id=eq.${postId}`, { method: "DELETE" });
  });
});

describe("TƯƠNG TÁC — trả lời bình luận", () => {
  const STAFF1_UID = uidOf(STAFF1_KEY);
  const STAFF2_UID = uidOf(STAFF2_KEY);
  async function seedRoot(userId, name, body = "bình luận gốc") {
    const res = await rest("post_comments", { method: "POST", body: { post_id: postId, user_id: userId, author_name: name, body, created_at: new Date(Date.now() - 600000).toISOString() } });
    return res.json[0].id;
  }
  const reply = (apiKey, parentId, body) => rpc("add_post_comment", { p_post_id: postId, p_body: body, p_parent_id: parentId }, apiKey);
  const clean = () => rest(`post_comments?post_id=eq.${postId}`, { method: "DELETE" });

  it("trả lời bình luận gốc: lưu parentId và tên người được trả lời; danh sách trả 'replies' tách khỏi 'comments'; số đếm tính cả phản hồi", async () => {
    await clean();
    const root = await seedRoot(STAFF2_UID, "Thợ Hai");
    await backdate(CUSTOMER_UID);
    const res = await reply(CUSTOMER_KEY, root, "Cảm ơn bạn");
    expect(res.status, JSON.stringify(res.json)).toBe(200);
    expect(res.json).toMatchObject({ parentId: root, replyToName: "Thợ Hai", body: "Cảm ơn bạn", isMine: true });

    const list = (await rpc("list_post_comments", { p_post_id: postId }, ANON_KEY)).json;
    expect(list.comments.map((c) => c.id)).toEqual([root]);
    expect(list.comments[0].parentId).toBeNull();
    expect(list.replies.map((c) => c.id)).toEqual([res.json.id]);
    expect((await rpc("post_stats", { p_post_ids: [postId] }, ANON_KEY)).json[0].commentCount).toBe(2);
    await clean();
  });

  it("trả lời một phản hồi: vẫn xếp dưới bình luận gốc (một cấp), nhưng ghi nhớ ai được trả lời; phản hồi cũ trước", async () => {
    await clean();
    const root = await seedRoot(STAFF2_UID, "Thợ Hai");
    await backdate(CUSTOMER_UID);
    const first = await reply(CUSTOMER_KEY, root, "phản hồi 1");
    await backdate(STAFF2_UID);
    const second = await reply(STAFF2_KEY, first.json.id, "trả lời lại khách");
    expect(second.json).toMatchObject({ parentId: root, replyToName: first.json.authorName });
    const list = (await rpc("list_post_comments", { p_post_id: postId }, ANON_KEY)).json;
    expect(list.replies.map((c) => c.id)).toEqual([first.json.id, second.json.id]);
    expect(list.replies.every((c) => c.parentId === root)).toBe(true);
    await clean();
  });

  it("gốc không hợp lệ: không tồn tại, đã xóa hoặc thuộc bài khác đều bị từ chối INVALID_PARENT", async () => {
    await clean();
    const root = await seedRoot(STAFF2_UID, "Thợ Hai");
    await backdate(CUSTOMER_UID);
    expect((await reply(CUSTOMER_KEY, "cmt_khong_co", "x")).json.details).toBe("INVALID_PARENT");

    const other = await rpc("staff_create_post", { p_image_path: `staff/${staff1}/posts/it-reply-${stamp}.webp`, p_caption: "Bài khác" }, STAFF1_KEY);
    createdPosts.push(other.json.id);
    const otherRoot = (await rest("post_comments", { method: "POST", body: { post_id: other.json.id, user_id: STAFF2_UID, author_name: "Thợ Hai", body: "gốc bài khác", created_at: new Date(Date.now() - 600000).toISOString() } })).json[0].id;
    expect((await reply(CUSTOMER_KEY, otherRoot, "sai bài")).json.details).toBe("INVALID_PARENT");

    await rpc("delete_post_comment", { p_comment_id: root }, STAFF2_KEY);
    expect((await reply(CUSTOMER_KEY, root, "gốc đã xóa")).json.details).toBe("INVALID_PARENT");
    await clean();
    await rest(`post_comments?post_id=eq.${other.json.id}`, { method: "DELETE" });
  });

  it("xóa bình luận gốc xóa luôn phản hồi và báo 'removed'; xóa một phản hồi thì gốc và phản hồi khác còn nguyên", async () => {
    await clean();
    const root = await seedRoot(CUSTOMER_UID, "Khách IT");
    await backdate(STAFF2_UID);
    const r1 = await reply(STAFF2_KEY, root, "phản hồi A");
    await backdate(STAFF2_UID);
    const r2 = await reply(STAFF2_KEY, root, "phản hồi B");

    const single = await rpc("delete_post_comment", { p_comment_id: r1.json.id }, STAFF2_KEY);
    expect(single.json).toEqual({ id: r1.json.id, removed: 1 });
    expect((await rpc("list_post_comments", { p_post_id: postId }, ANON_KEY)).json.replies.map((c) => c.id)).toEqual([r2.json.id]);

    const group = await rpc("delete_post_comment", { p_comment_id: root }, CUSTOMER_KEY);
    expect(group.json).toEqual({ id: root, removed: 2 });
    const list = (await rpc("list_post_comments", { p_post_id: postId }, ANON_KEY)).json;
    expect(list.comments).toEqual([]);
    expect(list.replies).toEqual([]);
    expect((await rpc("post_stats", { p_post_ids: [postId] }, ANON_KEY)).json[0].commentCount).toBe(0);
    await clean();
  });

  it("thông báo: người được trả lời nhận 'comment_reply'; thợ chủ bài vẫn nhận 'post_comment'; chủ bài được trả lời chỉ nhận một thông báo; tự trả lời không báo ai", async () => {
    await clean();
    const root = await seedRoot(STAFF2_UID, "Thợ Hai");
    await backdate(CUSTOMER_UID);
    const since = await lastId();
    expect((await reply(CUSTOMER_KEY, root, "Đẹp quá nhé")).status).toBe(200);
    const toAuthor = (await notesFor(STAFF2_KEY, since)).filter((n) => n.kind === "comment_reply");
    expect(toAuthor).toHaveLength(1);
    expect(toAuthor[0].body).toContain("Đẹp quá nhé");
    expect(toAuthor[0].link).toBe(`/team?s=${staff1}`);
    expect(toAuthor[0].data).toMatchObject({ postId, parentId: root });
    expect(kinds(await notesFor(STAFF1_KEY, since))).toEqual(["post_comment"]); // chủ bài vẫn biết có bình luận mới
    expect(await notesFor(CUSTOMER_KEY, since)).toEqual([]);

    // chủ bài là người được trả lời: chỉ một thông báo (comment_reply), không thêm post_comment
    const ownerRoot = await seedRoot(STAFF1_UID, "Thợ Một", "gốc của chủ bài");
    await backdate(CUSTOMER_UID);
    const since2 = await lastId();
    await reply(CUSTOMER_KEY, ownerRoot, "hỏi chủ bài");
    expect(kinds(await notesFor(STAFF1_KEY, since2))).toEqual(["comment_reply"]);

    // tự trả lời bình luận của mình: không báo chính mình
    const mine = await seedRoot(CUSTOMER_UID, "Khách IT", "của tôi");
    await backdate(CUSTOMER_UID);
    const since3 = await lastId();
    await reply(CUSTOMER_KEY, mine, "tự bổ sung");
    expect(await notesFor(CUSTOMER_KEY, since3)).toEqual([]);
    await clean();
  });
});

describe("TƯƠNG TÁC — xóa và báo cáo", () => {
  async function seedComment(userId = CUSTOMER_UID, body = "bình luận thử") {
    const res = await rest("post_comments", { method: "POST", body: { post_id: postId, user_id: userId, author_name: "Khách IT", body, created_at: new Date(Date.now() - 600000).toISOString() } });
    return res.json[0].id;
  }

  it("xóa đúng quyền: tác giả, thợ chủ bài, admin được; người khác và thợ khác không; xóa rồi không còn trong danh sách và số đếm", async () => {
    const id1 = await seedComment();
    expect((await rpc("delete_post_comment", { p_comment_id: id1 }, STAFF2_KEY)).status).toBe(403); // thợ khác bài
    expect((await rpc("delete_post_comment", { p_comment_id: id1 }, ANON_KEY)).status).toBeGreaterThanOrEqual(400);
    const stranger = await seedComment(uidOf(STAFF2_KEY), "của thợ 2");
    expect((await rpc("delete_post_comment", { p_comment_id: stranger }, CUSTOMER_KEY)).status).toBe(403); // khách xóa bình luận của người khác

    expect((await rpc("delete_post_comment", { p_comment_id: id1 }, CUSTOMER_KEY)).status).toBe(200); // tác giả
    expect((await rpc("delete_post_comment", { p_comment_id: stranger }, STAFF1_KEY)).status).toBe(200); // thợ chủ bài
    const id3 = await seedComment();
    expect((await rpc("delete_post_comment", { p_comment_id: id3 }, ADMIN_KEY)).status).toBe(200); // admin

    expect((await rpc("list_post_comments", { p_post_id: postId }, ANON_KEY)).json.comments).toEqual([]);
    expect((await rpc("post_stats", { p_post_ids: [postId] }, ANON_KEY)).json[0].commentCount).toBe(0);
    expect((await rpc("delete_post_comment", { p_comment_id: id1 }, CUSTOMER_KEY)).json.details).toBe("NOT_FOUND"); // xóa lại
    await rest(`post_comments?post_id=eq.${postId}`, { method: "DELETE" });
  });

  it("báo cáo: không tự báo cáo mình; báo hai lần không lỗi; nhiều người báo chỉ một thông báo cho admin; khách không nhận gì", async () => {
    const id = await seedComment();
    const own = await rpc("report_comment", { p_comment_id: id, p_reason: "tự báo" }, CUSTOMER_KEY);
    expect(own.json.details).toBe("OWN_COMMENT");

    const since = await lastId();
    expect((await rpc("report_comment", { p_comment_id: id, p_reason: "spam quảng cáo" }, STAFF2_KEY)).json).toEqual({ reported: true });
    expect((await rpc("report_comment", { p_comment_id: id, p_reason: "báo lại" }, STAFF2_KEY)).status).toBe(200);
    expect((await rpc("report_comment", { p_comment_id: id, p_reason: "người thứ hai" }, STAFF1_KEY)).status).toBe(200);
    expect((await rest(`comment_reports?comment_id=eq.${id}`)).json).toHaveLength(2);

    const adminNotes = (await notesFor(ADMIN_KEY, since)).filter((n) => n.kind === "comment_reported");
    expect(adminNotes).toHaveLength(1);
    expect(adminNotes[0].link).toBe(`/team?s=${staff1}`);
    expect(kinds(await notesFor(CUSTOMER_KEY, since))).toEqual([]);
    expect((await rpc("report_comment", { p_comment_id: "cmt_khong_co" }, STAFF2_KEY)).json.details).toBe("NOT_FOUND");
    await rest(`post_comments?post_id=eq.${postId}`, { method: "DELETE" });
  });
});
