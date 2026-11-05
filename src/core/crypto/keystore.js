/**
 * BONG BEAUTY SALON — CRYPTO KEYSTORE (cất khóa riêng đã mở trong trình duyệt để tải lại trang không phải nhập lại mật khẩu)
 * Phạm vi: Tầng lõi, chỉ IndexedDB của trình duyệt. Không gọi mạng.
 * Cất đối tượng CryptoKey KHÔNG XUẤT ĐƯỢC (non-extractable): mã chạy trong trang dùng được khóa để giải mã nhưng không đọc được
 * bytes của nó. Mỗi người dùng một dòng (khóa = userId). Bị xóa khi đăng xuất (e2eeService.forget).
 * Mọi lỗi (chế độ riêng tư, bị chặn, không có IndexedDB) đều được nuốt và trả null/false: chat vẫn chạy, chỉ phải nhập lại mật khẩu.
 */

const DB_NAME = "bb-e2ee";
const STORE = "keys";
const VERSION = 1;

function openDb() {
  return new Promise((resolve, reject) => {
    const factory = globalThis.indexedDB;
    if (!factory) return reject(new Error("no-indexeddb"));
    const request = factory.open(DB_NAME, VERSION);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error("blocked"));
  });
}

/** Chạy một thao tác trong một giao dịch; trả `result` của yêu cầu khi giao dịch hoàn tất. */
async function run(mode, action) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, mode);
    let request;
    try {
      request = action(tx.objectStore(STORE));
    } catch (err) {
      db.close();
      return reject(err);
    }
    tx.oncomplete = () => {
      db.close();
      resolve(request?.result ?? null);
    };
    tx.onerror = tx.onabort = () => {
      db.close();
      reject(tx.error || new Error("keystore-failed"));
    };
  });
}

/** @param {string} userId @param {{ privateKey: CryptoKey, publicKey: string }} entry */
export async function saveKey(userId, entry) {
  try {
    await run("readwrite", (store) => store.put({ privateKey: entry.privateKey, publicKey: entry.publicKey }, userId));
    return true;
  } catch {
    return false;
  }
}

/** @returns {Promise<{ privateKey: CryptoKey, publicKey: string } | null>} */
export async function loadKey(userId) {
  try {
    const value = await run("readonly", (store) => store.get(userId));
    return value && value.privateKey && typeof value.publicKey === "string" ? value : null;
  } catch {
    return null;
  }
}

export async function deleteKey(userId) {
  try {
    await run("readwrite", (store) => store.delete(userId));
    return true;
  } catch {
    return false;
  }
}
