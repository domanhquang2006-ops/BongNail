/**
 * BONG BEAUTY — THANH ĐẦU CHUNG (app shell)
 * Phạm vi: trang Đội ngũ, Trang của tôi (dựng bằng mountAppHeader) và trang đặt lịch (HTML tĩnh dùng cùng class;
 * initAppHeader gắn hành vi hamburger, ngăn kéo, đổi sáng/tối cho cả hai).
 * Hành vi: dưới 1024px liên kết nằm trong ngăn kéo (hamburger); từ 1024px hiện thanh liên kết kiểu landing, logo ở giữa.
 */

import { t, translatePage, getLocale, setLocale } from "../locales/i18n.js";

export const THEME_KEY = "salon_app_theme_v1";

/** Địa chỉ landing (project riêng). Trả null khi chưa cấu hình landing riêng (URL trùng site này) để ẩn liên kết. */
export function getLandingUrl(win = window) {
  const host = win.location.hostname;
  const isDev = host === "localhost" || host === "127.0.0.1";
  const metaContent = (name) => win.document.querySelector(`meta[name="${name}"]`)?.getAttribute("content") || "";
  let url;
  if (isDev) url = win.BONG_BEAUTY_CONFIG?.landingUrlDev || metaContent("landing-url-dev") || "http://localhost:5174/";
  else url = win.BONG_BEAUTY_CONFIG?.landingUrl || metaContent("landing-url") || `${win.location.origin}/`;
  try {
    const parsed = new URL(url, win.location.origin);
    if (parsed.origin === win.location.origin) return null;
    return parsed.href;
  } catch (err) {
    return null;
  }
}

/** Icon nút đổi sáng/tối: tối hiện mặt trời, sáng hiện trăng (CSS chọn icon theo data-theme) */
export const THEME_ICONS =
  '<svg class="ah-theme-sun" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41"/></svg>' +
  '<svg class="ah-theme-moon" viewBox="0 0 24 24" aria-hidden="true"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>';

/** HTML của thanh đầu. active: "team" | "explore" | "booking" | "me" | "". */
export function appHeaderHtml({ active = "" } = {}) {
  const cur = (name) => (active === name ? ' aria-current="page"' : "");
  return `
  <header class="app-header" id="app-header">
    <div class="ah-bar">
      <nav class="ah-nav" aria-label="${t("shell.nav.main")}">
        <a class="ah-link" id="back-to-landing" href="/" data-i18n="shell.nav.home">Trang chủ</a>
        <a class="ah-link" href="/explore"${cur("explore")} data-i18n="shell.nav.explore">Khám phá</a>
        <a class="ah-link" href="/booking.html"${cur("booking")} data-i18n="shell.nav.services">Dịch vụ</a>
        <a class="ah-link" href="/team"${cur("team")} data-i18n="shell.nav.team">Đội ngũ</a>
      </nav>
      <a class="ah-logo" href="/booking.html" aria-label="BongBeauty">B</a>
      <div class="ah-actions">
        <span id="account-area" class="ah-account"></span>
        <div class="ah-tools">
          <button class="btn btn-sm btn-lang-toggle" data-action="change-lang" data-lang="vi" type="button">VI</button>
          <button class="btn btn-sm btn-lang-toggle" data-action="change-lang" data-lang="en" type="button">EN</button>
          <button class="btn btn-sm btn-lang-toggle ah-theme" data-action="toggle-theme" type="button" aria-label="${t("shell.nav.theme")}" data-i18n="shell.nav.theme" data-i18n-attr="aria-label">${THEME_ICONS}</button>
        </div>
        <button class="ah-burger" type="button" aria-expanded="false" aria-controls="ah-drawer" aria-label="${t("shell.nav.menu")}"><span></span><span></span></button>
      </div>
    </div>
    <div class="ah-drawer" id="ah-drawer" hidden>
      <a class="ah-link" data-drawer-landing href="/" data-i18n="shell.nav.home">Trang chủ</a>
      <a class="ah-link" href="/explore"${cur("explore")} data-i18n="shell.nav.explore">Khám phá</a>
      <a class="ah-link" href="/booking.html"${cur("booking")} data-i18n="shell.nav.services">Dịch vụ</a>
      <a class="ah-link" href="/team"${cur("team")} data-i18n="shell.nav.team">Đội ngũ</a>
      <a class="ah-link" href="/me"${cur("me")} data-i18n="shell.nav.myBookings">Lịch của tôi</a>
      <div class="ah-drawer-tools">
        <button class="btn btn-sm btn-lang-toggle" data-action="change-lang" data-lang="vi" type="button">VI</button>
        <button class="btn btn-sm btn-lang-toggle" data-action="change-lang" data-lang="en" type="button">EN</button>
        <button class="btn btn-sm btn-lang-toggle ah-theme" data-action="toggle-theme" type="button" aria-label="${t("shell.nav.theme")}" data-i18n="shell.nav.theme" data-i18n-attr="aria-label">${THEME_ICONS}</button>
      </div>
    </div>
  </header>`;
}

/** Đổi sáng/tối và nhớ lựa chọn */
export function toggleTheme(doc = document) {
  const next = doc.documentElement.dataset.theme === "light" ? "dark" : "light";
  doc.documentElement.dataset.theme = next;
  try {
    localStorage.setItem(THEME_KEY, next);
  } catch (err) {
    /* trình duyệt chặn lưu: chỉ đổi lần này */
  }
  return next;
}

/** Áp dụng chủ đề đã lưu (hoặc theo hệ điều hành) trước khi vẽ để không nháy màu */
export function applySavedTheme(doc = document) {
  let theme = "dark";
  try {
    const saved = localStorage.getItem(THEME_KEY);
    if (saved === "light" || saved === "dark") theme = saved;
    else if (window.matchMedia && window.matchMedia("(prefers-color-scheme: light)").matches) theme = "light";
  } catch (err) {
    /* giữ mặc định tối */
  }
  doc.documentElement.dataset.theme = theme;
}

/** Gắn hành vi cho thanh đầu đã có trong DOM (idempotent). */
export function initAppHeader(root = document) {
  const header = root.getElementById ? root.getElementById("app-header") : root.querySelector("#app-header");
  if (!header || header.dataset.ready === "1") return header;
  header.dataset.ready = "1";

  const burger = header.querySelector(".ah-burger");
  const drawer = header.querySelector("#ah-drawer");
  const setOpen = (open) => {
    if (!burger || !drawer) return;
    burger.setAttribute("aria-expanded", String(open));
    burger.setAttribute("aria-label", t(open ? "shell.nav.closeMenu" : "shell.nav.menu"));
    drawer.hidden = !open;
  };
  burger?.addEventListener("click", () => setOpen(burger.getAttribute("aria-expanded") !== "true"));
  drawer?.addEventListener("click", (e) => {
    if (e.target.closest("a, button[data-open-lookup]")) setOpen(false);
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && burger?.getAttribute("aria-expanded") === "true") {
      setOpen(false);
      burger.focus();
    }
  });
  window.matchMedia?.("(min-width: 1024px)").addEventListener?.("change", (e) => e.matches && setOpen(false));

  header.querySelectorAll('[data-action="toggle-theme"]').forEach((btn) => btn.addEventListener("click", () => toggleTheme()));
  // Ngăn kéo trên trang đặt lịch: mục "Lịch của tôi" mở hộp thoại có sẵn của trang
  header.querySelectorAll("[data-open-lookup]").forEach((btn) =>
    btn.addEventListener("click", () => document.getElementById("btn-open-lookup")?.click())
  );

  // Liên kết "Trang chủ" trỏ landing riêng; chưa cấu hình landing thì ẩn (tránh tự trỏ về chính site)
  const landing = getLandingUrl();
  [header.querySelector("#back-to-landing"), header.querySelector("[data-drawer-landing]")].forEach((a) => {
    if (!a) return;
    if (landing) a.href = landing;
    else a.hidden = true;
  });

  header.querySelectorAll('[data-action="change-lang"]').forEach((btn) => {
    btn.classList.toggle("btn-primary", btn.getAttribute("data-lang") === getLocale());
  });
  return header;
}

/** Dựng thanh đầu vào #app-header-root (hoặc đầu body), dịch chữ, gắn hành vi. */
export function mountAppHeader({ active = "", host = document.getElementById("app-header-root") } = {}) {
  if (!host) return null;
  host.innerHTML = appHeaderHtml({ active });
  translatePage(host);
  return initAppHeader(document);
}

export { setLocale };

/* Trang có thanh đầu viết sẵn trong HTML (trang đặt lịch): tự gắn hành vi khi DOM sẵn sàng */
if (typeof document !== "undefined") {
  const auto = () => initAppHeader(document);
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", auto);
  else auto();
}
