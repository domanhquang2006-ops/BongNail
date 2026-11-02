/**
 * Ảnh (Pha 7A): kiểm tra file, kích thước, đường dẫn và URL công khai. Không cần Supabase hay canvas.
 */
import { describe, it, expect } from "vitest";
import {
  validateImageFile,
  fitDimensions,
  servicePath,
  staffAvatarPath,
  isStoragePath,
  publicMediaUrl,
  resolveImageUrl,
  MAX_SOURCE_BYTES
} from "../src/services/media.service.js";

const file = (type, size = 1000) => ({ type, size });

describe("validateImageFile", () => {
  it("nhận JPG, PNG, WebP; từ chối loại khác và file quá lớn", () => {
    expect(validateImageFile(file("image/jpeg"))).toBe("");
    expect(validateImageFile(file("image/png"))).toBe("");
    expect(validateImageFile(file("image/webp"))).toBe("");
    expect(validateImageFile(file("application/pdf"))).toMatch(/JPG, PNG hoặc WebP/);
    expect(validateImageFile(file("image/gif"))).toMatch(/JPG, PNG hoặc WebP/);
    expect(validateImageFile(file("image/jpeg", MAX_SOURCE_BYTES + 1))).toMatch(/10 MB/);
    expect(validateImageFile(null)).toMatch(/Chưa chọn ảnh/);
  });
});

describe("fitDimensions", () => {
  it("thu nhỏ theo cạnh dài nhất, giữ tỉ lệ, không phóng to ảnh nhỏ", () => {
    expect(fitDimensions(1600, 800, 800)).toEqual({ width: 800, height: 400 });
    expect(fitDimensions(600, 1200, 800)).toEqual({ width: 400, height: 800 });
    expect(fitDimensions(300, 200, 800)).toEqual({ width: 300, height: 200 });
    expect(fitDimensions(0, 0, 800)).toEqual({ width: 0, height: 0 });
  });
});

describe("đường dẫn ảnh", () => {
  it("ảnh dịch vụ nằm trong services/, có dấu thời gian", () => {
    expect(servicePath(123)).toBe("services/123.webp");
  });

  it("ảnh thợ nằm trong thư mục riêng staff/<mã thợ>/", () => {
    expect(staffAvatarPath("stf_001", 9)).toBe("staff/stf_001/avatar-9.webp");
    expect(() => staffAvatarPath("../etc", 1)).toThrow();
    expect(() => staffAvatarPath("stf_001/../x", 1)).toThrow();
    expect(() => staffAvatarPath("", 1)).toThrow();
  });
});

describe("nhận diện và chuyển đường dẫn thành URL", () => {
  it("đường dẫn bucket khác URL và file assets/", () => {
    expect(isStoragePath("services/1.webp")).toBe(true);
    expect(isStoragePath("https://x.test/a.jpg")).toBe(false);
    expect(isStoragePath("assets/images/services/a.jpg")).toBe(false);
    expect(isStoragePath("data:image/png;base64,AAA")).toBe(false);
    expect(isStoragePath("")).toBe(false);
  });

  it("URL công khai đúng định dạng Storage, mã hóa từng đoạn", () => {
    expect(publicMediaUrl("staff/stf_001/avatar-9.webp", "https://abc.supabase.co/")).toBe(
      "https://abc.supabase.co/storage/v1/object/public/media/staff/stf_001/avatar-9.webp"
    );
    expect(publicMediaUrl("services/a b.webp", "https://abc.supabase.co")).toContain("services/a%20b.webp");
    expect(publicMediaUrl("services/1.webp", "")).toBe("");
  });

  it("resolveImageUrl: đường dẫn bucket đổi thành URL; URL giữ nguyên; assets/ thành đường dẫn gốc site", () => {
    const base = "https://abc.supabase.co";
    expect(resolveImageUrl("services/1.webp", base)).toBe(`${base}/storage/v1/object/public/media/services/1.webp`);
    expect(resolveImageUrl("https://img.test/x.jpg", base)).toBe("https://img.test/x.jpg");
    expect(resolveImageUrl("data:image/png;base64,AAA", base)).toBe("data:image/png;base64,AAA");
    expect(resolveImageUrl("assets/images/services/a.jpg", base)).toBe("/assets/images/services/a.jpg");
    expect(resolveImageUrl("", base)).toBe("");
  });
});
