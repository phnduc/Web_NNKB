import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { apiFetch } from '../api';
import { useAuth } from '../context/AuthContext';
import { useCart } from '../context/CartContext';
import { useRealtime } from '../context/RealtimeContext';
import NangAiWidget from './NangAiWidget';
import ShopChatWidget from './ShopChatWidget';
import ReservationModal from './ReservationModal';
import ToastStack from './ToastStack';

export default function CustomerLayout() {
  const { user, logout } = useAuth();
  const { totalCount, activeTable, setTableSession, clearTableSession } = useCart();
  const { onlineStats, pushToast } = useRealtime();
  const navigate = useNavigate();
  const location = useLocation();
  const [bookingModal, setBookingModal] = useState({ open: false, time: '', guests: 2 });

  // Hỗ trợ quét QR dạng ?table=B01 trên mọi trang khách hàng
  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const tableCode = params.get('table');
    if (tableCode && tableCode.toUpperCase() !== activeTable?.tableNumber) {
      apiFetch(`/api/reservations/table/${encodeURIComponent(tableCode)}`)
        .then((res) => {
          setTableSession(res.table);
          pushToast(`🪑 Đang gọi món tại bàn ${res.table.tableNumber}`, `${res.table.name} · ${res.table.area}`, 'success');
        })
        .catch(() => {});
    }
  }, [location.search, activeTable?.tableNumber, setTableSession, pushToast]);

  // Tài khoản Admin luôn dùng giao diện Admin Control Center riêng
  useEffect(() => {
    if (user?.role === 'Admin' && !location.pathname.startsWith('/portal')) {
      navigate('/admin', { replace: true });
    }
  }, [user?.role, location.pathname, navigate]);

  useEffect(() => {
    const params = new URLSearchParams(location.search);
    if (params.get('openBooking') === 'true') {
      setBookingModal({
        open: true,
        time: params.get('time') || '',
        guests: Number(params.get('guests') || 2)
      });
    }
  }, [location.search]);

  const openBooking = (opts = {}) => {
    setBookingModal({ open: true, time: opts.time || '', guests: opts.guests || 2 });
  };

  return (
    <div className="d-flex flex-column min-vh-100">
      <header>
        <nav className="navbar navbar-expand-lg navbar-dark bg-dark shadow-sm sticky-top py-2">
          <div className="container">
            <Link className="navbar-brand d-flex align-items-center gap-2 fw-bold text-warning" to="/">
              <img src="/images/logo.jpg" alt="Cà Phê Nắng" style={{ width: 40, height: 40, borderRadius: '50%', objectFit: 'cover' }} />
              <span>Cà Phê Nắng</span>
            </Link>

            <div className="d-flex flex-wrap align-items-center gap-2 gap-lg-3 ms-auto">
              <NavLink className={({ isActive }) => `nav-link px-2 ${isActive ? 'text-warning fw-bold' : 'text-light'}`} to="/">
                Trang chủ
              </NavLink>
              <NavLink className={({ isActive }) => `nav-link px-2 ${isActive ? 'text-warning fw-bold' : 'text-light'}`} to="/products">
                Thực đơn
              </NavLink>
              <NavLink className={({ isActive }) => `nav-link px-2 ${isActive ? 'text-warning fw-bold' : 'text-light'}`} to="/cart">
                Giỏ hàng {totalCount > 0 && <span className="badge bg-warning text-dark rounded-pill ms-1">{totalCount}</span>}
              </NavLink>
              <NavLink className={({ isActive }) => `nav-link px-2 ${isActive ? 'text-warning fw-bold' : 'text-light'}`} to="/orders">
                Đơn hàng
              </NavLink>
              {user?.role === 'Staff' && (
                <NavLink className="nav-link px-2 text-info fw-semibold" to="/staff/orders">
                  Pha chế (Staff)
                </NavLink>
              )}

              {user ? (
                <div className="d-flex align-items-center gap-2">
                  <Link className="btn btn-warning btn-sm rounded-pill px-3 fw-semibold" to="/portal">
                    👤 {user.fullName}
                  </Link>
                  <button
                    type="button"
                    onClick={async () => {
                      await logout();
                      navigate('/');
                    }}
                    className="btn btn-outline-light btn-sm rounded-pill px-3"
                  >
                    Đăng xuất
                  </button>
                </div>
              ) : (
                <Link className="btn btn-warning btn-sm rounded-pill px-3 fw-semibold" to="/login">
                  Đăng nhập
                </Link>
              )}
            </div>
          </div>
        </nav>
        {activeTable && (
          <div
            className="border-bottom"
            style={{
              background: 'linear-gradient(90deg, #fef3c7 0%, #fde68a 100%)',
              color: '#451a03'
            }}
          >
            <div className="container py-2 d-flex flex-wrap justify-content-between align-items-center gap-2">
              <div className="d-flex align-items-center gap-2 small">
                <span className="badge bg-dark text-warning rounded-pill px-3 py-1">
                  🪑 Bàn {activeTable.tableNumber}
                </span>
                <strong>Đang gọi món tại bàn</strong>
                <span className="d-none d-md-inline text-muted" style={{ color: '#78350f' }}>
                  · {activeTable.name}{activeTable.area ? ` (${activeTable.area})` : ''}
                </span>
              </div>
              <div className="d-flex align-items-center gap-2">
                {totalCount > 0 && location.pathname !== '/checkout' && (
                  <Link to="/checkout" className="btn btn-dark btn-sm rounded-pill px-3 fw-semibold">
                    Lên đơn ngay ({totalCount} món)
                  </Link>
                )}
                <button
                  type="button"
                  onClick={() => clearTableSession()}
                  className="btn btn-outline-dark btn-sm rounded-pill px-2 py-0"
                  title="Chuyển sang đặt giao hàng thông thường"
                >
                  Thoát bàn
                </button>
              </div>
            </div>
          </div>
        )}
      </header>

      <main className="container py-4 flex-grow-1">
        <Outlet context={{ openBooking }} />
      </main>

      <footer className="bg-dark text-light py-4 mt-5">
        <div className="container d-flex flex-wrap justify-content-between align-items-center gap-3">
          <div>
            <div className="fw-bold text-warning">☕ Cà Phê Nắng</div>
            <div className="small text-secondary">235 Hoàng Quốc Việt, Nghĩa Đô, Hà Nội · Hotline: 0909 123 456</div>
          </div>
          <div className="d-flex flex-column align-items-md-end gap-1">
            <span className="badge rounded-pill px-3 py-2" style={{ background: 'rgba(22, 163, 74, 0.2)', color: '#86efac', fontWeight: 600 }}>
              🟢 {onlineStats.onlineUsers} người đang trực tuyến
            </span>
            <div className="small text-secondary">© 2026 Cà Phê Nắng · Khám phá sức mạnh cà phê đích thực</div>
          </div>
        </div>
      </footer>

      <ToastStack />
      <NangAiWidget onOpenBooking={openBooking} />
      <ShopChatWidget />
      <ReservationModal
        open={bookingModal.open}
        initialTime={bookingModal.time}
        initialGuests={bookingModal.guests}
        onClose={() => setBookingModal((prev) => ({ ...prev, open: false }))}
      />
    </div>
  );
}
