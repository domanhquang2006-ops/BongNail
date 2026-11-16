/**
 * BONG BEAUTY SALON — BOOKING GATE (khóa nút xác nhận đặt lịch tới khi khách đã đi qua đủ các bước)
 * Phạm vi: Tầng Dịch vụ, hàm thuần (không đụng DOM) để trang đặt lịch và test dùng chung.
 * Mục đích: tránh khách bỏ quên phần chọn nhân viên, nhập thông tin và chọn hình thức thanh toán nằm bên dưới.
 * Nút xác nhận chỉ "sẵn sàng" khi getNextBookingStep trả về null; ngược lại nút hiện tên bước còn thiếu và bấm vào sẽ cuộn tới đó.
 * Cuộn tới hoặc bấm nút KHÔNG tính là xong một bước: khách phải tự chọn chuyên viên (kể cả thẻ "linh hoạt") và tự tích xác nhận thông tin.
 */

/** Nhãn nút, dòng trạng thái (thanh di động), mục tiêu cuộn và lời nhắc cho từng bước còn thiếu */
export const GATE_STEPS = {
  services: {
    label: "Chọn dịch vụ",
    status: "Bước 1: Chọn dịch vụ",
    target: "step-services",
    hint: "Quý khách vui lòng chọn ít nhất 1 dịch vụ."
  },
  datetime: {
    label: "Chọn ngày & giờ",
    status: "Bước 2: Chọn ngày & giờ",
    target: "step-datetime",
    hint: "Quý khách vui lòng chọn ngày và khung giờ hẹn."
  },
  staff: {
    label: "Chọn nhân viên",
    status: "Bước 3: Chọn nhân viên",
    target: "step-staff",
    hint: "Quý khách vui lòng bấm chọn một chuyên viên, hoặc thẻ \"Chuyên viên linh hoạt\"."
  },
  customer: {
    label: "Nhập thông tin",
    status: "Bước 4: Nhập thông tin",
    target: "step-customer",
    hint: "Quý khách vui lòng kiểm tra họ tên, số điện thoại rồi tích \"Tôi đã kiểm tra thông tin\"."
  },
  payment: {
    label: "Chọn hình thức thanh toán",
    status: "Chọn cọc hoặc trả đủ",
    target: "pay-option-box",
    hint: "Quý khách vui lòng chọn Cọc hoặc Thanh toán toàn bộ để giữ chỗ."
  }
};

/**
 * Bước kế tiếp khách còn phải làm, theo thứ tự trên trang; null nghĩa là đã sẵn sàng xác nhận.
 * @param {object} s
 * @param {boolean} s.hasServices Đã chọn ít nhất 1 dịch vụ
 * @param {boolean} s.hasDateTime Đã chọn ngày và giờ
 * @param {boolean} s.staffChosen Khách đã tự bấm chọn một chuyên viên hoặc thẻ "chuyên viên linh hoạt" (hoặc đi từ trang đội ngũ với thợ chọn sẵn)
 * @param {boolean} s.infoConfirmed Khách đã tự tích "Tôi đã kiểm tra thông tin"
 * @param {boolean} s.needsProfile Cần kiểm tra họ tên và SĐT ngay (đã đăng nhập hoặc chế độ local); khách chưa đăng nhập được điền sau khi đăng nhập
 * @param {boolean} s.hasProfile Họ tên và SĐT đủ độ dài
 * @param {boolean} s.needsPaymentChoice Salon bật thanh toán online nên khách phải chọn cọc hoặc trả đủ
 * @param {boolean} s.paymentChosen Khách đã tự chọn một trong hai
 * @returns {"services"|"datetime"|"staff"|"customer"|"payment"|null}
 */
export function getNextBookingStep(s) {
  if (!s.hasServices) return "services";
  if (!s.hasDateTime) return "datetime";
  if (!s.staffChosen) return "staff";
  if (!s.infoConfirmed || (s.needsProfile && !s.hasProfile)) return "customer";
  if (s.needsPaymentChoice && !s.paymentChosen) return "payment";
  return null;
}
