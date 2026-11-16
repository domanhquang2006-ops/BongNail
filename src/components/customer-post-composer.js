/**
 * BONG BEAUTY SALON — CUSTOMER POST COMPOSER (khách đăng bài về một dịch vụ đã dùng, kèm đánh giá sao)
 * Phạm vi: Tầng Giao diện (UI Component), chỉ chế độ Supabase.
 * Quy tắc (server kiểm tra thật): chỉ dịch vụ trong lịch ĐÃ HOÀN THÀNH của chính mình; bắt buộc có ảnh và số sao;
 * mỗi dịch vụ một bài. Bài hiện trên hồ sơ công khai của thợ đã thực hiện dịch vụ.
 */

import { modal } from "./modal.js";
import { toast } from "./toast.js";
import { createStarInput } from "./star-rating.js";
import { socialService, CAPTION_MAX } from "../services/social.service.js";
import { escapeHtml } from "../utils/helpers.js";

/**
 * @param {{ item: { appointmentId: string, serviceId: string, serviceName: string, staffName?: string, bookingCode?: string, halfStars?: number|null },
 *   userId: string, onPosted?: (post: object) => void }} opts
 */
export function openPostComposer({ item, userId, onPosted = () => {} }) {
  const root = document.createElement("div");
  root.innerHTML = `
    <p style="margin: 0 0 10px; font-size: 14px;">
      Dịch vụ: <strong>${escapeHtml(item.serviceName)}</strong>${item.staffName ? ` · Thợ ${escapeHtml(item.staffName)}` : ""}
      ${item.bookingCode ? `<span style="opacity: .7;"> · Lịch ${escapeHtml(item.bookingCode)}</span>` : ""}
    </p>
    <label style="display: block; font-size: 13px; margin-bottom: 4px;" for="cpc-file">Ảnh (bắt buộc)</label>
    <input id="cpc-file" type="file" accept="image/jpeg,image/png,image/webp" style="width: 100%;">
    <img id="cpc-preview" alt="" hidden style="max-width: 100%; max-height: 220px; border-radius: 10px; margin-top: 8px; object-fit: cover;">
    <div style="margin-top: 12px; font-size: 13px;">Đánh giá của bạn (bắt buộc)</div>
    <div id="cpc-stars" style="margin: 4px 0 10px;"></div>
    <label style="display: block; font-size: 13px; margin-bottom: 4px;" for="cpc-caption">Chia sẻ cảm nhận</label>
    <textarea id="cpc-caption" rows="3" maxlength="${CAPTION_MAX}" style="width: 100%; box-sizing: border-box; padding: 8px 10px; border: 1px solid rgba(128,128,128,.45); border-radius: 8px; background: transparent; color: inherit; font: inherit;"></textarea>
    <div id="cpc-count" style="font-size: 12px; opacity: .7; text-align: right;">0/${CAPTION_MAX} ký tự</div>
    <p id="cpc-error" role="alert" hidden style="color: var(--color-error, #B91C1C); font-size: 13px; margin: 6px 0 0;"></p>
    <div style="text-align: right; margin-top: 10px;"><button type="button" class="btn btn-luxury-gold" id="cpc-submit">Đăng bài</button></div>
    <p style="font-size: 12px; opacity: .7; margin: 10px 0 0;">Bài hiện công khai trên hồ sơ của thợ, kèm tên gọi của bạn và đánh giá. Mỗi dịch vụ chỉ đăng một bài.</p>`;

  let file = null;
  let halfStars = Number(item.halfStars) || 0;
  const q = (id) => root.querySelector(id);
  const error = q("#cpc-error");
  const submit = q("#cpc-submit");
  const showError = (msg) => {
    error.textContent = msg || "";
    error.hidden = !msg;
  };

  q("#cpc-stars").appendChild(createStarInput({ value: halfStars, label: `Đánh giá ${item.serviceName}`, onChange: (n) => { halfStars = n; } }).root);
  q("#cpc-caption").addEventListener("input", (e) => {
    q("#cpc-count").textContent = `${e.target.value.length}/${CAPTION_MAX} ký tự`;
  });
  q("#cpc-file").addEventListener("change", (e) => {
    file = e.target.files?.[0] || null;
    const preview = q("#cpc-preview");
    if (preview.src) URL.revokeObjectURL(preview.src);
    preview.hidden = !file;
    if (file) preview.src = URL.createObjectURL(file);
  });

  submit.addEventListener("click", async () => {
    showError("");
    if (!file) return showError("Hãy chọn một ảnh để đăng.");
    if (!halfStars) return showError("Vui lòng chọn số sao đánh giá.");
    submit.disabled = true;
    submit.textContent = "Đang đăng...";
    const res = await socialService.createCustomerPost({
      userId,
      appointmentId: item.appointmentId,
      serviceId: item.serviceId,
      file,
      caption: q("#cpc-caption").value,
      halfStars
    });
    submit.disabled = false;
    submit.textContent = "Đăng bài";
    if (!res.success) return showError(res.message || "Không đăng được bài lúc này. Vui lòng thử lại.");
    toast.success("Đã đăng bài. Mọi người thấy ngay trên hồ sơ của thợ.");
    modal.closeAll();
    onPosted(res.post);
  });

  modal.open({ title: "Đăng bài về dịch vụ", content: root, actions: [] });
}
