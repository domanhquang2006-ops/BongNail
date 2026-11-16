/**
 * BONG BEAUTY — chạy test TÍCH HỢP trên Supabase LOCAL.
 * Chạy: pnpm test:it            (tất cả bộ, theo thứ tự admin → customer → staff → voucher → social → notifications → interactions → ratings → chat → e2ee-keys → support)
 *       pnpm test:it notifications voucher   (chỉ các bộ nêu tên)
 * Mỗi lần chạy: tạo (nếu chưa có) tài khoản test riêng, lấy token mới, dọn dữ liệu thử cũ rồi chạy từng bộ.
 * Không đụng Supabase thật. Tài khoản test tách khỏi tài khoản đăng nhập tay (admin@/staff@/customer@).
 */
import { spawn } from "node:child_process";
import { MANUAL_ACCOUNTS, localStatus, ensureUser, login, service, setRole, ensureBankSettings, pinTestPolicy } from "./local-env.mjs";

const ALL = ["admin", "customer", "staff", "voucher", "social", "notifications", "interactions", "ratings", "chat", "e2ee-keys", "support", "posts", "revenue"];
const wanted = process.argv.slice(2);
const suites = wanted.length ? wanted : ALL;
for (const name of suites) if (!ALL.includes(name)) throw new Error(`Không có bộ test "${name}". Có: ${ALL.join(", ")}`);

const ctx = localStatus();
const EMAIL = {
  admin: "it-admin@bongbeauty.local",
  customer: "it-customer@bongbeauty.local",
  staff: "it-staff@bongbeauty.local",
  staff2: "it-staff2@bongbeauty.local"
};
const TEST_PHONES = ["0911222333", "0911000222", "0911000333", "0911000444", "0911000555", "0944555666"];

for (const [key, email] of Object.entries(EMAIL)) await ensureUser(ctx, email, `IT ${key}`);
await setRole(ctx, EMAIL.admin, "admin");
for (const email of [EMAIL.customer, EMAIL.staff, EMAIL.staff2]) await setRole(ctx, email, "customer");
await ensureBankSettings(ctx);
await pinTestPolicy(ctx); // 30% và 15 phút trong lúc chạy test; trả về mặc định của salon (50% và 5 phút) ở cuối

// Tài khoản nhân viên đăng nhập tay giữ hồ sơ thợ của nó; bộ test staff cần tự gắn hồ sơ thợ cho tài khoản test nên tạm gỡ rồi gắn lại ở cuối
const manualStaff = MANUAL_ACCOUNTS.find((a) => a.role === "staff");
const manualStaffExists = (await service(ctx, `user_profiles?select=user_id&email=eq.${encodeURIComponent(manualStaff.email)}`)).json?.length > 0;
if (manualStaffExists) await setRole(ctx, manualStaff.email, "customer");

/** Dọn dữ liệu thử của lần chạy trước để không chiếm khung giờ hay làm đầy ví voucher */
async function cleanup() {
  const phones = `(${TEST_PHONES.join(",")})`;
  await service(ctx, `appointments?phone=in.${phones}&status=in.(pending,confirmed,checked_in)`, {
    method: "PATCH",
    body: { status: "cancelled", cancellation_reason: "dọn test" },
    prefer: "return=minimal"
  });
  // Xóa hẳn lịch ĐÃ HỦY của số điện thoại thử (kèm thanh toán). Nếu để dồn lại qua nhiều lần chạy, khách thử vượt quá 100 lịch và
  // các test đọc "100 lịch mới nhất" (fetchMyAppointments) sẽ không còn thấy lịch đang chờ cọc vừa tạo.
  const cancelled = (await service(ctx, `appointments?select=id&phone=in.${phones}&status=eq.cancelled`)).json || [];
  for (let i = 0; i < cancelled.length; i += 40) {
    const ids = `(${cancelled.slice(i, i + 40).map((r) => r.id).join(",")})`;
    await service(ctx, `payments?appointment_id=in.${ids}`, { method: "DELETE", prefer: "return=minimal" });
    await service(ctx, `appointments?id=in.${ids}`, { method: "DELETE", prefer: "return=minimal" });
  }
  const profile = await service(ctx, `user_profiles?select=customer_id&email=eq.${encodeURIComponent(EMAIL.customer)}`);
  const customerId = profile.json?.[0]?.customer_id;
  if (customerId) await service(ctx, `customer_vouchers?customer_id=eq.${customerId}`, { method: "DELETE", prefer: "return=minimal" });
}

/** Chạy một bộ test; trong lúc chạy liên tục xóa bộ đếm chống spam theo IP (qua cổng Kong mọi request cùng một IP, giới hạn 20 lần đặt lịch mỗi 10 phút sẽ chặn test) */
function runSuite(name, env) {
  return new Promise((resolve) => {
    const clearLimits = () => Promise.all([
      service(ctx, "booking_attempts?id=gt.0", { method: "DELETE", prefer: "return=minimal" }),
      service(ctx, "lookup_attempts?id=gt.0", { method: "DELETE", prefer: "return=minimal" })
    ]).catch(() => {});
    const timer = setInterval(clearLimits, 700);
    const child = spawn(`pnpm exec vitest run --config vitest.integration.config.js tests/integration/${name === "posts" ? "customer-posts" : name}.it.js`, { env, shell: true });
    let out = "";
    child.stdout.on("data", (d) => (out += d));
    child.stderr.on("data", (d) => (out += d));
    child.on("close", (status) => {
      clearInterval(timer);
      resolve({ status, out });
    });
  });
}

const results = [];
for (const name of suites) {
  await cleanup();
  const tokens = {
    admin: await login(ctx, EMAIL.admin),
    customer: await login(ctx, EMAIL.customer),
    staff: await login(ctx, EMAIL.staff),
    staff2: await login(ctx, EMAIL.staff2)
  };
  const env = {
    ...process.env,
    IT_URL: ctx.url,
    IT_ANON_KEY: ctx.anonKey,
    IT_SERVICE_KEY: ctx.serviceKey,
    IT_ADMIN_KEY: tokens.admin,
    IT_STAFF_KEY: tokens.staff,
    IT_STAFF2_KEY: tokens.staff2,
    IT_KEY: name === "admin" ? tokens.admin : name === "staff" ? tokens.staff : tokens.customer,
    IT_ADMIN_EMAIL: EMAIL.admin,
    IT_STAFF_EMAIL: EMAIL.staff,
    IT_STAFF2_EMAIL: EMAIL.staff2,
    IT_CUSTOMER_EMAIL: EMAIL.customer
  };
  console.log(`\n=== ${name} ===`);
  const run = await runSuite(name, env);
  const out = run.out;
  const summary = /Tests\s+([^\n]+)/.exec(out.replace(/\u001b\[[0-9;]*m/g, ""));
  results.push({ name, ok: run.status === 0, summary: summary ? summary[1].trim() : "(không đọc được kết quả)" });
  if (run.status !== 0) console.log(out.replace(/\u001b\[[0-9;]*m/g, "").split("\n").filter((l) => !/localstorage|trace-warnings/.test(l)).slice(-40).join("\n"));
  else console.log(results.at(-1).summary);
}

if (manualStaffExists) await setRole(ctx, manualStaff.email, "staff", manualStaff.staffId);
await pinTestPolicy(ctx, { depositPercent: 50, holdMinutes: 5 });

console.log("\n=== Tổng kết ===");
for (const r of results) console.log(`${r.ok ? "PASS" : "FAIL"}  ${r.name.padEnd(14)} ${r.summary}`);
process.exit(results.every((r) => r.ok) ? 0 : 1);
