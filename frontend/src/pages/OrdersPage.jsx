import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { apiFetch, formatDateTimeVi, formatMoney } from '../api';
import { useRealtime } from '../context/RealtimeContext';

export default function OrdersPage() {
  const location = useLocation();
  const { lastEvent } = useRealtime();
  const [data, setData] = useState({ isLoggedIn: false, orders: [] });
  const [loading, setLoading] = useState(true);
  const queryError = new URLSearchParams(location.search).get('error');

  const load = async () => {
    try {
      const res = await apiFetch('/api/orders/mine');
      setData(res);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  useEffect(() => {
    if (lastEvent?.type === 'OrderStatusUpdated') {
      setData((prev) => ({
        ...prev,
        orders: prev.orders.map((o) =>
          o.orderId === lastEvent.payload.orderId ? { ...o, status: lastEvent.payload.status } : o
        )
      }));
    }
  }, [lastEvent]);

  return (
    <>
      <section className="checkout-hero mb-4">
        <span className="checkout-hero__eyebrow">Order History · Realtime Status</span>
        <h1 className="checkout-hero__title">Đơn hàng của bạn</h1>
        <p className="checkout-hero__subtitle">Trạng thái đơn cập nhật tự động theo thời gian thực khi Barista pha chế &amp; giao hàng.</p>
      </section>

      {queryError && <div className="alert alert-danger">{queryError}</div>}

      {loading ? (
        <div className="text-center py-5 text-muted">Đang tải đơn hàng...</div>
      ) : !data.isLoggedIn ? (
        <div className="checkout-card text-center py-5">
          <p className="text-muted mb-3">Vui lòng đăng nhập để xem lịch sử đơn hàng của bạn.</p>
          <Link to="/login" className="btn btn-dark rounded-pill px-4">Đăng nhập ngay</Link>
        </div>
      ) : !data.orders.length ? (
        <div className="checkout-card text-center py-5">
          <p className="text-muted mb-3">Bạn chưa có đơn hàng nào.</p>
          <Link to="/products" className="btn btn-dark rounded-pill px-4">Đặt món đầu tiên</Link>
        </div>
      ) : (
        <div className="d-flex flex-column gap-3">
          {data.orders.map((o) => (
            <div key={o.orderId} className="checkout-card">
              <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-2">
                <div className="d-flex align-items-center flex-wrap gap-2">
                  <strong className="fs-5">Đơn #{o.orderId}</strong>
                  {o.tableNumber && (
                    <span className="badge bg-warning text-dark rounded-pill">🪑 Bàn {o.tableNumber}</span>
                  )}
                  <span className="text-muted small">{formatDateTimeVi(o.createdAt)}</span>
                </div>
                <span className="badge bg-dark rounded-pill px-3 py-2">{o.status}</span>
              </div>
              <div className="small text-muted mb-2">
                {o.items.map((i) => `${i.quantity}× ${i.name}`).join(' · ')}
              </div>
              <div className="d-flex justify-content-between align-items-center">
                <span className="fw-bold text-warning fs-5">{formatMoney(o.total)} <small className="text-muted fw-normal">({o.paymentMethod})</small></span>
                <Link to={`/orders/${o.orderId}`} className="btn btn-sm btn-outline-dark rounded-pill px-3">Xem chi tiết</Link>
              </div>
            </div>
          ))}
        </div>
      )}
    </>
  );
}
