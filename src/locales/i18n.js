/**
 * BONG BEAUTY SALON — HỆ THỐNG ĐA NGÔN NGỮ (I18N SERVICE)
 * Phạm vi: Toàn cục
 * Mục đích: Quản lý chuyển đổi ngôn ngữ EN/VI thời gian thực không cần reload trang.
 */

import { vi } from "./vi.js";
import { en } from "./en.js";

const STORAGE_LANG_KEY = "salon_app_language_v1";
const dictionaries = { vi, en };

let currentLanguage = "vi";

/**
 * Khởi tạo hệ thống i18n từ LocalStorage hoặc mặc định là 'vi'
 */
export function initI18n() {
  try {
    const saved = localStorage.getItem(STORAGE_LANG_KEY);
    if (saved && (saved === "vi" || saved === "en")) {
      currentLanguage = saved;
    } else {
      currentLanguage = "vi";
    }
  } catch (err) {
    currentLanguage = "vi";
  }
  document.documentElement.setAttribute("lang", currentLanguage);
  return currentLanguage;
}

/**
 * Lấy mã ngôn ngữ hiện tại ('vi' | 'en')
 */
export function getLocale() {
  return currentLanguage;
}

/**
 * Đổi ngôn ngữ hiện tại, lưu vào LocalStorage và phát CustomEvent
 * @param {"vi" | "en"} lang 
 */
export function setLocale(lang) {
  if (lang !== "vi" && lang !== "en") return;
  currentLanguage = lang;
  try {
    localStorage.setItem(STORAGE_LANG_KEY, lang);
  } catch (err) {
    console.warn("Không thể lưu ngôn ngữ vào LocalStorage:", err);
  }
  document.documentElement.setAttribute("lang", lang);

  // Dịch lại toàn bộ các thẻ có thuộc tính data-i18n
  translatePage();

  // Phát sự kiện toàn cục để các component phản ứng
  window.dispatchEvent(
    new CustomEvent("languageChanged", {
      detail: { language: lang }
    })
  );
}

/** Alias tương thích */
export const setLanguage = setLocale;

/**
 * Tra cứu bản dịch theo key phân cấp (ví dụ: "common.save" hoặc "booking.step1")
 * @param {string} key 
 * @param {object} params Các tham số động truyền vào nếu có
 */
export function t(key, params = {}) {
  const dict = dictionaries[currentLanguage] || dictionaries.vi;
  const fallbackDict = dictionaries.vi;

  const getNestedValue = (obj, path) => {
    return path.split(".").reduce((acc, part) => (acc && acc[part] !== undefined ? acc[part] : null), obj);
  };

  let translation = getNestedValue(dict, key) || getNestedValue(fallbackDict, key) || key;

  // Thay thế tham số {paramName} nếu có
  if (typeof translation === "string" && params && typeof params === "object") {
    Object.entries(params).forEach(([paramKey, paramVal]) => {
      translation = translation.replace(new RegExp(`{${paramKey}}`, "g"), paramVal);
    });
  }

  return translation;
}

/**
 * Tự động dịch tất cả các element trong DOM có data-i18n
 * @param {HTMLElement} root Phần tử gốc cần quét (mặc định là document)
 */
export function translatePage(root = document) {
  const elements = root.querySelectorAll("[data-i18n]");
  elements.forEach((el) => {
    const key = el.getAttribute("data-i18n");
    const attr = el.getAttribute("data-i18n-attr");
    const translation = t(key);

    if (attr) {
      el.setAttribute(attr, translation);
    } else {
      el.textContent = translation;
    }
  });
}
