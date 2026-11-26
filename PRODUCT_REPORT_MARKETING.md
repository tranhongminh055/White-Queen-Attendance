# BÁO CÁO TOÀN VĂN SẢN PHẨM: WHITE QUEEN — ATTENDANCE FOR AI

> **Mục đích tài liệu:** Hồ sơ thông tin sản phẩm đầy đủ, chính xác 100% từ hệ thống thực tế, dùng làm nguồn dữ liệu đầu vào cho ChatGPT / đội ngũ Marketing biên soạn bài đăng quảng cáo trên Facebook, landing page, pitch deck hoặc thông cáo ra mắt sản phẩm.

---

## 1. THÔNG TIN ĐỊNH DANH SẢN PHẨM

- **Tên sản phẩm:** **White Queen — Attendance For AI**
- **Đơn vị phát triển / Nhà phát hành:** **Vibio Technology**
- **Lĩnh vực:** EdTech · AI Sinh trắc học (Biometric AI) · Tự động hóa quản lý giảng dạy & điểm danh thông minh
- **Nền tảng hoạt động:**
  - **Cổng Web Sinh viên (Web Portal):** [https://white-queen-attendance.netlify.app/](https://white-queen-attendance.netlify.app/) (chạy trực tiếp trên trình duyệt máy tính & điện thoại, không cần cài app)
  - **Phần mềm Windows cho Giảng viên (Desktop App):** Ứng dụng native Windows 10/11 (`.NET 10 WinForms + WebView2`, đóng gói chuẩn **MSIX**, phát hành trên **Microsoft Store** — Mã sản phẩm: `9NTSK7KDQ71X`, phiên bản `1.0.1.0`)
  - **Chính sách quyền riêng tư (Privacy Policy):** [https://white-queen-attendance.netlify.app/privacy.html](https://white-queen-attendance.netlify.app/privacy.html)
- **Tuyên ngôn cốt lõi (Core Positioning):**
  > *"Điểm danh cả giảng đường chỉ trong vài giây bằng AI nhận diện khuôn mặt thời gian thực — Không chạm, không điểm danh hộ, không nhập liệu thủ công."*

---

## 2. BÀI TOÁN THỰC TẾ & NỖI ĐAU KHÁCH HÀNG (PAIN POINTS)

Trong các lớp học đại học, cao đẳng, trung tâm đào tạo hay hội thảo đông người, việc điểm danh truyền thống đang gây ra hàng loạt vấn đề:

1. **Lãng phí thời gian giảng dạy:** Đọc tên thủ công một lớp 60–150 sinh viên tốn từ 10–15 phút mỗi buổi học (mất hàng chục giờ mỗi học kỳ).
2. **Gian lận, điểm danh hộ tràn lan:** Ký giấy hộ, quét mã QR gửi qua nhóm Zalo/Messenger cho bạn ở nhà quét giùm — giảng viên gần như không thể kiểm soát.
3. **Quản lý thủ công dễ sai sót:** Tổng hợp file Excel rời rạc từng buổi, mất dữ liệu, khó thống kê sinh viên đi trễ/vắng quá quy định để cảnh báo sớm.
4. **Rào cản phần cứng đắt đỏ:** Các hệ thống máy chấm công/camera AI chuyên dụng truyền thống đòi hỏi chi phí lắp đặt hàng chục triệu đồng và quy trình triển khai phức tạp.

**Giải pháp của White Queen — Attendance For AI:** Tận dụng chính **webcam laptop của giảng viên** và **trình duyệt trên thiết bị cá nhân của sinh viên**, kết hợp AI sinh trắc học hiện đại và nền tảng đám mây để biến bất kỳ phòng học nào thành phòng học thông minh chỉ trong vài phút.

---

## 3. KIẾN TRÚC HỆ SINH THÁI 3 THÀNH PHẦN ĐỒNG BỘ

White Queen không phải một công cụ rời rạc mà là một **hệ sinh thái khép kín 3 lớp**, vận hành **100% bằng camera thật, suy luận AI thật và dữ liệu đồng bộ thời gian thực trên Cloud PostgreSQL**:

1. **Web Portal dành cho Sinh viên (`Vue 3 + Vite`, triển khai trên Netlify):**
   - Sinh viên mở link trên trình duyệt để đăng ký tài khoản, quét khuôn mặt sinh trắc học 5 góc độ và tham gia lớp học phần.
   - Hỗ trợ cả **đăng nhập bằng mật khẩu** lẫn **đăng nhập trực tiếp bằng khuôn mặt thật**.
2. **Phần mềm Desktop dành cho Giảng viên (`.NET 10 WinForms + WebView2`, Windows 10/11):**
   - Giao diện tối hiện đại theo phong cách buồng lái điều khiển (Biometric HUD), tối ưu hiệu năng cho việc quét camera liên tục tại lớp.
   - Quản lý lớp học, import danh sách sinh viên từ Excel, mở phiên điểm danh AI tự động, tra cứu lịch sử 3 bước và xuất báo cáo chuyên cần đa định dạng.
3. **Cloud Backend API & Cơ sở dữ liệu (`FastAPI + PostgreSQL`, triển khai trên Render):**
   - Xử lý xác thực bảo mật, lưu trữ vector đặc trưng khuôn mặt (128 chiều), quản lý danh sách trắng lớp học, nhật ký điểm danh và thống kê chuyên cần tức thời.

---

## 4. CÁC TÍNH NĂNG ĐỘT PHÁ & ĐIỂM KHÁC BIỆT (USP)

### 4.1. Công nghệ AI Sinh trắc học 468 điểm mốc & Vector 128 chiều
- Sử dụng **MediaPipe Face Landmarker (468 điểm mốc khuôn mặt 3D)** kết hợp mạng trích xuất đặc trưng **`@vladmandic/face-api` (Vector 128-D)**.
- **Đăng ký khuôn mặt 5 góc toàn diện:** Hệ thống hướng dẫn sinh viên quét tuần tự 5 góc: **Nhìn thẳng → Quay trái → Quay phải → Ngẩng lên → Cúi xuống**, giúp nhận diện chính xác ngay cả khi sinh viên nghiêng đầu hoặc di chuyển tự nhiên lúc vào lớp.
- **Thuật toán chống ngược sáng (LUT Enhancement):** Tự động cân bằng ánh sáng, giúp nhận diện ổn định trong điều kiện phòng học thiếu sáng hoặc ngược sáng cửa sổ/máy chiếu.

### 4.2. Cơ chế Chống gian lận 3 lớp — Triệt tiêu "Điểm danh hộ"
- **Lớp 1 — Chống giả mạo (Liveness Detection):** Ngăn chặn hành vi dùng ảnh chụp hoặc video phát trên màn hình điện thoại để qua mặt camera.
- **Lớp 2 — Khóa định danh khuôn mặt 1:1 (One-Face-One-Account Lock):** Mỗi khuôn mặt chỉ được gắn cố định với **duy nhất 1 tài khoản sinh viên**. Hệ thống tự động khóa đăng ký lại tùy tiện và chặn hoàn toàn việc dùng 1 khuôn mặt đăng ký chéo cho nhiều tài khoản khác nhau.
- **Lớp 3 — Xác thực danh sách trắng lớp học (`ClassRoster` Whitelist):** Khi sinh viên tham gia lớp trên Web Portal, hệ thống đối chiếu đồng thời **MSSV + Họ tên + Email** với danh sách chính thức do giảng viên tải lên. Người ngoài không thể tự ý chui vào lớp.

### 4.3. Điểm danh AI không chạm & Giọng nói tiếng Việt (TTS)
- Giao diện **Biometric HUD** hiển thị trực quan trạng thái quét thời gian thực.
- Camera tự động nhận diện liên tục nhiều sinh viên bước qua mà không cần bấm nút từng người.
- Tự động phân loại trạng thái: **Có mặt (Present)**, **Đi trễ (Late)**, **Vắng (Absent)** và tính tỷ lệ chuyên cần tức thì.
- Tích hợp **Giọng nói tiếng Việt (Text-to-Speech)** tự động chào mừng và đọc xác nhận ngay khi nhận diện thành công, tạo trải nghiệm hiện đại và minh bạch cho cả lớp.

### 4.4. Quản lý lớp học & AI Phân loại tài liệu Excel thông minh
- Giảng viên tạo lớp học phần nhanh chóng và **import hàng loạt danh sách sinh viên từ file Excel (`.xlsx`) / CSV**.
- Tích hợp **AI Kiểm duyệt & Phân loại tài liệu ngữ nghĩa (Semantic Roster Classifier):** Tự động kiểm tra cấu trúc và nội dung file tải lên, thông minh nhận diện và từ chối các file tải nhầm (như bảng tính tài chính, lịch trình Sprint, thời khóa biểu rác...) cũng như chặn nhập tên lớp vô nghĩa.
- Theo dõi trực quan tiến độ sinh viên đã tham gia lớp (`0/N` → `N/N`) và trạng thái đã đăng ký sinh trắc học của từng người.

### 4.5. Tra cứu Lịch sử điểm danh 3 bước trực quan
- **Bước 1 — Tổng quan theo lớp:** Thống kê tổng số lớp, tổng số buổi đã dạy, tỷ lệ chuyên cần trung bình toàn bộ và biểu đồ cột so sánh từng lớp.
- **Bước 2 — Danh sách buổi học:** Xem từng buổi điểm danh của lớp, lọc theo trạng thái và sắp xếp mới nhất / cũ nhất.
- **Bước 3 — Bảng chi tiết từng sinh viên:** Hiển thị 5 chỉ số KPI tổng quan, tìm kiếm nhanh theo MSSV/Họ tên, lọc `Tất cả / Có mặt / Đi trễ / Vắng`, phân trang mượt mà, xuất CSV và in báo cáo ngay tại chỗ.

### 4.6. Xuất báo cáo chuyên nghiệp 4 định dạng & Live Preview A4
- Chọn khoảng thời gian linh hoạt bằng bộ lọc nhanh (preset) hoặc **Lịch 2 tháng tương tác** (tự động đánh dấu chính xác những ngày có buổi học thật).
- Hỗ trợ xuất **4 định dạng phổ biến:** **PDF**, **Excel (UTF-8 BOM — không lỗi font tiếng Việt)**, **CSV**, và **JSON**.
- **Xem trước trực tiếp (Live Preview)** bố cục tài liệu khổ A4 kèm biểu đồ chuyên cần ngay trước khi xuất file, hiển thị tiến trình xử lý 4 bước và lưu danh sách **Báo cáo gần đây** để mở lại bất cứ lúc nào.

---

## 5. HÀNH TRÌNH TRẢI NGHIỆM THỰC TẾ (USER JOURNEY)

### Dành cho Sinh viên (Chỉ mất chưa đầy 1 phút — 1 lần duy nhất)
1. Truy cập Web Portal [https://white-queen-attendance.netlify.app/](https://white-queen-attendance.netlify.app/) trên điện thoại hoặc laptop.
2. Đăng ký tài khoản & tham gia lớp học bằng mã lớp (hệ thống tự xác thực MSSV/Họ tên/Email).
3. Thực hiện quét khuôn mặt 5 góc theo hướng dẫn trực quan trên màn hình → **Hoàn tất!** Từ các buổi sau, sinh viên chỉ cần nhìn vào camera tại lớp để điểm danh tự động.

### Dành cho Giảng viên (Nhanh gọn trong 4 bước)
1. Cài đặt **White Queen - Attendance For AI** trên Windows 10/11 (qua Microsoft Store) và đăng nhập bằng mật khẩu hoặc khuôn mặt.
2. Tạo lớp học phần và kéo thả file Excel danh sách sinh viên.
3. Mở phiên **Điểm danh AI** vào đầu buổi học → Camera tự quét, tự ghi nhận và phát giọng nói xác nhận.
4. Kết thúc buổi hoặc cuối học kỳ → Vào mục **Lịch sử** hoặc **Xuất báo cáo** tải ngay file PDF/Excel chuẩn đẹp để nộp phòng đào tạo.

---

## 6. BẢO MẬT & QUYỀN RIÊNG TƯ

- **Mã hóa mật khẩu chuẩn công nghiệp:** Sử dụng thuật toán **PBKDF2-HMAC-SHA256**.
- **Bảo vệ dữ liệu sinh trắc học:** Nhận diện dựa trên vector toán học 128 chiều (embeddings), đồng bộ qua kết nối HTTPS bảo mật.
- **Minh bạch pháp lý:** Công khai đầy đủ Chính sách quyền riêng tư tại [white-queen-attendance.netlify.app/privacy.html](https://white-queen-attendance.netlify.app/privacy.html).
- **An toàn cài đặt trên Windows:** Đóng gói chuẩn **MSIX** theo tiêu chuẩn kiểm duyệt của Microsoft Store, cài đặt sạch và gỡ bỏ hoàn toàn không để lại rác hệ thống.

---

## 7. ĐỐI TƯỢNG KHÁCH HÀNG MỤC TIÊU (TARGET AUDIENCE)

1. **Giảng viên Đại học / Cao đẳng:** Dạy các lớp đại cương, lớp đông 50–200 sinh viên, cần tiết kiệm thời gian và chống điểm danh hộ tuyệt đối.
2. **Trung tâm Ngoại ngữ, Luyện thi, Đào tạo Tin học / Kỹ năng:** Cần điểm danh chuyên nghiệp, hiện đại và xuất báo cáo chuyên cần gửi phụ huynh/học viên nhanh chóng.
3. **Trường THPT, Trường Quốc tế & Ban quản lý đào tạo:** Muốn số hóa quy trình quản lý lớp học mà không phải đầu tư hạ tầng phần cứng đắt tiền.
4. **Đơn vị tổ chức Workshop, Khóa học doanh nghiệp, CLB sinh viên:** Cần check-in nhanh, ấn tượng công nghệ cao và xuất danh sách tham dự ngay lập tức.

---

## 8. BẢNG SO SÁNH NHANH (DÙNG LÀM ĐIỂM NHẤN QUẢNG CÁO)

| Tiêu chí | Điểm danh giấy / đọc tên | Quét mã QR | **White Queen — Attendance For AI** |
| :--- | :--- | :--- | :--- |
| Thời gian điểm danh (100 SV) | 10–15 phút | 2–3 phút | **Vài chục giây (tự động liên tục)** |
| Chống điểm danh hộ | Kém (ký hộ dễ dàng) | Rất kém (gửi ảnh QR qua chat) | **Tuyệt đối (AI 468 điểm + Liveness + Khóa 1:1)** |
| Thiết bị cần thiết | Giấy in, bút | Máy chiếu + điện thoại | **Chỉ cần webcam laptop sẵn có** |
| Tổng hợp & xuất báo cáo | Nhập Excel thủ công | Xuất thô, hay lỗi font | **Tự động 4 định dạng (PDF, Excel chuẩn Việt, CSV, JSON) + Biểu đồ** |
| Trải nghiệm lớp học | Nhàm chán, mất giờ | Lộn xộn | **Hiện đại, không chạm, giọng nói AI tiếng Việt** |

---

## 9. GỢI Ý GÓC TIẾP CẬN & PROMPT MẪU CHO CHATGPT VIẾT BÀI FACEBOOK

Bạn có thể đính kèm trực tiếp file này vào ChatGPT và dùng một trong các prompt sau:

### Prompt 1 — Bài ra mắt sản phẩm (Launch Post, chuyên nghiệp & ấn tượng)
> *"Dựa vào file báo cáo sản phẩm White Queen — Attendance For AI đính kèm, hãy viết 1 bài post Facebook ra mắt sản phẩm khoảng 250–350 chữ. Giọng văn hiện đại, truyền cảm hứng công nghệ, mở đầu bằng hook mạnh về nỗi đau mất 15 phút điểm danh và nạn điểm danh hộ, nêu bật 4–5 tính năng ăn tiền nhất (AI 468 điểm, 5 góc chống ngược sáng, khóa 1:1 chống điểm danh hộ, giọng nói tiếng Việt, xuất báo cáo PDF/Excel A4), kết thúc bằng Call-to-Action mời dùng thử Web Portal và tải app Windows trên Microsoft Store. Kèm emoji tinh tế và 5–8 hashtag phù hợp."*

### Prompt 2 — Bài đánh mạnh nỗi đau giảng viên / trung tâm (Pain-Point & Conversion)
> *"Dựa vào tài liệu đính kèm, hãy viết 3 phiên bản bài quảng cáo Facebook (ngắn / trung bình / storytelling) nhắm vào Giảng viên đại học và Chủ trung tâm đào tạo. Tập trung vào việc tiết kiệm thời gian, triệt tiêu hoàn toàn điểm danh hộ mà không cần mua máy chấm công đắt tiền. Không bịa thêm tính năng ngoài tài liệu."*

### Prompt 3 — Bài dạng Carousel / Ảnh trượt (5–7 slide Facebook)
> *"Từ tài liệu White Queen — Attendance For AI đính kèm, hãy lên kịch bản nội dung cho 1 bài đăng Facebook dạng Carousel 6 ảnh (Slide 1: Hook gây chú ý, Slide 2: Nỗi đau điểm danh cũ, Slide 3: Quét 5 góc AI & Chống điểm danh hộ 3 lớp, Slide 4: Điểm danh không chạm + Giọng nói tiếng Việt, Slide 5: Báo cáo PDF/Excel tự động trong 1 click, Slide 6: CTA dùng thử ngay) kèm caption ngắn gọn cho bài đăng."*

