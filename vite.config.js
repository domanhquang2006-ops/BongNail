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
        admin: resolve(__dirname, "admin/index.html"),
        admin_categories: resolve(__dirname, "admin/categories.html"),
        admin_services: resolve(__dirname, "admin/services.html"),
        admin_appointments: resolve(__dirname, "admin/appointments.html"),
        admin_staff: resolve(__dirname, "admin/staff.html"),
        admin_customers: resolve(__dirname, "admin/customers.html")
      }
    }
  }
});
