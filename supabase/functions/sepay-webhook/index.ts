// BONG BEAUTY — Edge Function nhận webhook SePay.
// Triển khai:  npx supabase functions deploy sepay-webhook --no-verify-jwt
// (--no-verify-jwt bắt buộc: SePay không gửi JWT của Supabase; hàm này TỰ xác thực bằng API key bên dưới.)
//
// Secrets cần đặt:  npx supabase secrets set SEPAY_WEBHOOK_KEY=<chuỗi bí mật bạn tự đặt>
// SUPABASE_URL và SUPABASE_SERVICE_ROLE_KEY được Supabase tự cấp cho Edge Function.
//
// Hợp đồng với SePay: trả HTTP 200/201 + {"success": true} trong 30 giây, nếu không SePay retry.
// Toàn bộ logic nghiệp vụ nằm trong SQL (process_sepay_payment) để test được và idempotent theo id giao dịch.

import { createClient } from "npm:@supabase/supabase-js@2";

const encoder = new TextEncoder();

/** So sánh chuỗi thời gian-hằng-số (tránh rò rỉ qua thời gian phản hồi). */
function safeEqual(a: string, b: string): boolean {
  const x = encoder.encode(a);
  const y = encoder.encode(b);
  let diff = x.length ^ y.length;
  const n = Math.max(x.length, y.length);
  for (let i = 0; i < n; i++) diff |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return diff === 0;
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

Deno.serve(async (req: Request): Promise<Response> => {
  if (req.method !== "POST") {
    return json({ success: false, message: "Method not allowed" }, 405);
  }

  const expectedKey = Deno.env.get("SEPAY_WEBHOOK_KEY");
  if (!expectedKey) {
    console.error("[sepay-webhook] Thiếu secret SEPAY_WEBHOOK_KEY");
    return json({ success: false, message: "Server not configured" }, 500);
  }

  // SePay (chế độ API Key) gửi:  Authorization: Apikey <key>
  const match = (req.headers.get("authorization") ?? "").match(/^Apikey\s+(.+)$/i);
  if (!match || !safeEqual(match[1].trim(), expectedKey)) {
    return json({ success: false, message: "Unauthorized" }, 401);
  }

  let payload: Record<string, unknown>;
  try {
    payload = await req.json();
  } catch {
    return json({ success: false, message: "Invalid JSON" }, 400);
  }

  const url = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !serviceKey) {
    console.error("[sepay-webhook] Thiếu SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY");
    return json({ success: false, message: "Server not configured" }, 500);
  }

  const supabase = createClient(url, serviceKey, { auth: { persistSession: false } });
  const { data, error } = await supabase.rpc("process_sepay_payment", { p: payload });

  if (error) {
    // 500 => SePay sẽ retry (an toàn vì xử lý idempotent theo id giao dịch)
    console.error("[sepay-webhook] RPC lỗi:", error.message);
    return json({ success: false, message: "Processing error" }, 500);
  }

  const result = (data as { result?: string } | null)?.result ?? "unknown";
  console.log(`[sepay-webhook] id=${payload.id} result=${result}`);
  // Trả success:true cho cả duplicate/unmatched/ignored để SePay ngừng retry; admin xem payment_events.
  return json({ success: true, result });
});
