/**
 * BONG BEAUTY SALON — MEDIA SERVICE (ảnh dịch vụ và ảnh chuyên viên, Pha 7A)
 * Phạm vi: Tầng Dịch vụ, chỉ chế độ Supabase.
 * Luồng: người dùng chọn file -> kiểm tra loại/dung lượng -> nén ở trình duyệt (tối đa 800px, WebP)
 *        -> tải lên bucket 'media' của Supabase Storage -> lưu ĐƯỜNG DẪN (không lưu URL đầy đủ) vào bảng.
 * Quyền ghi do Storage RLS kiểm tra (migration 20261101000001): admin ghi mọi file; thợ chỉ ghi staff/<staff_id>/.
 */

import { SUPABASE_URL } from "../core/config.js";
import { getSupabase } from "../lib/supabase.js";

export const MEDIA_BUCKET = "media";
export const MAX_SOURCE_BYTES = 10 * 1024 * 1024;
export const MAX_EDGE_PX = 800;
export const OUTPUT_QUALITY = 0.82;
const ALLOWED_TYPES = ["image/jpeg", "image/png", "image/webp"];
const STAFF_ID_PATTERN = /^stf_[a-z0-9_]+$/;

/** Kiểm tra file người dùng chọn. Trả về thông báo lỗi, hoặc "" nếu hợp lệ. */
export function validateImageFile(file) {
  if (!file) return "Chưa chọn ảnh.";
  if (!ALLOWED_TYPES.includes(file.type)) return "Chỉ nhận ảnh JPG, PNG hoặc WebP.";
  if (file.size > MAX_SOURCE_BYTES) return "Ảnh quá lớn (tối đa 10 MB).";
  return "";
}

/** Tính kích thước sau khi thu nhỏ: giữ tỉ lệ, không phóng to ảnh nhỏ. */
export function fitDimensions(width, height, maxEdge = MAX_EDGE_PX) {
  if (!width || !height) return { width: 0, height: 0 };
  const scale = Math.min(1, maxEdge / Math.max(width, height));
  return { width: Math.round(width * scale), height: Math.round(height * scale) };
}

/** Đường dẫn ảnh dịch vụ mới (có dấu thời gian để trình duyệt không dùng bản cache cũ). */
export function servicePath(now = Date.now()) {
  return `services/${now}.webp`;
}

/** Đường dẫn ảnh đại diện của một thợ. Ném lỗi nếu mã thợ không hợp lệ (tránh ghi sai thư mục). */
export function staffAvatarPath(staffId, now = Date.now()) {
  if (!STAFF_ID_PATTERN.test(String(staffId || ""))) throw new Error("Mã thợ không hợp lệ.");
  return `staff/${staffId}/avatar-${now}.webp`;
}

/** Đường dẫn ảnh bài đăng của một thợ (thư mục posts/ trong thư mục riêng của thợ). */
export function staffPostPath(staffId, now = Date.now()) {
  if (!STAFF_ID_PATTERN.test(String(staffId || ""))) throw new Error("Mã thợ không hợp lệ.");
  return `staff/${staffId}/posts/${now}.webp`;
}

/** Đường dẫn ảnh bài đăng của khách (thư mục customers/<mã người dùng>/posts/; khách chỉ ghi được vào thư mục của mình). */
export function customerPostPath(userId, now = Date.now()) {
  if (!/^[0-9a-f-]{36}$/i.test(String(userId || ""))) throw new Error("Mã tài khoản không hợp lệ.");
  return `customers/${userId}/posts/${now}.webp`;
}

/** Giá trị trong cột image/avatar có phải đường dẫn trong bucket không (không phải URL, không phải file tĩnh assets/). */
export function isStoragePath(value) {
  const v = String(value || "").trim();
  return v !== "" && !/^https?:\/\//i.test(v) && !v.startsWith("assets/") && !v.startsWith("data:");
}

/** URL công khai của một đường dẫn trong bucket. Chuỗi rỗng nếu chưa cấu hình Supabase. */
export function publicMediaUrl(path, baseUrl = SUPABASE_URL) {
  if (!baseUrl || !path) return "";
  const encoded = String(path).split("/").map(encodeURIComponent).join("/");
  return `${baseUrl.replace(/\/+$/, "")}/storage/v1/object/public/${MEDIA_BUCKET}/${encoded}`;
}

/**
 * Chuyển giá trị lưu trong bảng thành URL để hiển thị.
 * - URL http(s) và data: giữ nguyên.
 * - assets/...: file tĩnh trong public/ (ảnh tạm của dữ liệu mẫu), phục vụ từ gốc site: "/assets/...".
 * - Đường dẫn bucket: đổi thành URL công khai.
 */
export function resolveImageUrl(value, baseUrl = SUPABASE_URL) {
  const v = String(value || "").trim();
  if (!v) return "";
  if (/^https?:\/\//i.test(v) || v.startsWith("data:")) return v;
  if (v.startsWith("assets/")) return `/${v}`;
  return publicMediaUrl(v, baseUrl);
}

/** Nén ảnh ở trình duyệt thành WebP. Chỉ chạy trong trình duyệt (cần canvas). */
export async function compressToWebp(file, maxEdge = MAX_EDGE_PX, quality = OUTPUT_QUALITY) {
  const bitmap = await createImageBitmap(file);
  const { width, height } = fitDimensions(bitmap.width, bitmap.height, maxEdge);
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  canvas.getContext("2d").drawImage(bitmap, 0, 0, width, height);
  bitmap.close?.();
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("Không nén được ảnh."))), "image/webp", quality);
  });
}

/** Tải một blob lên bucket. Trả về { success, message }. */
export async function uploadMedia(path, blob) {
  try {
    const { error } = await getSupabase().storage.from(MEDIA_BUCKET).upload(path, blob, {
      contentType: "image/webp",
      upsert: true,
      cacheControl: "3600"
    });
    if (error) return { success: false, message: "Không tải được ảnh lên. Vui lòng thử lại." };
    return { success: true };
  } catch (err) {
    return { success: false, message: "Không tải được ảnh lên. Kiểm tra mạng rồi thử lại." };
  }
}
