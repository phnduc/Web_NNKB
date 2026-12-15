import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { apiFetch } from '../api';
import { useCart } from '../context/CartContext';
import { useRealtime } from '../context/RealtimeContext';

export default function TableQrLandingPage() {
  const { tableNumber } = useParams();
  const navigate = useNavigate();
  const { setTableSession } = useCart();
  const { pushToast } = useRealtime();
  const [state, setState] = useState({ loading: true, error: '', table: null });

  useEffect(() => {
    let active = true;
    const code = String(tableNumber || '').trim().toUpperCase();
    if (!code) {
      setState({ loading: false, error: 'Mã bàn không hợp lệ.', table: null });
      return;
    }

    apiFetch(`/api/reservations/table/${encodeURIComponent(code)}`)
      .then((res) => {
        if (!active) return;
        setTableSession(res.table);
        setState({ loading: false, error: '', table: res.table });
        pushToast(`🪑 Đã nhận diện bàn ${res.table.tableNumber}`, `${res.table.name} · ${res.table.area} — Mời bạn chọn món!`, 'success');
        navigate('/products', { replace: true });
      })
      .catch((err) => {
        if (!active) return;
        setState({ loading: false, error: err.message || `Không tìm thấy bàn ${code}.`, table: null });
      });

    return () => {
      active = false;
    };
  }, [tableNumber, setTableSession, pushToast, navigate]);

  if (state.loading) {
    return (
      <div className="checkout-card text-center py-5 mx-auto" style={{ maxWidth: 520 }}>
        <div className="fs-1 mb-2">🪑</div>
        <h2 className="h5 fw-bold mb-2">Đang kết nối bàn {String(tableNumber || '').toUpperCase()}...</h2>
        <p className="text-muted mb-0">Vui lòng đợi trong giây lát, hệ thống đang mở thực đơn gọi món tại bàn.</p>
      </div>
    );
  }

  if (state.error) {
    return (
      <div className="checkout-card text-center py-5 mx-auto" style={{ maxWidth: 540 }}>
        <div className="fs-1 mb-2">⚠️</div>
        <h2 className="h5 fw-bold text-danger mb-2">Không thể mở gọi món cho bàn này</h2>
        <p className="text-muted mb-4">{state.error}</p>
        <div className="d-flex justify-content-center gap-2 flex-wrap">
          <Link to="/products" className="btn btn-dark rounded-pill px-4">Xem Thực đơn</Link>
          <Link to="/" className="btn btn-outline-dark rounded-pill px-4">Về Trang chủ</Link>
        </div>
      </div>
    );
  }

  return null;
}
