/**
 * Tích hợp — HỒ SƠ CÔNG KHAI: bài đăng của thợ (staff_posts) và theo dõi (staff_follows).
 * Biến môi trường: IT_URL, IT_ADMIN_KEY (token admin), IT_STAFF_KEY (token tài khoản khách sẽ được cấp quyền thợ), IT_STAFF_EMAIL (email tài khoản đó),
 * IT_KEY (token khách), IT_ANON_KEY, IT_SERVICE_KEY. Test tự cấp và thu hồi quyền thợ nên chạy độc lập hoặc sau staff.it.js.
 * Test tự bật hoạt động cho hồ sơ thợ thử và dọn bài/lượt theo dõi của chính mình ở cuối.
 */
import { describe, it, expect, beforeAll, afterAll } from "vitest";

const URL_ = process.env.IT_URL;
const ADMIN_KEY = process.env.IT_ADMIN_KEY;
const STAFF_KEY = process.env.IT_STAFF_KEY;
const CUSTOMER_KEY = process.env.IT_KEY;
const ANON_KEY = process.env.IT_ANON_KEY;
const SERVICE_KEY = process.env.IT_SERVICE_KEY;

async function rest(path, { method = "GET", apiKey, body } = {}) {
  const res = await fetch(`${URL_}/rest/v1/${path}`, {
    method,
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}`, apikey: ANON_KEY, Prefer: "return=representation" },
    body: body ? JSON.stringify(body) : undefined
  });
  return { status: res.status, json: await res.json().catch(() => null) };
}
const rpc = (name, args, apiKey) => rest(`rpc/${name}`, { method: "POST", apiKey, body: args });

let staffId;
const createdPostIds = [];
const ts = Date.now();

beforeAll(async () => {
  // staff.it.js thu hồi quyền thợ ở cuối, nên tự cấp lại quyền (admin_set_role tạo/tái dùng hồ sơ thợ ẩn)
  const grant = await rpc("admin_set_role", { p_email: process.env.IT_STAFF_EMAIL, p_role: "staff", p_staff_id: null }, ADMIN_KEY);
  expect(grant.status, JSON.stringify(grant.json)).toBe(200);
  const profile = await rest(`user_profiles?select=staff_id,role`, { apiKey: STAFF_KEY });
  expect(profile.status).toBe(200);
  staffId = profile.json[0]?.staff_id;
  expect(staffId, "tài khoản thợ cần có hồ sơ thợ").toBeTruthy();
  const on = await rest(`staff?id=eq.${staffId}`, { method: "PATCH", apiKey: SERVICE_KEY, body: { status: "active" } });
  expect(on.status).toBe(200);
});

afterAll(async () => {
  for (const id of createdPostIds) await rest(`staff_posts?id=eq.${id}`, { method: "DELETE", apiKey: SERVICE_KEY });
  await rest(`staff_follows?staff_id=eq.${staffId}`, { method: "DELETE", apiKey: SERVICE_KEY });
  await rpc("admin_set_role", { p_email: process.env.IT_STAFF_EMAIL, p_role: "customer", p_staff_id: null }, ADMIN_KEY); // trả về như cũ
});

describe("BÀI ĐĂNG — thợ đăng và xóa", () => {
  it("thợ đăng bài vào thư mục của mình; khách (anon) đọc được", async () => {
    const res = await rpc("staff_create_post", { p_image_path: `staff/${staffId}/posts/${ts}-a.webp`, p_caption: "Nail gel tông hồng" }, STAFF_KEY);
    expect(res.status, JSON.stringify(res.json)).toBe(200);
    expect(res.json.caption).toBe("Nail gel tông hồng");
    createdPostIds.push(res.json.id);

    const pub = await rest(`staff_posts?staff_id=eq.${staffId}&select=id,image_path,caption&order=created_at.desc`, { apiKey: ANON_KEY });
    expect(pub.status).toBe(200);
    expect(pub.json.map((p) => p.id)).toContain(res.json.id);
  });

  it("từ chối ảnh ngoài thư mục của thợ, chú thích quá dài, và người không phải thợ", async () => {
    const bad = await rpc("staff_create_post", { p_image_path: `staff/stf_khac/posts/${ts}.webp`, p_caption: "" }, STAFF_KEY);
    expect(bad.status).toBe(400);
    expect(bad.json.details || bad.json.message).toMatch(/INVALID_IMAGE|không hợp lệ/);

    const long = await rpc("staff_create_post", { p_image_path: `staff/${staffId}/posts/${ts}-b.webp`, p_caption: "x".repeat(301) }, STAFF_KEY);
    expect(long.status).toBe(400);

    const notStaff = await rpc("staff_create_post", { p_image_path: `staff/${staffId}/posts/${ts}-c.webp`, p_caption: "" }, CUSTOMER_KEY);
    expect(notStaff.status).toBeGreaterThanOrEqual(400);

    const anon = await rpc("staff_create_post", { p_image_path: `staff/${staffId}/posts/${ts}-d.webp`, p_caption: "" }, ANON_KEY);
    expect(anon.status).toBeGreaterThanOrEqual(400);
  });

  it("bài của thợ đã tắt hoạt động không hiện công khai", async () => {
    const posted = await rpc("staff_create_post", { p_image_path: `staff/${staffId}/posts/${ts}-e.webp`, p_caption: "ẩn khi tắt" }, STAFF_KEY);
    createdPostIds.push(posted.json.id);
    await rest(`staff?id=eq.${staffId}`, { method: "PATCH", apiKey: SERVICE_KEY, body: { status: "inactive" } });
    const hidden = await rest(`staff_posts?staff_id=eq.${staffId}&select=id`, { apiKey: ANON_KEY });
    expect(hidden.json).toEqual([]);
    const own = await rest(`staff_posts?staff_id=eq.${staffId}&select=id`, { apiKey: STAFF_KEY });
    expect(own.json.map((p) => p.id)).toContain(posted.json.id); // thợ vẫn thấy bài của mình để quản lý
    await rest(`staff?id=eq.${staffId}`, { method: "PATCH", apiKey: SERVICE_KEY, body: { status: "active" } });
    const back = await rest(`staff_posts?staff_id=eq.${staffId}&select=id`, { apiKey: ANON_KEY });
    expect(back.json.length).toBeGreaterThan(0);
  });

  it("thợ xóa bài của mình (xóa mềm); khách không xóa được; admin xóa được bài bất kỳ", async () => {
    const mine = await rpc("staff_create_post", { p_image_path: `staff/${staffId}/posts/${ts}-f.webp`, p_caption: "sẽ xóa" }, STAFF_KEY);
    createdPostIds.push(mine.json.id);

    const byCustomer = await rpc("staff_delete_post", { p_id: mine.json.id }, CUSTOMER_KEY);
    expect(byCustomer.status).toBeGreaterThanOrEqual(400);

    const del = await rpc("staff_delete_post", { p_id: mine.json.id }, STAFF_KEY);
    expect(del.status, JSON.stringify(del.json)).toBe(200);
    const again = await rpc("staff_delete_post", { p_id: mine.json.id }, STAFF_KEY);
    expect(again.status).toBe(400);

    const other = await rpc("staff_create_post", { p_image_path: `staff/${staffId}/posts/${ts}-g.webp`, p_caption: "admin ẩn" }, STAFF_KEY);
    createdPostIds.push(other.json.id);
    const byAdmin = await rpc("staff_delete_post", { p_id: other.json.id }, ADMIN_KEY);
    expect(byAdmin.status, JSON.stringify(byAdmin.json)).toBe(200);
    const visible = await rest(`staff_posts?id=eq.${other.json.id}&select=id`, { apiKey: ANON_KEY });
    expect(visible.json).toEqual([]);
  });

  it("giới hạn 60 bài còn hiển thị", async () => {
    const live = await rest(`staff_posts?staff_id=eq.${staffId}&is_deleted=eq.false&select=id`, { apiKey: SERVICE_KEY });
    const have = live.json.length;
    const rows = Array.from({ length: 60 - have }, (_, i) => ({ staff_id: staffId, image_path: `staff/${staffId}/posts/fill-${ts}-${i}.webp`, caption: "" }));
    if (rows.length) {
      const ins = await rest("staff_posts", { method: "POST", apiKey: SERVICE_KEY, body: rows });
      expect(ins.status).toBe(201);
      ins.json.forEach((r) => createdPostIds.push(r.id));
    }
    const over = await rpc("staff_create_post", { p_image_path: `staff/${staffId}/posts/${ts}-over.webp`, p_caption: "" }, STAFF_KEY);
    expect(over.status).toBe(400);
    expect(JSON.stringify(over.json)).toMatch(/TOO_MANY_POSTS|60 bài/);
  });
});

describe("THEO DÕI — khách theo dõi thợ", () => {
  it("khách theo dõi, chỉ thấy danh sách của mình; số liệu công khai tăng giảm", async () => {
    const noAuth = await rpc("follow_staff", { p_staff_id: staffId }, ANON_KEY);
    expect(noAuth.status).toBeGreaterThanOrEqual(400);

    const ok = await rpc("follow_staff", { p_staff_id: staffId }, CUSTOMER_KEY);
    expect(ok.status, JSON.stringify(ok.json)).toBe(200);
    const dup = await rpc("follow_staff", { p_staff_id: staffId }, CUSTOMER_KEY);
    expect(dup.status).toBe(200); // idempotent

    const mine = await rest("staff_follows?select=staff_id", { apiKey: CUSTOMER_KEY });
    expect(mine.json.map((r) => r.staff_id)).toContain(staffId);
    const theirs = await rest("staff_follows?select=staff_id", { apiKey: STAFF_KEY });
    expect(theirs.json.map((r) => r.staff_id)).not.toContain(staffId);
    const anonList = await rest("staff_follows?select=staff_id", { apiKey: ANON_KEY });
    // Supabase cấp quyền mặc định cho anon trên bảng mới; RLS không có chính sách cho anon nên chỉ thấy danh sách rỗng
    expect(anonList.status === 200 ? anonList.json : []).toEqual([]);

    const stats = await rpc("staff_public_stats", { p_staff_ids: [staffId] }, ANON_KEY);
    expect(stats.status).toBe(200);
    expect(stats.json[0].follower_count).toBe(1);
    expect(stats.json[0].post_count).toBeGreaterThan(0);

    const un = await rpc("unfollow_staff", { p_staff_id: staffId }, CUSTOMER_KEY);
    expect(un.status).toBe(200);
    const after = await rpc("staff_public_stats", { p_staff_ids: [staffId] }, ANON_KEY);
    expect(after.json[0].follower_count).toBe(0);
  });

  it("không theo dõi được thợ không tồn tại", async () => {
    const res = await rpc("follow_staff", { p_staff_id: "stf_khong_co" }, CUSTOMER_KEY);
    expect(res.status).toBe(400);
  });
});
