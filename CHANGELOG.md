# Nhật ký thay đổi (Changelog)

Ghi lại những thay đổi đáng chú ý của Caspace Booth (SelfBooth).

Theo cách ghi của [Keep a Changelog](https://keepachangelog.com/vi/1.1.0/). Dự án có 2 phần phát hành riêng:

- **Web** (`caspace.vn`, gồm `client/` và `client/api/`): deploy liên tục lên Vercel khi merge vào `main`, nên ghi **theo ngày**.
- **App phòng chụp** (`booth-agent/`, Setup.exe cài trên máy Windows): ghi **theo phiên bản** trong `booth-agent/package.json`. Mỗi lần đổi phiên bản phải build lại Setup.exe và cài lên từng máy.

## Cách ghi

- Mỗi PR có thay đổi người dùng hoặc nhân viên thấy được: thêm 1 dòng vào mục **Chưa phát hành** ngay trong PR đó.
- Nhóm theo: **Thêm** (tính năng mới), **Thay đổi**, **Sửa** (lỗi), **Xoá**, **Bảo mật**.
- Viết theo cái người dùng thấy, không viết theo tên hàm. Kèm số PR nếu có.
- Khi merge vào `main` (web) hoặc khi phát hành Setup.exe (app phòng chụp): chuyển các dòng sang mục có ngày hoặc số phiên bản.

---

## Chưa phát hành

### App phòng chụp 1.1.5

#### Thêm
- Ảnh không lên được kho (Supabase Storage) thì app ghi lại lý do và gửi kèm lần thử lại. Ví dụ: `NETWORK_ENOTFOUND` (mạng hoặc DNS chặn), `NETWORK_TIMEOUT` (mạng quá chậm), `STORAGE_403_…` (kho từ chối). Dòng `[retry]` trong `agent.log` cũng ghi rõ lý do thay vì chỉ ghi `NETWORK`. Mỗi lỗi chỉ báo một lần, kèm loại ảnh bị lỗi (ảnh gốc, ảnh thu nhỏ hay ảnh xem trước).

### Web

#### Thêm
- `/api/booth/init` ghi lý do lỗi do máy phòng chụp gửi lên vào nhật ký Vercel, dòng `[booth-upload:failure]`. Nhật ký chỉ có mã phòng, loại ảnh, mã lỗi, mã HTTP, thời gian và số lần thử; không có số điện thoại hay đường dẫn ảnh (mã lỗi có chuỗi từ 9 chữ số trở lên bị bỏ qua). Lý do: ngày 13/12/2026, booth-2 xin được link gửi ảnh nhưng không đẩy được ảnh lên kho, và máy chủ không thấy được lý do.

---

## App phòng chụp (booth-agent)

### 1.1.4 · 27/11/2026 (#117)
#### Thay đổi
- Gửi 8 ảnh cùng lúc (trước đó 4); 200 ảnh khoảng 5–8 phút.
- Mỗi máy được tối đa 3.000 lượt gọi API mỗi 10 phút.

### 1.1.3 · 27/11/2026 (#116)
#### Thêm
- Ô **"Tốc độ gửi"** trên trang trạng thái: thời gian và Mbps trung bình của 20 ảnh gần nhất.
#### Thay đổi
- Gửi 4 ảnh cùng lúc (trước đó 2).
- Giới hạn lượt gửi tính riêng từng máy, nên 4 máy dùng chung mạng của quán không làm chậm nhau.

### 1.1.2 · 25/11/2026 (#115)
#### Sửa
- Ô "Gửi lại thư mục" không còn tự xoá chữ đang gõ.
- Tìm được thư mục theo số điện thoại, và nói rõ lý do khi không gửi được.

### Trước 1.1.2 · 23–25/11/2026 (#92, #98)
#### Thêm
- App chạy ngầm trên máy Windows: tự gửi ảnh JPEG trong thư mục `Output` của Capture One lên caspace.vn. Số điện thoại lấy từ 10 số đầu của tên thư mục.
- Mỗi ảnh gửi kèm ảnh nhỏ 400px và bản xem trước 1600px.
- Bộ cài Setup.exe cài vào `Program Files`, không cần dùng terminal.
- Mỗi máy có mã bí mật riêng 8 ký tự. Nhập sai nhiều lần thì bị khoá.
- Trang trạng thái tại `http://127.0.0.1:47821`.
- Chỉ gửi ảnh xuất từ ngày 25/11/2026 trở đi.
#### Bảo mật
- Trang trạng thái có token CSRF và chỉ nhận truy cập từ chính máy đó. Thư mục cài đặt bị khoá quyền ghi.

---

## Web (caspace.vn)

### 29/11/2026
#### Thêm
- Trang ghép khung có thêm 2 chế độ **Bố cục** và **Chỉnh ô**. Kéo, phóng to bằng 2 ngón và xoay ảnh mượt hơn (#118).
- Bảng ảnh phòng chụp đánh dấu ảnh đã nằm trong khung, và cho thay ảnh vào ô khi khung đã đầy.

### 25/11/2026
#### Thêm
- Giao diện mới cho trang khách (#108).
- Bản xem trước 1600px cho ảnh khách gửi (#112).
- Color Lab lấy được ảnh phòng chụp và ảnh khách đã gửi (#114).
#### Thay đổi
- Ảnh khách gửi và đơn in tự xoá sau 6 giờ (#109).
#### Sửa
- Nút "Ảnh phòng chụp" luôn hiện trong trang ghép khung (#110).
- Phóng to ảnh không còn tải lại ảnh nhiều lần (#111).
- Nút ổ khoá nằm ngay trên ảnh đang chỉnh (#113).

### 24/11/2026: Ảnh phòng chụp tự lên hệ thống
#### Thêm
- API cho máy phòng chụp `/api/booth/*` (#91).
- Khách nhập số điện thoại là thấy ảnh phòng chụp, ảnh vào thẳng trang ghép khung (#93, #107).
- Gửi nhiều khung cho quán bằng một lần bấm (#94).
- Trang nhân viên hiện số ảnh phòng chụp và có nút "Mở lại 6 giờ" (#95).
- Ảnh khách gửi qua `/upload-anh` cũng hiện trong màn chọn ảnh (#100).
- Editor mở ngay sau khi chọn ảnh, xem ảnh lớn và lưu ảnh về máy (#101).
#### Thay đổi
- Tải ảnh về: Android và máy tính tải thẳng, iPhone vẫn dùng bảng chia sẻ (#102).
- Ảnh phòng chụp tự xoá khỏi Supabase sau 6 giờ.
#### Khác
- Có tài liệu rollback cho đợt thay đổi này: `docs/ROLLBACK-BOOTH-AUTO-UPLOAD.md` (#97, #99, #104).

### 21–22/11/2026: Tối ưu gửi ảnh của khách
#### Thêm
- Đo thời gian gửi ảnh thật của khách (#73).
- Đọc ảnh ngay khi khách chọn. Khách chọn ảnh trước, nhập số điện thoại sau (#85, #86).
- Gửi song song 2 ảnh một lúc (#87).
#### Thay đổi
- Ảnh xem trước cho nhân viên không dùng Image Transformations nữa (#74).
- Lưu khung bằng JPEG chất lượng 0,95 (#88).
- Mỗi API có bộ đếm giới hạn lượt riêng (#89).
#### Sửa
- Ảnh bị treo thì tự thử lại; báo lỗi sau 45 giây treo mà không dừng cả lượt gửi (#75).
- TUS báo lỗi 400 (#76); Android gửi ảnh lớn bị treo (#84).

### Tháng 10/2026
- Khách tự gửi ảnh lên, kèm trang ảnh cho nhân viên (#68). Gửi được tiếp khi mất mạng giữa chừng (#69, #70).
- Color Lab có các preset màu phim, và hết giật khi xem trước (#67).
- Chỉnh ảnh trên điện thoại dễ hơn (#71). Trang nhân viên luôn hiện ảnh mới nhất lên đầu (#72).

### Tháng 9/2026
- Ảnh tự vừa khung. Có nút tự điền tất cả khung (#42–#47, #66).
- Chọn nhiều ảnh cùng lúc cho một khung. Bấm vào ô là mở chọn ảnh (#48, #55, #56).
- Preset đen trắng; trên iPhone, Lưu ảnh mở bảng chia sẻ (#50, #51, #53).
- Đặt in được ngay cả khi chưa điền hết khung (#54).
- Bản nháp giữ lại khi Safari tải lại trang (#57).
- Admin sắp được thứ tự mẫu trong từng phòng (#61).
- Tăng tốc đặt in và lưu ảnh (#59, #60, #62–#65). PR #62 gây lỗi nên đã hoàn tác ở #63.

### Tháng 8/2026: Ra mắt
- Admin Template Studio, phiên bản đầu tiên của trải nghiệm khách, và hàng đợi in (#1–#15).
- Danh mục mẫu và phòng chuyển sang Supabase (#14). Thư viện ảnh tự động (#20–#25).
- Cài đặt thương hiệu cho trang (#31–#33).
- Sửa nhiều lỗi editor và tải ảnh trên iOS Safari (#16–#19, #26–#30, #35–#38).
- Tối ưu tải danh mục mẫu (#39–#41).
