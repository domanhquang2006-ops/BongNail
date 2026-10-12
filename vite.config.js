import { resolve } from "path";
import { defineConfig } from "vite";

export default defineConfig({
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
