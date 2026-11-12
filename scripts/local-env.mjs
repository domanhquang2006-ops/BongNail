/**
 * BONG BEAUTY — tiện ích dùng chung cho các script chạy với Supabase LOCAL (supabase start).
 * Chỉ dùng cho môi trường phát triển trên máy: mật khẩu bên dưới là giá trị thử cục bộ, KHÔNG dùng cho Supabase thật.
 */
import { spawnSync } from "node:child_process";

/** Mật khẩu chung của các tài khoản thử trên DB local */
export const LOCAL_PASSWORD = "Local-Dev-1234";

/** Tài khoản thử để mày đăng nhập bằng tay (xem docs/LOCAL_DEV.md) */
export const MANUAL_ACCOUNTS = [
  { email: "admin@bongbeauty.local", role: "admin", name: "Admin thử" },
  { email: "staff@bongbeauty.local", role: "staff", name: "Thợ thử", staffId: "stf_001" },
  { email: "customer@bongbeauty.local", role: "customer", name: "Khách thử", phone: "0911000111" }
];

/** Đọc địa chỉ và khóa của bộ Supabase local đang chạy. Ném lỗi dễ hiểu nếu chưa chạy. */
export function localStatus() {
  // Một chuỗi lệnh duy nhất (shell: true) để chạy được cả trên Windows mà không cảnh báo truyền tham số
  const run = spawnSync("pnpm exec supabase status -o env", { encoding: "utf8", shell: true });
  const text = `${run.stdout || ""}`;
  const env = {};
  for (const line of text.split(/\r?\n/)) {
    const m = /^([A-Z0-9_]+)="?(.*?)"?$/.exec(line.trim());
    if (m) env[m[1]] = m[2];
  }
  if (!env.API_URL || !env.ANON_KEY || !env.SERVICE_ROLE_KEY) {
    throw new Error("Supabase local chưa chạy. Hãy chạy: pnpm db:start");
  }
  return { url: env.API_URL, anonKey: env.ANON_KEY, serviceKey: env.SERVICE_ROLE_KEY };
}

async function json(res) {
  return res.json().catch(() => null);
}

/** Tạo tài khoản đã xác nhận email; đã tồn tại thì bỏ qua. Trả về true nếu mới tạo. */
export async function ensureUser({ url, serviceKey }, email, fullName) {
  const res = await fetch(`${url}/auth/v1/admin/users`, {
    method: "POST",
    headers: { "Content-Type": "application/json", apikey: serviceKey, Authorization: `Bearer ${serviceKey}` },
    body: JSON.stringify({ email, password: LOCAL_PASSWORD, email_confirm: true, user_metadata: { full_name: fullName } })
  });
  if (res.ok) return true;
  const body = await json(res);
  if (res.status === 422 || /already|registered|exists/i.test(JSON.stringify(body))) return false;
  throw new Error(`Không tạo được ${email}: ${res.status} ${JSON.stringify(body)}`);
}

/** Đăng nhập bằng mật khẩu, trả về access token */
export async function login({ url, anonKey }, email) {
  const res = await fetch(`${url}/auth/v1/token?grant_type=password`, {
    method: "POST",
    headers: { "Content-Type": "application/json", apikey: anonKey },
    body: JSON.stringify({ email, password: LOCAL_PASSWORD })
  });
  const body = await json(res);
  if (!body?.access_token) throw new Error(`Không đăng nhập được ${email}: ${res.status} ${JSON.stringify(body)}`);
  return body.access_token;
}

/** Gọi PostgREST bằng khóa service_role (bỏ qua RLS). Dùng cho việc dựng dữ liệu thử. */
export async function service({ url, anonKey, serviceKey }, path, { method = "GET", body, prefer = "return=representation" } = {}) {
  const res = await fetch(`${url}/rest/v1/${path}`, {
    method,
    headers: { "Content-Type": "application/json", apikey: anonKey, Authorization: `Bearer ${serviceKey}`, Prefer: prefer },
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  return { status: res.status, json: await json(res) };
}

/** Gọi hàm RPC bằng token của một người dùng */
export async function rpc({ url, anonKey }, token, name, args = {}) {
  const res = await fetch(`${url}/rest/v1/rpc/${name}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", apikey: anonKey, Authorization: `Bearer ${token}` },
    body: JSON.stringify(args)
  });
  return { status: res.status, json: await json(res) };
}

/** Đặt vai trò trực tiếp (dùng khi chưa có admin nào để gọi admin_set_role). */
export async function setRole(ctx, email, role, staffId = null) {
  const res = await service(ctx, `user_profiles?email=eq.${encodeURIComponent(email)}`, {
    method: "PATCH",
    body: { role, staff_id: role === "staff" ? staffId : null }
  });
  if (res.status >= 300 || !res.json?.length) throw new Error(`Không đặt được vai trò cho ${email}: ${res.status} ${JSON.stringify(res.json)}`);
}

/** Ghim chính sách cọc/giữ chỗ cho test tích hợp (các bộ test kiểm công thức với 30% và 15 phút, độc lập mức mặc định của salon) */
export async function pinTestPolicy(ctx, { depositPercent = 30, holdMinutes = 15 } = {}) {
  const res = await service(ctx, "salon_settings?id=eq.salon_default", {
    method: "PATCH",
    body: { deposit_percent: depositPercent, hold_minutes: holdMinutes },
    prefer: "return=minimal"
  });
  if (res.status >= 300) throw new Error(`Không ghim được chính sách cọc thử: ${res.status}`);
}

/** Cấu hình ngân hàng thử để bật cọc (đặt lịch có cọc, SePay khớp mã) */
export async function ensureBankSettings(ctx) {
  const res = await service(ctx, "salon_settings?id=eq.salon_default", {
    method: "PATCH",
    body: { bank_name: "MB", bank_account: "0123456789", bank_account_name: "BONG BEAUTY TEST" },
    prefer: "return=minimal"
  });
  if (res.status >= 300) throw new Error(`Không cấu hình được ngân hàng thử: ${res.status}`);
}
