import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useRealtime } from '../context/RealtimeContext';
import AdminChatWidget from './AdminChatWidget';
import ToastStack from './ToastStack';

export default function AdminLayout() {
  const { user, logout } = useAuth();
  const { onlineStats } = useRealtime();
  const navigate = useNavigate();

  const linkClass = ({ isActive }) => `admin-menu__item ${isActive ? 'is-active' : ''}`;

  return (
    <div className="admin-body min-vh-100">
      <div className="admin-shell">
        <aside className="admin-sidebar" aria-label="Điều hướng quản trị hệ thống">
          <NavLink className="admin-brand" to="/admin">
            <img src="/images/logo.jpg" alt="Coffee Nắng" className="admin-brand__logo" />
            <div>
              <strong>Coffee Nắng</strong>
              <small>ADMIN CONTROL CENTER</small>
            </div>
          </NavLink>

          <div className="admin-sidebar__section">Vận hành &amp; Kinh doanh</div>
          <nav className="admin-menu">
            <NavLink className={linkClass} to="/admin" end>
              <span className="admin-menu__icon">📊</span>
              <span>Tổng quan hệ thống</span>
            </NavLink>
            <NavLink className={linkClass} to="/admin/revenue">
              <span className="admin-menu__icon">📈</span>
              <span>Thống kê Doanh thu</span>
            </NavLink>
            <NavLink className={linkClass} to="/admin/orders">
              <span className="admin-menu__icon">🧾</span>
              <span>Đơn hàng (Realtime)</span>
            </NavLink>
            <NavLink className={linkClass} to="/admin/reservations">
              <span className="admin-menu__icon">🪑</span>
              <span>Bàn &amp; Lịch đặt bàn</span>
            </NavLink>
            <NavLink className={linkClass} to="/admin/table-qr">
              <span className="admin-menu__icon">📱</span>
              <span>Mã QR đặt món bàn</span>
            </NavLink>
            <NavLink className={linkClass} to="/admin/products">
              <span className="admin-menu__icon">☕</span>
              <span>Quản lý Thực đơn</span>
            </NavLink>
          </nav>

          <div className="admin-sidebar__section">Bảo mật &amp; Hệ thống (SOC)</div>
          <nav className="admin-menu">
            <NavLink className={linkClass} to="/admin/users">
              <span className="admin-menu__icon">👥</span>
              <span>Người dùng &amp; RBAC</span>
            </NavLink>
            <NavLink className={linkClass} to="/admin/security">
              <span className="admin-menu__icon">🛡️</span>
              <span>WAF &amp; Chặn IP</span>
            </NavLink>
            <NavLink className={linkClass} to="/admin/audit-logs">
              <span className="admin-menu__icon">📜</span>
              <span>Nhật ký Audit / SIEM</span>
            </NavLink>
            <NavLink className={linkClass} to="/admin/backup">
              <span className="admin-menu__icon">💾</span>
              <span>Sao lưu &amp; Phục hồi</span>
            </NavLink>
            <NavLink className={linkClass} to="/admin/account-security">
              <span className="admin-menu__icon">🔐</span>
              <span>Bảo mật &amp; 2FA Admin</span>
            </NavLink>
          </nav>

          <div className="admin-sidebar__footer">
            <div className="d-flex align-items-center justify-content-between px-2 py-1 mb-2 rounded-3" style={{ background: 'rgba(22, 163, 74, 0.16)', fontSize: '0.78rem', color: '#bbf7d0' }}>
              <span>🟢 Đang truy cập</span>
              <strong>{onlineStats.onlineUsers} người</strong>
            </div>
            <div className="admin-profile-pill mb-2">
              <span className="admin-profile-pill__dot" />
              <div className="admin-profile-pill__info">
                <strong>{user?.fullName || 'Admin'}</strong>
                <small>{user?.email || 'admin@cafenang.vn'}</small>
              </div>
            </div>
            <button
              type="button"
              onClick={async () => {
                await logout();
                navigate('/login');
              }}
              className="btn btn-outline-light btn-sm w-100 rounded-pill"
            >
              Đăng xuất Quản trị
            </button>
          </div>
        </aside>

        <main className="admin-main p-4">
          <Outlet />
        </main>
      </div>

      <ToastStack />
      <AdminChatWidget />
    </div>
  );
}
