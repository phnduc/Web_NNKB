import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { apiFetch } from '../../api';
import { useRealtime } from '../../context/RealtimeContext';

export default function AdminTableQrPage() {
  const { lastEvent, pushToast } = useRealtime();
  const [baseUrl, setBaseUrl] = useState(() => window.location.origin);
  const [appliedBaseUrl, setAppliedBaseUrl] = useState(() => window.location.origin);
  const [tables, setTables] = useState([]);
  const [loading, setLoading] = useState(true);
  const [onlyActive, setOnlyActive] = useState(true);

  const load = useCallback(async (targetBase = appliedBaseUrl) => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (targetBase) qs.set('baseUrl', targetBase);
      const res = await apiFetch(`/api/admin/tables/qr-codes?${qs.toString()}`);
      setTables(res.tables || []);
      if (res.baseUrl) setAppliedBaseUrl(res.baseUrl);
    } catch (err) {
      pushToast('Lỗi tải mã QR', err.message || 'Không thể tạo mã QR cho các bàn.', 'danger');
    } finally {
      setLoading(false);
    }
  }, [appliedBaseUrl, pushToast]);

  useEffect(() => {
    load(appliedBaseUrl);
  }, [appliedBaseUrl, load]);

  useEffect(() => {
    if (lastEvent?.type === 'TableAvailabilityChanged') {
      load(appliedBaseUrl);
    }
  }, [lastEvent, appliedBaseUrl, load]);

  const handleApplyBaseUrl = (e) => {
    e.preventDefault();
    const cleaned = String(baseUrl || '').trim().replace(/\/+$/, '');
    if (!/^https?:\/\/[^\s]+$/i.test(cleaned)) {
      pushToast('URL không hợp lệ', 'Vui lòng nhập đầy đủ bắt đầu bằng http:// hoặc https://', 'warning');
      return;
    }
    setAppliedBaseUrl(cleaned);
    pushToast('Đã cập nhật domain QR', cleaned, 'success');
  };

  const copyLink = async (table) => {
    try {
      await navigator.clipboard.writeText(table.orderUrl);
      pushToast(`Đã sao chép link bàn ${table.tableNumber}`, table.orderUrl, 'success');
    } catch {
      pushToast('Không thể sao chép', table.orderUrl, 'warning');
    }
  };

  const downloadQr = (table) => {
    const link = document.createElement('a');
    link.href = table.qrDataUri;
    link.download = `QR-Ban-${table.tableNumber}.png`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const visibleTables = onlyActive ? tables.filter((t) => t.isActive) : tables;

  return (
    <>
      <style>{`
        @media print {
          .admin-sidebar, .no-print, .toast-stack { display: none !important; }
          .admin-shell { display: block !important; }
          .admin-main { padding: 0 !important; }
          .qr-print-grid {
            display: grid !important;
            grid-template-columns: repeat(2, 1fr) !important;
            gap: 16px !important;
          }
          .qr-table-card {
            break-inside: avoid !important;
            border: 2px solid #1c1917 !important;
            box-shadow: none !important;
          }
        }
      `}</style>

      <section className="checkout-hero mb-4 d-flex flex-wrap justify-content-between align-items-end gap-3 no-print">
        <div>
          <span className="checkout-hero__eyebrow">Table QR Ordering · Quét mã đặt món tại bàn</span>
          <h1 className="checkout-hero__title">Mã QR Đặt món theo từng bàn</h1>
          <p className="checkout-hero__subtitle">
            In mã QR đặt trên từng bàn. Khách chỉ cần quét bằng camera điện thoại để gọi món — đơn tự động gắn số bàn và bắn realtime vào quầy pha chế.
          </p>
        </div>
        <div className="d-flex flex-wrap gap-2">
          <Link to="/admin/orders" className="btn btn-outline-light rounded-pill px-3 fw-semibold">
            🧾 Bảng lên đơn theo bàn
          </Link>
          <button
            type="button"
            onClick={() => window.print()}
            className="btn btn-warning text-dark rounded-pill px-4 fw-semibold shadow-sm"
          >
            🖨️ In toàn bộ QR ({visibleTables.length} bàn)
          </button>
        </div>
      </section>

      <div className="checkout-card mb-4 no-print">
        <form onSubmit={handleApplyBaseUrl} className="row g-2 align-items-end">
          <div className="col-lg-7">
            <label className="form-label small fw-semibold mb-1">
              Tên miền gốc (Base URL) dùng để tạo mã QR
            </label>
            <input
              type="url"
              className="form-control"
              placeholder="https://react.phmduc.id.vn"
              value={baseUrl}
              onChange={(e) => setBaseUrl(e.target.value)}
            />
            <div className="form-text">
              Mặc định tự lấy theo địa chỉ hiện tại (<code>{window.location.origin}</code>). Nếu in QR dán bàn thật, hãy dùng tên miền public / Cloudflare Tunnel để điện thoại khách quét được.
            </div>
          </div>
          <div className="col-lg-2 col-sm-6">
            <button type="submit" className="btn btn-dark w-100 rounded-pill">
              Tạo lại QR
            </button>
          </div>
          <div className="col-lg-3 col-sm-6 d-flex align-items-center justify-content-lg-end">
            <div className="form-check form-switch mb-0">
              <input
                className="form-check-input"
                type="checkbox"
                id="qrOnlyActive"
                checked={onlyActive}
                onChange={(e) => setOnlyActive(e.target.checked)}
              />
              <label className="form-check-label small fw-semibold" htmlFor="qrOnlyActive">
                Chỉ hiện bàn đang mở
              </label>
            </div>
          </div>
        </form>
      </div>

      {loading ? (
        <div className="text-center py-5 text-muted">Đang tạo mã QR cho các bàn...</div>
      ) : !visibleTables.length ? (
        <div className="checkout-card text-center py-5">
          <p className="text-muted mb-3">Chưa có bàn nào đang mở phục vụ.</p>
          <Link to="/admin/reservations" className="btn btn-dark rounded-pill px-4">
            Quản lý danh sách bàn
          </Link>
        </div>
      ) : (
        <div className="row g-4 qr-print-grid">
          {visibleTables.map((t) => (
            <div key={t.id} className="col-sm-6 col-lg-4 col-xl-3">
              <div className="checkout-card h-100 text-center d-flex flex-column justify-content-between qr-table-card">
                <div>
                  <div className="d-flex justify-content-between align-items-center mb-2">
                    <span className="badge bg-dark text-warning rounded-pill px-3 py-2 fs-6">
                      🪑 Bàn {t.tableNumber}
                    </span>
                    <span className={`badge ${t.isActive ? 'bg-success' : 'bg-secondary'}`}>
                      {t.isActive ? `${t.capacity} chỗ` : 'Tạm đóng'}
                    </span>
                  </div>
                  <div className="fw-bold">{t.name}</div>
                  <div className="small text-muted mb-3">{t.area}</div>

                  <div className="p-2 bg-white border rounded-4 d-inline-block shadow-sm mb-2">
                    <img
                      src={t.qrDataUri}
                      alt={`QR đặt món bàn ${t.tableNumber}`}
                      style={{ width: 190, height: 190, display: 'block' }}
                    />
                  </div>
                  <div className="fw-semibold small mt-1">☕ Cà Phê Nắng · Quét QR để gọi món</div>
                  <div className="text-muted text-truncate small no-print mt-1" title={t.orderUrl}>
                    <code>{t.orderUrl}</code>
                  </div>
                </div>

                <div className="d-flex flex-wrap justify-content-center gap-1 mt-3 pt-2 border-top no-print">
                  <button
                    type="button"
                    onClick={() => downloadQr(t)}
                    className="btn btn-sm btn-dark rounded-pill px-3"
                  >
                    ⬇ Tải PNG
                  </button>
                  <button
                    type="button"
                    onClick={() => copyLink(t)}
                    className="btn btn-sm btn-outline-dark rounded-pill px-2"
                  >
                    📋 Copy
                  </button>
                  <a
                    href={`/order/table/${encodeURIComponent(t.tableNumber)}`}
                    target="_blank"
                    rel="noreferrer"
                    className="btn btn-sm btn-outline-primary rounded-pill px-2"
                  >
                    🔗 Thử
                  </a>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </>
  );
}
