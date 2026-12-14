import { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { apiFetch, formatMoney } from '../api';

export default function VnPayMockPage() {
  const location = useLocation();
  const [info, setInfo] = useState(null);
  const [bankCode, setBankCode] = useState('NCB');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    apiFetch(`/api/cart/vnpay-mock-info${location.search}`)
      .then(setInfo)
      .catch((err) => setError(err.message));
  }, [location.search]);

  const complete = async (responseCode) => {
    if (!info) return;
    setSubmitting(true);
    try {
      const res = await apiFetch('/api/cart/vnpay-mock-complete', {
        method: 'POST',
        body: {
          txnRef: info.txnRef,
          rawAmount: info.rawAmount,
          orderInfo: info.orderInfo,
          returnUrl: info.returnUrl,
          bankCode,
          responseCode
        }
      });
      window.location.href = res.callbackUrl;
    } catch (err) {
      setError(err.message);
      setSubmitting(false);
    }
  };

  if (error) {
    return <div className="alert alert-danger">{error}</div>;
  }
  if (!info) {
    return <div className="text-center py-5 text-muted">Đang tải cổng VNPay Sandbox giả lập...</div>;
  }

  return (
    <div className="checkout-card mx-auto" style={{ maxWidth: 680 }}>
      <span className="badge bg-primary mb-2">VNPay Sandbox Mock · HMAC-SHA512</span>
      <h2 className="fw-bold mb-1">Cổng thanh toán VNPay giả lập</h2>
      <p className="text-muted small mb-4">Quét mã QR hoặc chọn ngân hàng để mô phỏng giao dịch VNPay ký HMAC-SHA512.</p>

      <div className="row g-4 align-items-center mb-4">
        <div className="col-md-5 text-center">
          <img src={info.qrDataUri} alt="VNPay QR" className="img-fluid border rounded-3 p-2 bg-white" style={{ maxWidth: 210 }} />
        </div>
        <div className="col-md-7">
          <div className="mb-2"><strong>Mã tham chiếu:</strong> <code>{info.txnRef}</code></div>
          <div className="mb-2"><strong>Nội dung:</strong> {info.orderInfo}</div>
          <div className="mb-3"><strong>Số tiền:</strong> <span className="text-warning fw-bold fs-4">{formatMoney(info.displayAmount)}</span></div>
          <label className="form-label small fw-semibold">Ngân hàng mô phỏng</label>
          <select className="form-select mb-3" value={bankCode} onChange={(e) => setBankCode(e.target.value)}>
            <option value="NCB">NCB (Thẻ nội địa test)</option>
            <option value="VNPAYQR">VNPAYQR</option>
            <option value="VCB">Vietcombank</option>
            <option value="TCB">Techcombank</option>
          </select>
        </div>
      </div>

      <div className="d-flex flex-wrap gap-2 justify-content-end">
        <button type="button" disabled={submitting} onClick={() => complete('24')} className="btn btn-outline-danger rounded-pill px-4">
          Hủy giao dịch (Mã 24)
        </button>
        <button type="button" disabled={submitting} onClick={() => complete('00')} className="btn btn-success rounded-pill px-4 fw-semibold">
          Xác nhận thanh toán thành công (Mã 00)
        </button>
      </div>
    </div>
  );
}
