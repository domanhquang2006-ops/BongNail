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

/* ------------------------------------------------------------------ */
/* Quản lý tài khoản: đổi mật khẩu / đổi email                         */
/* ------------------------------------------------------------------ */

export const MIN_PASSWORD_LENGTH = 8;

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Thứ tự quan trọng: các mẫu cụ thể đặt trước mẫu chung (phiên/đăng nhập)
const ACCOUNT_ERROR_MESSAGES = [
  [/reauthenticat|nonce/i, "Vì lý do bảo mật, hãy đăng xuất rồi đăng nhập lại trước khi đổi mật khẩu."],
  [/different from the old password|same password/i, "Mật khẩu mới phải khác mật khẩu hiện tại."],
  [/at least \d+ characters|weak password|password should/i, `Mật khẩu chưa đủ mạnh (tối thiểu ${MIN_PASSWORD_LENGTH} ký tự).`],
  [/already (been )?registered|already exists|email_exists/i, "Email này đã được dùng bởi tài khoản khác."],
  [/invalid.*email|unable to validate email/i, "Email không hợp lệ."],
  [/too many requests|rate limit|security purposes/i, "Bạn thao tác quá nhanh. Vui lòng đợi vài phút rồi thử lại."],
  [/session|jwt|not authenticated/i, "Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại."]
];

function friendlyAccountMessage(error, fallback) {
  const text = String(error?.message || "");
  const hit = ACCOUNT_ERROR_MESSAGES.find(([pattern]) => pattern.test(text));
  if (hit) return hit[1];
  const remote = toRemoteError(error);
  return remote.isNetwork ? remote.message : fallback;
}

/** Email của tài khoản đang đăng nhập ("" nếu chưa đăng nhập) */
export async function getCurrentEmail() {
  const session = await getSession();
  return session?.user?.email || "";
}

/**
 * Đổi mật khẩu của tài khoản đang đăng nhập. Không cần gửi email.
 * @param {string} newPassword
 * @returns {Promise<{ success: boolean, message: string }>}
 */
export async function changePassword(newPassword) {
  if (typeof newPassword !== "string" || newPassword.length < MIN_PASSWORD_LENGTH) {
    return { success: false, message: `Mật khẩu mới phải có ít nhất ${MIN_PASSWORD_LENGTH} ký tự.` };
  }
  try {
    const { error } = await getSupabase().auth.updateUser({ password: newPassword });
    if (error) {
      return { success: false, message: friendlyAccountMessage(error, "Không thể đổi mật khẩu lúc này. Vui lòng thử lại.") };
    }
    return { success: true, message: "Đã đổi mật khẩu thành công." };
  } catch (err) {
    return { success: false, message: friendlyAccountMessage(err, "Không thể đổi mật khẩu lúc này. Vui lòng thử lại.") };
  }
}

/**
 * Yêu cầu đổi email đăng nhập. Supabase gửi thư xác nhận; email chỉ đổi sau khi bấm liên kết trong thư
 * (mặc định cần xác nhận ở cả email cũ và email mới). Quyền admin gắn theo user_id nên không bị mất.
 * @param {string} newEmail
 * @returns {Promise<{ success: boolean, message: string }>}
 */
export async function changeEmail(newEmail) {
  const email = String(newEmail || "").trim().toLowerCase();
  if (!EMAIL_PATTERN.test(email)) {
    return { success: false, message: "Email mới không hợp lệ." };
  }
  if (email === (await getCurrentEmail()).toLowerCase()) {
    return { success: false, message: "Email mới trùng với email hiện tại." };
  }
  try {
    const { error } = await getSupabase().auth.updateUser({ email });
    if (error) {
      return { success: false, message: friendlyAccountMessage(error, "Không thể đổi email lúc này. Vui lòng thử lại.") };
    }
    return {
      success: true,
      message: "Đã gửi thư xác nhận. Email đăng nhập chỉ đổi sau khi bạn bấm liên kết xác nhận trong hộp thư (có thể cần xác nhận ở cả email cũ và email mới)."
    };
  } catch (err) {
    return { success: false, message: friendlyAccountMessage(err, "Không thể đổi email lúc này. Vui lòng thử lại.") };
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
