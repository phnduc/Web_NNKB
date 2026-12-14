import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { apiFetch, formatMoney } from '../../api';
import { useRealtime } from '../../context/RealtimeContext';
import Pagination from '../../components/Pagination';

function fmtUtc(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso || '');
  const p = (n) => String(n).padStart(2, '0');
  return `${p(d.getUTCDate())}/${p(d.getUTCMonth() + 1)} ${p(d.getUTCHours())}:${p(d.getUTCMinutes())}:${p(d.getUTCSeconds())}`;
}

export default function AdminDashboardPage() {
  const { lastEvent, onlineStats } = useRealtime();
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);

  const load = useCallback(async (targetPage = page) => {
    try {
      const res = await apiFetch(`/api/admin/dashboard?page=${targetPage}`);
      setData(res);
    } catch {
      // ignore
    }
  }, [page]);

  useEffect(() => {
    load(page);
  }, [page, load]);

  useEffect(() => {
    if (['AuditLogAdded', 'NewOrderReceived', 'ReservationCreated', 'ReservationStatusUpdated'].includes(lastEvent?.type)) {
      if (page === 1) load(1);
    }
  }, [lastEvent, page, load]);

  if (!data) return <div className="text-center py-5 text-muted">Đang tải tổng quan quản trị...</div>;

  const { stats, auditLogs } = data;

  return (
    <>
      <section className="checkout-hero mb-4 d-flex flex-wrap justify-content-between align-items-end gap-3">
        <div>
          <span className="checkout-hero__eyebrow">Admin Control Center · Security Operations (SOC)</span>
          <h1 className="checkout-hero__title">Bảng điều khiển toàn hệ thống</h1>
          <p className="checkout-hero__subtitle">Kiểm soát tập trung đơn hàng, lịch đặt bàn, thực đơn, tài khoản RBAC, tường lửa WAF và sao lưu cơ sở dữ liệu.</p>
        </div>
        <div className="d-flex flex-column align-items-end gap-1">
          <span className="realtime-pill realtime-pill--live">
            <span className="realtime-dot" />
            <strong>{onlineStats.onlineUsers}</strong>&nbsp;người đang truy cập ({onlineStats.onlineConnections})
          </span>
          <span className="small text-muted">
            Khách: <strong>{onlineStats.onlineGuests + onlineStats.onlineCustomers}</strong> · Quản trị: <strong>{onlineStats.onlineAdmins}</strong> · Hôm nay: <strong>{onlineStats.totalVisitsToday}</strong> lượt
          </span>
        </div>
      </section>

      <div className="row g-3 mb-4">
        <div className="col-6 col-md-4 col-xl-3">
          <div className="checkout-card py-3">
            <div className="small text-muted">Doanh thu (tổng)</div>
            <div className="fs-4 fw-bold text-success">{formatMoney(stats.totalRevenue)}</div>
            <Link to="/admin/orders" className="small text-decoration-none">Quản lý {stats.totalOrders} đơn hàng →</Link>
          </div>
        </div>
        <div className="col-6 col-md-4 col-xl-3">
          <div className="checkout-card py-3">
            <div className="small text-muted">Bàn &amp; Lịch đặt bàn</div>
            <div className="fs-4 fw-bold">{stats.activeReservations} lịch chờ · {stats.totalTables} bàn</div>
            <Link to="/admin/reservations" className="small text-decoration-none">Kiểm soát sơ đồ bàn →</Link>
          </div>
        </div>
        <div className="col-6 col-md-4 col-xl-3">
          <div className="checkout-card py-3">
            <div className="small text-muted">Thực đơn &amp; Người dùng</div>
            <div className="fs-4 fw-bold">{stats.totalProducts} món · {stats.totalUsers} tài khoản</div>
            <Link to="/admin/products" className="small text-decoration-none me-2">Thực đơn</Link>
            <Link to="/admin/users" className="small text-decoration-none">Người dùng →</Link>
          </div>
        </div>
        <div className="col-6 col-md-4 col-xl-3">
          <div className="checkout-card py-3">
            <div className="small text-muted">An ninh 24h (WAF / Login)</div>
            <div className="fs-4 fw-bold text-danger">{stats.wafBlocks24h} WAF · {stats.activeBlockedIps} IP chặn</div>
            <span className="small text-muted">Đăng nhập sai: <strong className="text-warning">{stats.failedLogins24h}</strong></span>
          </div>
        </div>
      </div>

      <div className="checkout-card">
        <div className="d-flex justify-content-between align-items-center mb-3 flex-wrap gap-2">
          <h2 className="h5 fw-bold mb-0">Sự kiện bảo mật gần nhất (Realtime Audit · 15 dòng/trang)</h2>
          <div className="d-flex gap-2 align-items-center">
            <span className="small text-muted">Bản sao lưu DB: <strong>{stats.backupCount}</strong></span>
            <Link to="/admin/audit-logs" className="btn btn-sm btn-outline-dark rounded-pill px-3">Xem toàn bộ nhật ký</Link>
          </div>
        </div>

        <div className="table-responsive">
          <table className="table table-sm align-middle mb-0">
            <thead className="table-light">
              <tr>
                <th>Thời gian (UTC)</th>
                <th>Mức độ</th>
                <th>Sự kiện</th>
                <th>Người dùng</th>
                <th>IP</th>
                <th>Chi tiết</th>
              </tr>
            </thead>
            <tbody>
              {!auditLogs.items.length ? (
                <tr><td colSpan="6" className="text-center text-muted py-3">Chưa có sự kiện nào được ghi nhận.</td></tr>
              ) : (
                auditLogs.items.map((log) => {
                  const badge = log.Severity === 'Critical' ? 'bg-danger' : log.Severity === 'Warning' ? 'bg-warning text-dark' : 'bg-info text-dark';
                  return (
                    <tr key={log.Id}>
                      <td className="small text-nowrap">{fmtUtc(log.TimestampUtc)}</td>
                      <td><span className={`badge ${badge}`}>{log.Severity}</span></td>
                      <td className="small fw-semibold">{log.EventType}</td>
                      <td className="small">{log.UserEmail} <span className="text-muted">({log.UserRole})</span></td>
                      <td className="small"><code>{log.IpAddress}</code></td>
                      <td className="small">{log.Details}</td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        <Pagination
          currentPage={auditLogs.currentPage}
          totalPages={auditLogs.totalPages}
          totalCount={auditLogs.totalCount}
          pageSize={auditLogs.pageSize}
          itemLabel="sự kiện bảo mật"
          onPageChange={setPage}
        />
      </div>
    </>
  );
}
