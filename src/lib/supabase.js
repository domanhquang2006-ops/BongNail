/**
 * BONG BEAUTY SALON — SUPABASE CLIENT (singleton)
 * Mục đích: Tạo một client duy nhất, có TIMEOUT cho mọi request để rớt mạng không treo giao diện.
 * Chỉ dùng anon key. TUYỆT ĐỐI không đưa service_role key vào code frontend.
 */

import { createClient } from "@supabase/supabase-js";
import { SUPABASE_URL, SUPABASE_ANON_KEY } from "../core/config.js";

const REQUEST_TIMEOUT_MS = 15000;

/** fetch có timeout: quá hạn sẽ abort => supabase-js trả lỗi mạng để UI xử lý. */
function fetchWithTimeout(input, init = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  if (init.signal) {
    init.signal.addEventListener("abort", () => controller.abort(), { once: true });
  }
  return fetch(input, { ...init, signal: controller.signal }).finally(() => clearTimeout(timer));
}

let client = null;

export function getSupabase() {
  if (!client) {
    client = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: false,
        storageKey: "bb_auth_v1"
      },
      global: { fetch: fetchWithTimeout, headers: { "x-client-info": "bongbeauty-web" } }
    });
  }
  return client;
}
