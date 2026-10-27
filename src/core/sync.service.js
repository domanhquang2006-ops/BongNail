/**
 * BONG BEAUTY SALON — SYNC SERVICE (Supabase -> LocalStorage cache)
 * Phạm vi: Tầng Dữ liệu, chỉ hoạt động ở chế độ Supabase
 * Mục đích:
 *   - Nguồn dữ liệu thật là Supabase; LocalStorage đóng vai CACHE để giao diện đọc đồng bộ, hiện ngay
 *     (stale-while-revalidate) và vẫn xem được dữ liệu cũ khi rớt mạng.
 *   - Đồng bộ định kỳ + khi tab hiện lại + khi có mạng lại. Chỉ ghi cache khi dữ liệu THỰC SỰ đổi
 *     để không kích hoạt render thừa.
 *   - Khách (public): chỉ tải catalog + khung giờ bận ẩn danh. Admin: tải đầy đủ (RLS cho phép).
 */

import { isRemote, getDataRole, setDataRole } from "./config.js";
import { emitEvent, SALON_EVENTS } from "./events.js";
import { storageRepo, STORAGE_KEYS, DATA_KEYS } from "../repositories/storage.repository.js";
import {
  fetchCollection,
  fetchSettings,
  fetchBusySlots,
  remoteApi,
  toRemoteError
} from "../repositories/remote.repository.js";

const POLL_INTERVAL_MS = { public: 20000, admin: 10000 };
const EXPIRE_INTERVAL_MS = 60000;
const MAX_BUSY_RANGE_DAYS = 120;

let timer = null;
let inFlight = null;
let listenersBound = false;
let lastExpireAt = 0;
let hasSyncedOnce = false;

/** Ngày địa phương dạng YYYY-MM-DD, lệch offsetDays ngày so với hôm nay */
function localDate(offsetDays = 0) {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** Chỉ ghi cache khi nội dung khác bản đang có */
function writeIfChanged(key, data) {
  try {
    if (localStorage.getItem(key) === JSON.stringify(data)) return false;
  } catch (err) {
    // localStorage không đọc được => cứ ghi tiếp qua storageRepo (đã bắt lỗi bên trong)
  }
  storageRepo.setItem(key, data);
  return true;
}

/**
 * Đảm bảo cache đúng chế độ dữ liệu. Chuyển local <-> supabase sẽ xóa cache nghiệp vụ cũ để
 * không hiện nhầm dữ liệu demo trên hệ thống thật (và ngược lại).
 * Lần đầu chưa có dấu: chế độ local giữ nguyên dữ liệu demo sẵn có.
 */
export function ensureCacheMode(mode) {
  try {
    const current = localStorage.getItem(STORAGE_KEYS.CACHE_MODE);
    if (current === mode) return;
    if (!(current === null && mode === "local")) {
      DATA_KEYS.forEach((key) => localStorage.removeItem(key));
    }
    localStorage.setItem(STORAGE_KEYS.CACHE_MODE, mode);
  } catch (err) {
    console.warn("[sync] Không thể kiểm tra chế độ cache:", err);
  }
}

function emitStatus(detail) {
  emitEvent(SALON_EVENTS.SYNC_STATUS, { at: Date.now(), ...detail });
}

/** Đồng bộ ngay một lần. Không bao giờ ném lỗi: kết quả báo qua sự kiện SYNC_STATUS. */
export function syncNow() {
  if (!isRemote()) return Promise.resolve(false);
  if (inFlight) return inFlight;

  inFlight = (async () => {
    try {
      const role = getDataRole();
      const cachedSettings = storageRepo.getItem(STORAGE_KEYS.SETTINGS, {}) || {};
      const horizon = Math.min(MAX_BUSY_RANGE_DAYS - 1, Number(cachedSettings.bookingHorizonDays) || 60);

      if (role === "admin" && Date.now() - lastExpireAt > EXPIRE_INTERVAL_MS) {
        lastExpireAt = Date.now();
        remoteApi.expireUnpaid().catch(() => {}); // nhả slot giữ chỗ quá hạn; lỗi không ảnh hưởng đồng bộ
      }

      const requests = [
        fetchSettings(),
        fetchCollection(STORAGE_KEYS.CATEGORIES, role),
        fetchCollection(STORAGE_KEYS.SERVICES, role),
        fetchCollection(STORAGE_KEYS.STAFF, role),
        role === "admin"
          ? fetchCollection(STORAGE_KEYS.CUSTOMERS, role)
          : Promise.resolve(null),
        role === "admin"
          ? fetchCollection(STORAGE_KEYS.APPOINTMENTS, role)
          : fetchBusySlots(localDate(0), localDate(horizon))
      ];
      const [settings, categories, services, staff, customers, appointmentsOrBusy] = await Promise.all(requests);

      if (settings) writeIfChanged(STORAGE_KEYS.SETTINGS, settings);
      writeIfChanged(STORAGE_KEYS.CATEGORIES, categories);
      writeIfChanged(STORAGE_KEYS.SERVICES, services);
      writeIfChanged(STORAGE_KEYS.STAFF, staff);
      if (role === "admin") {
        writeIfChanged(STORAGE_KEYS.CUSTOMERS, customers);
        writeIfChanged(STORAGE_KEYS.APPOINTMENTS, appointmentsOrBusy);
      } else {
        writeIfChanged(STORAGE_KEYS.BUSY_SLOTS, appointmentsOrBusy);
      }

      hasSyncedOnce = true;
      emitStatus({ ok: true });
      return true;
    } catch (err) {
      const remoteError = toRemoteError(err);
      console.warn("[sync] Đồng bộ thất bại:", remoteError.message);
      emitStatus({ ok: false, isNetwork: remoteError.isNetwork, message: remoteError.message });
      return false;
    } finally {
      inFlight = null;
    }
  })();

  return inFlight;
}

/** Đã đồng bộ thành công ít nhất một lần trong phiên này chưa */
export function hasSynced() {
  return hasSyncedOnce;
}

function bindListenersOnce() {
  if (listenersBound) return;
  listenersBound = true;
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") syncNow();
  });
  window.addEventListener("online", () => syncNow());
}

/**
 * Bắt đầu đồng bộ cho một vai trò. Trả về Promise của lần đồng bộ đầu tiên.
 * @param {{ role?: "public"|"admin" }} options
 */
export function startSync({ role = "public" } = {}) {
  if (!isRemote()) return Promise.resolve(false);
  setDataRole(role);
  bindListenersOnce();
  if (timer) clearInterval(timer);
  timer = setInterval(() => {
    if (document.visibilityState === "visible") syncNow();
  }, POLL_INTERVAL_MS[role] || POLL_INTERVAL_MS.public);
  return syncNow();
}

export function stopSync() {
  if (timer) clearInterval(timer);
  timer = null;
}

/** Xóa dữ liệu nhạy cảm (khách hàng, lịch hẹn) khỏi cache trình duyệt — gọi khi đăng xuất */
export function clearSensitiveCache() {
  try {
    localStorage.removeItem(STORAGE_KEYS.CUSTOMERS);
    localStorage.removeItem(STORAGE_KEYS.APPOINTMENTS);
  } catch (err) {
    console.warn("[sync] Không thể xóa cache nhạy cảm:", err);
  }
}
