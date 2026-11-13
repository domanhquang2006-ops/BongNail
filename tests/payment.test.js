import { describe, it, expect } from "vitest";
import { buildQrUrl, computeDepositAmount, describePayment, formatCountdown, isPaymentEnabled, paymentSetupWarning } from "../src/services/payment.service.js";

describe("paymentSetupWarning (nhắc Admin)", () => {
  it("đã bật đủ thì không nhắc", () => {
    expect(paymentSetupWarning({ depositPercent: 50, bankName: "MBBank", bankAccount: "0123456789" })).toBe("");
  });

  it("thiếu ngân hàng/số tài khoản/tỷ lệ cọc thì nêu đúng phần còn thiếu", () => {
    expect(paymentSetupWarning({ depositPercent: 50, bankName: "", bankAccount: "" })).toContain("thiếu tên ngân hàng, số tài khoản");
    expect(paymentSetupWarning({ depositPercent: 50, bankName: "MBBank", bankAccount: "  " })).toContain("thiếu số tài khoản");
    expect(paymentSetupWarning({ depositPercent: 0, bankName: "MBBank", bankAccount: "0123456789" })).toContain("tỷ lệ cọc lớn hơn 0");
    expect(paymentSetupWarning({})).toContain("không bị yêu cầu cọc");
  });
});

describe("computeDepositAmount (cùng công thức làm tròn với create_booking ở server)", () => {
  it("làm tròn LÊN 1.000 ₫ và không vượt tổng", () => {
    expect(computeDepositAmount(250000, 50)).toBe(125000);
    expect(computeDepositAmount(230000, 30)).toBe(69000);
    expect(computeDepositAmount(125000, 30)).toBe(38000); // 37.500 làm tròn lên
    expect(computeDepositAmount(125000, 50)).toBe(63000); // 62.500 làm tròn lên
    expect(computeDepositAmount(1500, 100)).toBe(1500); // không vượt tổng
    expect(computeDepositAmount(500, 50)).toBe(500); // làm tròn lên 1.000 nhưng bị chặn bởi tổng
  });

  it("đầu vào không hợp lệ ra 0", () => {
    expect(computeDepositAmount(0, 50)).toBe(0);
    expect(computeDepositAmount(250000, 0)).toBe(0);
    expect(computeDepositAmount(undefined, undefined)).toBe(0);
  });
});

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
