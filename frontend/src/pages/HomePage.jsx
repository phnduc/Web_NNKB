import { useEffect, useState } from 'react';
import { Link, useOutletContext } from 'react-router-dom';
import { apiFetch, formatMoney } from '../api';
import { useCart } from '../context/CartContext';
import { useRealtime } from '../context/RealtimeContext';

const HERO_SLIDES = [
  'https://images.unsplash.com/photo-1497935586351-b67a49e012bf?auto=format&fit=crop&w=1600&q=80',
  'https://images.unsplash.com/photo-1509042239860-f550ce710b93?auto=format&fit=crop&w=1600&q=80',
  'https://images.unsplash.com/photo-1511920170033-f8396924c348?auto=format&fit=crop&w=1600&q=80',
  'https://images.unsplash.com/photo-1445116572660-236099ec97a0?auto=format&fit=crop&w=1600&q=80'
];

export default function HomePage() {
  const { openBooking } = useOutletContext() || {};
  const { addToCart } = useCart();
  const { pushToast, lastEvent } = useRealtime();
  const [slideIdx, setSlideIdx] = useState(0);
  const [products, setProducts] = useState([]);

  const loadProducts = async () => {
    try {
      const data = await apiFetch('/api/products');
      setProducts((data.products || []).slice(0, 9));
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    loadProducts();
    const timer = setInterval(() => setSlideIdx((i) => (i + 1) % HERO_SLIDES.length), 3800);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (lastEvent?.type === 'MenuUpdated') loadProducts();
  }, [lastEvent]);

  const handleAdd = async (p) => {
    try {
      await addToCart(p.id, 1);
      pushToast('Đã thêm vào giỏ', `${p.name} (${formatMoney(p.price)})`, 'success');
    } catch (err) {
      pushToast('Lỗi giỏ hàng', err.message, 'danger');
    }
  };

  return (
    <>
      <section className="hero-slider position-relative rounded-4 overflow-hidden mb-5 shadow-lg d-flex align-items-center">
        {HERO_SLIDES.map((url, idx) => (
          <div
            key={url}
            className={`hero-slide-layer ${idx === slideIdx ? 'is-active' : ''}`}
            style={{ backgroundImage: `url('${url}')` }}
          />
        ))}
        <div className="hero-slider__overlay" />
        <div className="hero-slider__content container py-5 text-center text-white">
          <h1 className="display-3 fw-bold text-warning mb-3">Cà Phê Nắng</h1>
          <h3 className="fst-italic fw-light mb-4">&ldquo;Khám phá sức mạnh của cà phê đích thực&rdquo;</h3>
          <p className="col-md-8 mx-auto fs-5 mb-5 text-light">
            Từ những hạt cà phê được tuyển chọn kỹ lưỡng tại vùng cao nguyên, chúng tôi mang đến hương vị nguyên bản, đánh thức mọi giác quan của bạn.
          </p>
          <div className="d-flex flex-wrap justify-content-center gap-3">
            <Link className="btn btn-warning btn-lg fw-bold rounded-pill px-4" to="/products">
              Xem Menu (42 món)
            </Link>
            <button
              type="button"
              onClick={() => openBooking?.()}
              className="btn btn-outline-light btn-lg fw-bold rounded-pill px-4"
            >
              Đặt bàn ngay
            </button>
          </div>
        </div>
      </section>

      <section id="story" className="mb-5">
        <div className="row align-items-center g-5">
          <div className="col-md-6">
            <img
              src="https://images.unsplash.com/photo-1559925393-8be0ec4767c8?auto=format&fit=crop&w=800&q=80"
              className="img-fluid rounded-4 shadow-sm"
              alt="Câu chuyện của Nắng"
            />
          </div>
          <div className="col-md-6">
            <h2 className="fw-bold mb-3">Câu chuyện của Nắng</h2>
            <p className="fs-5 text-muted">Hành trình từ nông trại đến ly cà phê của bạn.</p>
            <p className="mb-4">
              Chúng tôi bắt đầu với một đam mê giản dị: mang lại ly cà phê sạch, nguyên bản nhất. Từng hạt cà phê tại Nắng đều được thu hoạch thủ công, rang xay theo công thức bí truyền để giữ trọn vẹn hương vị tự nhiên của đại ngàn.
            </p>
            <h4 className="fw-bold mb-3">Điểm khác biệt của chúng tôi</h4>
            <ul className="list-unstyled fs-6">
              <li className="mb-2">✨ <strong>Hạt cà phê thượng hạng:</strong> 100% Organic từ nông trại Cầu Đất.</li>
              <li className="mb-2">✨ <strong>Hương vị độc đáo:</strong> Công thức pha chế độc quyền, cân bằng hoàn hảo.</li>
              <li className="mb-2">✨ <strong>Không gian thư giãn:</strong> 12 bàn 2–8 người, đặt chỗ trực tiếp realtime.</li>
              <li className="mb-2">✨ <strong>An toàn tuyệt đối:</strong> Thanh toán VNPay HMAC-SHA512, 2FA, WAF &amp; Nắng AI.</li>
            </ul>
          </div>
        </div>
      </section>

      <section id="products" className="mb-5 bg-light p-4 rounded-4 shadow-sm">
        <div className="d-flex flex-wrap justify-content-between align-items-end gap-2 mb-4">
          <div>
            <h2 className="fw-bold display-6 mb-1">Thực đơn Đặc trưng</h2>
            <p className="text-muted mb-0">Những món đồ uống được yêu thích nhất (Signature) tại Nắng.</p>
          </div>
          <Link to="/products" className="btn btn-dark rounded-pill px-4">Xem đủ 42 món →</Link>
        </div>

        <div className="row row-cols-1 row-cols-md-3 g-4">
          {products.map((p) => (
            <div className="col" key={p.id}>
              <div className="card h-100 shadow-sm border-0 product-card overflow-hidden">
                <img src={p.imageUrl} className="card-img-top product-img" alt={p.name} style={{ height: 240, objectFit: 'cover' }} />
                <div className="card-body d-flex flex-column">
                  <span className="badge bg-light text-dark border align-self-start mb-2">{p.category}</span>
                  <h5 className="card-title fw-bold">{p.name}</h5>
                  <p className="card-text text-muted small">{p.description}</p>
                  <p className="text-warning fw-bold fs-4 mb-3">{formatMoney(p.price)}</p>
                  <div className="mt-auto d-flex gap-2">
                    <Link className="btn btn-outline-secondary" to={`/products/${p.id}`}>Chi tiết</Link>
                    <button type="button" onClick={() => handleAdd(p)} className="btn btn-dark flex-grow-1">
                      Thêm vào giỏ
                    </button>
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>
      </section>
    </>
  );
}
