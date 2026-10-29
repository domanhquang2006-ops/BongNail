/**
 * SĐT nhân viên nằm ở bảng staff_contacts (chỉ admin đọc/ghi). Kiểm tra repository không để SĐT lọt vào bảng staff / cột extra
 * (cột extra là cột CÔNG KHAI), và gộp SĐT lại cho admin khi đọc. Supabase được giả lập.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";

const handler = vi.fn();
const log = [];

function makeQuery(table) {
  const ops = [];
  const q = new Proxy(
    {},
    {
      get(_, prop) {
        if (prop === "then") {
          return (resolve, reject) => {
            log.push({ table, ops });
            return Promise.resolve(handler(table, ops)).then(resolve, reject);
          };
        }
        return (...args) => {
          ops.push([prop, args]);
          return q;
        };
      }
    }
  );
  return q;
}

vi.mock("../src/lib/supabase.js", () => ({
  getSupabase: () => ({ from: (table) => makeQuery(table), rpc: vi.fn() })
}));

const { insertRecord, updateRecord, fetchCollection } = await import("../src/repositories/remote.repository.js");
const { STORAGE_KEYS } = await import("../src/repositories/storage.repository.js");

const opOf = (entry, name) => entry.ops.find(([op]) => op === name);

beforeEach(() => {
  handler.mockReset();
  log.length = 0;
});

describe("staff.phone -> staff_contacts", () => {
  it("insert: bảng staff KHÔNG nhận phone (cũng không vào extra); SĐT ghi vào staff_contacts", async () => {
    handler.mockImplementation((table) =>
      table === "staff"
        ? { data: { id: "stf_9", full_name: "Ánh", extra: {} }, error: null }
        : { data: null, error: null }
    );

    const saved = await insertRecord(STORAGE_KEYS.STAFF, { id: "stf_9", fullName: "Ánh", phone: "0911222333" });

    const staffInsert = opOf(log.find((l) => l.table === "staff"), "insert");
    expect(staffInsert[1][0]).toEqual({ id: "stf_9", full_name: "Ánh" });
    const contactUpsert = opOf(log.find((l) => l.table === "staff_contacts"), "upsert");
    expect(contactUpsert[1][0]).toEqual({ staff_id: "stf_9", phone: "0911222333" });
    expect(saved.phone).toBe("0911222333");
  });

  it("insert: ghi SĐT lỗi thì gỡ nhân viên vừa tạo và báo lỗi (không để bản ghi dở dang)", async () => {
    handler.mockImplementation((table, ops) => {
      if (table === "staff_contacts") return { data: null, error: { code: "42501", message: "permission denied" } };
      if (ops.some(([op]) => op === "delete")) return { data: null, error: null };
      return { data: { id: "stf_9", full_name: "Ánh" }, error: null };
    });

    await expect(insertRecord(STORAGE_KEYS.STAFF, { id: "stf_9", fullName: "Ánh", phone: "0911222333" })).rejects.toThrow(/quyền/);
    expect(log.some((l) => l.table === "staff" && l.ops.some(([op]) => op === "delete"))).toBe(true);
  });

  it("update chỉ đổi SĐT: không đụng bảng staff, chỉ upsert staff_contacts", async () => {
    handler.mockResolvedValue({ data: null, error: null });
    const cached = { id: "stf_1", fullName: "Lan", phone: "0900000000" };

    const saved = await updateRecord(STORAGE_KEYS.STAFF, "stf_1", { phone: "0911222333" }, cached);

    expect(log.every((l) => l.table === "staff_contacts")).toBe(true);
    expect(opOf(log[0], "upsert")[1][0]).toEqual({ staff_id: "stf_1", phone: "0911222333" });
    expect(saved).toMatchObject({ id: "stf_1", fullName: "Lan", phone: "0911222333" });
  });

  it("update chỉ đổi tên: không ghi staff_contacts và giữ nguyên SĐT đang có", async () => {
    handler.mockResolvedValue({ data: { id: "stf_1", full_name: "Lan Anh" }, error: null });
    const cached = { id: "stf_1", fullName: "Lan", phone: "0900000000", extraNote: "x" };

    const saved = await updateRecord(STORAGE_KEYS.STAFF, "stf_1", { fullName: "Lan Anh" }, cached);

    expect(log.every((l) => l.table === "staff")).toBe(true);
    const row = opOf(log[0], "update")[1][0];
    expect(row).toEqual({ full_name: "Lan Anh" });
    expect(saved.phone).toBe("0900000000");
  });

  it("update giữ cached.phone ra khỏi cột extra khi gộp trường lạ", async () => {
    handler.mockResolvedValue({ data: { id: "stf_1", full_name: "Lan" }, error: null });
    const cached = { id: "stf_1", fullName: "Lan", phone: "0900000000", legacy: 1 };
    await updateRecord(STORAGE_KEYS.STAFF, "stf_1", { fullName: "Lan", nickname: "Bống" }, cached);
    const row = opOf(log[0], "update")[1][0];
    expect(row.extra).toEqual({ legacy: 1, nickname: "Bống" });
    expect(JSON.stringify(row)).not.toContain("0900000000");
  });

  it("fetchCollection: admin gộp SĐT từ staff_contacts; khách (public) không đọc bảng này", async () => {
    handler.mockImplementation((table) =>
      table === "staff_contacts"
        ? { data: [{ staff_id: "stf_1", phone: "0911222333" }], error: null }
        : { data: [{ id: "stf_1", full_name: "Lan" }, { id: "stf_2", full_name: "Hoa" }], error: null }
    );

    const adminView = await fetchCollection(STORAGE_KEYS.STAFF, "admin");
    expect(adminView.find((s) => s.id === "stf_1").phone).toBe("0911222333");
    expect(adminView.find((s) => s.id === "stf_2").phone).toBe("");

    log.length = 0;
    const publicView = await fetchCollection(STORAGE_KEYS.STAFF, "public");
    expect(log.some((l) => l.table === "staff_contacts")).toBe(false);
    expect(publicView.every((s) => s.phone === undefined)).toBe(true);
  });
});
