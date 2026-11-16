// BONG BEAUTY — Edge Function nhận webhook SePay.
// Triển khai:  npx supabase functions deploy sepay-webhook --no-verify-jwt
// (--no-verify-jwt bắt buộc: SePay không gửi JWT của Supabase; hàm này TỰ xác thực, xem auth.ts.)
//
// Chọn MỘT kiểu chứng thực trong webhook của SePay và đặt secret tương ứng:
//   * API Key:     npx supabase secrets set SEPAY_WEBHOOK_KEY=<chuỗi bí mật bạn tự đặt>
//   * HMAC-SHA256: npx supabase secrets set SEPAY_WEBHOOK_SECRET=<Secret Key trong bước Bảo mật của webhook>
//                  (SePay khuyến nghị HMAC vì còn bảo đảm nội dung không bị sửa; xem docs/SUPABASE_SETUP.md)
// SUPABASE_URL và SUPABASE_SERVICE_ROLE_KEY được Supabase tự cấp cho Edge Function.
//
// Hợp đồng với SePay: trả HTTP 200/201 + {"success": true} trong 30 giây, nếu không SePay retry.
// Toàn bộ logic nghiệp vụ nằm trong SQL (process_sepay_payment) để test được và idempotent theo id giao dịch.

import { createClient } from "npm:@supabase/supabase-js@2";
import { verifyApiKey, verifyHmacSignature } from "./auth.ts";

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

  const apiKey = Deno.env.get("SEPAY_WEBHOOK_KEY");
  const hmacSecret = Deno.env.get("SEPAY_WEBHOOK_SECRET");
  if (!apiKey && !hmacSecret) {
    console.error("[sepay-webhook] Thiếu secret SEPAY_WEBHOOK_KEY (API Key) hoặc SEPAY_WEBHOOK_SECRET (HMAC)");
    return json({ success: false, message: "Server not configured" }, 500);
  }

  // Đọc thân THÔ một lần: HMAC ký trên chuỗi thô, rồi mới parse JSON
  const rawBody = await req.text();

  // API Key: Authorization: Apikey <khóa>. HMAC: X-SePay-Signature + X-SePay-Timestamp. Không có kiểu nào hợp lệ => 401.
  const authorization = req.headers.get("authorization");
  let authorized = false;
  if (authorization && /^Apikey\s/i.test(authorization)) {
    authorized = verifyApiKey(authorization, apiKey);
  } else if (req.headers.get("x-sepay-signature")) {
    authorized = await verifyHmacSignature({
      signature: req.headers.get("x-sepay-signature"),
      timestamp: req.headers.get("x-sepay-timestamp"),
      rawBody,
      secret: hmacSecret,
      nowSeconds: Math.floor(Date.now() / 1000),
    });
  }
  if (!authorized) {
    return json({ success: false, message: "Unauthorized" }, 401);
  }

  let payload: Record<string, unknown>;
  try {
    payload = JSON.parse(rawBody);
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
