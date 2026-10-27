import { defineConfig } from "vitest/config";

/**
 * Kiểm thử TÍCH HỢP với backend thật (Supabase hoặc PostgREST + Postgres đã chạy 4 file migration).
 * Không nằm trong `pnpm test` mặc định. Chạy:
 *   IT_URL=http://localhost:54321 IT_KEY=<anon|admin JWT> IT_SERVICE_KEY=<service_role JWT> \
 *   pnpm exec vitest run --config vitest.integration.config.js tests/integration/public.it.js
 * Xem docs/SUPABASE_SETUP.md, mục "Kiểm thử tích hợp".
 */
export default defineConfig({
  test: {
    environment: "jsdom",
    include: ["tests/integration/*.it.js"],
    setupFiles: ["tests/setup-integration.js"],
    testTimeout: 30000,
    fileParallelism: false,
    env: {
      VITE_DATA_MODE: "supabase",
      VITE_SUPABASE_URL: process.env.IT_URL || "",
      VITE_SUPABASE_ANON_KEY: process.env.IT_KEY || ""
    }
  }
});
