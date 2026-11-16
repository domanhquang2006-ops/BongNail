// BONG BEAUTY — Xác thực yêu cầu webhook SePay (hàm thuần, dùng chung cho Edge Function và test).
//
// SePay hỗ trợ nhiều kiểu chứng thực; hàm này nhận hai kiểu (theo https://developer.sepay.vn/en/sepay-webhooks/xac-thuc):
//   1) API Key:     header  Authorization: Apikey <khóa>             (đối chiếu với secret SEPAY_WEBHOOK_KEY)
//   2) HMAC-SHA256: header  X-SePay-Signature: sha256=<hex>
//                   header  X-SePay-Timestamp: <giây Unix>
//                   chuỗi được ký = `${timestamp}.${thân yêu cầu thô}`, khóa = secret SEPAY_WEBHOOK_SECRET.
//      HMAC bảo đảm cả người gửi lẫn nội dung không bị sửa; timestamp lệch quá 5 phút thì từ chối (chống phát lại).
// Chỉ dùng một kiểu cho mỗi webhook; để trống secret của kiểu không dùng.

const encoder = new TextEncoder();

/** Dung sai lệch giờ cho HMAC (giây): theo khuyến nghị của SePay là 5 phút. */
export const HMAC_TOLERANCE_SECONDS = 300;

/** So sánh chuỗi thời gian-hằng-số (tránh rò rỉ qua thời gian phản hồi). */
export function safeEqual(a: string, b: string): boolean {
  const x = encoder.encode(a);
  const y = encoder.encode(b);
  let diff = x.length ^ y.length;
  const n = Math.max(x.length, y.length);
  for (let i = 0; i < n; i++) diff |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return diff === 0;
}

/** Header `Authorization: Apikey <khóa>` có đúng khóa mong đợi không. Chưa cấu hình khóa thì luôn sai. */
export function verifyApiKey(authorization: string | null, expectedKey: string | undefined): boolean {
  if (!expectedKey) return false;
  const match = (authorization ?? "").match(/^Apikey\s+(.+)$/i);
  return Boolean(match) && safeEqual(match![1].trim(), expectedKey);
}

function toHex(buffer: ArrayBuffer): string {
  return [...new Uint8Array(buffer)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** HMAC-SHA256 của `${timestamp}.${rawBody}` với secret, dạng "sha256=<hex thường>". */
export async function signPayload(secret: string, timestamp: string, rawBody: string): Promise<string> {
  const key = await crypto.subtle.importKey("raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mac = await crypto.subtle.sign("HMAC", key, encoder.encode(`${timestamp}.${rawBody}`));
  return `sha256=${toHex(mac)}`;
}

/**
 * Kiểm tra chữ ký HMAC của SePay. Sai nếu thiếu secret/header, timestamp không phải số hoặc lệch quá dung sai, hoặc chữ ký không khớp.
 * Phải dùng thân yêu cầu THÔ (chưa parse JSON), vì chỉ cần khác một khoảng trắng là chữ ký đổi.
 */
export async function verifyHmacSignature(opts: {
  signature: string | null;
  timestamp: string | null;
  rawBody: string;
  secret: string | undefined;
  nowSeconds: number;
  toleranceSeconds?: number;
}): Promise<boolean> {
  const { signature, timestamp, rawBody, secret, nowSeconds } = opts;
  const tolerance = opts.toleranceSeconds ?? HMAC_TOLERANCE_SECONDS;
  if (!secret || !signature || !timestamp) return false;
  const ts = timestamp.trim();
  if (!/^\d{1,12}$/.test(ts)) return false;
  if (Math.abs(nowSeconds - Number(ts)) > tolerance) return false;
  const expected = await signPayload(secret, ts, rawBody);
  return safeEqual(expected, signature.trim().toLowerCase());
}
