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
