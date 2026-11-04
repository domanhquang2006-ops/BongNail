/**
 * BONG BEAUTY — chạy app (vite) trỏ vào Supabase LOCAL. Biến môi trường gõ trực tiếp thắng các file .env nên không đụng DB thật.
 * Chạy: pnpm dev:local  (sau pnpm db:start). Cổng mặc định 5110, đổi bằng: pnpm dev:local --port 5111
 */
import { spawn } from "node:child_process";
import { localStatus } from "./local-env.mjs";

const { url, anonKey } = localStatus();
const extra = process.argv.slice(2);
const command = ["pnpm exec vite --port 5110 --strictPort", ...extra].join(" ");
console.log(`App dùng Supabase local: ${url}`);

const child = spawn(command, {
  stdio: "inherit",
  shell: true,
  env: { ...process.env, VITE_DATA_MODE: "supabase", VITE_SUPABASE_URL: url, VITE_SUPABASE_ANON_KEY: anonKey }
});
child.on("exit", (code) => process.exit(code ?? 0));
