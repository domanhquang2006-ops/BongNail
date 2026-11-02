/**
 * BONG BEAUTY SALON — TOAST NOTIFICATION COMPONENT
 * Phạm vi: Tầng Giao diện (UI Component)
 * Mục đích: Hiển thị các thông báo tự đóng (Toast) cho người dùng.
 */

class ToastManager {
  constructor() {
    this.container = null;
    this.init();
  }

  init() {
    let el = document.querySelector(".toast-container");
    if (!el) {
      el = document.createElement("div");
      el.className = "toast-container";
      document.body.appendChild(el);
    }
    this.container = el;
  }

  /**
   * Hiển thị thông báo Toast
   * @param {string} message Nội dung thông báo
   * @param {"success"|"error"|"warning"|"info"} [type="info"]
   * @param {number} [duration=3500] Thời gian tự đóng (ms)
   * @param {{ actionLabel?: string, onAction?: () => void }} [options] Nút hành động tùy chọn (bấm xong toast tự đóng)
   */
  show(message, type = "info", duration = 3500, options = {}) {
    if (!this.container) this.init();

    const toast = document.createElement("div");
    toast.className = `toast toast-${type}`;

    const textSpan = document.createElement("span");
    textSpan.textContent = message;
    toast.appendChild(textSpan);

    if (options.actionLabel && typeof options.onAction === "function") {
      const actionBtn = document.createElement("button");
      actionBtn.type = "button";
      actionBtn.className = "toast-action";
      actionBtn.textContent = options.actionLabel;
      actionBtn.addEventListener("click", () => {
        options.onAction();
        this.dismiss(toast);
      });
      toast.appendChild(actionBtn);
    }

    const closeBtn = document.createElement("button");
    closeBtn.className = "toast-close";
    closeBtn.innerHTML = "&times;";
    closeBtn.setAttribute("aria-label", "Close");
    closeBtn.addEventListener("click", () => this.dismiss(toast));
    toast.appendChild(closeBtn);

    this.container.appendChild(toast);

    setTimeout(() => {
      this.dismiss(toast);
    }, duration);
  }

  dismiss(toast) {
    if (!toast || !toast.parentNode) return;
    toast.style.opacity = "0";
    toast.style.transform = "translateY(12px)";
    setTimeout(() => {
      if (toast.parentNode) {
        toast.parentNode.removeChild(toast);
      }
    }, 250);
  }

  success(msg) { this.show(msg, "success"); }
  error(msg) { this.show(msg, "error", 4500); }
  warning(msg) { this.show(msg, "warning"); }
  info(msg) { this.show(msg, "info"); }
}

export const toast = new ToastManager();

// Cho phép tầng dữ liệu/service phát sự kiện "showToast" mà không phải import UI
window.addEventListener("showToast", (e) => {
  const { message, type = "info", duration } = e.detail || {};
  if (message) toast.show(message, type, duration);
});
