/**
 * BONG BEAUTY SALON — DANH MỤC CỦA DỊCH VỤ
 * Danh mục của một dịch vụ là các nhãn (tag): có thể không có, có thể nhiều.
 * Đọc `categoryIds`; vẫn tương thích bản ghi cũ chỉ có `categoryId` (cache cũ trong trình duyệt).
 *
 * @param {object|null|undefined} service
 * @returns {string[]}
 */
export function getServiceCategoryIds(service) {
  if (Array.isArray(service?.categoryIds)) return service.categoryIds;
  return service?.categoryId ? [service.categoryId] : [];
}
