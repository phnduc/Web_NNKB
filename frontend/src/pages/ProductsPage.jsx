import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { apiFetch, formatMoney } from '../api';
import { useCart } from '../context/CartContext';
import { useRealtime } from '../context/RealtimeContext';
import MiniCart from '../components/MiniCart';

function spawnFlyDot(sourceEvent) {
  const target = document.getElementById('miniCartFab');
  if (!target || !sourceEvent) return;
  const startX = sourceEvent.clientX || window.innerWidth / 2;
  const startY = sourceEvent.clientY || window.innerHeight / 2;
  const targetRect = target.getBoundingClientRect();
  const endX = targetRect.left + targetRect.width / 2;
  const endY = targetRect.top + targetRect.height / 2;

  const dot = document.createElement('div');
  dot.className = 'fly-dot';
  dot.textContent = '+1';
  dot.style.left = `${startX - 11}px`;
  dot.style.top = `${startY - 11}px`;
  document.body.appendChild(dot);

  requestAnimationFrame(() => {
    dot.style.transform = `translate(${endX - startX}px, ${endY - startY}px) scale(0.45)`;
    dot.style.opacity = '0.25';
  });
  setTimeout(() => dot.remove(), 660);
}

export default function ProductsPage() {
  const { addToCart } = useCart();
  const { pushToast, lastEvent } = useRealtime();
  const [categories, setCategories] = useState([]);
  const [categoryCounts, setCategoryCounts] = useState({});
  const [totalAll, setTotalAll] = useState(0);
  const [products, setProducts] = useState([]);
  const [selectedCategory, setSelectedCategory] = useState('');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);

  const load = async (cat = selectedCategory, q = search) => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (cat) qs.set('category', cat);
      if (q.trim()) qs.set('search', q.trim());
      const data = await apiFetch(`/api/products?${qs.toString()}`);
      setCategories(data.categories || []);
      setCategoryCounts(data.categoryCounts || {});
      setTotalAll(data.totalAll || 0);
      setProducts(data.products || []);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load(selectedCategory, search);
  }, [selectedCategory]);

  useEffect(() => {
    if (lastEvent?.type === 'MenuUpdated') load(selectedCategory, search);
  }, [lastEvent]);

  const handleAdd = async (p, event) => {
    try {
      spawnFlyDot(event);
      await addToCart(p.id, 1);
    } catch (err) {
      pushToast('Không thể thêm món', err.message, 'danger');
    }
  };

  return (
    <>
      <section className="checkout-hero mb-4">
        <span className="checkout-hero__eyebrow">Coffee Nắng Menu · 11 Nhóm Đặc Sắc</span>
        <h1 className="checkout-hero__title">Thực đơn Cà Phê Nắng ({totalAll} món)</h1>
        <p className="checkout-hero__subtitle">
          Americano, Espresso, Cà Phê Phin, Cold Brew, Matcha, Frappe, Trà Sữa, Trà Trái Cây, Topping, Bánh Ngọt &amp; Bánh Mặn.
        </p>
      </section>

      <div className="checkout-card mb-4">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            load(selectedCategory, search);
          }}
          className="row g-2 align-items-center mb-3"
        >
          <div className="col-md-9">
            <input
              type="text"
              className="form-control rounded-pill px-4"
              placeholder="Tìm món (vd: Cold Brew, Matcha Kyoto, Bạc Xỉu, Croissant...)"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <div className="col-md-3 d-flex gap-2">
            <button type="submit" className="btn btn-dark rounded-pill flex-grow-1">Tìm kiếm</button>
            {(search || selectedCategory) && (
              <button
                type="button"
                className="btn btn-outline-secondary rounded-pill"
                onClick={() => {
                  setSearch('');
                  setSelectedCategory('');
                  load('', '');
                }}
              >
                Xóa lọc
              </button>
            )}
          </div>
        </form>

        <div className="d-flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setSelectedCategory('')}
            className={`btn btn-sm rounded-pill px-3 ${!selectedCategory ? 'btn-dark' : 'btn-outline-dark'}`}
          >
            Tất cả ({totalAll})
          </button>
          {categories.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setSelectedCategory(cat)}
              className={`btn btn-sm rounded-pill px-3 ${selectedCategory === cat ? 'btn-dark' : 'btn-outline-dark'}`}
            >
              {cat} ({categoryCounts[cat] || 0})
            </button>
          ))}
        </div>
      </div>

      {loading ? (
        <div className="text-center py-5 text-muted">Đang tải thực đơn...</div>
      ) : !products.length ? (
        <div className="checkout-card text-center py-5 text-muted">Không tìm thấy món phù hợp với từ khóa bạn nhập.</div>
      ) : (
        <div className="row row-cols-1 row-cols-md-2 row-cols-lg-3 g-4">
          {products.map((p) => (
            <div className="col" key={p.id}>
              <div className="card h-100 shadow-sm border-0 product-card overflow-hidden">
                <img src={p.imageUrl} className="card-img-top product-img" alt={p.name} style={{ height: 230, objectFit: 'cover' }} />
                <div className="card-body d-flex flex-column">
                  <span className="badge bg-light text-dark border align-self-start mb-2">{p.category}</span>
                  <h5 className="card-title fw-bold">{p.name}</h5>
                  <p className="card-text text-muted small">{p.description}</p>
                  <p className="text-warning fw-bold fs-4 mb-3">{formatMoney(p.price)}</p>
                  <div className="mt-auto d-flex gap-2">
                    <Link className="btn btn-outline-secondary" to={`/products/${p.id}`}>Chi tiết</Link>
                    <button type="button" onClick={(e) => handleAdd(p, e)} className="btn btn-dark flex-grow-1">
                      + Thêm vào giỏ
                    </button>
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      <MiniCart />
    </>
  );
}
