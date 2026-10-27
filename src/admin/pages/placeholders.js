/**
 * BONG BEAUTY SALON — PLACEHOLDER MIGRATION PAGE MODULES (STEP A)
 * Phạm vi: Các trang Admin đang chờ di trú ở STEP B
 * Mục đích:
 *   - Cho phép Router chuyển đổi qua lại giữa Dashboard và 5 trang Admin ngay trong STEP A.
 *   - Chứng minh rõ ràng: Sidebar và Header giữ nguyên DOM node, không reload trang, chỉ Page Outlet thay đổi.
 *   - Sẵn sàng được thay thế bằng mã nguồn đầy đủ ở STEP B sau khi mày phê duyệt STEP A.
 */

export function createPlaceholderPageModule(name, title, icon) {
  let abortController = null;

  return {
    getTitle: () => `${title} — BongBeauty Admin`,
    mount: (outlet, context) => {
      abortController = new AbortController();
      outlet.innerHTML = `
        <div style="padding: var(--space-8); max-width: 800px; margin: 0 auto; text-align: center;">
          <div style="font-size: 3.5rem; margin-bottom: var(--space-3);" aria-hidden="true">${icon}</div>
          <h2 style="font-size: var(--font-size-2xl); margin-bottom: var(--space-2); color: var(--color-charcoal-dark);">${title}</h2>
          <div style="background: #FEF3C7; border: 1px solid #F59E0B; border-radius: var(--radius-md); padding: var(--space-4); margin: var(--space-6) 0; color: #92400E; text-align: left; font-size: var(--font-size-sm); line-height: 1.6;">
            <strong>✨ Kiểm chứng kiến trúc SPA (STEP A):</strong>
            <ul style="margin: var(--space-2) 0 0 var(--space-4); padding: 0;">
              <li>Sidebar và Header bên cạnh <strong>hoàn toàn giữ nguyên DOM node</strong>, không bị reload hay giật nháy!</li>
              <li>Thanh URL đã chuyển sang <code>${context.pathname}</code> mà không có full-page reload.</li>
              <li>Trang này sẽ được di chuyển toàn bộ logic nghiệp vụ CRUD vào đây ngay trong <strong>STEP B</strong>.</li>
            </ul>
          </div>
          <div class="d-flex justify-center" style="gap: var(--space-3);">
            <a href="/admin" class="btn btn-primary">&larr; Quay lại Bảng điều khiển</a>
            <a href="/admin/index.html" class="btn btn-outline">Kiểm tra link legacy .html</a>
          </div>
        </div>
      `;
    },
    unmount: () => {
      if (abortController) {
        abortController.abort();
        abortController = null;
      }
    }
  };
}

export const appointmentsPageModule = createPlaceholderPageModule("appointments", "Quản lý Lịch hẹn", "📅");
export const categoriesPageModule = createPlaceholderPageModule("categories", "Quản lý Danh mục", "🏷️");
export const servicesPageModule = createPlaceholderPageModule("services", "Quản lý Dịch vụ", "💆‍♀️");
export const staffPageModule = createPlaceholderPageModule("staff", "Quản lý Nhân viên", "👩‍💼");
export const customersPageModule = createPlaceholderPageModule("customers", "Quản lý Khách hàng", "👥");
