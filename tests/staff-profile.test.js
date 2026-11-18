/**
 * Tab "Hồ sơ" của thợ: gom nhóm/kiểm tra đầu vào (service) và giao diện /staff/ (jsdom).
 * Truy vấn Supabase được giả lập ở tầng repository; DOM, toast, service thật.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";

let account = null;
const fetchStaffSelfSetup = vi.fn();
const staffUpdateMyProfile = vi.fn();
const staffUpdateMyMedia = vi.fn();
const fetchAssignedAppointments = vi.fn();

vi.mock("../src/core/config.js", async (importOriginal) => ({
  ...(await importOriginal()),
  isRemote: () => true
}));
vi.mock("../src/services/account.service.js", () => ({
  getAccount: () => account,
  getAccountStatus: () => "ready",
  startAccount: vi.fn().mockResolvedValue(null),
  onAccountChange: vi.fn(),
  loginWithPassword: vi.fn(),
  logout: vi.fn(),
  refreshAccount: vi.fn()
}));
vi.mock("../src/repositories/remote.repository.js", async (importOriginal) => ({
  ...(await importOriginal()),
  fetchStaffSelfSetup: (...args) => fetchStaffSelfSetup(...args),
  fetchAssignedAppointments: (...args) => fetchAssignedAppointments(...args),
  remoteApi: {
    staffUpdateMyProfile: (...args) => staffUpdateMyProfile(...args),
    staffUpdateMyMedia: (...args) => staffUpdateMyMedia(...args)
  }
}));

const { groupServicesByCategory, validateProfile, staffProfileService } = await import("../src/services/staff-profile.service.js");
const { StaffPortal } = await import("../src/staff/portal.js");
const { toast } = await import("../src/components/toast.js");

const CATEGORIES = [
  { id: "cat_b", name: "Làm móng", order: 2 },
  { id: "cat_a", name: "Gội đầu", order: 1 },
  { id: "cat_empty", name: "Danh mục rỗng", order: 3 }
];
const SERVICES = [
  { id: "srv_2", name: "Làm móng gel", categoryIds: ["cat_b"], price: 320000, duration: 75 },
  { id: "srv_1", name: "Gội đầu dưỡng sinh", categoryIds: ["cat_a"], price: 250000, duration: 60 },
  { id: "srv_3", name: "Dịch vụ lạc nhóm", categoryIds: ["cat_gone"], price: 100000, duration: 30 }
];
const staffRow = (over = {}) => ({ id: "stf_new", fullName: "Thợ Mới", status: "inactive", assignedServiceIds: [], ...over });
const setup = (staff = staffRow()) => ({ staff, services: SERVICES, categories: CATEGORIES });

const tick = () => new Promise((resolve) => setTimeout(resolve, 0));
const flush = async () => {
  for (let i = 0; i < 6; i++) await tick();
};

describe("groupServicesByCategory", () => {
  it("danh mục theo thứ tự, dịch vụ theo tên, dịch vụ mồ côi vào 'Khác', bỏ danh mục rỗng", () => {
    const groups = groupServicesByCategory(SERVICES, CATEGORIES);
    expect(groups.map((g) => g.name)).toEqual(["Gội đầu", "Làm móng", "Khác"]);
    expect(groups[0].services.map((s) => s.id)).toEqual(["srv_1"]);
    expect(groups[2].services.map((s) => s.id)).toEqual(["srv_3"]);
  });

  it("dịch vụ nhiều danh mục vào nhóm đứng đầu theo thứ tự danh mục; không có danh mục vào 'Khác'", () => {
    const services = [
      { id: "srv_multi", name: "Combo", categoryIds: ["cat_b", "cat_a"] },
      { id: "srv_none", name: "Không danh mục", categoryIds: [] },
      { id: "srv_old", name: "Bản ghi cũ", categoryId: "cat_b" }
    ];
    const groups = groupServicesByCategory(services, CATEGORIES);
    expect(groups.map((g) => g.name)).toEqual(["Gội đầu", "Làm móng", "Khác"]);
    expect(groups[0].services.map((s) => s.id)).toEqual(["srv_multi"]);
    expect(groups[1].services.map((s) => s.id)).toEqual(["srv_old"]);
    expect(groups[2].services.map((s) => s.id)).toEqual(["srv_none"]);
  });

  it("không có dịch vụ thì không có nhóm nào", () => {
    expect(groupServicesByCategory([], CATEGORIES)).toEqual([]);
    expect(groupServicesByCategory()).toEqual([]);
  });
});

describe("validateProfile", () => {
  it("tên 2-100 ký tự và dịch vụ là mảng", () => {
    expect(validateProfile({ fullName: "Mai", serviceIds: [] })).toBe("");
    expect(validateProfile({ fullName: " x ", serviceIds: [] })).toMatch(/2 đến 100/);
    expect(validateProfile({ fullName: "a".repeat(101), serviceIds: [] })).toMatch(/2 đến 100/);
    expect(validateProfile({ fullName: "Mai", serviceIds: null })).toMatch(/không hợp lệ/);
  });
});

describe("staffProfileService", () => {
  beforeEach(() => {
    [fetchStaffSelfSetup, staffUpdateMyProfile].forEach((fn) => fn.mockReset());
  });

  it("load: gom nhóm dịch vụ và trả hồ sơ thợ", async () => {
    fetchStaffSelfSetup.mockResolvedValue(setup());
    const res = await staffProfileService.load("stf_new");
    expect(fetchStaffSelfSetup).toHaveBeenCalledWith("stf_new");
    expect(res.success).toBe(true);
    expect(res.staff.fullName).toBe("Thợ Mới");
    expect(res.groups.map((g) => g.name)).toEqual(["Gội đầu", "Làm móng", "Khác"]);
  });

  it("load: thiếu staffId hoặc không có hồ sơ thì báo lỗi; lỗi mạng giữ cờ isNetwork", async () => {
    expect((await staffProfileService.load("")).success).toBe(false);
    expect(fetchStaffSelfSetup).not.toHaveBeenCalled();

    fetchStaffSelfSetup.mockResolvedValue({ staff: null, services: [], categories: [] });
    expect((await staffProfileService.load("stf_x")).message).toMatch(/Không tìm thấy hồ sơ/);

    fetchStaffSelfSetup.mockRejectedValue(new TypeError("Failed to fetch"));
    expect(await staffProfileService.load("stf_x")).toMatchObject({ success: false, isNetwork: true });
  });

  it("save: cắt khoảng trắng, gửi đúng tên + dịch vụ; đầu vào sai thì KHÔNG gọi server", async () => {
    staffUpdateMyProfile.mockResolvedValue({ id: "stf_new", fullName: "Mai" });
    expect(await staffProfileService.save("  Mai  ", ["srv_1"])).toEqual({ success: true, profile: { id: "stf_new", fullName: "Mai" } });
    expect(staffUpdateMyProfile).toHaveBeenCalledWith("Mai", ["srv_1"]);

    staffUpdateMyProfile.mockClear();
    expect((await staffProfileService.save("x", [])).success).toBe(false);
    expect(staffUpdateMyProfile).not.toHaveBeenCalled();
  });

  it("save: giữ thông điệp và mã lỗi của server", async () => {
    staffUpdateMyProfile.mockRejectedValue({ code: "P0001", message: "Có dịch vụ không còn trong danh mục hoặc đang tạm ngưng.", details: "SERVICE_NOT_FOUND" });
    expect(await staffProfileService.save("Mai", ["srv_9"])).toMatchObject({
      success: false,
      code: "SERVICE_NOT_FOUND",
      message: expect.stringMatching(/tạm ngưng/)
    });
  });
});

describe("giao diện /staff/ — tab Hồ sơ", () => {
  let root;
  beforeEach(() => {
    document.body.innerHTML = '<div id="staff-app"></div>';
    root = document.getElementById("staff-app");
    account = { userId: "u1", role: "staff", staffId: "stf_new", fullName: "Thợ Mới", email: "moi@example.com" };
    [fetchStaffSelfSetup, staffUpdateMyProfile, staffUpdateMyMedia, fetchAssignedAppointments].forEach((fn) => fn.mockReset());
    staffUpdateMyMedia.mockResolvedValue({ id: "stf_new", avatarUrl: null, bio: "" });
    fetchAssignedAppointments.mockResolvedValue([]);
  });

  const start = async () => {
    const portal = new StaffPortal({ root, pollMs: 1e9 });
    await portal.start();
    await flush();
    return portal;
  };
  const openProfile = async () => {
    root.querySelector('[data-tab="profile"]').click();
    await flush();
  };
  const box = (id) => root.querySelector(`input[data-service-id="${id}"]`);
  const submit = async () => {
    root.querySelector("#sp-profile-form").dispatchEvent(new Event("submit", { cancelable: true, bubbles: true }));
    await flush();
  };

  it("tải hồ sơ ngay khi vào cổng (một lần, mở tab không tải lại); ảnh đại diện đầu trang hiện sau khi tải lại", async () => {
    fetchStaffSelfSetup.mockResolvedValue(setup(staffRow({ avatarUrl: "assets/images/a.jpg" })));
    await start();
    expect(fetchStaffSelfSetup).toHaveBeenCalledTimes(1);
    expect(root.querySelector(".sp-avatar-big").style.backgroundImage).toContain("/assets/images/a.jpg");
    expect(root.querySelector(".sp-avatar-big").textContent).toBe("");

    await openProfile();
    expect(fetchStaffSelfSetup).toHaveBeenCalledTimes(1);
  });

  it("hồ sơ ẩn thì hiện banner vàng; nhóm theo danh mục; chỉ tick dịch vụ còn hiển thị", async () => {
    fetchStaffSelfSetup.mockResolvedValue(setup(staffRow({ assignedServiceIds: ["srv_2", "srv_da_tam_ngung"] })));
    await start();

    await openProfile();
    expect(fetchStaffSelfSetup).toHaveBeenCalledTimes(1);
    expect(root.querySelector(".sp-banner.is-warn").textContent).toMatch(/đang ẩn với khách/);
    expect([...root.querySelectorAll(".sp-group legend")].map((l) => l.textContent)).toEqual(["Gội đầu", "Làm móng", "Khác"]);
    expect(box("srv_1").checked).toBe(false);
    expect(box("srv_2").checked).toBe(true);
    expect(box("srv_da_tam_ngung")).toBeNull();
    expect(root.querySelector("#sp-count").textContent).toBe("Đã chọn 1 dịch vụ");
    expect(root.querySelector("#sp-name").value).toBe("Thợ Mới");
    expect(root.querySelector("#sp-list").classList.contains("sp-hidden")).toBe(true);
  });

  it("hồ sơ đang hoạt động: banner xanh", async () => {
    fetchStaffSelfSetup.mockResolvedValue(setup(staffRow({ status: "active" })));
    await start();
    await openProfile();
    expect(root.querySelector(".sp-banner.is-ok").textContent).toMatch(/đang hiển thị/);
  });

  it("lưu: gửi đúng tên và các dịch vụ đã tick, cập nhật tên ở header và báo thành công", async () => {
    fetchStaffSelfSetup.mockResolvedValue(setup(staffRow({ assignedServiceIds: ["srv_2"] })));
    staffUpdateMyProfile.mockResolvedValue({ id: "stf_new", fullName: "Thợ Tên Mới" });
    const success = vi.spyOn(toast, "success").mockImplementation(() => {});
    await start();
    await openProfile();

    box("srv_1").checked = true;
    box("srv_1").dispatchEvent(new Event("change", { bubbles: true }));
    root.querySelector("#sp-name").value = "  Thợ Tên Mới ";
    expect(root.querySelector("#sp-count").textContent).toBe("Đã chọn 2 dịch vụ");
    await submit();

    expect(staffUpdateMyProfile).toHaveBeenCalledTimes(1);
    const [name, ids] = staffUpdateMyProfile.mock.calls[0];
    expect(name).toBe("Thợ Tên Mới");
    expect([...ids].sort()).toEqual(["srv_1", "srv_2"]);
    expect(root.querySelector(".sp-user").textContent).toBe("Thợ Tên Mới");
    expect(success).toHaveBeenCalledWith("Đã lưu hồ sơ.");
    success.mockRestore();
    expect(root.querySelector("#sp-save").disabled).toBe(false);
  });

  it("cổng tự làm mới lịch giữa chừng: form và chữ đang gõ không bị dựng lại", async () => {
    fetchStaffSelfSetup.mockResolvedValue(setup());
    const portal = await start();
    await openProfile();

    const form = root.querySelector("#sp-profile-form");
    root.querySelector("#sp-name").value = "Đang gõ dở";
    await portal.refresh();
    await flush();

    expect(root.querySelector("#sp-profile-form")).toBe(form);
    expect(root.querySelector("#sp-name").value).toBe("Đang gõ dở");
    expect(fetchStaffSelfSetup).toHaveBeenCalledTimes(1);
  });

  it("quay lại tab lịch rồi vào lại Hồ sơ: giữ nguyên lựa chọn chưa lưu, không tải lại", async () => {
    fetchStaffSelfSetup.mockResolvedValue(setup());
    await start();
    await openProfile();
    box("srv_1").checked = true;
    box("srv_1").dispatchEvent(new Event("change", { bubbles: true }));

    root.querySelector('[data-tab="today"]').click();
    expect(root.querySelector("#sp-profile").classList.contains("sp-hidden")).toBe(true);
    await openProfile();
    expect(box("srv_1").checked).toBe(true);
    expect(fetchStaffSelfSetup).toHaveBeenCalledTimes(1);
  });

  it("server từ chối: hiện lỗi dưới nút, giữ lựa chọn; tên quá ngắn thì không gọi server", async () => {
    fetchStaffSelfSetup.mockResolvedValue(setup());
    staffUpdateMyProfile.mockRejectedValue({ code: "P0001", message: "Có dịch vụ không còn trong danh mục hoặc đang tạm ngưng.", details: "SERVICE_NOT_FOUND" });
    await start();
    await openProfile();

    box("srv_1").checked = true;
    box("srv_1").dispatchEvent(new Event("change", { bubbles: true }));
    await submit();
    const error = root.querySelector("#sp-profile-form .sp-error");
    expect(error.classList.contains("sp-hidden")).toBe(false);
    expect(error.textContent).toMatch(/tạm ngưng/);
    expect(box("srv_1").checked).toBe(true);

    staffUpdateMyProfile.mockClear();
    root.querySelector("#sp-name").value = "x";
    await submit();
    expect(staffUpdateMyProfile).not.toHaveBeenCalled();
    expect(error.textContent).toMatch(/2 đến 100/);
  });

  it("tải lỗi mạng: hiện 'Thử lại', bấm lại thì có form", async () => {
    fetchStaffSelfSetup.mockRejectedValueOnce(new TypeError("Failed to fetch")).mockResolvedValue(setup());
    await start();
    await openProfile();
    expect(root.querySelector("#sp-profile").textContent).toContain("Mất kết nối mạng");

    root.querySelector("#sp-profile-retry").click();
    await flush();
    expect(root.querySelector("#sp-profile-form")).toBeTruthy();
    expect(fetchStaffSelfSetup).toHaveBeenCalledTimes(2);
  });

  it("salon chưa có dịch vụ nào: báo rõ, vẫn lưu được tên", async () => {
    fetchStaffSelfSetup.mockResolvedValue({ staff: staffRow(), services: [], categories: [] });
    await start();
    await openProfile();
    expect(root.querySelector("#sp-profile").textContent).toContain("chưa có dịch vụ nào");
    expect(root.querySelector("#sp-save")).toBeTruthy();
  });
});
