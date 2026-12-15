import { useEffect, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { apiFetch, formatDateTimeVi, formatMoney } from '../api';
import { useRealtime } from '../context/RealtimeContext';

export default function OrderConfirmationPage() {
  const { id } = useParams();
  const location = useLocation();
  const { socketRef, connected, lastEvent, pushToast } = useRealtime();
  const [order, setOrder] = useState(location.state?.order || null);
  const [bankTransfer, setBankTransfer] = useState(location.state?.bankTransfer || null);
  const params = new URLSearchParams(location.search);
  const vnpayFlag = params.get('vnpay');
  const vnpayCode = params.get('code');

  useEffect(() => {
    if (!order && id) {
      apiFetch(`/api/orders/${id}`).then((d) => setOrder(d.order)).catch(() => {});
    }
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
    const isBankMethod =
      order?.paymentMethod?.includes('Chuyển khoản') ||
      order?.status?.includes('Chờ chuyển khoản');
    if (id && isBankMethod && !bankTransfer) {
      apiFetch(`/api/cart/bank-qr/${id}`)
        .then((d) => {
          if (d.bankTransfer) setBankTransfer(d.bankTransfer);
        })
        .catch(() => {});
    }
  }, [id, order?.paymentMethod, order?.status, bankTransfer]);

  useEffect(() => {
    if (lastEvent?.type === 'OrderStatusUpdated' && Number(lastEvent.payload?.orderId) === Number(id)) {
      setOrder((prev) => (prev ? { ...prev, status: lastEvent.payload.status } : prev));
    }
  }, [lastEvent, id]);

  const copyText = async (label, value) => {
    try {
      await navigator.clipboard.writeText(value);
      pushToast('Đã sao chép', `${label}: ${value}`, 'success');
    } catch {
      // ignore
    }
  };

  const isPaid = Boolean(order?.paidAt) || String(order?.status || '').includes('Đã thanh toán');
  const showVietQr = Boolean(bankTransfer) && !isPaid;

  return (
    <div className="checkout-card mx-auto" style={{ maxWidth: 760 }}>
      {vnpayFlag === 'failed' ? (
        <div className="alert alert-danger">Giao dịch VNPay chưa hoàn tất (mã phản hồi: {vnpayCode}).</div>
      ) : showVietQr ? (
        <div className="alert alert-info">
          🏦 Đơn hàng <strong>#{id}</strong> đã được tạo! Quét mã <strong>VietQR</strong> bên dưới để thanh toán — trạng thái sẽ tự cập nhật realtime khi nhận tiền.
        </div>
      ) : (
        <div className="alert alert-success">
          ✅ {isPaid ? `Thanh toán thành công cho đơn hàng #${id}!` : `Đặt hàng thành công đơn #${id}!`}
        </div>
      )}

      {showVietQr && bankTransfer && (
        <div className="border rounded-4 p-4 mb-4" style={{ background: '#f8fafc' }}>
          <div className="d-flex justify-content-between align-items-center flex-wrap gap-2 mb-3">
            <div>
              <span className="badge bg-primary mb-1">VietQR · Chuyển nhanh NAPAS 247</span>
              <h3 className="h5 fw-bold mb-0">{bankTransfer.bankName}</h3>
            </div>
            <span className="realtime-pill realtime-pill--live">
              <span className="realtime-dot" /> Đang chờ chuyển khoản...
            </span>
          </div>

          {!bankTransfer.isConfigured && (
            <div className="alert alert-warning small py-2 mb-3">
              ⚠️ Chủ quán chưa điền STK MB Bank thật trong <code>Web_NNKB/backend/config.local.json</code> (mục <code>bankTransfer.accountNumber</code>). Hãy điền STK của bạn rồi tải lại trang để quét nhận tiền thật!
            </div>
          )}

          <div className="row g-4 align-items-center">
            <div className="col-md-5 text-center">
              <img
                src={bankTransfer.qrDataUri}
                alt="VietQR"
                className="img-fluid border rounded-4 p-2 bg-white shadow-sm"
                style={{ maxWidth: 230 }}
              />
              <div className="small text-muted mt-2">Mở app Ngân hàng bất kỳ → Quét QR</div>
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
                <span className="small text-muted">Số tiền chính xác</span>
                <strong className="text-warning fs-5">{formatMoney(bankTransfer.amount)}</strong>
              </div>
              <div className="d-flex justify-content-between align-items-center">
                <span className="small text-muted">Nội dung CK (bắt buộc)</span>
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

      {order ? (
        <>
          <div className="d-flex justify-content-between align-items-center flex-wrap gap-2 mb-3">
            <div className="d-flex align-items-center gap-2 flex-wrap">
              <h2 className="h4 fw-bold mb-0">Đơn hàng #{order.orderId}</h2>
              {order.tableNumber && (
                <span className="badge bg-warning text-dark rounded-pill px-3 py-1">
                  🪑 Bàn {order.tableNumber}
                </span>
              )}
            </div>
            <span className={`badge fs-6 ${isPaid ? 'bg-success' : 'bg-primary'}`}>{order.status}</span>
          </div>
          <div className="row g-2 small text-muted mb-3">
            <div className="col-md-6"><strong>Người nhận:</strong> {order.customerName}</div>
            <div className="col-md-6"><strong>Điện thoại:</strong> {order.phone}</div>
            <div className="col-md-6"><strong>Địa chỉ:</strong> {order.address}</div>
            <div className="col-md-6"><strong>Thanh toán:</strong> {order.paymentMethod} · {formatDateTimeVi(order.createdAt)}</div>
          </div>
          <div className="border-top pt-3">
            {(order.items || []).map((it, idx) => (
              <div key={idx} className="d-flex justify-content-between py-1 small">
                <span>{it.quantity}× {it.name}</span>
                <strong>{formatMoney(it.price * it.quantity)}</strong>
              </div>
            ))}
            {order.discountAmount > 0 && (
              <>
                <div className="d-flex justify-content-between pt-2 mt-2 border-top small text-muted">
                  <span>Tạm tính</span>
                  <span>{formatMoney(order.subtotal || (order.total + order.discountAmount))}</span>
                </div>
                <div className="d-flex justify-content-between small text-success fw-semibold">
                  <span>Voucher ({order.voucherCode})</span>
                  <span>-{formatMoney(order.discountAmount)}</span>
                </div>
              </>
            )}
            <div className="d-flex justify-content-between pt-3 mt-2 border-top fw-bold fs-5">
              <span>Tổng cộng</span>
              <span className="text-warning">{formatMoney(order.total)}</span>
            </div>
          </div>
        </>
      ) : (
        <p className="text-muted">Đơn hàng #{id} đã được ghi nhận vào hệ thống.</p>
      )}

      <div className="mt-4 d-flex flex-wrap gap-2">
        <Link to="/orders" className="btn btn-dark rounded-pill px-4">Xem lịch sử đơn hàng</Link>
        <Link to="/products" className="btn btn-outline-dark rounded-pill px-4">Tiếp tục mua sắm</Link>
      </div>
    </div>
  );
}
