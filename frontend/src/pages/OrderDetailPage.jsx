import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { apiFetch, formatDateTimeVi, formatMoney } from '../api';
import { useRealtime } from '../context/RealtimeContext';

export default function OrderDetailPage() {
  const { id } = useParams();
  const { socketRef, connected, lastEvent, pushToast } = useRealtime();
  const [order, setOrder] = useState(null);
  const [bankTransfer, setBankTransfer] = useState(null);
  const [showQrAlt, setShowQrAlt] = useState(false);
  const [retryingVnPay, setRetryingVnPay] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    apiFetch(`/api/orders/${id}`)
      .then((d) => setOrder(d.order))
      .catch((err) => setError(err.message));
  }, [id]);

  useEffect(() => {
    const socket = socketRef.current;
    const numericId = Number(id);
    if (id && connected && socket && Number.isInteger(numericId)) {
      socket.emit('JoinOrderRoom', numericId);
      return () => {
        socket.emit('LeaveOrderRoom', numericId);
      };
    }
  }, [id, socketRef, connected]);

  useEffect(() => {
    if (lastEvent?.type === 'OrderStatusUpdated' && Number(lastEvent.payload?.orderId) === Number(id)) {
      setOrder((prev) =>
        prev
          ? {
              ...prev,
              status: lastEvent.payload.status,
              paidAt: lastEvent.payload.paidAt || prev.paidAt,
              vnpayTransactionNo: lastEvent.payload.transactionNo || prev.vnpayTransactionNo
            }
          : prev
      );
    }
  }, [lastEvent, id]);

  const statusText = String(order?.status || '');
  const isPaid = Boolean(order?.paidAt) || statusText.includes('Đã thanh toán');
  const isCancelled = statusText.toLowerCase().includes('hủy');
  const isCompleted = statusText.includes('Hoàn thành');
  const isUnpaidOrder = Boolean(order) && !isPaid && !isCancelled && !isCompleted;
  const isVnPayUnpaid = isUnpaidOrder && (order?.paymentMethod === 'VNPay' || statusText.includes('VNPay'));
  const isBankUnpaid =
    isUnpaidOrder &&
    (order?.paymentMethod?.includes('Chuyển khoản') || statusText.includes('Chờ chuyển khoản'));

  const shouldShowQr = isUnpaidOrder && (isBankUnpaid || showQrAlt);

  const handleRetryVnPay = async () => {
    setRetryingVnPay(true);
    try {
      const res = await apiFetch(`/api/cart/vnpay-retry/${id}`, { method: 'POST' });
      if (res.redirectUrl) {
        window.location.href = res.redirectUrl;
      }
    } catch (err) {
      pushToast('Lỗi tạo link VNPay', err.message, 'danger');
      setRetryingVnPay(false);
    }
  };

  useEffect(() => {
    if (id && shouldShowQr && !bankTransfer) {
      apiFetch(`/api/cart/bank-qr/${id}`)
        .then((d) => {
          if (d.bankTransfer) setBankTransfer(d.bankTransfer);
        })
        .catch(() => {});
    }
  }, [id, shouldShowQr, bankTransfer]);

  const copyText = async (label, value) => {
    try {
      await navigator.clipboard.writeText(value);
      pushToast('Đã sao chép', `${label}: ${value}`, 'success');
    } catch {
      // ignore
    }
  };

  if (error) {
    return (
      <div className="checkout-card text-center py-5">
        <div className="alert alert-warning d-inline-block">{error}</div>
        <div className="mt-3"><Link to="/orders" className="btn btn-dark rounded-pill">Quay lại đơn hàng</Link></div>
      </div>
    );
  }
  if (!order) return <div className="text-center py-5 text-muted">Đang tải chi tiết đơn hàng...</div>;

  return (
    <div className="checkout-card mx-auto" style={{ maxWidth: 780 }}>
      <div className="d-flex justify-content-between align-items-center flex-wrap gap-2 mb-3">
        <div className="d-flex align-items-center gap-2 flex-wrap">
          <h2 className="fw-bold mb-0">Chi tiết đơn hàng #{order.orderId}</h2>
          {order.tableNumber && (
            <span className="badge bg-warning text-dark rounded-pill px-3 py-2">🪑 Bàn {order.tableNumber}</span>
          )}
        </div>
        <span className={`badge fs-6 ${isPaid || isCompleted ? 'bg-success' : isCancelled ? 'bg-danger' : 'bg-primary'}`}>
          {order.status}
        </span>
      </div>

      {isPaid && (
        <div className="alert alert-success small py-2 mb-3">
          ✅ Đơn hàng này đã được thanh toán thành công{order.paidAt ? ` lúc ${formatDateTimeVi(order.paidAt)}` : ''}.
        </div>
      )}

      {isVnPayUnpaid && (
        <div className="border rounded-4 p-4 mb-4" style={{ background: '#f0f9ff' }}>
          <div className="d-flex justify-content-between align-items-center flex-wrap gap-2 mb-2">
            <div>
              <span className="badge bg-success mb-1">VNPay · Chữ ký HMAC-SHA512</span>
              <h3 className="h5 fw-bold mb-0">Đơn hàng chưa hoàn tất thanh toán VNPay</h3>
            </div>
            <strong className="text-warning fs-5">{formatMoney(order.total)}</strong>
          </div>
          <p className="small text-muted mb-3">
            Bạn có thể bấm nút bên dưới để mở lại cổng thanh toán VNPay (tạo link mới an toàn có hạn 15 phút) hoặc đổi sang quét mã VietQR.
          </p>
          <div className="d-flex flex-wrap gap-2">
            <button
              type="button"
              disabled={retryingVnPay}
              onClick={handleRetryVnPay}
              className="btn btn-success rounded-pill px-4 fw-semibold"
            >
              {retryingVnPay ? 'Đang mở cổng VNPay...' : `Thanh toán lại qua VNPay (${formatMoney(order.total)})`}
            </button>
            {!showQrAlt && (
              <button type="button" onClick={() => setShowQrAlt(true)} className="btn btn-outline-primary rounded-pill px-3">
                Hoặc quét VietQR
              </button>
            )}
          </div>
        </div>
      )}

      {shouldShowQr && bankTransfer && (
        <div className="border rounded-4 p-4 mb-4" style={{ background: '#f8fafc' }}>
          <div className="d-flex justify-content-between align-items-center flex-wrap gap-2 mb-3">
            <div>
              <span className="badge bg-primary mb-1">Chuyển khoản ngân hàng</span>
              <h3 className="h5 fw-bold mb-0">{bankTransfer.bankName}</h3>
            </div>
            <span className="realtime-pill realtime-pill--live">
              <span className="realtime-dot" /> Chưa thanh toán · Quét QR ngay
            </span>
          </div>

          {!bankTransfer.isConfigured && (
            <div className="alert alert-warning small py-2 mb-3">
              ⚠️ Chủ quán chưa điền STK MB Bank thật trong <code>Web_NNKB/backend/config.local.json</code> (mục <code>bankTransfer.accountNumber</code>).
            </div>
          )}

          <div className="row g-4 align-items-center">
            <div className="col-md-5 text-center">
              <img
                src={bankTransfer.qrDataUri}
                alt="VietQR MBBank"
                className="img-fluid border rounded-4 p-2 bg-white shadow-sm"
                style={{ maxWidth: 220 }}
              />
              <div className="small text-muted mt-2">Quét QR bằng app Ngân hàng bất kỳ</div>
            </div>
            <div className="col-md-7">
              <div className="mb-2 d-flex justify-content-between align-items-center border-bottom pb-2">
                <span className="small text-muted">Ngân hàng</span>
                <strong>{bankTransfer.bankName}</strong>
              </div>
              <div className="mb-2 d-flex justify-content-between align-items-center border-bottom pb-2">
                <span className="small text-muted">Số tài khoản</span>
                <div className="d-flex align-items-center gap-2">
                  <code className="fs-6 fw-bold">{bankTransfer.accountNumber}</code>
                  <button type="button" onClick={() => copyText('Số tài khoản', bankTransfer.accountNumber)} className="btn btn-sm btn-outline-dark py-0 px-2 rounded-pill">
                    Copy
                  </button>
                </div>
              </div>
              <div className="mb-2 d-flex justify-content-between align-items-center border-bottom pb-2">
                <span className="small text-muted">Chủ tài khoản</span>
                <strong>{bankTransfer.accountName}</strong>
              </div>
              <div className="mb-2 d-flex justify-content-between align-items-center border-bottom pb-2">
                <span className="small text-muted">Số tiền cần thanh toán</span>
                <strong className="text-warning fs-5">{formatMoney(bankTransfer.amount)}</strong>
              </div>
              <div className="d-flex justify-content-between align-items-center">
                <span className="small text-muted">Nội dung CK</span>
                <div className="d-flex align-items-center gap-2">
                  <code className="fs-6 fw-bold text-primary">{bankTransfer.transferContent}</code>
                  <button type="button" onClick={() => copyText('Nội dung CK', bankTransfer.transferContent)} className="btn btn-sm btn-outline-primary py-0 px-2 rounded-pill">
                    Copy
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {isUnpaidOrder && !isBankUnpaid && !isVnPayUnpaid && !showQrAlt && (
        <div className="alert alert-light border d-flex flex-wrap justify-content-between align-items-center gap-2 mb-3">
          <span className="small">Đơn hàng đang chọn <strong>Tiền mặt</strong> và chưa thanh toán. Bạn muốn thanh toán online ngay?</span>
          <div className="d-flex flex-wrap gap-2">
            <button type="button" onClick={() => setShowQrAlt(true)} className="btn btn-sm btn-primary rounded-pill px-3">
              Chuyển khoản ngân hàng
            </button>
            <button type="button" disabled={retryingVnPay} onClick={handleRetryVnPay} className="btn btn-sm btn-success rounded-pill px-3">
              Thanh toán VNPay
            </button>
          </div>
        </div>
      )}

      <div className="row g-2 small mb-4">
        <div className="col-md-6"><strong>Khách hàng:</strong> {order.customerName}</div>
        <div className="col-md-6"><strong>Số điện thoại:</strong> {order.phone}</div>
        <div className="col-md-6"><strong>Địa chỉ:</strong> {order.address}</div>
        <div className="col-md-6"><strong>Thời gian đặt:</strong> {formatDateTimeVi(order.createdAt)}</div>
        <div className="col-md-6"><strong>Thanh toán:</strong> {order.paymentMethod}</div>
        {order.vnpayTransactionNo && <div className="col-md-6"><strong>Mã giao dịch:</strong> <code>{order.vnpayTransactionNo}</code></div>}
      </div>

      <table className="table align-middle">
        <thead className="table-light">
          <tr>
            <th>Món</th>
            <th>Đơn giá</th>
            <th>SL</th>
            <th className="text-end">Thành tiền</th>
          </tr>
        </thead>
        <tbody>
          {order.items.map((it, i) => (
            <tr key={i}>
              <td>{it.name}</td>
              <td>{formatMoney(it.price)}</td>
              <td>{it.quantity}</td>
              <td className="text-end fw-semibold">{formatMoney(it.total)}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <div className="pt-3 border-top">
        {order.discountAmount > 0 && (
          <div className="text-end small mb-2">
            <div className="text-muted">Tạm tính: {formatMoney(order.subtotal || (order.total + order.discountAmount))}</div>
            <div className="text-success fw-semibold">Voucher ({order.voucherCode}): -{formatMoney(order.discountAmount)}</div>
          </div>
        )}
        <div className="d-flex justify-content-between align-items-center">
          <Link to="/orders" className="btn btn-outline-dark rounded-pill">← Danh sách đơn</Link>
          <div className="fs-4 fw-bold text-warning">Tổng: {formatMoney(order.total)}</div>
        </div>
      </div>
    </div>
  );
}
