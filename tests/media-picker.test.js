/**
 * Media picker: khung chọn ảnh dùng chung (chọn, kéo thả, xem trước, bỏ ảnh, lỗi, trạng thái bận).
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { createMediaPicker } from "../src/components/media-picker.js";

const image = (over = {}) => ({ type: "image/jpeg", size: 5000, name: "a.jpg", ...over });

function choose(input, file) {
  Object.defineProperty(input, "files", { value: [file], configurable: true });
  input.dispatchEvent(new Event("change", { bubbles: true }));
}

let handlers;
let picker;
beforeEach(() => {
  global.URL.createObjectURL = vi.fn(() => "blob:preview");
  global.URL.revokeObjectURL = vi.fn();
  handlers = { onSelect: vi.fn(), onRemove: vi.fn(), onError: vi.fn() };
  picker = createMediaPicker({ inputId: "pick", previewId: "pick-preview", hiddenClass: "sp-hidden", ...handlers });
  document.body.innerHTML = "";
  document.body.appendChild(picker.root);
});

describe("media picker", () => {
  it("dựng ô nhập thật có id và loại file cho phép, nhãn trỏ đúng ô nhập, xem trước ẩn", () => {
    const input = document.getElementById("pick");
    expect(input.type).toBe("file");
    expect(input.accept).toBe("image/jpeg,image/png,image/webp");
    expect(document.querySelector(".mp-drop").getAttribute("for")).toBe("pick");
    expect(document.getElementById("pick-preview").classList.contains("sp-hidden")).toBe(true);
    expect(picker.root.querySelector(".mp-remove").hidden).toBe(true);
  });

  it("chọn ảnh hợp lệ: gọi onSelect, hiện xem trước, hiện nút Bỏ ảnh, xóa lỗi cũ", () => {
    const file = image();
    choose(picker.input, file);
    expect(handlers.onSelect).toHaveBeenCalledWith(file);
    expect(handlers.onError).toHaveBeenLastCalledWith("");
    expect(picker.preview.classList.contains("sp-hidden")).toBe(false);
    expect(picker.preview.getAttribute("src")).toBe("blob:preview");
    expect(picker.root.classList.contains("has-preview")).toBe(true);
    expect(picker.root.querySelector(".mp-remove").hidden).toBe(false);
  });

  it("file sai loại hoặc quá lớn: báo lỗi, không gọi onSelect, giữ ảnh đã chọn trước đó", () => {
    choose(picker.input, image({ type: "application/pdf" }));
    expect(handlers.onError).toHaveBeenLastCalledWith(expect.stringMatching(/JPG, PNG hoặc WebP/));
    expect(handlers.onSelect).not.toHaveBeenCalled();
    expect(picker.preview.classList.contains("sp-hidden")).toBe(true);

    choose(picker.input, image());
    choose(picker.input, image({ size: 11 * 1024 * 1024 }));
    expect(handlers.onError).toHaveBeenLastCalledWith(expect.stringMatching(/tối đa 10 MB/));
    expect(handlers.onSelect).toHaveBeenCalledTimes(1);
    expect(picker.preview.classList.contains("sp-hidden")).toBe(false);
  });

  it("thả file vào khung cũng chọn ảnh; khung đổi trạng thái khi kéo vào rồi rời", () => {
    const drop = picker.root.querySelector(".mp-drop");
    drop.dispatchEvent(new Event("dragover", { bubbles: true, cancelable: true }));
    expect(picker.root.classList.contains("is-drag")).toBe(true);
    const file = image({ name: "b.jpg" });
    const event = new Event("drop", { bubbles: true, cancelable: true });
    event.dataTransfer = { files: [file] };
    drop.dispatchEvent(event);
    expect(picker.root.classList.contains("is-drag")).toBe(false);
    expect(handlers.onSelect).toHaveBeenCalledWith(file);
  });

  it("bấm Bỏ ảnh: ẩn xem trước, ẩn nút, gọi onRemove", () => {
    choose(picker.input, image());
    picker.root.querySelector(".mp-remove").click();
    expect(handlers.onRemove).toHaveBeenCalledTimes(1);
    expect(picker.preview.classList.contains("sp-hidden")).toBe(true);
    expect(picker.root.classList.contains("has-preview")).toBe(false);
    expect(picker.root.querySelector(".mp-remove").hidden).toBe(true);
  });

  it("allowRemove=false không có nút Bỏ ảnh; setPreview đặt ảnh đã lưu mà không gọi onSelect", () => {
    const avatar = createMediaPicker({ inputId: "av", shape: "circle", allowRemove: false, hiddenClass: "sp-hidden", ...handlers });
    expect(avatar.root.querySelector(".mp-remove")).toBeNull();
    expect(avatar.root.classList.contains("mp--circle")).toBe(true);
    avatar.setPreview("https://x/y.webp");
    expect(avatar.preview.getAttribute("src")).toBe("https://x/y.webp");
    expect(handlers.onSelect).not.toHaveBeenCalled();
  });

  it("setBusy khóa ô nhập và nút; clear đưa về trạng thái đầu", () => {
    choose(picker.input, image());
    picker.setBusy(true);
    expect(picker.input.disabled).toBe(true);
    expect(picker.root.classList.contains("is-busy")).toBe(true);
    picker.setBusy(false);
    expect(picker.input.disabled).toBe(false);
    picker.clear();
    expect(picker.preview.classList.contains("sp-hidden")).toBe(true);
    expect(picker.root.classList.contains("has-preview")).toBe(false);
  });
});
