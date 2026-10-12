/**
 * BONG BEAUTY SALON — MODAL COMPONENT
 * Phạm vi: Tầng Giao diện (UI Component)
 * Mục đích: Hiển thị các hộp thoại Modal (xác nhận, thông báo thành công).
 */

class ModalManager {
  /**
   * Mở một modal với nội dung tùy biến
   * @param {object} options
   * @param {string} options.title Tiêu đề modal
   * @param {string|HTMLElement} options.content Nội dung modal
   * @param {Array<object>} [options.actions] Danh sách nút bấm [{ label, className, onClick }]
   * @param {Function} [options.onClose] Callback khi đóng modal
   * @returns {HTMLElement} Element modal backdrop
   */
  open({ title, content, actions = [], onClose }) {
    // Xóa modal cũ nếu có
    this.closeAll();

    const backdrop = document.createElement("div");
    backdrop.className = "modal-backdrop";

    const dialog = document.createElement("div");
    dialog.className = "modal-dialog";

    // Header
    const header = document.createElement("div");
    header.className = "modal-header";

    const titleEl = document.createElement("h3");
    titleEl.className = "modal-title";
    titleEl.textContent = title;
    header.appendChild(titleEl);

    const closeBtn = document.createElement("button");
    closeBtn.className = "btn btn-sm btn-outline";
    closeBtn.innerHTML = "&times;";
    closeBtn.style.fontSize = "1.25rem";
    closeBtn.style.padding = "2px 8px";
    closeBtn.addEventListener("click", () => {
      this.close(backdrop);
      if (typeof onClose === "function") onClose();
    });
    header.appendChild(closeBtn);
    dialog.appendChild(header);

    // Body
    const body = document.createElement("div");
    body.className = "modal-body";
    if (typeof content === "string") {
      body.innerHTML = content;
    } else if (content instanceof HTMLElement) {
      body.appendChild(content);
    }
    dialog.appendChild(body);

    // Footer
    if (actions.length > 0) {
      const footer = document.createElement("div");
      footer.className = "modal-footer";

      actions.forEach((act) => {
        const btn = document.createElement("button");
        btn.className = act.className || "btn btn-outline";
        btn.textContent = act.label;
        btn.addEventListener("click", () => {
          if (act.onClick) act.onClick();
          if (act.closeOnClick !== false) {
            this.close(backdrop);
            if (typeof onClose === "function") onClose();
          }
        });
        footer.appendChild(btn);
      });

      dialog.appendChild(footer);
    }

    backdrop.appendChild(dialog);
    document.body.appendChild(backdrop);

    // Kích hoạt transition mượt mà
    requestAnimationFrame(() => {
      backdrop.classList.add("is-open");
    });

    return backdrop;
  }

  close(backdrop) {
    if (!backdrop || !backdrop.parentNode) return;
    backdrop.classList.remove("is-open");
    setTimeout(() => {
      if (backdrop.parentNode) {
        backdrop.parentNode.removeChild(backdrop);
      }
    }, 250);
  }

  closeAll() {
    document.querySelectorAll(".modal-backdrop").forEach((b) => this.close(b));
  }
}

export const modal = new ModalManager();
