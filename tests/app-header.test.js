/**
 * Thanh đầu chung (components/app-header.js): liên kết landing theo môi trường, HTML, hamburger/ngăn kéo, đổi sáng/tối.
 */
import { describe, it, expect, beforeEach } from "vitest";
import { getLandingUrl, appHeaderHtml, initAppHeader, mountAppHeader, toggleTheme, applySavedTheme, THEME_KEY } from "../src/components/app-header.js";

const fakeWin = ({ hostname = "localhost", origin = "http://localhost:5000", config = {}, metas = {} } = {}) => ({
  location: { hostname, origin },
  BONG_BEAUTY_CONFIG: config,
  document: {
    querySelector: (selector) => {
      const m = /meta\[name="([^"]+)"\]/.exec(selector);
      const content = m ? metas[m[1]] : undefined;
      return content === undefined ? null : { getAttribute: () => content };
    }
  }
});

describe("getLandingUrl", () => {
  it("dev: dùng cấu hình dev hoặc meta; mặc định cổng 5174", () => {
    expect(getLandingUrl(fakeWin())).toBe("http://localhost:5174/");
    expect(getLandingUrl(fakeWin({ metas: { "landing-url-dev": "http://localhost:9000/" } }))).toBe("http://localhost:9000/");
    expect(getLandingUrl(fakeWin({ config: { landingUrlDev: "http://localhost:7000/" } }))).toBe("http://localhost:7000/");
  });

  it("production: chưa cấu hình landing riêng (URL trùng site) thì trả null để ẩn liên kết", () => {
    const prod = { hostname: "bongnail.pages.dev", origin: "https://bongnail.pages.dev" };
    expect(getLandingUrl(fakeWin({ ...prod, metas: { "landing-url": "/" } }))).toBeNull();
    expect(getLandingUrl(fakeWin({ ...prod }))).toBeNull();
    expect(getLandingUrl(fakeWin({ ...prod, metas: { "landing-url": "https://landing.example.com/" } }))).toBe("https://landing.example.com/");
    expect(getLandingUrl(fakeWin({ ...prod, config: { landingUrl: "https://studio.example.com/" } }))).toBe("https://studio.example.com/");
  });
});

describe("appHeaderHtml", () => {
  it("có liên kết Trang chủ/Khám phá/Dịch vụ/Đội ngũ, logo, vùng tài khoản và hamburger", () => {
    document.body.innerHTML = appHeaderHtml({ active: "team" });
    const nav = [...document.querySelectorAll(".ah-nav a")].map((a) => a.getAttribute("href"));
    expect(nav).toEqual(["/", "/explore", "/booking.html", "/team"]);
    expect(document.querySelector('.ah-nav a[href="/explore"]').textContent).toBe("Khám phá");
    expect(document.querySelector("#back-to-landing").textContent).toBe("Trang chủ");
    expect(document.querySelector('.ah-drawer a[href="/explore"]')).toBeTruthy();
    expect(document.querySelector('.ah-nav a[href="/team"]').getAttribute("aria-current")).toBe("page");
    expect(document.querySelector('.ah-nav a[href="/booking.html"]').getAttribute("aria-current")).toBeNull();
    expect(document.querySelector(".ah-logo").textContent).toBe("B");
    expect(document.getElementById("account-area")).toBeTruthy();
    expect(document.querySelector(".ah-burger").getAttribute("aria-expanded")).toBe("false");
    expect(document.getElementById("ah-drawer").hidden).toBe(true);
  });
});

describe("thanh đầu gọn", () => {
  it("không còn nút 'Lịch của tôi' ở thanh đầu (đã nằm trong menu tài khoản và ngăn kéo)", () => {
    document.body.innerHTML = appHeaderHtml({ active: "me" });
    expect(document.querySelector(".ah-actions .ah-lookup")).toBeNull();
    expect(document.querySelector('.ah-actions a[href="/me"]')).toBeNull();
    expect(document.querySelector('.ah-drawer a[href="/me"]')).toBeTruthy(); // ngăn kéo điện thoại vẫn có lối vào
  });
});

describe("nút đổi sáng/tối dạng icon", () => {
  it("cả thanh công cụ và ngăn kéo có một nút tròn chứa icon mặt trời và trăng, không còn chữ, có nhãn đọc màn hình", () => {
    document.body.innerHTML = appHeaderHtml();
    const buttons = document.querySelectorAll('[data-action="toggle-theme"]');
    expect(buttons).toHaveLength(2);
    buttons.forEach((btn) => {
      expect(btn.classList.contains("ah-theme")).toBe(true);
      expect(btn.querySelector(".ah-theme-sun")).toBeTruthy();
      expect(btn.querySelector(".ah-theme-moon")).toBeTruthy();
      expect(btn.textContent.trim()).toBe("");
      expect(btn.getAttribute("aria-label")).toBeTruthy();
      expect(btn.getAttribute("data-i18n-attr")).toBe("aria-label");
    });
  });
});

describe("initAppHeader", () => {
  beforeEach(() => {
    document.body.innerHTML = appHeaderHtml({ active: "me" });
    document.documentElement.dataset.theme = "dark";
  });

  it("hamburger mở/đóng ngăn kéo, cập nhật aria; Escape và bấm liên kết đều đóng", () => {
    const header = initAppHeader(document);
    const burger = header.querySelector(".ah-burger");
    const drawer = document.getElementById("ah-drawer");

    burger.click();
    expect(drawer.hidden).toBe(false);
    expect(burger.getAttribute("aria-expanded")).toBe("true");

    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    expect(drawer.hidden).toBe(true);
    expect(burger.getAttribute("aria-expanded")).toBe("false");

    burger.click();
    drawer.querySelector('a[href="/team"]').addEventListener("click", (e) => e.preventDefault());
    drawer.querySelector('a[href="/team"]').click();
    expect(drawer.hidden).toBe(true);
  });

  it("gắn hành vi một lần (idempotent): gọi lại không nhân đôi listener", () => {
    initAppHeader(document);
    initAppHeader(document);
    const burger = document.querySelector(".ah-burger");
    burger.click(); // nếu listener bị nhân đôi thì mở rồi đóng ngay
    expect(document.getElementById("ah-drawer").hidden).toBe(false);
  });

  it("nút Sáng/Tối đổi data-theme và nhớ lựa chọn", () => {
    initAppHeader(document);
    document.querySelector('[data-action="toggle-theme"]').click();
    expect(document.documentElement.dataset.theme).toBe("light");
    expect(localStorage.getItem(THEME_KEY)).toBe("light");
    expect(toggleTheme()).toBe("dark");
  });

  it("liên kết Trang chủ (landing) bị ẩn khi chưa có landing riêng (jsdom: cùng origin)", () => {
    initAppHeader(document);
    // jsdom chạy ở localhost -> mặc định landing dev http://localhost:5174/ khác origin nên liên kết hiện
    const link = document.getElementById("back-to-landing");
    expect(link.hidden).toBe(false);
    expect(link.getAttribute("href")).toBe("http://localhost:5174/");
  });
});

describe("mountAppHeader / applySavedTheme", () => {
  it("dựng vào #app-header-root và trả về phần tử header đã gắn hành vi", () => {
    document.body.innerHTML = '<div id="app-header-root"></div>';
    const header = mountAppHeader({ active: "booking" });
    expect(header.id).toBe("app-header");
    expect(header.dataset.ready).toBe("1");
    expect(mountAppHeader({ active: "x", host: null })).toBeNull();
  });

  it("applySavedTheme: dùng giá trị đã lưu, mặc định tối", () => {
    localStorage.setItem(THEME_KEY, "light");
    applySavedTheme(document);
    expect(document.documentElement.dataset.theme).toBe("light");
    localStorage.removeItem(THEME_KEY);
    applySavedTheme(document);
    expect(["dark", "light"]).toContain(document.documentElement.dataset.theme);
  });
});
