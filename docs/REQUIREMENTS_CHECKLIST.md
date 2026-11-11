# MA TRẬN ĐỐI CHIẾU YÊU CẦU (REQUIREMENTS TRACEABILITY MATRIX — RTM)
## Dự án: BongBeauty — Beauty Salon Booking & Management System
## Barem chuẩn: 9 Nhóm A–I (Tổng 100 điểm) | Trạng thái: Đóng băng tài liệu theo dõi nội bộ

> **Ghi chú quản lý dự án:**
> - Bảng này là tài liệu theo dõi kỹ thuật nội bộ, KHÔNG hiển thị trên giao diện người dùng của BongBeauty.
> - Điểm con tại mỗi dòng hiện tại là phân bổ công việc nội bộ để đảm bảo tổng điểm từng nhóm khớp 100% với trọng số của PDF.
> - Khi nhận được file PDF gốc từ giảng viên, toàn bộ điểm con sẽ được đối chiếu và chuẩn hóa theo thực tế.
> - Các trạng thái kiểm thử: `NOT STARTED` (Chưa làm), `IN PROGRESS` (Đang triển khai), `PASSED` (Đã kiểm thử đạt), `FAILED` (Kiểm thử lỗi).


> **Cập nhật 27/10/2026:** các dòng C03 và D01–D04 đã chuyển `PASSED` dựa trên bằng chứng chạy thật (xem `docs/TEST_CASES.md`: BK-01…BK-10, AD-01…AD-07 — test đơn vị, test tích hợp trên PostgreSQL và thao tác trình duyệt).
> Các dòng còn lại giữ nguyên trạng thái cho tới khi nghiệm thu thủ công trên giao diện. Dữ liệu chạy thật nay nằm ở Supabase; LocalStorage đóng vai cache/bản nháp (xem `docs/software_architechure_design.md`, mục 4.9). Với các hạng mục chấm điểm theo LocalStorage (nhóm G), chế độ demo (`VITE_DATA_MODE=local`) vẫn hoạt động đầy đủ.

---

| Mã yêu cầu | Tiêu chí PDF | Điểm tối đa | Chức năng BongBeauty | File/module dự kiến | Cách kiểm thử | Trạng thái |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **NHÓM A** | **Phân tích và thiết kế sản phẩm** | **10 điểm** | | | | |
| A01 | Phân tích nghiệp vụ và thiết kế luồng người dùng (User Flows & Data Flow) | 4 điểm | Luồng đặt lịch khách hàng (Customer Booking Flow) và luồng quản trị salon (Admin Management Flow) | `docs/software_architechure_design.md` | Đối chiếu sơ đồ luồng dữ liệu và kịch bản tương tác trên tài liệu thiết kế | IN PROGRESS |
| A02 | Thiết kế cấu trúc thực thể dữ liệu và kiến trúc phân tầng hệ thống | 3 điểm | Cấu trúc Schema (Services, Staff, Customers, Appointments) và mô hình phân tầng Repository - Service - Page | `docs/software_architechure_design.md`, `src/core/store.js` | Kiểm tra định dạng dữ liệu đối tượng/mảng và tính độc lập giữa các tầng mã nguồn | IN PROGRESS |
| A03 | Thiết kế quy trình đặt lịch chi tiết và giao diện ứng dụng salon | 3 điểm | Đặc tả quy trình chọn dịch vụ, tính thời lượng, chọn thợ, chọn khung giờ và wireframe các trang | `docs/software_architechure_design.md` | Kiểm tra tài liệu thiết kế các bước đặt lịch và cấu trúc điều hướng giữa các trang | IN PROGRESS |
| *Cộng Nhóm A* | *Tổng điểm Nhóm A* | *10 / 10 điểm* | | | | |
| **NHÓM B** | **Giao diện và trải nghiệm người dùng** | **10 điểm** | | | | |
| B01 | Cấu trúc HTML5 ngữ nghĩa và hệ thống CSS thuần đa tầng | 4 điểm | Cấu trúc Semantic HTML (header, nav, main, section, aside, footer) và CSS Design System (Tokens, Base, Components, Pages) | `booking.html`, `admin/index.html`, `src/styles/` | Kiểm tra tính hợp lệ thẻ HTML5, kiểm tra các biến CSS tokens không bị trộn lẫn vào trang | IN PROGRESS |
| B02 | Thiết kế Responsive thích ứng đa thiết bị không dùng framework | 3 điểm | Bố cục co giãn mượt mà trên Desktop (1440px), Tablet (768px) và Mobile (375px) bằng CSS Grid/Flexbox thuần | `src/styles/layout.css`, `src/styles/responsive.css` | Co giãn màn hình trên DevTools Responsive Mode, kiểm tra không bị vỡ giao diện hoặc tràn thanh cuộn | NOT STARTED |
| B03 | Thành phần phản hồi UI/UX chuyên nghiệp | 3 điểm | Hộp thoại xác nhận (Modal), thông báo trạng thái (Toast), ngăn kéo (Drawer), trạng thái tải (Loading) và trạng thái trống (Empty State) | `src/components/modal.js`, `src/components/toast.js` | Thực hiện các thao tác thành công/lỗi/chờ dữ liệu, kiểm tra hiển thị Toast, Modal và Empty State tương ứng | NOT STARTED |
| *Cộng Nhóm B* | *Tổng điểm Nhóm B* | *10 / 10 điểm* | | | | |
| **NHÓM C** | **JavaScript và DOM** | **15 điểm** | | | | |
| C01 | Thao tác DOM động an toàn chống tấn công XSS | 5 điểm | Kết xuất danh sách dịch vụ, bảng lịch hẹn, kỹ thuật viên bằng Native DOM APIs (`createElement`, `textContent`) | `src/pages/booking.page.js`, `src/pages/appointments.page.js` | Kiểm tra danh sách hiển thị đúng từ dữ liệu, thử nhập chuỗi mã HTML độc hại xác nhận không bị thực thi | NOT STARTED |
| C02 | Xử lý sự kiện Native và áp dụng Event Delegation | 5 điểm | Lắng nghe submit form, click chọn dịch vụ, thay đổi bộ lọc; ủy quyền sự kiện click trên các bảng dữ liệu động | `src/components/table.js`, `src/pages/services.page.js` | Thao tác bấm nút Xem/Sửa/Xóa trên các dòng được render động, xác nhận bắt đúng phần tử đích | NOT STARTED |
| C03 | Thuật toán Booking Engine và điều phối lịch hẹn | 5 điểm | Tính tổng thời lượng kèm buffer time riêng; kiểm tra ca làm việc, giờ nghỉ, ngày nghỉ thợ; loại bỏ slot đã chiếm; chống trùng lịch (`newStart < existingEnd && newEnd > existingStart`); revalidation khi submit | `src/services/availability.service.js`, `src/services/booking.service.js` | Đặt thử slot trùng lịch hẹn cũ, ngoài ca làm việc hoặc rơi vào ngày nghỉ thợ; xác nhận slot bị vô hiệu hóa và chặn submit | PASSED |
| *Cộng Nhóm C* | *Tổng điểm Nhóm C* | *15 / 15 điểm* | | | | |
| **NHÓM D** | **Quản lý dữ liệu và CRUD** | **15 điểm** | | | | |
| D01 | Chức năng Thêm mới dữ liệu (Create) | 4 điểm | Thêm dịch vụ mới, tạo kỹ thuật viên mới, tạo khách hàng mới, tạo lịch hẹn mới tại quầy | `src/repositories/service.repository.js`, `src/pages/appointment-create.page.js` | Nhập thông tin hợp lệ vào form, bấm Lưu, kiểm tra dữ liệu xuất hiện ngay lập tức trên bảng danh sách | PASSED |
| D02 | Chức năng Hiển thị và Xem chi tiết dữ liệu (Read / Detail) | 3 điểm | Xem danh sách tổng hợp và mở xem chi tiết một lịch hẹn, dịch vụ, nhân viên, khách hàng | `src/pages/appointment-detail.page.js`, `src/components/modal.js` | Bấm vào một bản ghi bất kỳ, kiểm tra toàn bộ thông tin chi tiết hiển thị đầy đủ, chính xác | PASSED |
| D03 | Chức năng Cập nhật dữ liệu (Update) | 4 điểm | Chỉnh sửa thông tin dịch vụ, thông tin thợ, dời lịch hẹn sang ngày/giờ mới hoặc đổi nhân viên phục vụ | `src/repositories/appointment.repository.js`, `src/pages/appointment-edit.page.js` | Sửa ngày hẹn/đổi thợ, bấm Cập nhật, kiểm tra dữ liệu thay đổi và tính lại thời lượng/giá chuẩn xác | PASSED |
| D04 | Chức năng Xóa dữ liệu có xác nhận (Delete) | 4 điểm | Xóa bản ghi dịch vụ/nhân viên/khách hàng demo khỏi LocalStorage; thực hiện soft delete (`isDeleted: true`) trong quản trị (phân biệt rõ với hành động Cancel lịch) | `src/pages/services.page.js`, `src/repositories/storage.repository.js` | Bấm Xóa bản ghi, kiểm tra Modal cảnh báo hiển thị; xác nhận Đồng ý thì bản ghi biến mất khỏi danh sách và bộ nhớ | PASSED |
| *Cộng Nhóm D* | *Tổng điểm Nhóm D* | *15 / 15 điểm* | | | | |
| **NHÓM E** | **Tìm kiếm – Lọc – Sắp xếp – Thống kê** | **10 điểm** | | | | |
| E01 | Tìm kiếm thời gian thực không phân biệt hoa/thường | 3 điểm | Tìm kiếm dịch vụ theo tên; tìm kiếm lịch hẹn theo mã booking code, tên khách hoặc số điện thoại | `src/utils/helpers.js`, `src/pages/appointments.page.js` | Nhập từ khóa chữ hoa/thường/tiếng Việt có dấu, xác nhận bảng lọc dữ liệu tức thời và chính xác | NOT STARTED |
| E02 | Lọc đa điều kiện kết hợp và Sắp xếp đa chiều | 3 điểm | Lọc lịch hẹn kết hợp (Trạng thái + Kỹ thuật viên + Khoảng ngày); lọc dịch vụ theo danh mục/khoảng giá; sắp xếp giá/tên/ngày không mutate mảng gốc | `src/pages/appointments.page.js`, `src/pages/services.page.js` | Áp dụng đồng thời nhiều bộ lọc và đổi thứ tự sắp xếp, xác nhận hiển thị đúng tập con dữ liệu tương ứng | NOT STARTED |
| E03 | Dashboard thống kê chỉ số kinh doanh salon | 4 điểm | Tính tổng số booking, booking hôm nay, doanh thu dự kiến, tỷ lệ hoàn thành; vẽ biểu đồ thanh phân bổ lịch bằng CSS/SVG thuần | `src/services/statistics.service.js`, `src/pages/dashboard.page.js` | Đối chiếu số liệu hiển thị trên các thẻ Dashboard với dữ liệu lịch thực tế, kiểm tra biểu đồ vẽ bằng CSS/SVG thuần | NOT STARTED |
| *Cộng Nhóm E* | *Tổng điểm Nhóm E* | *10 / 10 điểm* | | | | |
| **NHÓM F** | **Form và Validation** | **10 điểm** | | | | |
| F01 | Kiểm tra tính hợp lệ dữ liệu trường (Field Validation) | 4 điểm | Kiểm tra trường bắt buộc, định dạng email, số điện thoại 10 số, số dương cho giá và thời lượng, ngày đặt lịch hợp lệ | `src/services/validation.service.js` | Bỏ trống hoặc nhập sai định dạng sđt/email/giá âm, kiểm tra hệ thống phát hiện lỗi chuẩn xác | NOT STARTED |
| F02 | Xử lý sự kiện Form thời gian thực và hiển thị phản hồi lỗi | 3 điểm | Bắt sự kiện `submit`, `input`, `blur`, gọi `preventDefault()`; hiển thị thông báo lỗi chi tiết ngay dưới từng input | `src/components/form.js`, `src/pages/booking.page.js` | Nhập liệu sai, kiểm tra dòng báo lỗi đỏ hiện ngay dưới ô nhập; sửa đúng thì lỗi biến mất tức thì | NOT STARTED |
| F03 | Kiểm tra ràng buộc nghiệp vụ salon và chặn Double Submit | 3 điểm | Chặn đặt lịch trong quá khứ, kiểm tra lại tính khả dụng của slot khi submit (revalidation), vô hiệu hóa nút submit khi đang xử lý | `src/services/booking.service.js`, `src/pages/booking.page.js` | Chọn ngày trong quá khứ hoặc bấm liên tiếp nút Submit, xác nhận hệ thống chặn tạo đơn trùng lặp | NOT STARTED |
| *Cộng Nhóm F* | *Tổng điểm Nhóm F* | *10 / 10 điểm* | | | | |
| **NHÓM G** | **LocalStorage và quản lý trạng thái** | **10 điểm** | | | | |
| G01 | Lưu trữ và duy trì trạng thái dữ liệu sau reload | 4 điểm | Lưu trữ mảng Services, Staff, Customers, Appointments và tùy chọn giao diện vào LocalStorage; khôi phục nguyên vẹn sau F5 | `src/repositories/storage.repository.js` | Tạo hoặc cập nhật dữ liệu, bấm F5 reload trang, xác nhận dữ liệu mới vẫn hiển thị chính xác | IN PROGRESS |
| G02 | Khởi tạo dữ liệu mẫu ban đầu (Seed Data Initialization) | 3 điểm | Nạp tự động dữ liệu mẫu chuẩn của tiệm salon vào LocalStorage nếu bộ nhớ đang trống lần đầu chạy | `src/repositories/storage.repository.js`, `src/data/seed.json` | Xóa sạch LocalStorage trên DevTools, tải lại trang, xác nhận dữ liệu mẫu được nạp lại đầy đủ | IN PROGRESS |
| G03 | Bắt lỗi JSON hỏng và chức năng Reset Demo Data an toàn | 3 điểm | Bọc `try...catch` khi `JSON.parse` để tránh sập web nếu JSON bị hỏng; nút "Reset Demo Data" có Modal xác nhận | `src/repositories/storage.repository.js`, `src/pages/dashboard.page.js` | Cố ý sửa giá trị LocalStorage thành chuỗi lỗi, reload trang không bị lỗi trắng màn hình; bấm Reset khôi phục thành công | IN PROGRESS |
| *Cộng Nhóm G* | *Tổng điểm Nhóm G* | *10 / 10 điểm* | | | | |
| **NHÓM H** | **ES6+ và tổ chức mã nguồn** | **10 điểm** | | | | |
| H01 | Ứng dụng chuẩn mực cú pháp JavaScript ES6+ | 3 điểm | Sử dụng `let`, `const`, Arrow Functions, Template Literals, Destructuring, Spread/Rest Operators, Default Parameters xuyên suốt | Toàn bộ mã nguồn `.js` | Rà soát toàn bộ source code, xác nhận không dùng `var` và áp dụng đầy đủ các cú pháp hiện đại | IN PROGRESS |
| H02 | Ứng dụng chuyên sâu Array & Object Methods | 4 điểm | Sử dụng `map`, `filter`, `reduce`, `some`, `every`, `find`, `sort`, `Object.entries`, `Object.values` xử lý nghiệp vụ thực tế | `src/services/pricing.service.js`, `src/services/availability.service.js` | Kiểm tra code tính tổng tiền giỏ dịch vụ (reduce), lọc lịch trùng (some/filter), tìm thợ (find) | NOT STARTED |
| H03 | Kiến trúc phân tầng độc lập bằng Native ES Modules | 3 điểm | Tổ chức mã nguồn bằng `import`/`export`, phân tách rõ: Core, Repositories, Services, Components, Pages | Toàn bộ cấu trúc thư mục `src/` | Kiểm tra các thẻ `<script type="module">` và cấu trúc import/export giữa các tầng nghiệp vụ | IN PROGRESS |
| *Cộng Nhóm H* | *Tổng điểm Nhóm H* | *10 / 10 điểm* | | | | |
| **NHÓM I** | **Hoàn thiện sản phẩm và bảo vệ** | **10 điểm** | | | | |
| I01 | Hoàn thiện nghiệp vụ thực tế và ổn định hệ thống | 3 điểm | Toàn bộ luồng đặt lịch và quản trị chạy trơn tru, không nút chết, không link hỏng, console sạch 100% cảnh báo và lỗi | Toàn bộ ứng dụng BongBeauty | Thao tác toàn bộ luồng từ Đặt lịch -> Quản trị -> Thống kê, kiểm tra tab Console trên DevTools không có lỗi đỏ | NOT STARTED |
| I02 | Bộ tài liệu phát triển và thuyết minh bảo vệ đồ án | 3 điểm | Bộ tài liệu kỹ thuật đầy đủ: `REQUIREMENTS_CHECKLIST.md`, `ES6_USAGE.md`, `software_architechure_design.md`, `TEST_CASES.md` | Thư mục `docs/` | Kiểm tra nội dung 4 file tài liệu, đối chiếu tính khớp lệnh 100% với mã nguồn thực tế | IN PROGRESS |
| I03 | Kịch bản bảo vệ, demo trực tiếp và ứng biến theo yêu cầu giảng viên | 4 điểm | Demo trực tiếp các luồng nghiệp vụ, giải thích bản chất kỹ thuật trong mã nguồn và sẵn sàng xử lý yêu cầu sửa/thêm chức năng ngay tại buổi bảo vệ | Kịch bản bảo vệ đồ án & cấu trúc mã nguồn mở rộng linh hoạt | Giảng viên yêu cầu đổi điều kiện lọc hoặc đổi luồng đặt lịch: sinh viên định vị đúng file, sửa và chạy lại thành công | NOT STARTED |
| *Cộng Nhóm I* | *Tổng điểm Nhóm I* | *10 / 10 điểm* | | | | |

---

### TỔNG KẾT BAREM CHUẨN: 100 / 100 ĐIỂM
- Nhóm A (Phân tích và thiết kế sản phẩm): 10 điểm
- Nhóm B (Giao diện và trải nghiệm người dùng): 10 điểm
- Nhóm C (JavaScript và DOM): 15 điểm
- Nhóm D (Quản lý dữ liệu và CRUD): 15 điểm
- Nhóm E (Tìm kiếm – Lọc – Sắp xếp – Thống kê): 10 điểm
- Nhóm F (Form và Validation): 10 điểm
- Nhóm G (LocalStorage và quản lý trạng thái): 10 điểm
- Nhóm H (ES6+ và tổ chức mã nguồn): 10 điểm
- Nhóm I (Hoàn thiện sản phẩm và bảo vệ): 10 điểm
