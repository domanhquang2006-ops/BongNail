/**
 * BONG BEAUTY SALON — STATISTICS SERVICE
 * Phạm vi: Tầng Service (Business Logic)
 * Mục đích: Thống kê số liệu vận hành và tài chính salon, lọc theo khoảng thời gian,
 *           phân định rõ ràng giữa Giá trị lịch chưa hủy, Giá trị dịch vụ hoàn thành
 *           và Doanh thu đã thu thực tế (SePay + ghi nhận tại quầy).
 */

class StatisticsService {
  /**
   * Lấy chuỗi ngày hôm nay định dạng YYYY-MM-DD theo giờ địa phương
   * @returns {string}
   */
  getTodayString() {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, "0");
    const d = String(now.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  }

  /**
   * Lấy chuỗi ngày N ngày trước theo giờ địa phương định dạng YYYY-MM-DD
   * @param {number} days 
   * @returns {string}
   */
  getPastDateString(days) {
    const target = new Date();
    target.setDate(target.getDate() - days);
    const y = target.getFullYear();
    const m = String(target.getMonth() + 1).padStart(2, "0");
    const d = String(target.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  }

  /**
   * Lấy chuỗi tháng hiện tại định dạng YYYY-MM
   * @returns {string}
   */
  getCurrentMonthString() {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, "0");
    return `${y}-${m}`;
  }

  /**
   * Lọc danh sách lịch hẹn theo khoảng thời gian (appointmentDate)
   * Không lấy các lịch bị xóa mềm (isDeleted: true)
   * @param {Array<object>} appointments 
   * @param {'today' | 'last_7_days' | 'this_month' | 'all'} period 
   * @returns {Array<object>}
   */
  filterAppointmentsByPeriod(appointments = [], period = "all") {
    if (!Array.isArray(appointments)) return [];

    const todayStr = this.getTodayString();
    const past7DaysStr = this.getPastDateString(6); // 7 ngày bao gồm cả hôm nay
    const currentMonthStr = this.getCurrentMonthString();

    return appointments.filter((apt) => {
      if (!apt || apt.isDeleted) return false;
      const aptDate = apt.appointmentDate || "";

      switch (period) {
        case "today":
          return aptDate === todayStr;
        case "last_7_days":
          return aptDate >= past7DaysStr && aptDate <= todayStr;
        case "this_month":
          return aptDate.startsWith(currentMonthStr);
        case "all":
        default:
          return true;
      }
    });
  }

  /**
   * Lọc lịch hẹn theo khoảng ngày hẹn (YYYY-MM-DD, gồm cả hai đầu). from/to null = không giới hạn đầu/cuối.
   * Không lấy lịch bị xóa mềm.
   * @param {Array<object>} appointments
   * @param {string|null} from
   * @param {string|null} to
   * @returns {Array<object>}
   */
  filterAppointmentsByRange(appointments = [], from = null, to = null) {
    if (!Array.isArray(appointments)) return [];
    return appointments.filter((apt) => {
      if (!apt || apt.isDeleted) return false;
      const d = apt.appointmentDate || "";
      return (!from || d >= from) && (!to || d <= to);
    });
  }

  /**
   * Tính toán các chỉ số vận hành lịch hẹn
   * @param {Array<object>} filteredAppointments Danh sách lịch hẹn đã lọc theo mốc thời gian
   * @param {Array<object>} allAppointments Toàn bộ lịch hẹn để tính chỉ số hôm nay chuẩn
   * @returns {{
   *   total: number,
   *   today: number,
   *   pending: number,
   *   confirmed: number,
   *   checkedIn: number,
   *   completed: number,
   *   cancelled: number,
   *   completionRate: number
   * }}
   */
  calculateAppointmentMetrics(filteredAppointments = [], allAppointments = []) {
    const list = Array.isArray(filteredAppointments) ? filteredAppointments : [];
    const todayStr = this.getTodayString();

    let pending = 0;
    let confirmed = 0;
    let checkedIn = 0;
    let completed = 0;
    let cancelled = 0;

    list.forEach((apt) => {
      const status = apt.status;
      if (status === "pending") pending += 1;
      else if (status === "confirmed") confirmed += 1;
      else if (status === "checked_in") checkedIn += 1;
      else if (status === "completed") completed += 1;
      else if (status === "cancelled") cancelled += 1;
    });

    // Số lịch hôm nay chưa hủy (tính trên tập allAppointments để phản ánh đúng thực tế ngày hôm nay)
    const baseForToday = Array.isArray(allAppointments) && allAppointments.length > 0 ? allAppointments : list;
    const today = baseForToday.filter(
      (a) => a && !a.isDeleted && a.appointmentDate === todayStr && a.status !== "cancelled"
    ).length;

    const total = list.length;
    const completionRate = total > 0 ? Math.round((completed / total) * 100) : 0;

    return {
      total,
      today,
      pending,
      confirmed,
      checkedIn,
      completed,
      cancelled,
      completionRate
    };
  }

  /**
   * Tính toán ba chỉ số tài chính phân định rõ ràng
   * 1. Giá trị lịch chưa hủy: Tổng totalPrice của các đơn status !== 'cancelled' (kỳ vọng dự kiến)
   * 2. Giá trị dịch vụ đã hoàn thành: Tổng totalPrice của các đơn status === 'completed'
   * 3. Doanh thu đã thu: Tổng paidAmount thực nhận (bỏ qua khoản đã/đang cần hoàn tiền). Dữ liệu cũ chưa có paidAmount
   *    thì dùng totalPrice của đơn paymentStatus === 'paid'.
   * @param {Array<object>} filteredAppointments 
   * @returns {{
   *   activeBookingsValue: number,
   *   completedServicesValue: number,
   *   markedAsPaidValue: number
   * }}
   */
  calculateFinancialMetrics(filteredAppointments = []) {
    const list = Array.isArray(filteredAppointments) ? filteredAppointments : [];

    let activeBookingsValue = 0;
    let completedServicesValue = 0;
    let markedAsPaidValue = 0;

    list.forEach((apt) => {
      if (!apt || apt.isDeleted) return;
      const price = Number(apt.totalPrice) || 0;

      // 1. Lịch chưa hủy (Pending, Confirmed, Checked-in, Completed)
      if (apt.status !== "cancelled") {
        activeBookingsValue += price;
      }

      // 2. Lịch đã hoàn tất phục vụ
      if (apt.status === "completed") {
        completedServicesValue += price;
      }

      // 3. Doanh thu đã thu thực tế (khoản cần hoàn tiền/đã hoàn không tính vào doanh thu)
      if (apt.refundStatus !== "required" && apt.refundStatus !== "refunded" && apt.paymentStatus !== "refunded") {
        if (apt.paidAmount !== undefined && apt.paidAmount !== null) {
          markedAsPaidValue += Number(apt.paidAmount) || 0;
        } else if (apt.paymentStatus === "paid") {
          markedAsPaidValue += price;
        }
      }
    });

    return {
      activeBookingsValue,
      completedServicesValue,
      markedAsPaidValue
    };
  }

  /**
   * Thống kê nguồn lực hiện tại của salon (không bị giới hạn bởi bộ lọc thời gian)
   * @param {Array<object>} customers 
   * @param {Array<object>} services 
   * @param {Array<object>} staff 
   * @returns {{
   *   activeCustomers: number,
   *   activeServices: number,
   *   activeStaff: number
   * }}
   */
  calculateCurrentResources(customers = [], services = [], staff = []) {
    const activeCustomers = Array.isArray(customers)
      ? customers.filter((c) => c && !c.isDeleted && c.status === "active").length
      : 0;

    const activeServices = Array.isArray(services)
      ? services.filter((s) => s && !s.isDeleted && s.status === "active").length
      : 0;

    const activeStaff = Array.isArray(staff)
      ? staff.filter((st) => st && !st.isDeleted && st.status === "active").length
      : 0;

    return {
      activeCustomers,
      activeServices,
      activeStaff
    };
  }

  /**
   * Lấy chuỗi giờ hiện tại theo giờ địa phương định dạng HH:mm
   * @returns {string}
   */
  getNowTimeString() {
    const now = new Date();
    const h = String(now.getHours()).padStart(2, "0");
    const m = String(now.getMinutes()).padStart(2, "0");
    return `${h}:${m}`;
  }

  /**
   * Tính toán Top dịch vụ được đặt nhiều nhất trong kỳ từ servicesSnapshot lịch sử
   * Bảo toàn dữ liệu khi dịch vụ đã đổi tên hoặc xóa mềm.
   * Quy định rõ: Mỗi dịch vụ trong một lịch được tính một lượt đặt.
   * @param {Array<object>} filteredAppointments Danh sách lịch hẹn đã lọc theo kỳ
   * @param {number} topN Số lượng dịch vụ lấy vào bảng xếp hạng
   * @param {Map<string, object>|Array<object>|null} servicesCatalog Bản đồ hoặc danh sách dịch vụ hiện tại để tra cứu cho dữ liệu cũ
   * @returns {Array<{ id: string, name: string, count: number, revenue: number, percentage: number }>}
   */
  calculateTopServices(filteredAppointments = [], topN = 5, servicesCatalog = null) {
    const list = Array.isArray(filteredAppointments) ? filteredAppointments : [];
    const serviceMap = new Map();
    let totalServiceCount = 0;

    // Chuẩn hóa catalog tra cứu
    let catalogMap = null;
    if (servicesCatalog instanceof Map) {
      catalogMap = servicesCatalog;
    } else if (Array.isArray(servicesCatalog)) {
      catalogMap = new Map();
      servicesCatalog.forEach((sv) => {
        if (sv && sv.id) catalogMap.set(sv.id, sv);
      });
    }

    list.forEach((apt) => {
      if (!apt || apt.isDeleted || apt.status === "cancelled") return;

      const seenInThisApt = new Set();

      // 1. Ưu tiên đọc từ servicesSnapshot lịch sử
      if (Array.isArray(apt.servicesSnapshot) && apt.servicesSnapshot.length > 0) {
        apt.servicesSnapshot.forEach((s) => {
          if (!s) return;
          const sId = s.id || s.serviceId || "unknown";

          // Ưu tiên s.name hoặc s.serviceName từ snapshot. Nếu thiếu, tra cứu trong catalog. Cuối cùng dùng nhãn an toàn
          let sName = s.name || s.serviceName || "";
          if (!sName && catalogMap && catalogMap.has(sId)) {
            const found = catalogMap.get(sId);
            sName = found ? (found.name || found.serviceName || "") : "";
          }
          if (!sName) {
            sName = "Dịch vụ đã đặt";
          }

          const sPrice = Number(s.price) || 0;
          const current = serviceMap.get(sId) || { id: sId, name: sName, count: 0, revenue: 0 };
          current.revenue += sPrice;

          // Mỗi dịch vụ trong một lịch được tính một lượt đặt
          if (!seenInThisApt.has(sId)) {
            current.count += 1;
            totalServiceCount += 1;
            seenInThisApt.add(sId);
          }
          serviceMap.set(sId, current);
        });
      } else if (Array.isArray(apt.serviceIds)) {
        // 2. Dự phòng tương thích ngược cho dữ liệu cũ chỉ có serviceIds
        apt.serviceIds.forEach((sId) => {
          if (!sId) return;

          let sName = "";
          let sPrice = 0;

          if (catalogMap && catalogMap.has(sId)) {
            const found = catalogMap.get(sId);
            if (found) {
              sName = found.name || found.serviceName || "";
              sPrice = Number(found.price) || 0;
            }
          }

          // Nhãn dự phòng an toàn nếu không tìm thấy trong catalog
          if (!sName) {
            sName = `Dịch vụ (${sId})`;
          }

          const current = serviceMap.get(sId) || { id: sId, name: sName, count: 0, revenue: 0 };
          current.revenue += sPrice;

          if (!seenInThisApt.has(sId)) {
            current.count += 1;
            totalServiceCount += 1;
            seenInThisApt.add(sId);
          }
          serviceMap.set(sId, current);
        });
      }
    });

    const sorted = Array.from(serviceMap.values()).sort((a, b) => b.count - a.count || b.revenue - a.revenue);
    const topServices = sorted.slice(0, topN);

    return topServices.map((srv) => ({
      ...srv,
      percentage: totalServiceCount > 0 ? Math.round((srv.count / totalServiceCount) * 100) : 0
    }));
  }

  /**
   * Lấy danh sách lịch hẹn sắp tới:
   * - Loại bỏ lịch cancelled, completed và isDeleted
   * - Kiểm tra cả ngày và giờ bắt đầu: không hiển thị lịch đã qua giờ hiện tại trong ngày hôm nay
   * - Sắp xếp theo ngày tăng dần, giờ bắt đầu tăng dần
   * @param {Array<object>} appointments 
   * @param {number} limit 
   * @returns {Array<object>}
   */
  getUpcomingAppointments(appointments = [], limit = 5) {
    if (!Array.isArray(appointments)) return [];

    const todayStr = this.getTodayString();
    const nowTimeStr = this.getNowTimeString();

    const upcoming = appointments.filter((apt) => {
      if (!apt || apt.isDeleted) return false;
      if (apt.status === "cancelled" || apt.status === "completed") return false;

      const aptDate = apt.appointmentDate || "";
      if (aptDate < todayStr) return false;

      // Nếu là lịch trong ngày hôm nay: phải từ giờ hiện tại trở đi
      if (aptDate === todayStr) {
        const aptStart = apt.startTime || "00:00";
        return aptStart >= nowTimeStr;
      }

      return true;
    });

    upcoming.sort((a, b) => {
      const dateCmp = (a.appointmentDate || "").localeCompare(b.appointmentDate || "");
      if (dateCmp !== 0) return dateCmp;
      return (a.startTime || "").localeCompare(b.startTime || "");
    });

    return upcoming.slice(0, limit);
  }
}

export const statisticsService = new StatisticsService();
