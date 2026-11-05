/**
 * BONG BEAUTY SALON — AUTH (Supabase Auth)
 * Phạm vi: chỉ chế độ Supabase.
 * Mục đích: đăng ký / đăng nhập email + mật khẩu cho 3 vai trò (admin, staff, customer);
 *           đọc hồ sơ + vai trò từ bảng user_profiles; khách cập nhật hồ sơ qua RPC update_my_profile.
 * Bảo mật thật nằm ở RLS phía DB (my_role(), is_admin()); lớp này chỉ để giao diện biết khi nào cần hiện màn đăng nhập.
 * Vai trò do DB gán (mặc định customer, admin cấp staff/admin); frontend KHÔNG bao giờ tự chọn vai trò.
 */

import { getSupabase, AUTH_STORAGE_KEY } from "./supabase.js";
import { toRemoteError } from "../repositories/remote.repository.js";
import { normalizePhone } from "../utils/helpers.js";

const AUTH_ERROR_MESSAGES = [
  [/invalid login credentials/i, "Email hoặc mật khẩu không đúng."],
  [/email not confirmed/i, "Tài khoản chưa được xác nhận. Vui lòng bấm liên kết trong thư xác nhận đã gửi qua email."],
  [/already (been )?registered|already exists|email_exists/i, "Email này đã có tài khoản. Hãy chuyển sang tab Đăng nhập."],
  [/signups? (are |is )?(not allowed|disabled)|sign.?ups? .*disabled/i, "Hiện chưa mở đăng ký tài khoản mới. Vui lòng liên hệ salon."],
  [/at least \d+ characters|weak password|password should/i, "Mật khẩu chưa đủ mạnh (tối thiểu 8 ký tự)."],
  [/invalid.*email|unable to validate email/i, "Email không hợp lệ."],
  [/too many requests|rate limit|security purposes/i, "Bạn thử quá nhiều lần. Vui lòng đợi vài phút rồi thử lại."]
];

function friendlyAuthMessage(error) {
  const text = String(error?.message || "");
  const hit = AUTH_ERROR_MESSAGES.find(([pattern]) => pattern.test(text));
  if (hit) return hit[1];
  const remote = toRemoteError(error);
  return remote.isNetwork ? remote.message : "Không thể đăng nhập lúc này. Vui lòng thử lại.";
}

/**
 * Đọc phiên và PHÂN BIỆT "chưa đăng nhập" (session null, failed false) với "đọc bị lỗi" (failed true: mạng chậm, làm mới token lỗi...).
 * Lỗi đọc không có nghĩa là đã đăng xuất, nên nơi gọi không được coi nó là chưa đăng nhập.
 * @returns {Promise<{ session: object|null, failed: boolean }>}
 */
export async function readSession() {
  try {
    const { data, error } = await getSupabase().auth.getSession();
    if (error) {
      console.warn("[auth] getSession lỗi:", error.message);
      return { session: null, failed: true };
    }
    return { session: data?.session || null, failed: false };
  } catch (err) {
    console.warn("[auth] getSession lỗi:", err);
    return { session: null, failed: true };
  }
}

/** @returns {Promise<object|null>} session hiện tại hoặc null (lỗi đọc cũng thành null; cần phân biệt thì dùng readSession) */
export async function getSession() {
  return (await readSession()).session;
}

/** Máy này còn phiên đã lưu không (đọc đồng bộ): chỉ để quyết định hiện khung chờ thay vì nút Đăng nhập, không dùng để xác thực. */
export function hasStoredSession() {
  try {
    return localStorage.getItem(AUTH_STORAGE_KEY) !== null;
  } catch (err) {
    return false;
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

/* ------------------------------------------------------------------ */
/* Hồ sơ & vai trò (user_profiles)                                     */
/* ------------------------------------------------------------------ */

export const ROLES = Object.freeze({ ADMIN: "admin", STAFF: "staff", CUSTOMER: "customer" });

/** Trang "nhà" của từng vai trò: nơi người dùng được đưa tới sau khi đăng nhập */
export function homePathForRole(role) {
  if (role === ROLES.ADMIN) return "/admin";
  if (role === ROLES.STAFF) return "/staff/";
  return "/booking.html";
}

const PHONE_PATTERN = /^0\d{9}$/;

function profileFromRow(row) {
  return {
    userId: row.user_id,
    role: row.role,
    fullName: row.full_name || "",
    phone: row.phone || "",
    email: row.email || "",
    staffId: row.staff_id || null,
    customerId: row.customer_id || null
  };
}

/**
 * Hồ sơ của tài khoản đang đăng nhập (RLS user_profiles_self_read), null nếu chưa đăng nhập hoặc không đọc được.
 * @param {object} [session] truyền vào để khỏi gọi getSession lần nữa
 */
export async function getMyProfile(session) {
  return (await readMyProfile(session)).profile;
}

/** Như getMyProfile nhưng báo thêm `failed` khi truy vấn lỗi (khác với "không có dòng hồ sơ"). */
export async function readMyProfile(session) {
  const current = session || (await getSession());
  if (!current?.user?.id) return { profile: null, failed: false };
  try {
    const { data, error } = await getSupabase()
      .from("user_profiles")
      .select("user_id,role,full_name,phone,email,staff_id,customer_id")
      .eq("user_id", current.user.id)
      .maybeSingle();
    if (error) return { profile: null, failed: true };
    return { profile: data ? profileFromRow(data) : null, failed: false };
  } catch (err) {
    return { profile: null, failed: true };
  }
}

/** Tài khoản đang đăng nhập có phải quản trị viên (vai trò admin trong user_profiles) không */
export async function isAdminSession(session) {
  return (await getMyProfile(session))?.role === ROLES.ADMIN;
}

/**
 * Cập nhật họ tên + SĐT của chính mình (RPC update_my_profile; khách còn được liên kết vào hồ sơ khách hàng).
 * @returns {Promise<{ success: boolean, message?: string, profile?: object, code?: string }>}
 */
export async function updateMyProfile({ fullName, phone }) {
  const name = String(fullName || "").trim();
  const cleanPhone = String(phone || "").trim();
  if (name.length < 2 || name.length > 100) return { success: false, code: "INVALID_NAME", message: "Vui lòng nhập họ tên hợp lệ (2–100 ký tự)." };
  if (!PHONE_PATTERN.test(normalizePhone(cleanPhone))) {
    return { success: false, code: "INVALID_PHONE", message: "Số điện thoại không hợp lệ (cần 10 chữ số, bắt đầu bằng 0)." };
  }
  try {
    const { data, error } = await getSupabase().rpc("update_my_profile", { p_full_name: name, p_phone: cleanPhone });
    if (error) throw error;
    return { success: true, profile: data };
  } catch (err) {
    const remote = toRemoteError(err);
    return { success: false, message: remote.message, code: remote.detail, isNetwork: remote.isNetwork };
  }
}

/**
 * Đăng ký tài khoản KHÁCH. Vai trò luôn là customer (trigger DB), tên lưu qua metadata, SĐT lưu bằng update_my_profile.
 * - Tắt xác nhận email: có phiên ngay => lưu hồ sơ luôn.
 * - Bật xác nhận email: chưa có phiên => SĐT giữ trong metadata, lần đăng nhập đầu sẽ được lưu (xem syncPendingProfile).
 * @returns {Promise<{ success: boolean, message?: string, needsConfirm?: boolean, profileWarning?: string }>}
 */
export async function signUpCustomer({ fullName, phone, email, password }) {
  const name = String(fullName || "").trim();
  const cleanPhone = String(phone || "").trim();
  const cleanEmail = String(email || "").trim().toLowerCase();
  if (name.length < 2 || name.length > 100) return { success: false, message: "Vui lòng nhập họ tên hợp lệ (2–100 ký tự)." };
  if (!PHONE_PATTERN.test(normalizePhone(cleanPhone))) {
    return { success: false, message: "Số điện thoại không hợp lệ (cần 10 chữ số, bắt đầu bằng 0)." };
  }
  if (!EMAIL_PATTERN.test(cleanEmail)) return { success: false, message: "Email không hợp lệ." };
  if (typeof password !== "string" || password.length < MIN_PASSWORD_LENGTH) {
    return { success: false, message: `Mật khẩu cần tối thiểu ${MIN_PASSWORD_LENGTH} ký tự.` };
  }

  try {
    const { data, error } = await getSupabase().auth.signUp({
      email: cleanEmail,
      password,
      options: { data: { full_name: name, phone: cleanPhone } }
    });
    if (error) return { success: false, message: friendlyAuthMessage(error) };
    // Email đã đăng ký + đang bật xác nhận: Supabase trả user "giả" không có identities (chống dò email)
    if (data?.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
      return { success: false, message: friendlyAuthMessage({ message: "User already registered" }) };
    }
    if (!data?.session) {
      return {
        success: true,
        needsConfirm: true,
        message: "Đã gửi thư xác nhận. Vui lòng bấm liên kết trong email rồi quay lại đăng nhập."
      };
    }
    const saved = await updateMyProfile({ fullName: name, phone: cleanPhone });
    return saved.success
      ? { success: true, needsConfirm: false }
      : { success: true, needsConfirm: false, profileWarning: saved.message };
  } catch (err) {
    return { success: false, message: friendlyAuthMessage(err) };
  }
}

/**
 * Sau khi xác nhận email và đăng nhập lần đầu, hồ sơ chưa có SĐT nhưng metadata còn SĐT lúc đăng ký => lưu lại.
 * Không ném lỗi; trả hồ sơ mới nhất (hoặc hồ sơ cũ nếu không cần/không lưu được).
 */
export async function syncPendingProfile(profile, session) {
  if (!profile || profile.role !== ROLES.CUSTOMER || profile.phone) return profile;
  const meta = session?.user?.user_metadata || {};
  if (!PHONE_PATTERN.test(normalizePhone(meta.phone))) return profile;
  const saved = await updateMyProfile({ fullName: profile.fullName || meta.full_name, phone: meta.phone });
  return saved.success ? await getMyProfile(session) : profile;
}

/** Lắng nghe đăng nhập/đăng xuất (kể cả từ tab khác). Callback chạy ở tick sau để tránh deadlock với supabase-js. */
export function onAuthChange(callback) {
  try {
    const { data } = getSupabase().auth.onAuthStateChange((event, session) => {
      setTimeout(() => callback(event, session), 0);
    });
    return () => data?.subscription?.unsubscribe();
  } catch (err) {
    return () => {};
  }
}
