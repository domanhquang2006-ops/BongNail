/**
 * BONG BEAUTY SALON — STORAGE REPOSITORY
 * Phạm vi: Toàn cục (Academic Demo Mode Data Layer)
 * Mục đích: Đóng gói toàn bộ thao tác LocalStorage, xử lý lỗi JSON hỏng, dữ liệu thiếu và nạp seed data an toàn.
 */

export const STORAGE_KEYS = {
  SETTINGS: "salon_settings_v1",
  CATEGORIES: "salon_categories_v1",
  SERVICES: "salon_services_v1",
  STAFF: "salon_staff_v1",
  CUSTOMERS: "salon_customers_v1",
  APPOINTMENTS: "salon_appointments_v1",
  // Khung giờ bận ẩn danh (chỉ chế độ Supabase, vai trò khách) — tách khỏi APPOINTMENTS để không ghi đè cache admin
  BUSY_SLOTS: "salon_busy_slots_v1",
  BOOKING_DRAFT: "salon_booking_draft_v2",
  LANGUAGE: "salon_app_language_v1",
  THEME: "salon_app_theme_v1",
  CACHE_MODE: "salon_cache_mode_v1"
};

/** Các khóa chứa DỮ LIỆU nghiệp vụ (cache khi dùng Supabase). Không gồm bản nháp/ngôn ngữ/theme. */
export const DATA_KEYS = [
  STORAGE_KEYS.SETTINGS,
  STORAGE_KEYS.CATEGORIES,
  STORAGE_KEYS.SERVICES,
  STORAGE_KEYS.STAFF,
  STORAGE_KEYS.CUSTOMERS,
  STORAGE_KEYS.APPOINTMENTS,
  STORAGE_KEYS.BUSY_SLOTS
];

class StorageRepository {
  constructor() {
    this.migrateLegacyKeys();
    this.setupCrossTabSync();
  }

  /**
   * Lắng nghe sự kiện storage liên tab (Cross-tab Storage Event)
   * Khi tab khác thay đổi LocalStorage, tự động phát salonStorageUpdated để tab hiện tại đồng bộ tức thì
   */
  setupCrossTabSync() {
    if (typeof window !== "undefined") {
      window.addEventListener("storage", (e) => {
        if (e.key && e.key.startsWith("salon_")) {
          let parsedData = null;
          try {
            parsedData = e.newValue ? JSON.parse(e.newValue) : null;
          } catch (err) {
            parsedData = e.newValue;
          }
          window.dispatchEvent(
            new CustomEvent("salonStorageUpdated", {
              detail: { key: e.key, data: parsedData, isCrossTab: true }
            })
          );
        }
      });
    }
  }

  /**
   * Đọc dữ liệu từ LocalStorage với cơ chế bọc try/catch chống sập ứng dụng khi JSON bị lỗi
   * @param {string} key Khóa lưu trữ
   * @param {*} fallback Giá trị dự phòng nếu khóa không tồn tại hoặc JSON hỏng
   * @returns {*}
   */
  getItem(key, fallback = null) {
    try {
      const raw = localStorage.getItem(key);
      if (raw === null || raw === undefined) {
        return fallback;
      }
      return JSON.parse(raw);
    } catch (error) {
      console.warn(`[StorageRepository] Dữ liệu JSON bị hỏng tại khóa "${key}". Đang dùng giá trị dự phòng:`, error);
      return fallback;
    }
  }

  /**
   * Ghi dữ liệu vào LocalStorage
   * @param {string} key Khóa lưu trữ
   * @param {*} data Dữ liệu cần lưu
   * @returns {boolean} Thành công hay thất bại
   */
  setItem(key, data) {
    try {
      const serialized = JSON.stringify(data);
      localStorage.setItem(key, serialized);
      
      // Phát sự kiện nội bộ để các tab hoặc component cùng origin cập nhật
      window.dispatchEvent(
        new CustomEvent("salonStorageUpdated", {
          detail: { key, data }
        })
      );
      return true;
    } catch (error) {
      console.error(`[StorageRepository] Không thể lưu dữ liệu vào khóa "${key}":`, error);
      return false;
    }
  }

  /**
   * Xóa một khóa khỏi LocalStorage
   * @param {string} key 
   */
  removeItem(key) {
    try {
      localStorage.removeItem(key);
      return true;
    } catch (error) {
      console.error(`[StorageRepository] Không thể xóa khóa "${key}":`, error);
      return false;
    }
  }

  /**
   * Khởi tạo dữ liệu mẫu ban đầu (Seed Data)
   * Không ghi đè nếu dữ liệu đã tồn tại, trừ khi forceReset = true
   * @param {object} seedData Đối tượng chứa dữ liệu mẫu
   * @param {boolean} forceReset Ép buộc đặt lại về mặc định
   */
  initSeedData(seedData, forceReset = false) {
    if (!seedData || typeof seedData !== "object") {
      console.error("[StorageRepository] Dữ liệu seed không hợp lệ.");
      return false;
    }

    // Tự động di chuyển dữ liệu khóa cũ (nếu có) trước khi nạp
    this.migrateLegacyKeys();

    const keysToSeed = [
      STORAGE_KEYS.SETTINGS,
      STORAGE_KEYS.CATEGORIES,
      STORAGE_KEYS.SERVICES,
      STORAGE_KEYS.STAFF,
      STORAGE_KEYS.CUSTOMERS,
      STORAGE_KEYS.APPOINTMENTS
    ];

    let initializedCount = 0;

    keysToSeed.forEach((key) => {
      const existing = this.getItem(key, null);
      if (existing === null || forceReset) {
        if (seedData[key] !== undefined) {
          this.setItem(key, seedData[key]);
          initializedCount++;
        }
      }
    });

    return initializedCount > 0;
  }

  /**
   * Tự động chuyển đổi các khóa cũ (Legacy Key Migration) nếu có
   * và di chuyển dịch vụ cũ sang cấu trúc categoryId mới (Service Category Migration)
   * Đảm bảo không ghi đè và không làm mất dữ liệu hợp lệ kể cả khi khóa cũ (bb_*) và mới (salon_*_v1) cùng tồn tại
   */
  migrateLegacyKeys() {
    try {
      const legacyMap = {
        bb_settings: STORAGE_KEYS.SETTINGS,
        bb_categories: STORAGE_KEYS.CATEGORIES,
        bb_services: STORAGE_KEYS.SERVICES,
        bb_staff: STORAGE_KEYS.STAFF,
        bb_customers: STORAGE_KEYS.CUSTOMERS,
        bb_appointments: STORAGE_KEYS.APPOINTMENTS
      };

      Object.entries(legacyMap).forEach(([oldKey, newKey]) => {
        const oldVal = localStorage.getItem(oldKey);
        if (oldVal === null) return;

        const newVal = localStorage.getItem(newKey);
        if (newVal === null) {
          // Khóa mới chưa có -> chuyển giao toàn bộ dữ liệu từ khóa cũ
          localStorage.setItem(newKey, oldVal);
        } else {
          // Cả hai khóa cùng tồn tại -> gộp dữ liệu thông minh không ghi đè
          try {
            const oldParsed = JSON.parse(oldVal);
            const newParsed = JSON.parse(newVal);

            if (Array.isArray(newParsed) && Array.isArray(oldParsed)) {
              // 1. Với các ID đã có ở cả hai bản ghi, bổ sung các trường còn thiếu từ bản cũ vào bản mới (không ghi đè bản mới)
              const mergedExisting = newParsed.map((newItem) => {
                if (!newItem || !newItem.id) return newItem;
                const matchingOld = oldParsed.find((o) => o && o.id === newItem.id);
                return matchingOld ? { ...matchingOld, ...newItem } : newItem;
              });

              // 2. Với các ID chỉ có ở bản cũ, thêm mới vào mảng
              const existingIds = new Set(mergedExisting.map((item) => item?.id).filter(Boolean));
              const missingItems = oldParsed.filter((item) => item?.id && !existingIds.has(item.id));
              const finalMergedList = [...mergedExisting, ...missingItems];

              localStorage.setItem(newKey, JSON.stringify(finalMergedList));
            } else if (typeof newParsed === "object" && typeof oldParsed === "object" && newParsed !== null) {
              const mergedObj = { ...oldParsed, ...newParsed };
              localStorage.setItem(newKey, JSON.stringify(mergedObj));
            }
            // Chỉ xóa khóa cũ khi quá trình parse và merge thành công không có ngoại lệ
            localStorage.removeItem(oldKey);
          } catch (err) {
            console.error(`[StorageRepository] Dữ liệu JSON tại khóa cũ "${oldKey}" bị lỗi định dạng. Giữ nguyên khóa để tránh mất dữ liệu:`, err);
          }
        }
      });

      // 3. DI CHUYỂN DỊCH VỤ CŨ SANG categoryId (Nếu có dữ liệu cũ cần chuẩn hóa)
      // Dữ liệu danh mục mẫu chỉ được nạp qua initSeedData() có kiểm soát, không gắn cứng trong hàm kỹ thuật này.
      const services = this.getItem(STORAGE_KEYS.SERVICES, null);
      if (Array.isArray(services)) {
        let hasServiceChanges = false;
        const legacySlugMap = {
          hair_spa: "cat_001",
          nail: "cat_002",
          skincare: "cat_003"
        };

        const existingCats = this.getItem(STORAGE_KEYS.CATEGORIES, []);
        const migratedServices = services.map((srv) => {
          if (!srv) return srv;
          let changed = false;
          let categoryIds = Array.isArray(srv.categoryIds) ? srv.categoryIds : null;

          // Dịch vụ cũ chỉ có 1 categoryId (hoặc slug cũ) -> chuyển thành danh sách categoryIds (được phép rỗng)
          if (!categoryIds) {
            categoryIds = [];
            if (srv.categoryId) {
              categoryIds = [srv.categoryId];
            } else if (srv.category) {
              const foundId = legacySlugMap[srv.category]
                || (Array.isArray(existingCats)
                  ? existingCats.find((c) => c && (c.slug === srv.category || c.id === srv.category))?.id
                  : null);
              if (foundId) categoryIds = [foundId];
            }
            changed = true;
          }

          const salonId = srv.salonId || "salon_default";
          if (!srv.salonId) changed = true;

          if (changed) {
            hasServiceChanges = true;
            const { categoryId: _legacyCategoryId, ...rest } = srv;
            return { ...rest, categoryIds, salonId };
          }
          return srv;
        });

        if (hasServiceChanges) {
          this.setItem(STORAGE_KEYS.SERVICES, migratedServices);
        }
      }
    } catch (e) {
      console.warn("[StorageRepository] Lỗi trong quá trình di chuyển khóa cũ:", e);
    }
  }

  /**
   * Khôi phục toàn bộ dữ liệu demo về trạng thái ban đầu của seedData
   * @param {object} seedData 
   */
  resetToDemo(seedData) {
    return this.initSeedData(seedData, true);
  }
}

// Xuất phiên bản Singleton dùng chung toàn ứng dụng
export const storageRepo = new StorageRepository();
