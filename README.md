# Coffee Nắng — `Web_NNKB` (Fullstack React + Node.js)

Phiên bản chuyển đổi toàn bộ nội dung, giao diện và tính năng bảo mật từ dự án `Web_AT` (ASP.NET Core) sang **React (Vite) + Node.js (Express + SQLite + Socket.IO)**.

## 1. Cách chạy nhanh (chế độ phát triển)
```bash
cd /Users/phanduc/Documents/Web_AT/Web_NNKB
npm run dev
```
- **Frontend React (Vite):** http://localhost:5173
- **Backend API & Socket.IO:** http://localhost:5126

## 2. Chạy chế độ Production (1 cổng duy nhất)
```bash
cd /Users/phanduc/Documents/Web_AT/Web_NNKB
npm run build
npm start
```
Mở trực tiếp: http://localhost:5126

## 3. Tài khoản mẫu có sẵn
- **Khách hàng:** `demo@cafenang.vn` / `Customer@Nang2026!`
- **Nhân viên (Barista):** `staff@cafenang.vn` / `Staff@CafeNang2026!`
- **Quản trị viên (Admin):** `admin@cafenang.vn` / `Admin@CafeNang2026!`

## 4. Tính năng đầy đủ (1-1 với Web_AT)
- 42 sản phẩm chia 11 danh mục + tìm kiếm + giỏ hàng mini bay vào giỏ.
- Đặt bàn realtime (12 bàn `B01`–`B12`) bằng modal phủ mờ trên Trang chủ.
- Thanh toán Tiền mặt & VNPay ký **HMAC-SHA512** (hỗ trợ cả Sandbox thật và chế độ Mock QR).
- Cổng Khách hàng 7 tab (Thông tin, Lịch sử đơn, Tìm kiếm đơn, Đặt bàn realtime, Kho Voucher, Bảo mật & TOTP 2FA xác minh QR, Điều khoản).
- **☕ Nắng AI** 3 tầng siêu tiết kiệm token (chặn ngoài chủ đề, đặt/đổi/hủy bàn & thêm đồ uống vào giỏ 0 token, gọi Gemini dự phòng).
- Chat quán realtime + Hộp thư đa khách hàng cho Admin.
- **Admin Control Center** riêng biệt: Tổng quan bảo mật (15 dòng/trang), Đơn hàng Realtime (10 đơn/trang), Đặt bàn (10 đơn/trang) + Quản lý bàn, Quản lý Thực đơn, Người dùng & RBAC, Tường lửa WAF & Chặn IP, Nhật ký Audit / SIEM (15 dòng/trang + xuất JSON) và Sao lưu SQLite.

## 5. Kiến trúc & Tính năng Realtime (Socket.IO)

Hệ thống realtime được xây dựng trên **Socket.IO** (`websocket` + `polling`), xử lý tập trung tại `backend/src/realtime.js` và quản lý phía client qua `frontend/src/context/RealtimeContext.jsx` (kết nối tự động theo phiên đăng nhập bằng cookie `CafeWeb.Auth` / `CafeWeb.Sid`, đồng bộ dữ liệu và đẩy thông báo nổi qua `ToastStack`).

### Phân phòng (Socket Rooms)
- `admins`: Kênh dành riêng cho `Admin` và `Staff` (nhận đơn mới, đặt bàn mới, doanh thu, cảnh báo bảo mật và toàn bộ hội thoại chat).
- `user:<email>`: Kênh cá nhân hóa cho từng khách hàng đã đăng nhập (nhận cập nhật trạng thái đơn hàng & lịch đặt bàn của riêng mình).
- `order:<orderId>`: Kênh theo dõi trực tiếp một đơn hàng cụ thể (client tham gia bằng sự kiện `JoinOrderRoom`).
- `chat:<conversationKey>`: Phòng chat riêng cho từng khách (`user:<email>` hoặc khách vãng lai `guest:<sid>`).

### Chi tiết các tính năng Realtime

1. **Đơn hàng & Thanh toán Realtime** (`NewOrderReceived`, `OrderStatusUpdated`, `JoinOrderRoom`)
   - Khi khách đặt hàng từ Giỏ hàng hoặc thông qua **☕ Nắng AI**, sự kiện `NewOrderReceived` được gửi ngay tới phòng `admins` kèm thông báo nổi và tự động làm mới danh sách ở **Admin Đơn hàng** & **Admin Tổng quan**.
   - Khi Admin/Nhân viên thay đổi trạng thái đơn, hoặc khi cổng **VNPay** / webhook **SePay** (`/api/cart/sepay-webhook`) xác nhận thanh toán chuyển khoản thành công, sự kiện `OrderStatusUpdated` cập nhật tức thì trạng thái đơn trên trang **Xác nhận đơn hàng**, **Chi tiết đơn hàng**, **Đơn hàng của tôi** và **Cổng Khách hàng**.

2. **Đặt bàn & Sơ đồ bàn trống Realtime** (`ReservationCreated`, `ReservationStatusUpdated`, `TableAvailabilityChanged`)
   - Khi khách đặt, đổi hoặc hủy bàn (qua Modal trên Trang chủ, Cổng Khách hàng hoặc **☕ Nắng AI**), hệ thống gửi `ReservationCreated` / `ReservationStatusUpdated` tới Admin và khách liên quan, đồng thời broadcast `TableAvailabilityChanged` tới toàn bộ client.
   - Khi Admin thêm bàn mới, bật/tắt trạng thái hoạt động của bàn hoặc cập nhật lịch đặt bàn, sơ đồ bàn còn trống trong **Modal Đặt bàn**, **Cổng Khách hàng** và **Admin Đặt bàn** tự động đồng bộ ngay lập tức, hạn chế xung đột đặt trùng bàn.

3. **Chat quán Realtime 2 chiều (Đa khách hàng)** (`SendChatMessage`, `ReceiveChatMessage`, `ChatHistory`, `AdminChatThreads`, `AdminSelectConversation`, `AdminMarkRead`)
   - Khách hàng (đã đăng nhập hoặc khách vãng lai theo session) nhắn tin trực tiếp với quán qua widget **Chat quán** (`ShopChatWidget`), tự tải lại 60 tin nhắn gần nhất từ SQLite (`ChatMessages`).
   - Admin/Nhân viên sử dụng hộp thư đa hội thoại (`AdminChatWidget`) để theo dõi danh sách khách đang nhắn, hiển thị số tin nhắn chưa đọc theo thời gian thực, chọn hội thoại, đánh dấu đã đọc và trả lời tức thì.

4. **Thống kê người đang trực tuyến (Online Presence)** (`OnlineStatsUpdated`)
   - Tự động cập nhật ngay khi có kết nối mới hoặc ngắt kết nối: tổng số người đang trực tuyến, tổng kết nối socket, số khách hàng đã đăng nhập, số khách vãng lai, số Admin/Staff đang online và tổng lượt truy cập duy nhất trong ngày.
   - Hiển thị trực tiếp trên thanh giao diện Khách hàng (`CustomerLayout`), thanh điều hướng Quản trị (`AdminLayout`) và **Admin Tổng quan**.

5. **Đồng bộ Thực đơn (Menu) Realtime** (`MenuUpdated`)
   - Khi Admin thêm món mới, cập nhật giá/thông tin hoặc xóa món khỏi thực đơn, sự kiện `MenuUpdated` được broadcast tới tất cả người dùng đang mở **Trang chủ** và **Trang Thực đơn** để tự động tải lại danh sách món mới nhất kèm toast thông báo.

6. **Báo cáo Doanh thu & Chi phí Realtime (Admin)** (`RevenueUpdated`, kết hợp `NewOrderReceived` & `OrderStatusUpdated`)
   - Khi có đơn thanh toán chuyển khoản (SePay) thành công, đơn hàng đổi trạng thái hoặc Admin thêm/xóa khoản chi phí, trang **Admin Doanh thu** tự động tải lại và cập nhật số liệu doanh thu — chi phí — lợi nhuận.

7. **Giám sát Bảo mật & Cảnh báo Audit/WAF Realtime (Admin)** (`AuditLogAdded`)
   - Mỗi sự kiện bảo mật ghi nhận từ `backend/src/security/audit.js` (WAF, đăng nhập bất thường, chặn IP, thao tác quản trị...) được phát ngay tới phòng `admins`.
   - **Admin Tổng quan** tự động cập nhật nhật ký bảo mật mới nhất; riêng các sự kiện mức độ `Critical` sẽ bật ngay thông báo cảnh báo đỏ trên màn hình quản trị.

### Bảng tổng hợp sự kiện Socket.IO

| Sự kiện | Hướng | Phòng / Phạm vi nhận | Chức năng |
| --- | --- | --- | --- |
| `NewOrderReceived` | Server → Client | `admins` | Thông báo & cập nhật đơn hàng mới |
| `OrderStatusUpdated` | Server → Client | `order:<id>`, `user:<email>`, `admins` | Cập nhật trạng thái đơn & xác nhận thanh toán |
| `JoinOrderRoom` | Client → Server | `order:<id>` | Đăng ký theo dõi realtime một đơn hàng |
| `ReservationCreated` | Server → Client | `admins` | Thông báo lịch đặt bàn mới |
| `ReservationStatusUpdated` | Server → Client | `admins`, `user:<email>` | Cập nhật trạng thái đặt/đổi/hủy bàn |
| `TableAvailabilityChanged` | Server → Client | Tất cả client (Broadcast) | Đồng bộ sơ đồ bàn trống realtime |
| `SendChatMessage` | Client → Server | `chat:<key>`, `admins` | Gửi tin nhắn chat (Khách ↔ Admin/Staff) |
| `ReceiveChatMessage` | Server → Client | `chat:<key>`, `admins` | Nhận tin nhắn mới tức thì |
| `ChatHistory` | Server → Client | Socket yêu cầu | Trả về lịch sử 60 tin nhắn gần nhất |
| `AdminChatThreads` | Server → Client | `admins` | Danh sách hội thoại & số tin chưa đọc |
| `AdminSelectConversation` | Client → Server | `admins` | Mở hội thoại & đánh dấu đã đọc |
| `AdminMarkRead` | Client → Server | `admins` | Đánh dấu hội thoại đã đọc |
| `OnlineStatsUpdated` | Server → Client | Tất cả client (Broadcast) | Cập nhật số người online & lượt truy cập hôm nay |
| `MenuUpdated` | Server → Client | Tất cả client (Broadcast) | Tự động đồng bộ thực đơn khi thêm/sửa/xóa món |
| `RevenueUpdated` | Server → Client | `admins` | Tự động cập nhật báo cáo doanh thu & chi phí |
| `AuditLogAdded` | Server → Client | `admins` | Cập nhật log bảo mật & cảnh báo `Critical` |
