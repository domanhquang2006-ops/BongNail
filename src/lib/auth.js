/**
 * BONG BEAUTY SALON — ADMIN AUTH (Supabase Auth)
 * Phạm vi: chỉ chế độ Supabase.
 * Mục đích: đăng nhập email + mật khẩu cho quản trị viên; kiểm tra tài khoản có trong bảng admin_users.
 * Bảo mật thật nằm ở RLS phía DB (is_admin()); lớp này chỉ để giao diện biết khi nào cần hiện màn đăng nhập.
 * Tài khoản admin do chủ salon tạo trong Supabase Dashboard (đã tắt đăng ký công khai).
 */

import { getSupabase } from "./supabase.js";
import { toRemoteError } from "../repositories/remote.repository.js";

const AUTH_ERROR_MESSAGES = [
  [/invalid login credentials/i, "Email hoặc mật khẩu không đúng."],
  [/email not confirmed/i, "Tài khoản chưa được xác nhận. Vui lòng liên hệ chủ salon."],
  [/too many requests|rate limit/i, "Bạn thử quá nhiều lần. Vui lòng đợi vài phút rồi thử lại."]
];

function friendlyAuthMessage(error) {
  const text = String(error?.message || "");
  const hit = AUTH_ERROR_MESSAGES.find(([pattern]) => pattern.test(text));
  if (hit) return hit[1];
  const remote = toRemoteError(error);
  return remote.isNetwork ? remote.message : "Không thể đăng nhập lúc này. Vui lòng thử lại.";
}

/** @returns {Promise<object|null>} session hiện tại hoặc null */
export async function getSession() {
  try {
    const { data } = await getSupabase().auth.getSession();
    return data?.session || null;
  } catch (err) {
    return null;
  }
}

/**
 * @param {string} email
 * @param {string} password
 * @returns {Promise<{ success: boolean, message?: string }>}
 */
export async function signIn(email, password) {
  try {
    const { error } = await getSupabase().auth.signInWithPassword({ email: String(email || "").trim(), password });
    if (error) return { success: false, message: friendlyAuthMessage(error) };
    return { success: true };
  } catch (err) {
    return { success: false, message: friendlyAuthMessage(err) };
  }
}

export async function signOut() {
  try {
    await getSupabase().auth.signOut();
  } catch (err) {
    console.warn("[auth] Đăng xuất gặp lỗi:", err);
  }
}

/** Tài khoản đang đăng nhập có phải quản trị viên (có dòng trong admin_users) không */
export async function isAdminSession(session) {
  if (!session?.user?.id) return false;
  try {
    const { data, error } = await getSupabase()
      .from("admin_users")
      .select("user_id")
      .eq("user_id", session.user.id)
      .maybeSingle();
    return !error && Boolean(data);
  } catch (err) {
    return false;
  }
}
