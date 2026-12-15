import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { apiFetch, formatMoney } from '../api';
import { useAuth } from '../context/AuthContext';
import { useCart } from '../context/CartContext';

export default function CheckoutPage() {
  const { user } = useAuth();
  const { items, totalAmount, vouchers, activeTable, clearTableSession, refreshCart } = useCart();
  const navigate = useNavigate();

  const [customerName, setCustomerName] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [note, setNote] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('Tiền mặt');
  const [voucherInput, setVoucherInput] = useState('');
  const [appliedVoucher, setAppliedVoucher] = useState(null);
  const [voucherMsg, setVoucherMsg] = useState({ type: '', text: '' });
  const [applyingVoucher, setApplyingVoucher] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    refreshCart();
  }, [refreshCart]);

  useEffect(() => {
    if (user?.fullName && !customerName) setCustomerName(user.fullName);
  }, [user?.fullName]);

  // Kiểm tra lại mã voucher khi đổi phương thức thanh toán (vd: VNPAY15K yêu cầu chọn VNPay)
  useEffect(() => {
    if (!appliedVoucher?.code) return;
    apiFetch('/api/cart/apply-voucher', {
      method: 'POST',
      body: { voucherCode: appliedVoucher.code, paymentMethod }
    })
      .then((res) => {
        setAppliedVoucher(res);
        setVoucherMsg({ type: 'success', text: res.message });
      })
      .catch((err) => {
        setAppliedVoucher(null);
        setVoucherMsg({ type: 'warning', text: err.message });
      });
  }, [paymentMethod]);

  if (!items.length) {
    return (
      <div className="checkout-card text-center py-5">
        <p className="text-muted">Giỏ hàng đang trống.</p>
        <Link to="/products" className="btn btn-dark rounded-pill">Chọn món ngay</Link>
      </div>
    );
  }

  const handleApplyVoucher = async (rawCode = voucherInput) => {
    const code = String(rawCode || '').trim().toUpperCase();
    if (!code) {
      setVoucherMsg({ type: 'danger', text: 'Vui lòng nhập mã voucher.' });
      return;
    }
    setVoucherInput(code);
    setApplyingVoucher(true);
    setVoucherMsg({ type: '', text: '' });
    try {
      const res = await apiFetch('/api/cart/apply-voucher', {
        method: 'POST',
        body: { voucherCode: code, paymentMethod }
      });
      setAppliedVoucher(res);
      setVoucherMsg({ type: 'success', text: res.message });
    } catch (err) {
      setAppliedVoucher(null);
      setVoucherMsg({ type: 'danger', text: err.message || 'Mã voucher không hợp lệ.' });
    } finally {
      setApplyingVoucher(false);
    }
  };

  const handleClearVoucher = () => {
    setVoucherInput('');
    setAppliedVoucher(null);
    setVoucherMsg({ type: '', text: '' });
  };

  const discountAmount = appliedVoucher?.discountAmount || 0;
  const finalTotal = Math.max(0, totalAmount - discountAmount);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    setError('');
    try {
      const res = await apiFetch('/api/cart/checkout', {
        method: 'POST',
        body: {
          customerName,
          phone,
          address,
          note,
          tableNumber: activeTable?.tableNumber || '',
          paymentMethod,
          voucherCode: appliedVoucher?.code || ''
        }
      });
      await refreshCart();
      if (res.redirectUrl) {
        window.location.href = res.redirectUrl;
        return;
      }
      navigate(`/order-confirmation/${res.order.orderId}`, {
        state: { order: res.order, bankTransfer: res.bankTransfer || null }
      });
    } catch (err) {
      setError(err.message || 'Không thể thanh toán lúc này.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <>
      <section className="checkout-hero mb-4">
        <span className="checkout-hero__eyebrow">
          {activeTable ? `QR Table Order · Bàn ${activeTable.tableNumber}` : 'Secure Checkout · Voucher & HMAC-SHA512 VNPay'}
        </span>
        <h1 className="checkout-hero__title">
          {activeTable ? `Gọi món tại Bàn ${activeTable.tableNumber}` : 'Thanh toán đơn hàng'}
        </h1>
        <p className="checkout-hero__subtitle">
          {activeTable
            ? `${activeTable.name}${activeTable.area ? ` · ${activeTable.area}` : ''} — Đơn sẽ được chuyển ngay tới quầy Barista để pha chế và mang ra tận bàn.`
            : 'Đơn giá và mức giảm Voucher được kiểm tra trực tiếp trên máy chủ chống giả mạo phía client.'}
        </p>
      </section>

      <div className="row g-4">
        <div className="col-lg-7">
          <div className="checkout-card">
            <div className="d-flex justify-content-between align-items-center flex-wrap gap-2 mb-3">
              <h4 className="fw-bold mb-0">
                {activeTable ? `Thông tin gọi món — Bàn ${activeTable.tableNumber}` : 'Thông tin giao hàng'}
              </h4>
              {activeTable && (
                <button
                  type="button"
                  onClick={() => clearTableSession()}
                  className="btn btn-sm btn-outline-secondary rounded-pill"
                >
                  Đổi sang giao hàng tận nơi
                </button>
              )}
            </div>

            {activeTable && (
              <div className="alert alert-warning d-flex align-items-center gap-2 py-2 small mb-3">
                <span className="fs-5">🪑</span>
                <div>
                  <strong>Phục vụ tại bàn {activeTable.tableNumber}</strong> ({activeTable.name}
                  {activeTable.area ? ` · ${activeTable.area}` : ''}). Không cần nhập địa chỉ giao hàng.
                </div>
              </div>
            )}

            {error && <div className="alert alert-danger">{error}</div>}
            <form onSubmit={handleSubmit} className="row g-3">
              <div className="col-md-6">
                <label className="form-label fw-semibold small">
                  {activeTable ? 'Tên của bạn (tùy chọn)' : 'Họ và tên người nhận *'}
                </label>
                <input
                  className="form-control"
                  required={!activeTable}
                  placeholder={activeTable ? `Khách bàn ${activeTable.tableNumber}` : 'Nguyễn Văn A'}
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                />
              </div>
              <div className="col-md-6">
                <label className="form-label fw-semibold small">
                  {activeTable ? 'Số điện thoại (tùy chọn)' : 'Số điện thoại *'}
                </label>
                <input
                  className="form-control"
                  required={!activeTable}
                  placeholder={activeTable ? 'Không bắt buộc' : '0909123456'}
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                />
              </div>
              {activeTable ? (
                <div className="col-12">
                  <label className="form-label fw-semibold small">Ghi chú cho Barista (tùy chọn)</label>
                  <input
                    className="form-control"
                    placeholder="Ví dụ: Ít đường, ít đá, mang ra trước 1 ly..."
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                  />
                </div>
              ) : (
                <div className="col-12">
                  <label className="form-label fw-semibold small">Địa chỉ giao hàng *</label>
                  <input className="form-control" required placeholder="Số nhà, đường, quận/huyện..." value={address} onChange={(e) => setAddress(e.target.value)} />
                </div>
              )}
              <div className="col-12">
                <label className="form-label fw-semibold small">Phương thức thanh toán</label>
                <div className="d-flex flex-column gap-2">
                  <label className="border rounded-3 p-3 d-flex align-items-center gap-2 cursor-pointer">
                    <input type="radio" name="paymentMethod" checked={paymentMethod === 'Tiền mặt'} onChange={() => setPaymentMethod('Tiền mặt')} />
                    <span>
                      <strong>{activeTable ? 'Thanh toán tiền mặt tại quầy / tại bàn' : 'Tiền mặt khi nhận hàng (COD)'}</strong>
                    </span>
                  </label>
                  <label className="border rounded-3 p-3 d-flex align-items-center gap-2 cursor-pointer">
                    <input type="radio" name="paymentMethod" checked={paymentMethod === 'VietQR'} onChange={() => setPaymentMethod('VietQR')} />
                    <span>
                      <strong>Chuyển khoản ngân hàng</strong>{' '}
                      <span className="badge bg-primary ms-1">Quét QR 24/7</span>
                    </span>
                  </label>
                  <label className="border rounded-3 p-3 d-flex align-items-center gap-2 cursor-pointer">
                    <input type="radio" name="paymentMethod" checked={paymentMethod === 'VNPay'} onChange={() => setPaymentMethod('VNPay')} />
                    <span><strong>Cổng thanh toán VNPay</strong> <span className="badge bg-success ms-1">HMAC-SHA512</span></span>
                  </label>
                </div>
              </div>
              <div className="col-12 pt-2">
                <button type="submit" disabled={submitting} className="btn btn-dark btn-lg w-100 rounded-pill fw-semibold">
                  {submitting
                    ? 'Đang xử lý đơn hàng...'
                    : paymentMethod === 'VNPay'
                      ? `Thanh toán VNPay (${formatMoney(finalTotal)})`
                      : paymentMethod === 'VietQR'
                        ? `Chuyển khoản ngân hàng (${formatMoney(finalTotal)})`
                        : `Đặt hàng ngay (${formatMoney(finalTotal)})`}
                </button>
              </div>
            </form>
          </div>
        </div>

        <div className="col-lg-5">
          <div className="checkout-card">
            <h4 className="fw-bold mb-3">Tóm tắt hóa đơn</h4>
            {items.map((i) => (
              <div key={i.productId} className="d-flex justify-content-between align-items-center py-2 border-bottom small">
                <span>{i.quantity}× {i.name}</span>
                <strong>{formatMoney(i.total)}</strong>
              </div>
            ))}

            {/* Phần nhập mã Voucher */}
            <div className="mt-3 pt-3 border-top">
              <label className="form-label small fw-bold mb-2">🎟️ Mã giảm giá (Voucher)</label>
              <div className="input-group input-group-sm mb-2">
                <input
                  type="text"
                  className="form-control text-uppercase"
                  placeholder="Nhập mã (vd: NANGWELCOME20)"
                  value={voucherInput}
                  onChange={(e) => setVoucherInput(e.target.value.toUpperCase())}
                />
                {appliedVoucher ? (
                  <button type="button" onClick={handleClearVoucher} className="btn btn-outline-danger">
                    Bỏ mã
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={applyingVoucher}
                    onClick={() => handleApplyVoucher()}
                    className="btn btn-dark px-3"
                  >
                    {applyingVoucher ? '...' : 'Áp dụng'}
                  </button>
                )}
              </div>

              {voucherMsg.text && (
                <div
                  className={`small mb-2 ${
                    voucherMsg.type === 'success'
                      ? 'text-success fw-semibold'
                      : voucherMsg.type === 'warning'
                        ? 'text-warning fw-semibold'
                        : 'text-danger'
                  }`}
                >
                  {voucherMsg.text}
                </div>
              )}

              {vouchers.length > 0 && (
                <div className="mt-2">
                  <div className="text-muted mb-1" style={{ fontSize: '0.75rem' }}>
                    Bấm chọn nhanh mã ưu đãi ({vouchers.filter((v) => v.isEligible).length} mã đã mở khóa theo hạng của bạn):
                  </div>
                  <div className="d-flex flex-wrap gap-1">
                    {[...vouchers]
                      .sort((a, b) => Number(b.isEligible) - Number(a.isEligible) || (b.requiredRank || 0) - (a.requiredRank || 0))
                      .map((v) => (
                        <button
                          key={v.code}
                          type="button"
                          onClick={() => handleApplyVoucher(v.code)}
                          className={`btn btn-sm rounded-pill py-0 px-2 ${
                            appliedVoucher?.code === v.code
                              ? 'btn-warning fw-bold text-dark'
                              : v.isEligible
                                ? 'btn-outline-dark'
                                : 'btn-outline-secondary opacity-50'
                          }`}
                          style={{ fontSize: '0.74rem' }}
                          title={`${v.requiredTierIcon || ''} ${v.title} (${v.minOrder})${v.isEligible ? '' : ` — Mở khóa ở ${v.requiredTierName}`}`}
                        >
                          {v.isEligible ? `${v.requiredTierIcon || '🎟️'} ` : '🔒 '}
                          {v.code}
                        </button>
                      ))}
                  </div>
                </div>
              )}
            </div>

            <div className="mt-3 pt-3 border-top">
              <div className="d-flex justify-content-between small text-muted mb-1">
                <span>Tạm tính</span>
                <span>{formatMoney(totalAmount)}</span>
              </div>
              {discountAmount > 0 && (
                <div className="d-flex justify-content-between small text-success fw-semibold mb-1">
                  <span>Voucher ({appliedVoucher.code})</span>
                  <span>-{formatMoney(discountAmount)}</span>
                </div>
              )}
              <div className="d-flex justify-content-between align-items-center pt-2 fs-5 fw-bold">
                <span>Tổng thanh toán</span>
                <span className="text-warning">{formatMoney(finalTotal)}</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
