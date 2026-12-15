import { Link } from 'react-router-dom';
import { useCart } from '../context/CartContext';
import { formatMoney } from '../api';

export default function CartPage() {
  const { items, totalAmount, activeTable, updateQty, removeFromCart } = useCart();

  return (
    <>
      <section className="checkout-hero mb-4">
        <span className="checkout-hero__eyebrow">
          {activeTable ? `QR Table Order · Bàn ${activeTable.tableNumber}` : 'Shopping Cart · Coffee Nắng'}
        </span>
        <h1 className="checkout-hero__title">
          {activeTable ? `Giỏ hàng — Bàn ${activeTable.tableNumber}` : 'Giỏ hàng của bạn'}
        </h1>
        <p className="checkout-hero__subtitle">
          {activeTable
            ? `Các món sẽ được chuyển trực tiếp vào quầy pha chế theo Bàn ${activeTable.tableNumber} (${activeTable.name}).`
            : 'Kiểm tra lại món đã chọn trước khi thanh toán Tiền mặt, Chuyển khoản QR hoặc cổng VNPay an toàn.'}
        </p>
      </section>

      {!items.length ? (
        <div className="checkout-card text-center py-5">
          <p className="fs-5 text-muted mb-3">Giỏ hàng của bạn đang trống.</p>
          <Link to="/products" className="btn btn-dark rounded-pill px-4">Khám phá thực đơn 42 món</Link>
        </div>
      ) : (
        <div className="checkout-card">
          <div className="table-responsive">
            <table className="table align-middle">
              <thead className="table-light">
                <tr>
                  <th>Sản phẩm</th>
                  <th>Đơn giá</th>
                  <th style={{ width: 150 }}>Số lượng</th>
                  <th>Thành tiền</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {items.map((item) => (
                  <tr key={item.productId}>
                    <td>
                      <div className="d-flex align-items-center gap-3">
                        <img src={item.imageUrl} alt={item.name} style={{ width: 56, height: 56, objectFit: 'cover', borderRadius: 10 }} />
                        <span className="fw-semibold">{item.name}</span>
                      </div>
                    </td>
                    <td>{formatMoney(item.price)}</td>
                    <td>
                      <div className="input-group input-group-sm">
                        <button type="button" className="btn btn-outline-secondary" onClick={() => updateQty(item.productId, item.quantity - 1)}>-</button>
                        <input type="text" readOnly value={item.quantity} className="form-control text-center" />
                        <button type="button" className="btn btn-outline-secondary" onClick={() => updateQty(item.productId, item.quantity + 1)}>+</button>
                      </div>
                    </td>
                    <td className="fw-bold text-warning">{formatMoney(item.total)}</td>
                    <td className="text-end">
                      <button type="button" onClick={() => removeFromCart(item.productId)} className="btn btn-sm btn-outline-danger rounded-pill">
                        Xóa
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="d-flex flex-wrap justify-content-between align-items-center gap-3 border-top pt-3 mt-3">
            <Link to="/products" className="btn btn-outline-dark rounded-pill px-4">← Chọn thêm món</Link>
            <div className="d-flex align-items-center gap-3">
              <div className="fs-5">
                Tổng cộng: <strong className="text-warning fs-4">{formatMoney(totalAmount)}</strong>
              </div>
              <Link to="/checkout" className="btn btn-dark btn-lg rounded-pill px-4">
                {activeTable ? `Lên đơn Bàn ${activeTable.tableNumber} →` : 'Thanh toán ngay →'}
              </Link>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
