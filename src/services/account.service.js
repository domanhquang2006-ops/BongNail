/**
 * BONG BEAUTY SALON — ACCOUNT SERVICE (trạng thái tài khoản đang đăng nhập)
 * Phạm vi: Tầng Dịch vụ, chỉ chế độ Supabase (chế độ local không có tài khoản => luôn "chưa đăng nhập").
 * Mục đích: giữ hồ sơ + vai trò hiện tại trong bộ nhớ, báo cho giao diện khi đổi (đăng nhập/đăng xuất/sửa hồ sơ),
 *           và bọc các thao tác đăng nhập / đăng ký / sửa hồ sơ / đăng xuất.
 * Hồ sơ KHÔNG ghi vào LocalStorage (chỉ phiên đăng nhập do supabase-js giữ) nên không lộ dữ liệu cá nhân sau khi đăng xuất.
 */

import { isRemote } from "../core/config.js";
import {
  getSession,
  getMyProfile,
  syncPendingProfile,
  signIn,
  signUpCustomer,
  signOut,
  updateMyProfile,
  onAuthChange
} from "../lib/auth.js";

let profile = null;
let started = false;
const listeners = new Set();

function notify() {
  listeners.forEach((fn) => {
    try {
      fn(profile);
    } catch (err) {
      console.error("[account] Lỗi trong trình nghe:", err);
    }
  });
}

/** Hồ sơ hiện tại ({ userId, role, fullName, phone, email, ... }) hoặc null nếu chưa đăng nhập */
export const getAccount = () => profile;

/** Đăng ký nhận thông báo khi hồ sơ đổi. Trả về hàm hủy đăng ký. */
export function onAccountChange(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** Đọc lại phiên + hồ sơ từ Supabase. Có phiên nhưng tạm không đọc được hồ sơ (mất mạng) => giữ nguyên hồ sơ cũ. */
export async function refreshAccount() {
  if (!isRemote()) return null;
  const session = await getSession();
  let next = null;
  if (session) {
    next = await getMyProfile(session);
    if (!next) return profile;
    next = await syncPendingProfile(next, session);
  }
  const changed = JSON.stringify(next) !== JSON.stringify(profile);
  profile = next;
  if (changed) notify();
  return profile;
}

/** Khởi động theo dõi tài khoản (gọi một lần khi trang mở). Trả về Promise của lần đọc hồ sơ đầu tiên. */
export function startAccount() {
  if (!isRemote()) return Promise.resolve(null);
  if (!started) {
    started = true;
    onAuthChange((event) => {
      if (event === "SIGNED_IN" || event === "SIGNED_OUT" || event === "USER_UPDATED") refreshAccount();
    });
  }
  return refreshAccount();
}

/** @returns {Promise<{ success: boolean, message?: string, profile?: object }>} */
export async function loginWithPassword(email, password) {
  const res = await signIn(email, password);
  if (!res.success) return res;
  const current = await refreshAccount();
  if (!current) {
    return { success: false, message: "Đăng nhập được nhưng chưa đọc được hồ sơ tài khoản. Vui lòng thử lại." };
  }
  return { success: true, profile: current };
}

/** @returns {Promise<{ success: boolean, message?: string, needsConfirm?: boolean, profileWarning?: string, profile?: object }>} */
export async function registerCustomer(data) {
  const res = await signUpCustomer(data);
  if (!res.success || res.needsConfirm) return res;
  return { ...res, profile: await refreshAccount() };
}

/** @returns {Promise<{ success: boolean, message?: string, profile?: object }>} */
export async function saveProfile(data) {
  const res = await updateMyProfile(data);
  if (res.success) await refreshAccount();
  return res;
}

export async function logout() {
  await signOut();
  profile = null;
  notify();
}
