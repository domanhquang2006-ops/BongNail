import { describe, it, expect, beforeEach } from "vitest";
import { draftService, DRAFT_TTL_MS } from "../src/services/draft.service.js";
import { STORAGE_KEYS } from "../src/repositories/storage.repository.js";
import { fromRow, toRow, toRemoteError, RemoteError } from "../src/repositories/remote.repository.js";

describe("draftService (bản nháp đặt lịch)", () => {
  beforeEach(() => localStorage.clear());

  const draft = {
    serviceIds: ["srv_001"], staffId: "any", date: "2026-11-04", startTime: "10:00",
    customerName: "Mai", phone: "0911222333", email: "", notes: "", idempotencyKey: "k-1",
    password: "không được lưu"
  };

  it("lưu rồi đọc lại đúng nội dung, bỏ trường lạ", () => {
    expect(draftService.save(draft, 1_000)).toBe(true);
    const loaded = draftService.load(2_000);
    expect(loaded.serviceIds).toEqual(["srv_001"]);
    expect(loaded.idempotencyKey).toBe("k-1");
    expect(loaded.password).toBeUndefined();
  });

  it("hết hạn sau 24 giờ thì bị xóa", () => {
    draftService.save(draft, 1_000);
    expect(draftService.load(1_000 + DRAFT_TTL_MS - 1)).not.toBeNull();
    expect(draftService.load(1_000 + DRAFT_TTL_MS + 1)).toBeNull();
    expect(localStorage.getItem(STORAGE_KEYS.BOOKING_DRAFT)).toBeNull();
  });

  it("bản nháp trống không được lưu và xóa bản cũ", () => {
    draftService.save(draft, 1_000);
    expect(draftService.save({ serviceIds: [], customerName: " ", phone: "" }, 2_000)).toBe(false);
    expect(draftService.load(3_000)).toBeNull();
  });

  it("JSON hỏng không làm sập, trả null", () => {
    localStorage.setItem(STORAGE_KEYS.BOOKING_DRAFT, "{không phải json");
    expect(draftService.load()).toBeNull();
  });
});

describe("mapper dữ liệu (remote.repository)", () => {
  const def = {
    table: "staff",
    fields: { id: "id", fullName: "full_name", assignedServiceIds: "assigned_service_ids", daysOff: "days_off", isDeleted: "is_deleted", createdAt: "created_at", updatedAt: "updated_at" }
  };
  const appointmentDef = {
    table: "appointments",
    fields: { id: "id", status: "status", paidAmount: "paid_amount", paymentStatus: "payment_status", bookingCode: "booking_code", createdAt: "created_at", updatedAt: "updated_at" },
    clientReadOnly: ["bookingCode", "paymentStatus", "paidAmount"]
  };

  it("fromRow: gộp cột extra và cột chuẩn", () => {
    const record = fromRow(def, { id: "s1", full_name: "Ánh", days_off: [1], extra: { name: "Ánh cũ" }, is_deleted: false });
    expect(record).toEqual({ id: "s1", fullName: "Ánh", daysOff: [1], isDeleted: false, name: "Ánh cũ" });
  });

  it("toRow insert: trường lạ vào extra, updatedAt do server quản lý", () => {
    const row = toRow(def, { id: "s1", fullName: "Ánh", legacyField: 5, updatedAt: "x" }, "insert");
    expect(row).toEqual({ id: "s1", full_name: "Ánh", extra: { legacyField: 5 } });
  });

  it("toRow update: không gửi id/createdAt và gộp extra với bản đang có", () => {
    const row = toRow(def, { id: "s1", createdAt: "x", fullName: "B", newExtra: 1 }, "update", { id: "s1", oldExtra: 9 });
    expect(row).toEqual({ full_name: "B", extra: { oldExtra: 9, newExtra: 1 } });
  });

  it("client KHÔNG BAO GIỜ gửi tiền/mã/trạng thái thanh toán của lịch hẹn", () => {
    const row = toRow(appointmentDef, { status: "confirmed", paidAmount: 999999, paymentStatus: "paid", bookingCode: "BB22222222" }, "update");
    expect(row).toEqual({ status: "confirmed" });
  });
});

describe("toRemoteError", () => {
  it("lỗi mạng => isNetwork, thông điệp thân thiện", () => {
    const err = toRemoteError(new TypeError("Failed to fetch"));
    expect(err).toBeInstanceOf(RemoteError);
    expect(err.isNetwork).toBe(true);
    expect(err.message).toMatch(/mất kết nối/i);
  });

  it("lỗi nghiệp vụ P0001 giữ nguyên thông điệp và mã chi tiết", () => {
    const err = toRemoteError({ code: "P0001", message: "Khung giờ này vừa có khách đặt trước.", details: "SLOT_TAKEN" });
    expect(err.isNetwork).toBe(false);
    expect(err.detail).toBe("SLOT_TAKEN");
    expect(err.message).toBe("Khung giờ này vừa có khách đặt trước.");
  });

  it("vi phạm EXCLUDE (23P01) và RLS (42501) có thông điệp riêng", () => {
    expect(toRemoteError({ code: "23P01", message: "x" }).message).toMatch(/trùng/i);
    expect(toRemoteError({ code: "42501", message: "permission denied" }).message).toMatch(/quyền/i);
  });

  it("không lộ thông điệp kỹ thuật với lỗi lạ", () => {
    const err = toRemoteError({ code: "XX000", message: "relation foo does not exist at character 14" });
    expect(err.message).not.toMatch(/relation/);
  });
});
