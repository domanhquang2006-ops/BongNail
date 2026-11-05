// @vitest-environment node
/**
 * Keystore (core/crypto/keystore.js): cất/lấy/xóa khóa riêng theo userId trong IndexedDB. Dùng một IndexedDB giả lập tối thiểu
 * (open / transaction / objectStore.put-get-delete) để kiểm tra logic, kể cả khi IndexedDB không có hoặc giao dịch lỗi.
 */
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { deleteKey, loadKey, saveKey } from "../src/core/crypto/keystore.js";
import { generateIdentityKeyPair } from "../src/core/crypto/keys.js";

function fakeIndexedDB({ failTransaction = false } = {}) {
  const data = new Map();
  const state = { opened: 0, closed: 0, upgraded: 0 };
  const factory = {
    open() {
      const request = {};
      queueMicrotask(() => {
        state.opened++;
        request.result = {
          createObjectStore: () => state.upgraded++,
          close: () => state.closed++,
          transaction() {
            const tx = {};
            const finish = () => queueMicrotask(() => (failTransaction ? ((tx.error = new Error("boom")), tx.onerror?.()) : tx.oncomplete?.()));
            tx.objectStore = () => ({
              put: (value, key) => {
                const r = { result: key };
                data.set(key, value);
                finish();
                return r;
              },
              get: (key) => {
                const r = { result: data.get(key) };
                finish();
                return r;
              },
              delete: (key) => {
                data.delete(key);
                finish();
                return {};
              }
            });
            return tx;
          }
        };
        request.onupgradeneeded?.();
        request.onsuccess?.();
      });
      return request;
    }
  };
  return { factory, data, state };
}

let original;
beforeEach(() => {
  original = globalThis.indexedDB;
});
afterEach(() => {
  if (original === undefined) delete globalThis.indexedDB;
  else globalThis.indexedDB = original;
});

describe("keystore", () => {
  it("cất rồi lấy lại đúng khóa của từng người; người khác và khóa chưa có thì null; xóa rồi thì null", async () => {
    const idb = fakeIndexedDB();
    globalThis.indexedDB = idb.factory;
    const a = await generateIdentityKeyPair();
    const b = await generateIdentityKeyPair();
    expect(await saveKey("user-a", { privateKey: a.privateKey, publicKey: "PUB_A" })).toBe(true);
    expect(await saveKey("user-b", { privateKey: b.privateKey, publicKey: "PUB_B" })).toBe(true);

    const gotA = await loadKey("user-a");
    expect(gotA.publicKey).toBe("PUB_A");
    expect(gotA.privateKey).toBe(a.privateKey);
    expect((await loadKey("user-b")).publicKey).toBe("PUB_B");
    expect(await loadKey("user-c")).toBeNull();

    expect(await deleteKey("user-a")).toBe(true);
    expect(await loadKey("user-a")).toBeNull();
    expect((await loadKey("user-b")).publicKey).toBe("PUB_B"); // xóa người này không ảnh hưởng người kia
    expect(idb.state.opened).toBe(idb.state.closed); // luôn đóng kết nối
  });

  it("chỉ lưu đúng hai trường privateKey và publicKey (không kéo theo dữ liệu thừa)", async () => {
    const idb = fakeIndexedDB();
    globalThis.indexedDB = idb.factory;
    await saveKey("u", { privateKey: "K", publicKey: "P", password: "khong-duoc-luu" });
    expect(Object.keys(idb.data.get("u")).sort()).toEqual(["privateKey", "publicKey"]);
  });

  it("bản ghi hỏng (thiếu trường) coi như không có", async () => {
    const idb = fakeIndexedDB();
    globalThis.indexedDB = idb.factory;
    idb.data.set("u", { publicKey: "P" });
    expect(await loadKey("u")).toBeNull();
    idb.data.set("u", { privateKey: "K", publicKey: 123 });
    expect(await loadKey("u")).toBeNull();
  });

  it("không có IndexedDB (chế độ riêng tư, bị chặn): mọi thao tác trả null/false và không ném lỗi", async () => {
    delete globalThis.indexedDB;
    expect(await saveKey("u", { privateKey: "K", publicKey: "P" })).toBe(false);
    expect(await loadKey("u")).toBeNull();
    expect(await deleteKey("u")).toBe(false);
  });

  it("giao dịch lỗi: trả null/false, không ném lỗi và vẫn đóng kết nối", async () => {
    const idb = fakeIndexedDB({ failTransaction: true });
    globalThis.indexedDB = idb.factory;
    expect(await saveKey("u", { privateKey: "K", publicKey: "P" })).toBe(false);
    expect(await loadKey("u")).toBeNull();
    expect(await deleteKey("u")).toBe(false);
    expect(idb.state.opened).toBe(idb.state.closed);
  });
});
