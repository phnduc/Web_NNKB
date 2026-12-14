import { Link } from 'react-router-dom';

export default function AccessDeniedPage() {
  return (
    <div className="checkout-card mx-auto my-5 text-center" style={{ maxWidth: 560 }}>
      <div className="display-4 mb-2">🚫</div>
      <h2 className="fw-bold text-danger mb-2">403 · Không có quyền truy cập (RBAC)</h2>
      <p className="text-muted mb-4">
        Tài khoản hiện tại không đủ đặc quyền để mở khu vực này theo nguyên tắc Đặc quyền Tối thiểu (Least Privilege).
      </p>
      <div className="d-flex justify-content-center gap-2">
        <Link to="/" className="btn btn-dark rounded-pill px-4">Về trang chủ</Link>
        <Link to="/login" className="btn btn-outline-dark rounded-pill px-4">Đăng nhập tài khoản khác</Link>
      </div>
    </div>
  );
}
