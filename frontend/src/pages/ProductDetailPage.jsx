import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { apiFetch, formatMoney } from '../api';
import { useCart } from '../context/CartContext';
import { useRealtime } from '../context/RealtimeContext';

export default function ProductDetailPage() {
  const { id } = useParams();
  const { addToCart } = useCart();
  const { pushToast } = useRealtime();
  const [product, setProduct] = useState(null);
  const [related, setRelated] = useState([]);
  const [qty, setQty] = useState(1);

  useEffect(() => {
    apiFetch(`/api/products/${id}`)
      .then((d) => {
        setProduct(d.product);
        setRelated(d.related || []);
      })
      .catch(() => setProduct(null));
  }, [id]);

  if (!product) {
    return (
      <div className="checkout-card text-center py-5">
        <p className="text-muted">Đang tải hoặc không tìm thấy sản phẩm.</p>
        <Link to="/products" className="btn btn-dark rounded-pill">Quay lại thực đơn</Link>
      </div>
    );
  }

  return (
    <>
      <div className="checkout-card mb-4">
        <div className="row g-4 align-items-center">
          <div className="col-md-5">
            <img src={product.imageUrl} alt={product.name} className="img-fluid rounded-4 shadow-sm w-100" style={{ maxHeight: 360, objectFit: 'cover' }} />
          </div>
          <div className="col-md-7">
            <span className="badge bg-warning text-dark mb-2">{product.category}</span>
            <h1 className="fw-bold mb-2">{product.name}</h1>
            <p className="text-muted fs-6 mb-3">{product.description}</p>
            <div className="fs-2 fw-bold text-warning mb-4">{formatMoney(product.price)}</div>
            <div className="d-flex flex-wrap align-items-center gap-3">
              <input
                type="number"
                min={1}
                max={20}
                value={qty}
                onChange={(e) => setQty(Math.max(1, Math.min(20, Number(e.target.value) || 1)))}
                className="form-control"
                style={{ width: 90 }}
              />
              <button
                type="button"
                className="btn btn-dark btn-lg rounded-pill px-4"
                onClick={async () => {
                  await addToCart(product.id, qty);
                  pushToast('Đã thêm vào giỏ', `${qty}× ${product.name}`, 'success');
                }}
              >
                Thêm vào giỏ hàng
              </button>
              <Link to="/products" className="btn btn-outline-secondary rounded-pill px-3">Quay lại thực đơn</Link>
            </div>
          </div>
        </div>
      </div>

      {related.length > 0 && (
        <div>
          <h4 className="fw-bold mb-3">Món cùng nhóm {product.category}</h4>
          <div className="row row-cols-1 row-cols-md-4 g-3">
            {related.map((r) => (
              <div className="col" key={r.id}>
                <Link to={`/products/${r.id}`} className="card h-100 text-decoration-none text-dark border-0 shadow-sm">
                  <img src={r.imageUrl} alt={r.name} className="card-img-top" style={{ height: 150, objectFit: 'cover' }} />
                  <div className="card-body">
                    <div className="fw-bold small">{r.name}</div>
                    <div className="text-warning fw-bold small">{formatMoney(r.price)}</div>
                  </div>
                </Link>
              </div>
            ))}
          </div>
        </div>
      )}
    </>
  );
}
