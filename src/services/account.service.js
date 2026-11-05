/**
 * BONG BEAUTY SALON — ACCOUNT SERVICE (trạng thái tài khoản đang đăng nhập)
 * Phạm vi: Tầng Dịch vụ, chỉ chế độ Supabase (chế độ local không có tài khoản => luôn "chưa đăng nhập").
 * Mục đích: giữ hồ sơ + vai trò hiện tại trong bộ nhớ, báo cho giao diện khi đổi (đăng nhập/đăng xuất/sửa hồ sơ),
 *           và bọc các thao tác đăng nhập / đăng ký / sửa hồ sơ / đăng xuất.
 * Hồ sơ KHÔNG ghi vào LocalStorage (chỉ phiên đăng nhập do supabase-js giữ) nên không lộ dữ liệu cá nhân sau khi đăng xuất.
 */

import { isRemote } from "../core/config.js";
import {
  readSession,
  readMyProfile,
  hasStoredSession,
  syncPendingProfile,
  signIn,
  signUpCustomer,
  signOut,
  updateMyProfile,
  onAuthChange
} from "../lib/auth.js";
import { e2eeService } from "./e2ee.service.js";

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

let status = "idle"; // idle (chưa đọc xong lần nào) | ready | error (đọc phiên/hồ sơ lỗi sau khi đã thử lại)

/** Chờ giữa các lần thử lại khi đọc phiên/hồ sơ lỗi (lỗi thoáng qua: mạng chậm, làm mới token lỗi) */
export const RETRY_DELAYS_MS = [500, 1500];

/**
 * Trạng thái tài khoản cho giao diện: "loading" (máy còn phiên đã lưu, đang xác nhận: KHÔNG hiện nút Đăng nhập),
 * "ready" (đã biết đăng nhập hay chưa), "error" (đọc lỗi: phiên có thể vẫn còn, chỉ chưa đọc được).
 */
export function getAccountStatus() {
  if (!isRemote()) return "ready";
  if (status !== "idle") return status;
  return hasStoredSession() ? "loading" : "ready";
}

/** Gọi `read` (trả { failed, ... }), lỗi thì thử lại theo RETRY_DELAYS_MS */
async function readWithRetry(read) {
  let result = await read();
  for (const wait of RETRY_DELAYS_MS) {
    if (!result.failed) break;
    await new Promise((resolve) => setTimeout(resolve, wait));
    result = await read();
  }
  return result;
}

/**
 * Đọc lại phiên + hồ sơ từ Supabase.
 * Lỗi đọc (không phải "chưa đăng nhập") KHÔNG được coi là đã đăng xuất: giữ nguyên hồ sơ cũ, đặt trạng thái "error".
 */
export async function refreshAccount() {
  if (!isRemote()) return null;
  const before = getAccountStatus();
  const sess = await readWithRetry(readSession);
  let next = null;
  let failed = sess.failed;
  if (!failed && sess.session) {
    const read = await readWithRetry(() => readMyProfile(sess.session));
    failed = read.failed || !read.profile; // có phiên mà không đọc được hồ sơ: giữ hồ sơ cũ như trước đây
    if (!failed) next = await syncPendingProfile(read.profile, sess.session);
  }
  if (failed) {
    status = "error";
    if (!profile && before !== "error") notify(); // chưa có gì để hiển thị: cho giao diện hiện nút Thử lại
    return profile;
  }
  status = "ready";
  const changed = JSON.stringify(next) !== JSON.stringify(profile);
  profile = next;
  if (changed || (!next && before !== "ready")) notify(); // "loading"/"error" -> "ready" mà chưa đăng nhập: giao diện đổi khung chờ thành nút Đăng nhập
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

/** Thời gian tối đa chờ khóa chat sẵn sàng sau đăng nhập (mở khóa tốn khoảng 0,3-1 giây vì PBKDF2) */
export const KEY_WAIT_MS = 4000;

/**
 * Mở (hoặc tự tạo) khóa chat bằng chính mật khẩu vừa nhập, chờ tối đa KEY_WAIT_MS rồi đi tiếp.
 * Phải chờ vì sau đăng nhập trang có thể chuyển hướng ngay (thợ -> cổng nhân viên) và việc chuyển trang sẽ cắt đứt tác vụ nền.
 * Quá hạn thì thôi: trang chat sẽ hỏi lại mật khẩu khi cần. Không bao giờ ném lỗi.
 */
async function settleChatKeys(password) {
  let timer;
  const timeout = new Promise((resolve) => (timer = setTimeout(resolve, KEY_WAIT_MS)));
  try {
    await Promise.race([e2eeService.onSignedIn(password), timeout]);
  } catch {
    /* khóa chat không được làm hỏng đăng nhập */
  } finally {
    clearTimeout(timer);
  }
}

/** @returns {Promise<{ success: boolean, message?: string, profile?: object }>} */
export async function loginWithPassword(email, password) {
  const res = await signIn(email, password);
  if (!res.success) return res;
  const current = await refreshAccount();
  if (!current) {
    return { success: false, message: "Đăng nhập được nhưng chưa đọc được hồ sơ tài khoản. Vui lòng thử lại." };
  }
  if (current.role !== "admin") await settleChatKeys(password); // quản trị viên không dùng chat
  return { success: true, profile: current };
}

/** @returns {Promise<{ success: boolean, message?: string, needsConfirm?: boolean, profileWarning?: string, profile?: object }>} */
export async function registerCustomer(data) {
  const res = await signUpCustomer(data);
  if (!res.success || res.needsConfirm) return res;
  const profile = await refreshAccount();
  await settleChatKeys(data.password); // đăng ký xong đã có phiên: tạo khóa chat ngay
  return { ...res, profile };
}

/** @returns {Promise<{ success: boolean, message?: string, profile?: object }>} */
export async function saveProfile(data) {
  const res = await updateMyProfile(data);
  if (res.success) await refreshAccount();
  return res;
}

export async function logout() {
  try {
    await e2eeService.forget(); // xóa khóa chat khỏi bộ nhớ và keystore trước khi hủy phiên
  } catch {
    /* lỗi dọn khóa không được chặn việc đăng xuất */
  }
  await signOut();
  profile = null;
  status = "ready"; // đã đăng xuất chủ động: biết chắc là chưa đăng nhập
  notify();
}
