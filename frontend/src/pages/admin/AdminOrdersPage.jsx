import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { apiFetch, formatDateTimeVi, formatMoney } from '../../api';
import { useRealtime } from '../../context/RealtimeContext';
import Pagination from '../../components/Pagination';

const ORDER_STATUSES = [
  'Đang xử lý',
  'Đã thanh toán (Chuyển khoản MBBank)',
  'Đang pha chế',
  'Đang giao',
  'Hoàn thành',
  'Đã hủy'
];

function getBadgeClass(status = '') {
  if (status.includes('Hoàn thành') || status.includes('Đã thanh toán')) return 'bg-success';
  if (status.includes('hủy') || status.includes('thất bại')) return 'bg-danger';
  if (status.includes('pha chế') || status.includes('giao')) return 'bg-primary';
  if (status.includes('Chờ thanh toán')) return 'bg-warning text-dark';
  return 'bg-secondary';
}

export default function AdminOrdersPage() {
  const { lastEvent, pushToast } = useRealtime();
  const [statusFilter, setStatusFilter] = useState('');
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);

  const load = useCallback(async (st = statusFilter, pg = page) => {
    const qs = new URLSearchParams({ page: String(pg) });
    if (st) qs.set('status', st);
    const res = await apiFetch(`/api/orders/manage?${qs.toString()}`);
    setData(res);
  }, [statusFilter, page]);

  useEffect(() => {
    load(statusFilter, page);
  }, [statusFilter, page, load]);

  useEffect(() => {
    if (['NewOrderReceived', 'OrderStatusUpdated'].includes(lastEvent?.type)) {
      load(statusFilter, page);
    }
  }, [lastEvent, statusFilter, page, load]);

  const updateStatus = async (orderId, nextStatus) => {
    try {
      await apiFetch(`/api/orders/${orderId}/status`, { method: 'POST', body: { status: nextStatus } });
      pushToast(`Đơn #${orderId}`, `Đã chuyển sang "${nextStatus}"`, 'success');
      load(statusFilter, page);
    } catch (err) {
      pushToast('Lỗi cập nhật', err.message, 'danger');
    }
  };

  return (
    <>
      <section className="checkout-hero mb-4 d-flex flex-wrap justify-content-between align-items-end gap-3">
        <div>
          <span className="checkout-hero__eyebrow">Socket.IO Live Board · 10 đơn/trang</span>
          <h1 className="checkout-hero__title">Bảng điều khiển đơn hàng (Realtime)</h1>
          <p className="checkout-hero__subtitle">Đơn mới tự xuất hiện ngay lập tức. Đổi trạng thái tại đây để khách hàng nhận cập nhật tức thì.</p>
        </div>
        <span className="realtime-pill realtime-pill--live">
          <span className="realtime-dot" /> Đang đồng bộ Realtime
        </span>
      </section>

      <div className="checkout-card">
        <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-3">
          <h2 className="h5 fw-bold mb-0">Lịch sử đơn hàng ({data?.totalCount || 0})</h2>
          <div className="d-flex flex-wrap gap-1">
            <button
              type="button"
              onClick={() => { setStatusFilter(''); setPage(1); }}
              className={`btn btn-sm rounded-pill px-3 ${!statusFilter ? 'btn-dark' : 'btn-outline-dark'}`}
            >
              Tất cả
            </button>
            {ORDER_STATUSES.map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => { setStatusFilter(st); setPage(1); }}
                className={`btn btn-sm rounded-pill px-3 ${statusFilter === st ? 'btn-dark' : 'btn-outline-dark'}`}
              >
                {st}
              </button>
            ))}
          </div>
        </div>

        <div className="table-responsive">
          <table className="table align-middle table-hover mb-0">
            <thead className="table-light">
              <tr>
                <th>Mã đơn</th>
                <th>Khách hàng</th>
                <th>Tài khoản</th>
                <th>Thanh toán</th>
                <th>Tổng</th>
                <th>Trạng thái</th>
                <th>Cập nhật nhanh</th>
              </tr>
            </thead>
            <tbody>
              {!data?.orders?.length ? (
                <tr><td colSpan="7" className="text-center text-muted py-4">Chưa có đơn hàng nào phù hợp.</td></tr>
              ) : (
                data.orders.map((o) => (
                  <tr key={o.orderId}>
                    <td className="fw-bold">
                      <Link to={`/orders/${o.orderId}`} className="text-decoration-none">#{o.orderId}</Link>
                    </td>
                    <td>
                      <div className="fw-semibold">{o.customerName}</div>
                      <div className="small text-muted">{formatDateTimeVi(o.createdAt)}</div>
                    </td>
                    <td className="small text-muted">{o.userEmail || '(Chưa gắn email)'}</td>
                    <td>{o.paymentMethod || (o.isVnPay ? 'VNPay' : 'Tiền mặt')}</td>
                    <td className="text-warning fw-bold">{formatMoney(o.total)}</td>
                    <td><span className={`badge ${getBadgeClass(o.status)}`}>{o.status}</span></td>
                    <td>
                      <div className="d-flex flex-wrap gap-1">
                        {ORDER_STATUSES.map((st) => (
                          <button
                            key={st}
                            type="button"
                            disabled={o.status === st}
                            onClick={() => updateStatus(o.orderId, st)}
                            className={`btn btn-sm rounded-pill px-2 ${o.status === st ? 'btn-dark' : 'btn-outline-secondary'}`}
                          >
                            {st}
                          </button>
                        ))}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {data && (
          <Pagination
            currentPage={data.currentPage}
            totalPages={data.totalPages}
            totalCount={data.totalCount}
            pageSize={data.pageSize}
            itemLabel="đơn hàng"
            onPageChange={setPage}
          />
        )}
      </div>
    </>
  );
}
