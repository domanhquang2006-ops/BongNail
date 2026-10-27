import { defineConfig } from "vitest/config";

// Test chạy ở chế độ local (không cần Supabase) trong môi trường trình duyệt giả lập (jsdom).
export default defineConfig({
  test: {
    environment: "jsdom",
    include: ["tests/**/*.test.js"],
    setupFiles: ["tests/setup.js"],
    env: { VITE_DATA_MODE: "local", VITE_SUPABASE_URL: "", VITE_SUPABASE_ANON_KEY: "" }
  }
});
