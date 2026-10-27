import { describe, it, expect } from "vitest";
import { buildQrUrl, describePayment, formatCountdown, isPaymentEnabled } from "../src/services/payment.service.js";

describe("isPaymentEnabled", () => {
  it("cần đủ tỷ lệ cọc > 0, ngân hàng và số tài khoản", () => {
    expect(isPaymentEnabled({ depositPercent: 30, bankName: "MBBank", bankAccount: "0123456789" })).toBe(true);
    expect(isPaymentEnabled({ depositPercent: 0, bankName: "MBBank", bankAccount: "0123456789" })).toBe(false);
    expect(isPaymentEnabled({ depositPercent: 30, bankName: "", bankAccount: "0123456789" })).toBe(false);
    expect(isPaymentEnabled({ depositPercent: 30, bankName: "MBBank", bankAccount: "  " })).toBe(false);
    expect(isPaymentEnabled({})).toBe(false);
  });
});

describe("buildQrUrl (SePay VietQR)", () => {
  it("dựng đúng các tham số acc, bank, amount, des", () => {
    const url = new URL(buildQrUrl({ bankName: "MBBank", bankAccount: "0123456789", amount: 75000, content: "BB7K3QX2" }));
    expect(url.origin + url.pathname).toBe("https://qr.sepay.vn/img");
    expect(url.searchParams.get("acc")).toBe("0123456789");
    expect(url.searchParams.get("bank")).toBe("MBBank");
    expect(url.searchParams.get("amount")).toBe("75000");
    expect(url.searchParams.get("des")).toBe("BB7K3QX2");
  });

  it("làm tròn và không cho số tiền âm; mã hóa ký tự đặc biệt", () => {
    const url = new URL(buildQrUrl({ bankName: "A&B", bankAccount: "1", amount: -5.4, content: "x y" }));
    expect(url.searchParams.get("amount")).toBe("0");
    expect(url.searchParams.get("bank")).toBe("A&B");
    expect(url.searchParams.get("des")).toBe("x y");
  });
});

describe("describePayment", () => {
  const now = new Date("2026-11-04T05:00:00Z").getTime();
  const base = { depositAmount: 75000, paidAmount: 0, totalPrice: 250000, status: "pending", paymentStatus: "unpaid" };

  it("không cọc => none", () => {
    expect(describePayment({ ...base, depositAmount: 0 }, now).state).toBe("none");
  });

  it("còn hạn giữ chỗ => awaiting kèm thời gian còn lại", () => {
    const pay = describePayment({ ...base, paymentExpiresAt: new Date(now + 90_000).toISOString() }, now);
    expect(pay.state).toBe("awaiting");
    expect(pay.msLeft).toBe(90_000);
    expect(pay.remaining).toBe(75000);
  });

  it("quá hạn => expired", () => {
    expect(describePayment({ ...base, paymentExpiresAt: new Date(now - 1000).toISOString() }, now).state).toBe("expired");
  });

  it("đã nhận một phần chưa đủ cọc => underpaid, báo còn thiếu", () => {
    const pay = describePayment({ ...base, paidAmount: 50000, paymentExpiresAt: new Date(now + 1000).toISOString() }, now);
    expect(pay.state).toBe("underpaid");
    expect(pay.remaining).toBe(25000);
  });

  it("đủ cọc / đủ tiền", () => {
    expect(describePayment({ ...base, paidAmount: 75000, paymentStatus: "partially_paid", status: "confirmed" }, now).state).toBe("deposit_paid");
    expect(describePayment({ ...base, paidAmount: 250000, paymentStatus: "paid", status: "confirmed" }, now).state).toBe("paid");
  });

  it("lịch hủy: chưa có tiền => expired, đã có tiền => cancelled (cần hoàn)", () => {
    expect(describePayment({ ...base, status: "cancelled" }, now).state).toBe("expired");
    expect(describePayment({ ...base, status: "cancelled", paidAmount: 75000 }, now).state).toBe("cancelled");
  });
});

describe("formatCountdown", () => {
  it("định dạng mm:ss, không âm", () => {
    expect(formatCountdown(0)).toBe("00:00");
    expect(formatCountdown(59_000)).toBe("00:59");
    expect(formatCountdown(15 * 60_000)).toBe("15:00");
    expect(formatCountdown(-500)).toBe("00:00");
  });
});
