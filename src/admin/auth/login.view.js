/**
 * BONG BEAUTY SALON — MÀN HÌNH ĐĂNG NHẬP ADMIN
 * Phạm vi: Khu vực Quản trị, chỉ chế độ Supabase.
 * Mục đích: bảo vệ toàn bộ Admin SPA. Chưa đăng nhập (hoặc tài khoản không có quyền quản trị) thì chỉ thấy màn này.
 * Dựng bằng DOM API (textContent) nên không có nguy cơ XSS.
 */

import { getSession, signIn, signOut, getMyProfile, homePathForRole } from "../../lib/auth.js";

function el(tag, props = {}, children = []) {
  const node = document.createElement(tag);
  Object.entries(props).forEach(([key, value]) => {
    if (key === "style") node.setAttribute("style", value);
    else if (key === "class") node.className = value;
    else if (key === "text") node.textContent = value;
    else node.setAttribute(key, value);
  });
  children.forEach((child) => node.appendChild(child));
  return node;
}

/**
 * Bảo đảm có phiên quản trị hợp lệ. Resolve true khi đã đăng nhập đúng quyền admin.
 * @param {HTMLElement} rootEl phần tử gốc (#admin-app)
 * @param {(url: string) => void} [navigate] chuyển trang (mặc định window.location.replace; test truyền hàm giả)
 * @returns {Promise<boolean>}
 */
export async function requireAdminSession(rootEl, navigate = (url) => window.location.replace(url)) {
  const session = await getSession();
  const profile = session ? await getMyProfile(session) : null;
  if (profile?.role === "admin") return true;

  // Đã đăng nhập nhưng không phải admin: đưa thẳng tới giao diện của vai trò đó (thợ -> /staff/, khách -> đặt lịch)
  if (profile) {
    navigate(homePathForRole(profile.role));
    return new Promise(() => {}); // đứng yên tới khi trình duyệt chuyển trang
  }

  return new Promise((resolve) => {
    const notAdmin = Boolean(session);
    rootEl.innerHTML = "";

    const title = el("h1", { text: "BongBeauty Admin", style: "font-size: var(--font-size-xl); margin: 0 0 var(--space-1); text-align: center;" });
    const subtitle = el("p", {
      text: notAdmin
        ? "Tài khoản này không có quyền quản trị. Vui lòng đăng xuất và dùng tài khoản được cấp quyền."
        : "Đăng nhập để quản lý lịch hẹn và dữ liệu salon.",
      style: "font-size: var(--font-size-sm); color: var(--color-gray-500); text-align: center; margin: 0 0 var(--space-4);"
    });

    const error = el("p", {
      role: "alert",
      class: "d-none",
      style: "color: var(--color-error); font-size: var(--font-size-sm); margin: 0 0 var(--space-3);"
    });

    let card;
    if (notAdmin) {
      const logoutBtn = el("button", { type: "button", class: "btn btn-primary btn-block", text: "Đăng xuất" });
      logoutBtn.addEventListener("click", async () => {
        await signOut();
        window.location.reload();
      });
      // Chỉ còn tới đây khi có phiên nhưng chưa đọc được hồ sơ (ví dụ mất mạng): cho đăng xuất để thử lại
      card = el("div", { class: "login-card", style: cardStyle() }, [title, subtitle]);
      card.appendChild(logoutBtn);
    } else {
      const emailInput = el("input", { id: "login-email", type: "email", class: "form-control", autocomplete: "username", required: "required" });
      const passInput = el("input", { id: "login-password", type: "password", class: "form-control", autocomplete: "current-password", required: "required" });
      const submit = el("button", { type: "submit", class: "btn btn-primary btn-block", text: "Đăng nhập" });

      const group = (labelText, forId, input) =>
        el("div", { class: "form-group", style: "margin-bottom: var(--space-3);" }, [
          el("label", { class: "form-label", for: forId, text: labelText }),
          input
        ]);

      const form = el("form", { novalidate: "novalidate" }, [
        group("Email", "login-email", emailInput),
        group("Mật khẩu", "login-password", passInput),
        error,
        submit
      ]);

      form.addEventListener("submit", async (e) => {
        e.preventDefault();
        error.classList.add("d-none");
        if (!emailInput.value.trim() || !passInput.value) {
          error.textContent = "Vui lòng nhập email và mật khẩu.";
          error.classList.remove("d-none");
          return;
        }
        submit.disabled = true;
        submit.textContent = "Đang đăng nhập...";
        const result = await signIn(emailInput.value, passInput.value);
        if (result.success) {
          const fresh = await getSession();
          const freshProfile = fresh ? await getMyProfile(fresh) : null;
          if (freshProfile?.role === "admin") {
            resolve(true);
            return;
          }
          // Đăng nhập đúng nhưng không phải admin: đưa tới giao diện của vai trò đó (thợ -> /staff/, khách -> đặt lịch)
          window.location.assign(homePathForRole(freshProfile?.role));
          return;
        }
        error.textContent = result.message;
        error.classList.remove("d-none");
        submit.disabled = false;
        submit.textContent = "Đăng nhập";
        passInput.value = "";
        passInput.focus();
      });

      card = el("div", { class: "login-card", style: cardStyle() }, [title, subtitle, form]);
      setTimeout(() => emailInput.focus(), 0);
    }

    rootEl.appendChild(
      el("div", { style: "min-height: 100vh; display: flex; align-items: center; justify-content: center; padding: var(--space-4);" }, [card])
    );
  });
}

function cardStyle() {
  return "width: 100%; max-width: 380px; background: #fff; border: 1px solid var(--color-gray-200); border-radius: var(--radius-lg); padding: var(--space-6); box-shadow: var(--shadow-md, 0 8px 24px rgba(0,0,0,.08));";
}
