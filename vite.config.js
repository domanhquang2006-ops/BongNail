import { resolve } from "path";
import { defineConfig } from "vite";

/**
 * Plugin hỗ trợ SPA History API Fallback cho các route con của /admin/*
 */
function adminSpaFallbackPlugin() {
  const middleware = (req, res, next) => {
    const url = req.url.split("?")[0];
    // Nếu request url thuộc /admin và không phải tệp tĩnh (không có dấu chấm phần mở rộng)
    if (url.startsWith("/admin") && !url.includes(".")) {
      req.url = "/admin/index.html";
    }
    // Cổng nhân viên là một trang đơn: /staff và /staff/ đều mở staff/index.html
    if (url === "/staff" || url === "/staff/") {
      req.url = "/staff/index.html";
    }
    // Đội ngũ, Khám phá, Trang của tôi và Tin nhắn: địa chỉ đẹp /team, /explore, /me, /chat (Cloudflare Pages tự bỏ .html; ở dev/preview thì viết lại ở đây)
    if (url === "/team" || url === "/explore" || url === "/me" || url === "/chat") {
      const query = req.url.includes("?") ? `?${req.url.split("?")[1]}` : "";
      req.url = `${url}.html${query}`;
    }
    next();
  };

  return {
    name: "admin-spa-fallback",
    configureServer(server) {
      server.middlewares.use(middleware);
    },
    configurePreviewServer(server) {
      server.middlewares.use(middleware);
    }
  };
}

export default defineConfig({
  plugins: [adminSpaFallbackPlugin()],
  server: {
    port: 5000,
    open: false
  },
  preview: {
    port: 5000,
    open: false
  },
  build: {
    rollupOptions: {
      input: {
        main: resolve(__dirname, "index.html"),
        booking: resolve(__dirname, "booking.html"),
        team: resolve(__dirname, "team.html"),
        explore: resolve(__dirname, "explore.html"),
        me: resolve(__dirname, "me.html"),
        chat: resolve(__dirname, "chat.html"),
        staff: resolve(__dirname, "staff/index.html"),
        // Chỉ build shell của Admin SPA. Các trang cũ admin/<trang>.html (chỉ để chuyển hướng) KHÔNG đưa vào dist:
        // trên Cloudflare Pages, file thật admin/appointments.html thắng luật _redirects và tự chuyển hướng về chính nó (vòng lặp).
        admin: resolve(__dirname, "admin/index.html")
      }
    }
  }
});
