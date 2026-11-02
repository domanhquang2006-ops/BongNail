/**
 * BONG BEAUTY SALON — MEDIA PICKER (khung chọn ảnh: chọn từ máy hoặc kéo thả, xem trước, đổi/bỏ ảnh)
 * Phạm vi: Tầng Giao diện (UI Component), dùng chung cổng nhân viên và trang quản trị.
 * Chỉ chọn và kiểm tra file; nén và tải lên vẫn do media.service.js đảm nhiệm.
 */
import { validateImageFile } from "../services/media.service.js";

const ACCEPT = "image/jpeg,image/png,image/webp";

function node(tag, className, props = {}) {
  const n = document.createElement(tag);
  if (className) n.className = className;
  Object.entries(props).forEach(([k, v]) => (k === "text" ? (n.textContent = v) : n.setAttribute(k, v)));
  return n;
}

/**
 * @param {{ inputId: string, previewId?: string, shape?: "wide"|"circle", title?: string, hint?: string,
 *   allowRemove?: boolean, hiddenClass?: string, validate?: (f: File) => string,
 *   onSelect?: (f: File) => void, onRemove?: () => void, onError?: (msg: string) => void }} options
 *   hiddenClass: lớp ẩn của trang dùng (cổng nhân viên "sp-hidden", Admin "d-none")
 *   File sai: chỉ báo lỗi qua onError, giữ nguyên ảnh đang chọn trước đó.
 */
export function createMediaPicker({
  inputId,
  previewId = "",
  shape = "wide",
  title = "Chọn ảnh hoặc kéo thả vào đây",
  hint = "JPG, PNG hoặc WebP, tối đa 10 MB",
  allowRemove = true,
  hiddenClass = "d-none",
  validate = validateImageFile,
  onSelect = () => {},
  onRemove = () => {},
  onError = () => {}
} = {}) {
  const root = node("div", `mp mp--${shape}`);
  const input = node("input", "mp-input", { id: inputId, type: "file", accept: ACCEPT });
  const drop = node("label", "mp-drop", { for: inputId });
  const preview = node("img", `mp-preview ${hiddenClass}`, { alt: "Xem trước ảnh", ...(previewId ? { id: previewId } : {}) });
  const prompt = node("span", "mp-prompt");
  prompt.append(node("span", "mp-icon", { "aria-hidden": "true", text: "+" }), node("span", "mp-title", { text: title }));
  if (hint) prompt.appendChild(node("span", "mp-hint", { text: hint }));
  const change = node("span", "mp-change", { text: "Đổi ảnh" });
  drop.append(preview, prompt, change);
  const remove = node("button", "mp-remove", { type: "button", text: "Bỏ ảnh" });
  remove.hidden = true;
  root.append(input, drop);
  if (allowRemove) root.appendChild(remove);

  let objectUrl = null;
  const revoke = () => {
    if (objectUrl) URL.revokeObjectURL?.(objectUrl);
    objectUrl = null;
  };

  function setPreview(url) {
    if (url) {
      preview.src = url;
      preview.classList.remove(hiddenClass);
    } else {
      preview.removeAttribute("src");
      preview.classList.add(hiddenClass);
    }
    root.classList.toggle("has-preview", Boolean(url));
    remove.hidden = !url;
  }

  function handle(file) {
    if (!file) return;
    const message = validate(file);
    if (message) {
      input.value = "";
      onError(message);
      return;
    }
    onError("");
    revoke();
    objectUrl = URL.createObjectURL(file);
    setPreview(objectUrl);
    onSelect(file);
  }

  input.addEventListener("change", () => handle(input.files?.[0]));
  ["dragenter", "dragover"].forEach((type) =>
    drop.addEventListener(type, (e) => {
      e.preventDefault();
      root.classList.add("is-drag");
    })
  );
  ["dragleave", "drop"].forEach((type) => drop.addEventListener(type, () => root.classList.remove("is-drag")));
  drop.addEventListener("drop", (e) => {
    e.preventDefault();
    const file = e.dataTransfer?.files?.[0];
    try {
      input.files = e.dataTransfer.files;
    } catch (err) {
      /* trình duyệt không cho gán: bỏ qua, file vẫn đi qua handle */
    }
    handle(file);
  });
  remove.addEventListener("click", () => {
    revoke();
    input.value = "";
    setPreview("");
    onRemove();
  });

  return {
    root,
    input,
    preview,
    setPreview: (url) => {
      revoke();
      setPreview(url);
    },
    clear: () => {
      revoke();
      input.value = "";
      setPreview("");
    },
    setBusy: (busy) => {
      root.classList.toggle("is-busy", busy);
      input.disabled = busy;
      remove.disabled = busy;
    }
  };
}
