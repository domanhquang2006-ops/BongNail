/**
 * Danh mục của dịch vụ là các nhãn (tag): một dịch vụ có thể thuộc nhiều danh mục hoặc không thuộc danh mục nào.
 * Kiểm thử ở chế độ local (không cần Supabase): helper, kiểm tra danh mục, lọc theo danh mục, đếm, bật/tắt, chuyển dữ liệu cũ.
 */
import { describe, it, expect, beforeEach } from "vitest";
import seed from "../src/data/seed.json";
import { storageRepo, STORAGE_KEYS } from "../src/repositories/storage.repository.js";
import { store } from "../src/core/store.js";
import { getServiceCategoryIds } from "../src/utils/service-categories.js";

const newService = (over = {}) => ({
  id: "srv_t1",
  salonId: "salon_default",
  name: "Dịch vụ thử",
  price: 100000,
  duration: 30,
  status: "active",
  description: "",
  ...over
});

beforeEach(() => {
  localStorage.clear();
  storageRepo.initSeedData(seed, true);
});

describe("getServiceCategoryIds", () => {
  it("đọc categoryIds; tương thích bản ghi cũ chỉ có categoryId; không có thì rỗng", () => {
    expect(getServiceCategoryIds({ categoryIds: ["cat_a", "cat_b"] })).toEqual(["cat_a", "cat_b"]);
    expect(getServiceCategoryIds({ categoryIds: [] })).toEqual([]);
    expect(getServiceCategoryIds({ categoryId: "cat_old" })).toEqual(["cat_old"]);
    expect(getServiceCategoryIds({})).toEqual([]);
    expect(getServiceCategoryIds(null)).toEqual([]);
  });
});

describe("validateCategories", () => {
  it("cho phép rỗng và nhiều danh mục; chặn danh mục không tồn tại hoặc đã xóa; không phải mảng", () => {
    expect(store.services.validateCategories([]).isValid).toBe(true);
    expect(store.services.validateCategories(["cat_001", "cat_002"]).isValid).toBe(true);
    expect(store.services.validateCategories(["cat_khong_co"]).isValid).toBe(false);
    expect(store.services.validateCategories("cat_001").isValid).toBe(false);
    expect(store.services.validateCategories([""]).isValid).toBe(false);
  });

  it("danh mục đang tạm ngưng vẫn hợp lệ (dịch vụ được giữ lại khi danh mục tắt)", async () => {
    await store.categories.update("cat_003", { status: "inactive" });
    expect(store.services.validateCategories(["cat_003"]).isValid).toBe(true);
  });
});

describe("dịch vụ nhiều danh mục / không danh mục", () => {
  it("tạo được dịch vụ không có danh mục và dịch vụ có nhiều danh mục; chặn danh mục không tồn tại", async () => {
    expect((await store.services.create(newService({ id: "srv_none" })))?.id).toBe("srv_none");
    expect((await store.services.create(newService({ id: "srv_empty", categoryIds: [] })))?.id).toBe("srv_empty");
    expect((await store.services.create(newService({ id: "srv_multi", categoryIds: ["cat_001", "cat_002"] })))?.id).toBe("srv_multi");
    expect(await store.services.create(newService({ id: "srv_bad", categoryIds: ["cat_khong_co"] }))).toBeNull();
  });

  it("getByCategory: hiện ở mọi tab danh mục của dịch vụ; không danh mục chỉ ở 'Tất cả'", async () => {
    await store.services.create(newService({ id: "srv_multi", categoryIds: ["cat_001", "cat_002"] }));
    await store.services.create(newService({ id: "srv_none", categoryIds: [] }));

    const ids = (cat) => store.services.getByCategory(cat, true).map((s) => s.id);
    expect(ids("cat_001")).toContain("srv_multi");
    expect(ids("cat_002")).toContain("srv_multi");
    expect(ids("cat_003")).not.toContain("srv_multi");
    expect(ids("cat_001")).not.toContain("srv_none");
    expect(ids("all")).toEqual(expect.arrayContaining(["srv_multi", "srv_none"]));
  });

  it("danh mục đang tắt không tự ẩn dịch vụ (dịch vụ được giữ lại vẫn hiện ở 'Tất cả')", async () => {
    await store.services.create(newService({ id: "srv_keep", categoryIds: ["cat_003"] }));
    await store.categories.update("cat_003", { status: "inactive" });
    expect(store.services.getByCategory("all", true).map((s) => s.id)).toContain("srv_keep");
  });

  it("bật lại dịch vụ không bị chặn bởi danh mục đang tắt", async () => {
    await store.services.create(newService({ id: "srv_keep", categoryIds: ["cat_003"] }));
    await store.categories.update("cat_003", { status: "inactive" });
    expect((await store.services.toggleStatus("srv_keep")).status).toBe("inactive");
    expect((await store.services.toggleStatus("srv_keep")).status).toBe("active");
  });

  it("sửa danh mục của dịch vụ: đổi, bỏ hết, và chặn danh mục không tồn tại", async () => {
    await store.services.create(newService({ id: "srv_edit", categoryIds: ["cat_001"] }));
    expect((await store.services.update("srv_edit", { categoryIds: ["cat_002", "cat_003"] })).categoryIds).toEqual(["cat_002", "cat_003"]);
    expect((await store.services.update("srv_edit", { categoryIds: [] })).categoryIds).toEqual([]);
    expect(await store.services.update("srv_edit", { categoryIds: ["cat_khong_co"] })).toBeNull();
  });

  it("đếm dịch vụ của danh mục tính cả dịch vụ nhiều danh mục", async () => {
    const before = store.categories.getServicesCount("cat_001");
    await store.services.create(newService({ id: "srv_multi", categoryIds: ["cat_001", "cat_002"] }));
    expect(store.categories.getServicesCount("cat_001")).toBe(before + 1);
    expect(store.categories.getServicesCount("cat_001", true)).toBeGreaterThanOrEqual(1);
  });
});

describe("chuyển dữ liệu demo cũ sang categoryIds", () => {
  it("categoryId cũ -> categoryIds; slug cũ -> categoryIds; không xác định -> rỗng (không ép về cat_001)", () => {
    storageRepo.setItem(STORAGE_KEYS.SERVICES, [
      { id: "s_old_id", name: "A", categoryId: "cat_002", salonId: "salon_default" },
      { id: "s_old_slug", name: "B", category: "nail", salonId: "salon_default" },
      { id: "s_unknown", name: "C", category: "khong-ro", salonId: "salon_default" },
      { id: "s_new", name: "D", categoryIds: ["cat_001", "cat_003"], salonId: "salon_default" }
    ]);
    storageRepo.migrateLegacyKeys();

    const byId = Object.fromEntries(storageRepo.getItem(STORAGE_KEYS.SERVICES, []).map((s) => [s.id, s]));
    expect(byId.s_old_id.categoryIds).toEqual(["cat_002"]);
    expect("categoryId" in byId.s_old_id).toBe(false);
    expect(byId.s_old_slug.categoryIds).toEqual(["cat_002"]);
    expect(byId.s_unknown.categoryIds).toEqual([]);
    expect(byId.s_new.categoryIds).toEqual(["cat_001", "cat_003"]);
  });
});

describe("categories.applyAction (chế độ demo): tắt / bật lại / xóa kèm dịch vụ được chọn", () => {
  const svc = (id) => store.services.getAll(true).find((s) => s.id === id);
  const cat = (id) => storageRepo.getItem(STORAGE_KEYS.CATEGORIES, []).find((c) => c.id === id);
  const inCat = (id) => store.services.getAll(false).filter((s) => getServiceCategoryIds(s).includes(id));

  beforeEach(async () => {
    await store.services.create(newService({ id: "srv_a", categoryIds: ["cat_001"] }));
    await store.services.create(newService({ id: "srv_b", categoryIds: ["cat_001", "cat_002"] }));
    await store.services.create(newService({ id: "srv_c", categoryIds: ["cat_001"], category: store.categories.getById("cat_001").slug }));
  });

  it("tắt: chỉ dịch vụ được chọn bị tắt; dịch vụ không chọn giữ nguyên và giữ tag; id lạ hoặc ngoài danh mục bị bỏ qua", async () => {
    const r = await store.categories.applyAction("cat_001", "disable", ["srv_a", "srv_khong_co", "srv_002"]);
    expect(r).toMatchObject({ success: true, action: "disable", changed: 1 });
    expect(cat("cat_001").status).toBe("inactive");
    expect(svc("srv_a").status).toBe("inactive");
    expect(svc("srv_b").status).toBe("active");
    expect(svc("srv_b").categoryIds).toEqual(["cat_001", "cat_002"]);
    expect(svc("srv_002").status).toBe("active"); // thuộc danh mục khác nên không bị đụng
  });

  it("bật lại: danh mục bật, dịch vụ được chọn (đang tắt) bật lại", async () => {
    await store.categories.applyAction("cat_001", "disable", ["srv_a", "srv_b"]);
    const r = await store.categories.applyAction("cat_001", "enable", ["srv_a"]);
    expect(r).toMatchObject({ success: true, changed: 1 });
    expect(cat("cat_001").status).toBe("active");
    expect(svc("srv_a").status).toBe("active");
    expect(svc("srv_b").status).toBe("inactive");
  });

  it("xóa: dịch vụ chọn có lịch hẹn bị xóa mềm, chưa có thì xóa cứng; không chọn thì gỡ tag và xóa slug cũ; danh mục bị xóa mềm", async () => {
    storageRepo.setItem(STORAGE_KEYS.APPOINTMENTS, [{ id: "apt_x", serviceIds: ["srv_a"] }]);
    const keptBefore = inCat("cat_001").filter((s) => !["srv_a", "srv_b"].includes(s.id)).length;

    const r = await store.categories.applyAction("cat_001", "delete", ["srv_a", "srv_b"]);
    expect(r).toMatchObject({ success: true, deletedSoft: 1, deletedHard: 1, kept: keptBefore });

    expect(svc("srv_a")).toMatchObject({ isDeleted: true, status: "inactive" });
    expect(svc("srv_b")).toBeUndefined();
    expect(svc("srv_c").categoryIds).toEqual([]);
    expect(svc("srv_c").category).toBe("");
    expect(cat("cat_001")).toMatchObject({ isDeleted: true, status: "inactive" });
    expect(store.categories.getAllSorted(false).some((c) => c.id === "cat_001")).toBe(false);
  });

  it("xóa không chọn dịch vụ nào: dịch vụ vẫn còn, chỉ bị gỡ khỏi danh mục", async () => {
    const r = await store.categories.applyAction("cat_001", "delete", []);
    expect(r).toMatchObject({ success: true, deletedSoft: 0, deletedHard: 0 });
    expect(svc("srv_a").categoryIds).toEqual([]);
    expect(svc("srv_b").categoryIds).toEqual(["cat_002"]);
  });

  it("danh mục không tồn tại / hành động sai bị từ chối", async () => {
    expect(await store.categories.applyAction("cat_khong_co", "disable", [])).toEqual({ success: false, reason: "not_found" });
    expect(await store.categories.applyAction("cat_001", "xoa-het", [])).toEqual({ success: false, reason: "invalid_action" });
  });
});
