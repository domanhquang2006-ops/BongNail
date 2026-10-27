/**
 * BONG BEAUTY SALON — CENTRALIZED SCROLL LOCK MANAGER
 * Phạm vi: Toàn cục (Global Singleton)
 * Mục đích:
 *   - Quản lý khóa cuộn trang (body scroll lock) tập trung cho nhiều thành phần độc lập (Drawer, Modals, Dialogs).
 *   - Quản lý theo từng chủ sở hữu (Owner ID), không mở khóa khi chủ sở hữu khác vẫn đang hoạt động.
 *   - Khôi phục đúng giá trị style.overflow ban đầu của body.
 *   - Cung cấp hàm dọn dẹp theo tiền tố (releaseByPrefix) khi page unmount.
 */

class ScrollLockManager {
  constructor() {
    this.activeOwners = new Set();
    this.originalOverflow = "";
    this.isInitialized = false;
  }

  _init() {
    if (this.isInitialized || typeof document === "undefined") return;
    this.originalOverflow = document.body.style.overflow || "";
    this.isInitialized = true;
  }

  /**
   * Yêu cầu khóa cuộn cho một thành phần cụ thể
   * @param {string} ownerId Định danh thành phần yêu cầu khóa cuộn (ví dụ: 'admin-drawer', 'modal-service')
   */
  acquire(ownerId) {
    if (!ownerId) return;
    this._init();
    this.activeOwners.add(ownerId);
    document.body.style.overflow = "hidden";
  }

  /**
   * Giải phóng khóa cuộn cho một thành phần cụ thể
   * @param {string} ownerId Định danh thành phần muốn mở khóa
   */
  release(ownerId) {
    if (!ownerId || !this.activeOwners.has(ownerId)) return;
    this.activeOwners.delete(ownerId);

    // Chỉ khôi phục cuộn khi không còn bất kỳ thành phần nào yêu cầu khóa
    if (this.activeOwners.size === 0) {
      document.body.style.overflow = this.originalOverflow;
    }
  }

  /**
   * Giải phóng toàn bộ khóa cuộn có tiền tố chỉ định (dùng khi Page unmount)
   * @param {string} prefix Tiền tố định danh (ví dụ: 'page-services')
   */
  releaseByPrefix(prefix) {
    if (!prefix) return;
    for (const ownerId of this.activeOwners) {
      if (ownerId.startsWith(prefix)) {
        this.activeOwners.delete(ownerId);
      }
    }

    if (this.activeOwners.size === 0) {
      document.body.style.overflow = this.originalOverflow;
    }
  }

  /**
   * Kiểm tra xem hiện tại body có đang bị khóa cuộn hay không
   * @returns {boolean}
   */
  isLocked() {
    return this.activeOwners.size > 0;
  }

  /**
   * Lấy danh sách các chủ sở hữu đang khóa cuộn (dành cho mục đích kiểm thử/gỡ lỗi)
   * @returns {string[]}
   */
  getActiveOwners() {
    return Array.from(this.activeOwners);
  }
}

export const scrollLockManager = new ScrollLockManager();
