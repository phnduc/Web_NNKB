import { useEffect, useState, useCallback } from 'react';
import { Link, useLocation, useNavigate, useOutletContext } from 'react-router-dom';
import { apiFetch, formatDateTimeVi, formatMoney } from '../api';
import { useAuth } from '../context/AuthContext';
import { useRealtime } from '../context/RealtimeContext';

export default function PortalPage({ adminMode = false }) {
  const location = useLocation();
  const navigate = useNavigate();
  const outletCtx = useOutletContext() || {};
  const { refreshAuth, logout } = useAuth();
  const { lastEvent, pushToast } = useRealtime();

  const initialTab = new URLSearchParams(location.search).get('tab') || (adminMode ? 'security' : 'profile');
  const [activeTab, setActiveTab] = useState(initialTab);
  const [portal, setPortal] = useState(null);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState({ type: '', text: '' });

  // Forms state
  const [fullName, setFullName] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [voucherFilter, setVoucherFilter] = useState('all'); // 'all' | 'unlocked' | 'locked'
  const [pwdForm, setPwdForm] = useState({ currentPassword: '', newPassword: '', confirmPassword: '' });

  const copyVoucherCode = async (code) => {
    try {
      await navigator.clipboard.writeText(code);
      pushToast('Đã sao chép mã', `Mã ${code} đã sẵn sàng dán ở bước Thanh toán!`, 'success');
    } catch {
      pushToast('Mã ưu đãi', code, 'info');
    }
  };
  const [pending2fa, setPending2fa] = useState(null);
  const [otpCode, setOtpCode] = useState('');
  const [backupCodes, setBackupCodes] = useState([]);

  useEffect(() => {
    const tabParam = new URLSearchParams(location.search).get('tab');
    if (tabParam) setActiveTab(tabParam);
  }, [location.search]);

  const loadPortal = useCallback(async () => {
    try {
      const data = await apiFetch('/api/account/portal');
      setPortal(data);
      setFullName(data.user.fullName || '');
      if (data.pending2fa) setPending2fa(data.pending2fa);
    } catch (err) {
      if (err.status === 401) navigate('/login');
    } finally {
      setLoading(false);
    }
  }, [navigate]);

  useEffect(() => {
    loadPortal();
  }, [loadPortal]);

  useEffect(() => {
    if (['OrderStatusUpdated', 'ReservationStatusUpdated', 'ReservationCreated'].includes(lastEvent?.type)) {
      loadPortal();
    }
  }, [lastEvent, loadPortal]);

  if (loading || !portal) {
    return <div className="text-center py-5 text-muted">Đang tải không gian tài khoản...</div>;
  }

  const user = portal.user;
  const isAdmin = user.role === 'Admin' || adminMode;

  const showNotice = (type, text) => {
    setNotice({ type, text });
    pushToast(type === 'danger' ? 'Thông báo lỗi' : 'Thành công', text, type === 'danger' ? 'danger' : 'success');
  };

  const handleSaveProfile = async (e) => {
    e.preventDefault();
    try {
      const res = await apiFetch('/api/account/profile', { method: 'POST', body: { fullName } });
      await refreshAuth();
      await loadPortal();
      showNotice('success', res.message);
    } catch (err) {
      showNotice('danger', err.message);
    }
  };

  const handleChangePassword = async (e) => {
    e.preventDefault();
    try {
      const res = await apiFetch('/api/account/password', { method: 'POST', body: pwdForm });
      setPwdForm({ currentPassword: '', newPassword: '', confirmPassword: '' });
      await loadPortal();
      showNotice('success', res.message);
    } catch (err) {
      showNotice('danger', err.message);
    }
  };

  const handleStart2fa = async () => {
    try {
      const res = await apiFetch('/api/account/2fa/start', { method: 'POST' });
      setPending2fa({ secretKey: res.secretKey, qrDataUri: res.qrDataUri });
      setBackupCodes([]);
      showNotice('info', res.message);
    } catch (err) {
      showNotice('danger', err.message);
    }
  };

  const handleVerify2fa = async (e) => {
    e.preventDefault();
    try {
      const res = await apiFetch('/api/account/2fa/verify', { method: 'POST', body: { code: otpCode } });
      setPending2fa(null);
      setOtpCode('');
      setBackupCodes(res.backupCodes || []);
      await refreshAuth();
      await loadPortal();
      showNotice('success', res.message);
    } catch (err) {
      showNotice('danger', err.message);
    }
  };

  const handleDisable2fa = async () => {
    try {
      const res = await apiFetch('/api/account/2fa/disable', { method: 'POST' });
      setPending2fa(null);
      setBackupCodes([]);
      await refreshAuth();
      await loadPortal();
      showNotice('success', res.message);
    } catch (err) {
      showNotice('danger', err.message);
    }
  };

  const handleCancelReservation = async (resId) => {
    try {
      const res = await apiFetch(`/api/reservations/${resId}/cancel`, { method: 'POST' });
      await loadPortal();
      showNotice('success', res.message);
    } catch (err) {
      showNotice('danger', err.message);
    }
  };

  const filteredOrders = portal.orders.filter((o) => {
    if (!searchQuery.trim()) return true;
    const q = searchQuery.trim().toLowerCase();
    return (
      String(o.orderId).includes(q) ||
      o.status.toLowerCase().includes(q) ||
      o.items.some((i) => i.name.toLowerCase().includes(q))
    );
  });

  const tabs = isAdmin
    ? [
        { id: 'profile', label: 'Thông tin tài khoản' },
        { id: 'security', label: 'Bảo mật & 2FA' },
        { id: 'terms', label: 'Điều khoản & Chính sách' }
      ]
    : [
        { id: 'profile', label: 'Thông tin tài khoản' },
        { id: 'tiers', label: '🏆 Hạng & Phần thưởng' },
        { id: 'orders', label: 'Lịch sử đơn hàng', badge: portal.totalOrdersCount },
        { id: 'search', label: 'Tìm kiếm đơn hàng' },
        { id: 'reservations', label: 'Thông tin đặt bàn', badge: portal.activeReservationsCount },
        { id: 'vouchers', label: 'Kho Voucher', badge: portal.vouchers.filter((v) => v.isEligible).length },
        { id: 'security', label: 'Bảo mật & 2FA' },
        { id: 'terms', label: 'Điều khoản & Chính sách' }
      ];

  const membership = portal.membership;
  const currentTier = membership?.currentTier;
  const nextTier = membership?.nextTier;
  const unlockedVouchersCount = portal.vouchers.filter((v) => v.isEligible).length;

  return (
    <>
      <section className="checkout-hero mb-4">
        <span className="checkout-hero__eyebrow">
          {isAdmin ? 'Admin Security · MFA & Account Control' : 'Customer Hub · Coffee Nắng'}
        </span>
        <h1 className="checkout-hero__title">
          {isAdmin ? 'Tài khoản & Bảo mật Quản trị viên' : 'Không gian Khách hàng'}
        </h1>
        <p className="checkout-hero__subtitle">
          {isAdmin
            ? 'Quản lý mật khẩu mạnh (>12 ký tự), chu kỳ đổi mật khẩu 90 ngày và xác thực đa nhân tố TOTP 2FA.'
            : 'Quản lý thông tin tài khoản, lịch sử đơn hàng, thông tin đặt bàn realtime, kho ưu đãi voucher và bảo mật 2FA.'}
        </p>
      </section>

      {!isAdmin && (
        <>
          <div className="portal-stats-row mb-3">
            <div className="portal-stat-card" style={{ cursor: 'pointer' }} onClick={() => setActiveTab('tiers')}>
              <span className="portal-stat-card__label">Hạng thành viên</span>
              <strong className="portal-stat-card__value">
                {currentTier?.icon ? `${currentTier.icon} ` : ''}{portal.memberTier}
              </strong>
              <span className="portal-stat-card__hint">
                {portal.rewardPoints} điểm Hạt Nắng (×{currentTier?.pointsMultiplier || 1})
              </span>
            </div>
            <div className="portal-stat-card">
              <span className="portal-stat-card__label">Tổng đơn hàng</span>
              <strong className="portal-stat-card__value">{portal.totalOrdersCount} đơn</strong>
              <span className="portal-stat-card__hint">{portal.completedOrdersCount} đơn đã hoàn thành</span>
            </div>
            <div className="portal-stat-card">
              <span className="portal-stat-card__label">Tổng chi tiêu</span>
              <strong className="portal-stat-card__value">{formatMoney(portal.totalSpent)}</strong>
              <span className="portal-stat-card__hint">Đang mở {unlockedVouchersCount}/{portal.vouchers.length} voucher</span>
            </div>
            <div className="portal-stat-card">
              <span className="portal-stat-card__label">Bảo mật 2 lớp (2FA)</span>
              <strong className={`portal-stat-card__value ${user.isTwoFactorEnabled ? 'text-success' : 'text-warning'}`}>
                {user.isTwoFactorEnabled ? 'Đang bật' : 'Chưa bật'}
              </strong>
              <span className="portal-stat-card__hint">Đổi mật khẩu {portal.daysSincePasswordChange} ngày trước</span>
            </div>
          </div>

          {membership && (
            <div
              className="checkout-card mb-4 py-3"
              style={{
                background: 'linear-gradient(135deg, #fffbeb 0%, #fef3c7 100%)',
                border: '1px solid #f59e0b'
              }}
            >
              <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-2">
                <div className="d-flex align-items-center gap-2 flex-wrap">
                  <span
                    className="badge rounded-pill px-3 py-2 fs-6"
                    style={{ background: currentTier.bg, color: currentTier.color, border: `1px solid ${currentTier.color}` }}
                  >
                    {currentTier.icon} {currentTier.name}
                  </span>
                  <span className="small fw-semibold">
                    {nextTier ? (
                      <>
                        Còn thiếu <strong>{formatMoney(membership.remainingSpent)}</strong> (hoặc <strong>{membership.remainingOrders} đơn</strong>) để lên{' '}
                        <strong>{nextTier.icon} {nextTier.name}</strong>
                      </>
                    ) : (
                      <>🎉 Bạn đã đạt hạng cao nhất và mở khóa toàn bộ <strong>{portal.vouchers.length} voucher VIP</strong>!</>
                    )}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveTab('tiers')}
                  className="btn btn-sm btn-dark rounded-pill px-3 fw-semibold"
                >
                  Xem quyền lợi các mốc →
                </button>
              </div>
              <div className="progress" style={{ height: 10, borderRadius: 999, background: 'rgba(180,83,9,0.15)' }}>
                <div
                  className="progress-bar"
                  role="progressbar"
                  style={{
                    width: `${membership.progressPercent}%`,
                    background: 'linear-gradient(90deg, #d97706 0%, #f59e0b 100%)',
                    borderRadius: 999
                  }}
                />
              </div>
            </div>
          )}
        </>
      )}

      {notice.text && (
        <div className={`alert alert-${notice.type === 'danger' ? 'danger' : notice.type === 'info' ? 'info' : 'success'} mb-3`}>
          {notice.text}
        </div>
      )}

      <div className="portal-layout">
        <aside className="portal-sidebar">
          <div className="portal-user-card">
            <div className="portal-avatar">{(user.fullName || 'K').charAt(0).toUpperCase()}</div>
            <div className="portal-user-card__info">
              <strong>{user.fullName}</strong>
              <span>{user.email}</span>
              <div className="d-flex flex-wrap gap-1 mt-1">
                <span className="portal-chip">{user.role}</span>
                {!isAdmin && <span className="portal-chip portal-chip--gold">{portal.memberTier}</span>}
              </div>
            </div>
          </div>

          <nav className="portal-nav">
            {tabs.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setActiveTab(t.id)}
                className={`portal-nav__item border-0 w-100 text-start ${activeTab === t.id ? 'is-active' : ''}`}
              >
                <span className="portal-nav__label">{t.label}</span>
                {typeof t.badge === 'number' && <span className="portal-nav__badge">{t.badge}</span>}
              </button>
            ))}
          </nav>

          <div className="portal-sidebar__footer">
            {!isAdmin && (
              <>
                <button
                  type="button"
                  onClick={() => outletCtx.openBooking?.()}
                  className="btn btn-outline-dark w-100 rounded-pill mb-2 fw-semibold"
                >
                  Đặt bàn ngay
                </button>
                <Link to="/products" className="btn btn-dark w-100 rounded-pill mb-2">Đặt món ngay</Link>
              </>
            )}
            <button
              type="button"
              onClick={async () => {
                await logout();
                navigate('/');
              }}
              className="btn btn-outline-danger w-100 rounded-pill"
            >
              Đăng xuất
            </button>
          </div>
        </aside>

        <section className="portal-content">
          {activeTab === 'profile' && (
            <div className="checkout-card">
              <h3 className="h5 fw-bold mb-3">Thông tin tài khoản</h3>
              <form onSubmit={handleSaveProfile} className="row g-3">
                <div className="col-md-6">
                  <label className="form-label small fw-semibold">Họ và tên</label>
                  <input className="form-control" required value={fullName} onChange={(e) => setFullName(e.target.value)} />
                </div>
                <div className="col-md-6">
                  <label className="form-label small fw-semibold">Email (không đổi)</label>
                  <input className="form-control" disabled value={user.email} />
                </div>
                <div className="col-12">
                  <button type="submit" className="btn btn-dark rounded-pill px-4">Lưu thay đổi</button>
                </div>
              </form>
            </div>
          )}

          {activeTab === 'orders' && !isAdmin && (
            <div className="checkout-card">
              <h3 className="h5 fw-bold mb-3">Lịch sử đơn hàng ({portal.orders.length})</h3>
              {!portal.orders.length ? (
                <p className="text-muted">Chưa có đơn hàng nào.</p>
              ) : (
                <div className="d-flex flex-column gap-3">
                  {portal.orders.map((o) => (
                    <div key={o.orderId} className="border rounded-3 p-3">
                      <div className="d-flex justify-content-between align-items-center flex-wrap gap-2 mb-1">
                        <div className="d-flex align-items-center flex-wrap gap-2">
                          <strong>Đơn #{o.orderId} · {formatDateTimeVi(o.createdAt)}</strong>
                          {o.tableNumber && (
                            <span className="badge bg-warning text-dark rounded-pill">🪑 Bàn {o.tableNumber}</span>
                          )}
                        </div>
                        <span className="badge bg-dark">{o.status}</span>
                      </div>
                      <div className="small text-muted mb-2">{o.items.map((i) => `${i.quantity}× ${i.name}`).join(' · ')}</div>
                      <div className="d-flex justify-content-between align-items-center">
                        <strong className="text-warning">{formatMoney(o.total)} ({o.paymentMethod})</strong>
                        <Link to={`/orders/${o.orderId}`} className="btn btn-sm btn-outline-dark rounded-pill">Chi tiết</Link>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {activeTab === 'search' && !isAdmin && (
            <div className="checkout-card">
              <h3 className="h5 fw-bold mb-3">Tìm kiếm đơn hàng</h3>
              <input
                className="form-control rounded-pill mb-3"
                placeholder="Nhập mã đơn, tên món hoặc trạng thái..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
              {filteredOrders.map((o) => (
                <div key={o.orderId} className="border rounded-3 p-3 mb-2 d-flex justify-content-between align-items-center flex-wrap gap-2">
                  <div>
                    <strong>#{o.orderId}</strong> · {o.items.map((i) => i.name).join(', ')}
                    <div className="small text-muted">{formatDateTimeVi(o.createdAt)} · {o.status}</div>
                  </div>
                  <div className="d-flex align-items-center gap-2">
                    <strong className="text-warning">{formatMoney(o.total)}</strong>
                    <Link to={`/orders/${o.orderId}`} className="btn btn-sm btn-dark rounded-pill">Xem</Link>
                  </div>
                </div>
              ))}
            </div>
          )}

          {activeTab === 'reservations' && !isAdmin && (
            <div className="checkout-card">
              <div className="d-flex justify-content-between align-items-center flex-wrap gap-2 mb-3">
                <h3 className="h5 fw-bold mb-0">Thông tin đặt bàn</h3>
                <button type="button" onClick={() => outletCtx.openBooking?.()} className="btn btn-sm btn-dark rounded-pill px-3">
                  + Đặt thêm bàn
                </button>
              </div>
              {!portal.reservations.length ? (
                <p className="text-muted">Bạn chưa có lịch đặt bàn nào.</p>
              ) : (
                <div className="d-flex flex-column gap-3">
                  {portal.reservations.map((r) => (
                    <div key={r.id} className="border rounded-3 p-3">
                      <div className="d-flex justify-content-between align-items-center flex-wrap gap-2 mb-2">
                        <div>
                          <span className="badge bg-dark me-2">{r.tableNumber}</span>
                          <strong>{r.tableName} (#{r.id})</strong>
                        </div>
                        <span className={`badge ${r.status === 'Đã hủy' ? 'bg-danger' : r.status === 'Hoàn thành' ? 'bg-success' : 'bg-warning text-dark'}`}>
                          {r.status}
                        </span>
                      </div>
                      <div className="row g-2 small text-muted">
                        <div className="col-md-4"><strong>Khu vực:</strong> {r.tableArea}</div>
                        <div className="col-md-4"><strong>Số người:</strong> {r.guestCount} người</div>
                        <div className="col-md-4"><strong>Thời gian đến:</strong> {formatDateTimeVi(r.reservationTime)}</div>
                        <div className="col-md-6"><strong>Liên hệ:</strong> {r.customerName} · {r.phone}</div>
                        <div className="col-md-6"><strong>Đặt lúc:</strong> {formatDateTimeVi(r.createdAt)}</div>
                        {r.note && <div className="col-12 text-primary">Ghi chú: {r.note}</div>}
                      </div>
                      {r.status !== 'Đã hủy' && r.status !== 'Hoàn thành' && (
                        <div className="mt-2 text-end">
                          <button type="button" onClick={() => handleCancelReservation(r.id)} className="btn btn-sm btn-outline-danger rounded-pill px-3">
                            Hủy đặt bàn
                          </button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {activeTab === 'tiers' && !isAdmin && membership && (
            <div className="d-flex flex-column gap-4">
              <div className="checkout-card">
                <div className="d-flex flex-wrap justify-content-between align-items-start gap-3 mb-3">
                  <div>
                    <span className="badge bg-dark text-warning rounded-pill mb-2">Coffee Nắng Rewards · 4 Mốc Hạng</span>
                    <h3 className="h4 fw-bold mb-1">
                      {currentTier.icon} {currentTier.name}
                    </h3>
                    <p className="small text-muted mb-0">
                      Tích lũy chi tiêu hoặc số đơn để thăng hạng tự động. Hạng càng cao — đặc biệt từ <strong>🥇 Hạng Vàng</strong> và <strong>💎 Kim Cương</strong> — càng mở khóa nhiều voucher giảm sâu đến 45% và tặng đồ uống miễn phí!
                    </p>
                  </div>
                  <div className="text-md-end">
                    <div className="small text-muted">Điểm Hạt Nắng hiện có</div>
                    <div className="fs-4 fw-bold text-warning">{portal.rewardPoints} điểm</div>
                    <div className="small text-muted">Hệ số tích điểm: <strong>×{currentTier.pointsMultiplier}</strong></div>
                  </div>
                </div>

                <div className="p-3 rounded-4 border bg-light mb-2">
                  <div className="d-flex justify-content-between small fw-semibold mb-1">
                    <span>Tiến độ thăng hạng ({membership.progressPercent}%)</span>
                    <span>
                      {nextTier
                        ? `Mốc kế tiếp: ${nextTier.icon} ${nextTier.name} (${formatMoney(nextTier.minSpent)} hoặc ${nextTier.minOrders} đơn)`
                        : 'Đã đạt cấp bậc cao nhất 💎'}
                    </span>
                  </div>
                  <div className="progress" style={{ height: 12, borderRadius: 999 }}>
                    <div
                      className="progress-bar bg-warning"
                      style={{ width: `${membership.progressPercent}%`, borderRadius: 999 }}
                    />
                  </div>
                  {nextTier && (
                    <div className="small text-muted mt-2">
                      Bạn đã chi tiêu <strong>{formatMoney(portal.totalSpent)}</strong> ({portal.validOrdersCount ?? portal.totalOrdersCount} đơn hợp lệ). Chỉ cần thêm{' '}
                      <strong className="text-dark">{formatMoney(membership.remainingSpent)}</strong> hoặc{' '}
                      <strong className="text-dark">{membership.remainingOrders} đơn</strong> nữa để lên <strong>{nextTier.icon} {nextTier.name}</strong>!
                    </div>
                  )}
                </div>
              </div>

              <div className="row g-3">
                {membership.tiers.map((tier) => {
                  const tierVouchers = portal.vouchers.filter((v) => v.requiredTierId === tier.id);
                  return (
                    <div key={tier.id} className="col-md-6">
                      <div
                        className="checkout-card h-100 d-flex flex-column"
                        style={{
                          border: tier.isCurrent
                            ? `2px solid ${tier.color}`
                            : tier.isUnlocked
                              ? '1.5px solid #16a34a'
                              : '1px solid #e5e7eb',
                          background: tier.isCurrent ? `${tier.bg}55` : '#fff'
                        }}
                      >
                        <div className="d-flex justify-content-between align-items-start gap-2 mb-2">
                          <div>
                            <div className="fs-5 fw-bold" style={{ color: tier.color }}>
                              {tier.icon} {tier.name}
                            </div>
                            <div className="small text-muted">
                              {tier.minSpent === 0
                                ? 'Mặc định khi đăng ký tài khoản'
                                : `Đạt ${formatMoney(tier.minSpent)} hoặc ${tier.minOrders} đơn hàng`}
                            </div>
                          </div>
                          {tier.isCurrent ? (
                            <span className="badge bg-warning text-dark rounded-pill px-3 py-2">★ Hạng hiện tại</span>
                          ) : tier.isUnlocked ? (
                            <span className="badge bg-success rounded-pill px-3 py-2">✓ Đã đạt</span>
                          ) : (
                            <span className="badge bg-secondary rounded-pill px-3 py-2">🔒 Chưa mở</span>
                          )}
                        </div>

                        <div className="small fw-semibold mb-1 mt-2">Quyền lợi mốc {tier.shortName}:</div>
                        <ul className="small text-muted ps-3 mb-3">
                          {tier.perks.map((perk, idx) => (
                            <li key={idx} className="mb-1">{perk}</li>
                          ))}
                        </ul>

                        <div className="mt-auto pt-2 border-top">
                          <div className="small fw-bold mb-2">
                            🎟️ Voucher mở khóa ở mốc này ({tierVouchers.length} mã):
                          </div>
                          <div className="d-flex flex-column gap-2">
                            {tierVouchers.map((v) => (
                              <div
                                key={v.code}
                                className="p-2 rounded-3 border bg-white d-flex justify-content-between align-items-center gap-2"
                                style={{ opacity: v.isEligible ? 1 : 0.72 }}
                              >
                                <div className="min-w-0">
                                  <div className="d-flex align-items-center gap-1 flex-wrap">
                                    <code className="fw-bold">{v.code}</code>
                                    <span className="small fw-semibold text-dark">{v.title}</span>
                                  </div>
                                  <div className="text-muted" style={{ fontSize: '0.74rem' }}>
                                    {v.minOrder} · HSD {v.expiry}
                                  </div>
                                </div>
                                {v.isEligible ? (
                                  <button
                                    type="button"
                                    onClick={() => copyVoucherCode(v.code)}
                                    className="btn btn-sm btn-dark rounded-pill px-2 flex-shrink-0"
                                    style={{ fontSize: '0.74rem' }}
                                  >
                                    📋 Copy
                                  </button>
                                ) : (
                                  <span className="badge bg-light text-muted border flex-shrink-0">🔒 Khóa</span>
                                )}
                              </div>
                            ))}
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {activeTab === 'vouchers' && !isAdmin && (
            <div className="checkout-card">
              <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-3">
                <div>
                  <h3 className="h5 fw-bold mb-0">
                    Kho Voucher ưu đãi ({unlockedVouchersCount}/{portal.vouchers.length} đã mở khóa)
                  </h3>
                  <div className="small text-muted">
                    Hạng hiện tại: <strong>{currentTier?.icon} {portal.memberTier}</strong> — lên hạng cao hơn để mở thêm voucher khủng!
                  </div>
                </div>
                <div className="btn-group btn-group-sm">
                  <button
                    type="button"
                    onClick={() => setVoucherFilter('all')}
                    className={`btn ${voucherFilter === 'all' ? 'btn-dark' : 'btn-outline-dark'}`}
                  >
                    Tất cả ({portal.vouchers.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setVoucherFilter('unlocked')}
                    className={`btn ${voucherFilter === 'unlocked' ? 'btn-success' : 'btn-outline-dark'}`}
                  >
                    Đã mở ({unlockedVouchersCount})
                  </button>
                  <button
                    type="button"
                    onClick={() => setVoucherFilter('locked')}
                    className={`btn ${voucherFilter === 'locked' ? 'btn-secondary' : 'btn-outline-dark'}`}
                  >
                    Chưa mở ({portal.vouchers.length - unlockedVouchersCount})
                  </button>
                </div>
              </div>
              <div className="row g-3">
                {portal.vouchers
                  .filter((v) =>
                    voucherFilter === 'unlocked' ? v.isEligible : voucherFilter === 'locked' ? !v.isEligible : true
                  )
                  .map((v) => (
                    <div className="col-md-6" key={v.code}>
                      <div
                        className="border rounded-3 p-3 h-100 d-flex flex-column"
                        style={{
                          background: v.isEligible ? '#fff' : '#f8fafc',
                          borderColor: v.requiredTierId === 'gold' && v.isEligible
                            ? '#f59e0b'
                            : v.requiredTierId === 'diamond' && v.isEligible
                              ? '#0284c7'
                              : undefined
                        }}
                      >
                        <div className="d-flex justify-content-between align-items-center flex-wrap gap-1 mb-1">
                          <div className="d-flex align-items-center gap-2">
                            <code className="fw-bold fs-6">{v.code}</code>
                            <span className="badge bg-light text-dark border">
                              {v.requiredTierIcon} {v.requiredTierName}
                            </span>
                          </div>
                          <span className={`badge ${v.isEligible ? 'bg-success' : 'bg-secondary'}`}>
                            {v.isEligible ? 'Đủ điều kiện' : `Cần ${v.requiredTierName}`}
                          </span>
                        </div>
                        <div className="fw-bold mb-1">{v.title}</div>
                        <p className="small text-muted mb-2">{v.description}</p>
                        <div className="mt-auto pt-2 border-top d-flex justify-content-between align-items-center gap-2">
                          <span className="small text-muted">{v.minOrder} · HSD: {v.expiry}</span>
                          {v.isEligible ? (
                            <div className="d-flex gap-1">
                              <button
                                type="button"
                                onClick={() => copyVoucherCode(v.code)}
                                className="btn btn-sm btn-outline-dark rounded-pill px-2 py-0"
                              >
                                📋 Copy
                              </button>
                              <Link to="/products" className="btn btn-sm btn-dark rounded-pill px-2 py-0">
                                Dùng ngay
                              </Link>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setActiveTab('tiers')}
                              className="btn btn-sm btn-outline-secondary rounded-pill px-2 py-0"
                            >
                              Xem mốc mở khóa
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  ))}
              </div>
            </div>
          )}

          {activeTab === 'security' && (
            <div className="d-flex flex-column gap-4">
              <div className="checkout-card">
                <div className="d-flex justify-content-between align-items-center flex-wrap gap-2 mb-3">
                  <div>
                    <h3 className="h5 fw-bold mb-1">Xác thực 2 lớp (TOTP 2FA)</h3>
                    <p className="small text-muted mb-0">Chỉ bật sau khi quét QR bằng Google Authenticator và nhập đúng mã 6 số xác minh.</p>
                  </div>
                  <span className={`badge fs-6 ${user.isTwoFactorEnabled ? 'bg-success' : 'bg-warning text-dark'}`}>
                    {user.isTwoFactorEnabled ? 'Đang bật 2FA' : 'Chưa bật 2FA'}
                  </span>
                </div>

                {user.isTwoFactorEnabled ? (
                  <div>
                    {backupCodes.length > 0 && (
                      <div className="alert alert-warning">
                        <div className="fw-bold mb-1">Mã dự phòng (lưu lại ngay, chỉ hiện 1 lần):</div>
                        <div className="d-flex flex-wrap gap-2">
                          {backupCodes.map((c) => <code key={c} className="bg-white px-2 py-1 rounded border">{c}</code>)}
                        </div>
                      </div>
                    )}
                    <button type="button" onClick={handleDisable2fa} className="btn btn-outline-danger rounded-pill px-4">
                      Tắt xác thực 2 lớp (2FA)
                    </button>
                  </div>
                ) : pending2fa ? (
                  <div className="row g-3 align-items-center">
                    <div className="col-md-4 text-center">
                      <img src={pending2fa.qrDataUri} alt="2FA QR" className="img-fluid border rounded-3 p-2 bg-white" style={{ maxWidth: 200 }} />
                    </div>
                    <div className="col-md-8">
                      <p className="small mb-2">
                        Quét mã QR bằng <strong>Google Authenticator</strong> hoặc nhập khóa thủ công:
                        <br />
                        <code className="fs-6">{pending2fa.secretKey}</code>
                      </p>
                      <form onSubmit={handleVerify2fa} className="d-flex flex-wrap gap-2 align-items-center">
                        <input
                          type="text"
                          className="form-control"
                          style={{ maxWidth: 180 }}
                          placeholder="Nhập mã 6 số..."
                          maxLength={6}
                          required
                          value={otpCode}
                          onChange={(e) => setOtpCode(e.target.value)}
                        />
                        <button type="submit" className="btn btn-success rounded-pill px-4 fw-semibold">
                          Xác minh &amp; Bật 2FA
                        </button>
                      </form>
                    </div>
                  </div>
                ) : (
                  <button type="button" onClick={handleStart2fa} className="btn btn-dark rounded-pill px-4">
                    Thiết lập 2FA (Tạo mã QR)
                  </button>
                )}
              </div>

              <div className="checkout-card">
                <h3 className="h5 fw-bold mb-1">Đổi mật khẩu an toàn</h3>
                <p className="small text-muted mb-3">Yêu cầu tối thiểu 12 ký tự (hoa, thường, số, ký tự đặc biệt) và không trùng 5 mật khẩu gần nhất.</p>
                <form onSubmit={handleChangePassword} className="row g-3">
                  <div className="col-md-4">
                    <label className="form-label small fw-semibold">Mật khẩu hiện tại</label>
                    <input type="password" className="form-control" required value={pwdForm.currentPassword} onChange={(e) => setPwdForm({ ...pwdForm, currentPassword: e.target.value })} />
                  </div>
                  <div className="col-md-4">
                    <label className="form-label small fw-semibold">Mật khẩu mới</label>
                    <input type="password" className="form-control" required value={pwdForm.newPassword} onChange={(e) => setPwdForm({ ...pwdForm, newPassword: e.target.value })} />
                  </div>
                  <div className="col-md-4">
                    <label className="form-label small fw-semibold">Xác nhận mật khẩu mới</label>
                    <input type="password" className="form-control" required value={pwdForm.confirmPassword} onChange={(e) => setPwdForm({ ...pwdForm, confirmPassword: e.target.value })} />
                  </div>
                  <div className="col-12">
                    <button type="submit" className="btn btn-dark rounded-pill px-4">Cập nhật mật khẩu</button>
                  </div>
                </form>
              </div>
            </div>
          )}

          {activeTab === 'terms' && (
            <div className="checkout-card">
              <h3 className="h5 fw-bold mb-3">Điều khoản &amp; Chính sách bảo mật Cà Phê Nắng</h3>
              <ul className="small text-muted mb-0">
                <li className="mb-2">Mật khẩu khách hàng được băm bằng thuật toán <strong>PBKDF2-HMAC-SHA512</strong> kèm Salt ngẫu nhiên, không lưu văn bản thuần.</li>
                <li className="mb-2">Giao dịch thanh toán VNPay được xác thực chữ ký <strong>HMAC-SHA512</strong> và đối chiếu đơn giá gốc từ CSDL.</li>
                <li className="mb-2">Hệ thống tường lửa WAF, Rate Limiting và Nhật ký Audit SIEM giám sát 24/7 bảo vệ tài khoản người dùng.</li>
                <li>Lịch đặt bàn giữ chỗ tối đa 90 phút; khách có thể đổi hoặc hủy trực tiếp trong Cổng khách hàng hoặc qua Nắng AI.</li>
              </ul>
            </div>
          )}
        </section>
      </div>
    </>
  );
}
