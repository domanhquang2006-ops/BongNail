/**
 * BONG BEAUTY SALON — GIAO DIỆN "VOUCHER CỦA TÔI" (trang đặt lịch)
 * Mục đích: hộp thoại liệt kê ví voucher của khách (dùng được trước, rồi đã dùng/hết hạn) kèm điều kiện áp dụng.
 * Dựng bằng DOM API (textContent) vì tên/mô tả voucher do admin nhập => không có nguy cơ XSS.
 */

import { modal } from "../components/modal.js";
import { describeVoucher, VOUCHER_STATE_LABELS } from "../services/voucher.service.js";

function el(tag, props = {}, children = []) {
  const node = document.createElement(tag);
  Object.entries(props).forEach(([key, value]) => {
    if (key === "style") node.setAttribute("style", value);
    else if (key === "class") node.className = value;
    else if (key === "text") node.textContent = value;
    else node.setAttribute(key, value);
  });
  children.forEach((child) => child && node.appendChild(child));
  return node;
}

/** @param {Array<object>} vouchers kết quả voucherService.loadWallet().vouchers */
export function openVoucherWallet(vouchers) {
  const root = el("div", { class: "auth-dialog", id: "voucher-wallet" });

  if (!vouchers.length) {
    root.appendChild(el("p", { class: "text-muted", style: "text-align: center; padding: var(--space-4);", text: "Bạn chưa có voucher nào. Voucher ưu đãi của salon sẽ xuất hiện ở đây." }));
  }

  vouchers.forEach((v) => {
    const usable = v.state === "usable";
    root.appendChild(
      el(
        "article",
        {
          class: "voucher-card",
          "data-code": v.code,
          style: `border: 1px solid ${usable ? "var(--lux-gold)" : "var(--color-gray-300, #d4d4d8)"}; border-radius: var(--radius-md); padding: var(--space-3); margin-bottom: var(--space-3); opacity: ${usable ? 1 : 0.6};`
        },
        [
          el("div", { style: "display: flex; justify-content: space-between; align-items: center; gap: var(--space-2);" }, [
            el("strong", { text: v.name }),
            el("span", { class: `badge ${usable ? "badge-confirmed" : "badge-cancelled"}`, text: VOUCHER_STATE_LABELS[v.state] || v.state })
          ]),
          el("div", { style: "font-family: monospace; letter-spacing: 0.06em; margin: 4px 0;", text: v.code }),
          v.description ? el("div", { style: "font-size: var(--font-size-sm);", text: v.description }) : null,
          el("div", { class: "text-muted", style: "font-size: var(--font-size-xs); margin-top: 4px;", text: describeVoucher(v) })
        ]
      )
    );
  });

  return modal.open({
    title: "🎟 Voucher của tôi",
    content: root,
    actions: [{ label: "Đóng", className: "btn btn-luxury-gold" }]
  });
}
