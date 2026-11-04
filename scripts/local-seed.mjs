/**
 * BONG BEAUTY — tạo 3 tài khoản thử trên Supabase LOCAL (admin, nhân viên, khách) và cấu hình ngân hàng thử.
 * Chạy: pnpm db:seed (sau pnpm db:start). Chạy lại nhiều lần không lỗi. Không đụng Supabase thật.
 */
import { MANUAL_ACCOUNTS, LOCAL_PASSWORD, localStatus, ensureUser, login, rpc, setRole, ensureBankSettings } from "./local-env.mjs";

const ctx = localStatus();

for (const account of MANUAL_ACCOUNTS) {
  const created = await ensureUser(ctx, account.email, account.name);
  if (account.role !== "customer") await setRole(ctx, account.email, account.role, account.staffId);
  if (account.role === "customer") {
    // Gắn hồ sơ khách hàng (họ tên, SĐT) để đặt lịch, voucher, thông báo hoạt động đầy đủ
    const token = await login(ctx, account.email);
    const linked = await rpc(ctx, token, "update_my_profile", { p_full_name: account.name, p_phone: account.phone });
    if (linked.status !== 200) throw new Error(`Không gắn được hồ sơ khách cho ${account.email}: ${JSON.stringify(linked.json)}`);
  }
  console.log(`${created ? "đã tạo " : "đã có   "} ${account.role.padEnd(8)} ${account.email}`);
}

await ensureBankSettings(ctx);
console.log(`\nMật khẩu chung của tài khoản thử trên DB local: ${LOCAL_PASSWORD}`);
console.log(`API: ${ctx.url}`);
