/**
 * Setup cho kiểm thử tích hợp (chạy trong jsdom nhưng gọi mạng bằng fetch của Node).
 * jsdom có AbortController riêng nên fetch của Node từ chối `signal` của nó; trình duyệt thật không gặp vấn đề này.
 * Ở đây bỏ `signal` khi gọi fetch (lib/supabase.js dùng signal chỉ để đặt timeout 15 giây).
 */
import "./setup.js";

const nativeFetch = globalThis.fetch.bind(globalThis);

globalThis.fetch = (input, init = {}) => {
  const { signal, ...rest } = init || {};
  return nativeFetch(input, rest);
};
