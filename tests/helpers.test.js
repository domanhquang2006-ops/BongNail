import { describe, it, expect } from "vitest";
import {
  normalizePhone,
  generateBookingCode,
  BOOKING_CODE_PATTERN,
  getSalonNow,
  dayOfWeekOf,
  guardAsyncMethods,
  generateIdempotencyKey,
  isSameSiteUrl
} from "../src/utils/helpers.js";

describe("normalizePhone", () => {
  it("bỏ khoảng trắng, dấu chấm, gạch ngang", () => {
    expect(normalizePhone("0911 222 333")).toBe("0911222333");
    expect(normalizePhone("0911.222.333")).toBe("0911222333");
    expect(normalizePhone("0911-222-333")).toBe("0911222333");
  });

  it("đổi +84 / 84 về 0", () => {
    expect(normalizePhone("+84911222333")).toBe("0911222333");
    expect(normalizePhone("84911222333")).toBe("0911222333");
  });

  it("an toàn với giá trị rỗng", () => {
    expect(normalizePhone(null)).toBe("");
    expect(normalizePhone(undefined)).toBe("");
  });
});

describe("generateBookingCode", () => {
  it("đúng định dạng BB + 6 ký tự (không 0 1 I L O), không có dấu gạch", () => {
    for (let i = 0; i < 500; i++) {
      const code = generateBookingCode();
      expect(code).toMatch(BOOKING_CODE_PATTERN);
      expect(code).not.toContain("-");
    }
  });

  it("hầu như không trùng nhau", () => {
    const codes = new Set(Array.from({ length: 2000 }, () => generateBookingCode()));
    expect(codes.size).toBeGreaterThan(1990);
  });
});

describe("thời gian theo giờ salon (Asia/Ho_Chi_Minh)", () => {
  it("23:30 UTC = 06:30 sáng ngày hôm sau ở Việt Nam", () => {
    const now = getSalonNow(new Date("2026-11-03T23:30:00Z"));
    expect(now.date).toBe("2026-11-04");
    expect(now.minutes).toBe(6 * 60 + 30);
  });

  it("dayOfWeekOf không phụ thuộc múi giờ trình duyệt", () => {
    expect(dayOfWeekOf("2026-11-04")).toBe(3); // thứ Tư
    expect(dayOfWeekOf("2026-11-08")).toBe(0); // Chủ nhật
    expect(dayOfWeekOf("2026-11-09")).toBe(1); // thứ Hai
  });
});

describe("guardAsyncMethods (chống bấm đúp)", () => {
  it("lần gọi thứ hai khi lần một chưa xong bị bỏ qua", async () => {
    let calls = 0;
    class Page {
      async save() {
        calls += 1;
        await new Promise((resolve) => setTimeout(resolve, 20));
        return "done";
      }
    }
    guardAsyncMethods(Page.prototype, ["save"]);
    const page = new Page();
    const [first, second] = await Promise.all([page.save(), page.save()]);
    expect(calls).toBe(1);
    expect(first).toBe("done");
    expect(second).toBeUndefined();
    await page.save(); // xong rồi thì gọi lại được
    expect(calls).toBe(2);
  });
});

describe("isSameSiteUrl (ẩn nút Về trang chủ khi không có landing riêng)", () => {
  const origin = "https://app.example.com";

  it("đường dẫn tương đối và cùng origin là cùng site", () => {
    expect(isSameSiteUrl("/", origin)).toBe(true);
    expect(isSameSiteUrl("https://app.example.com/", origin)).toBe(true);
    expect(isSameSiteUrl("/booking.html", origin)).toBe(true);
  });

  it("domain/cổng khác là landing riêng", () => {
    expect(isSameSiteUrl("https://bongnail.vn/", origin)).toBe(false);
    expect(isSameSiteUrl("http://localhost:5174/", "http://localhost:5000")).toBe(false);
  });
});

describe("generateIdempotencyKey", () => {
  it("mỗi lần một khóa khác nhau", () => {
    expect(generateIdempotencyKey()).not.toBe(generateIdempotencyKey());
  });
});
