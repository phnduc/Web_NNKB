import { useEffect, useState } from 'react';
import { apiFetch, formatMoney } from '../../api';
import { useRealtime } from '../../context/RealtimeContext';

export default function AdminProductsPage() {
  const { pushToast } = useRealtime();
  const [categories, setCategories] = useState([]);
  const [products, setProducts] = useState([]);
  const [form, setForm] = useState({
    name: '',
    category: 'Cà Phê Phin',
    price: 45000,
    description: '',
    imageUrl: 'https://images.unsplash.com/photo-1514432324607-a09d9b4aefdd?auto=format&fit=crop&w=800&q=80'
  });

  const load = async () => {
    const res = await apiFetch('/api/admin/products');
    setCategories(res.categories || []);
    setProducts(res.products || []);
  };

  useEffect(() => {
    load();
  }, []);

  const handleCreate = async (e) => {
    e.preventDefault();
    try {
      const res = await apiFetch('/api/admin/products', { method: 'POST', body: form });
      pushToast('Thêm món mới', res.message, 'success');
      setForm({ ...form, name: '', description: '' });
      load();
    } catch (err) {
      pushToast('Lỗi', err.message, 'danger');
    }
  };

  const handleQuickPrice = async (p) => {
    const nextPrice = window.prompt(`Nhập giá mới cho "${p.Name}" (VNĐ):`, String(p.Price));
    if (!nextPrice) return;
    try {
      const res = await apiFetch(`/api/admin/products/${p.Id}`, {
        method: 'PUT',
        body: { ...p, name: p.Name, category: p.Category, description: p.Description, imageUrl: p.ImageUrl, price: Number(nextPrice) }
      });
      pushToast('Cập nhật giá', res.message, 'success');
      load();
    } catch (err) {
      pushToast('Lỗi', err.message, 'danger');
    }
  };

  const handleDelete = async (p) => {
    if (!window.confirm(`Xóa món "${p.Name}" khỏi thực đơn?`)) return;
    try {
      const res = await apiFetch(`/api/admin/products/${p.Id}`, { method: 'DELETE' });
      pushToast('Đã xóa món', res.message, 'warning');
      load();
    } catch (err) {
      pushToast('Lỗi', err.message, 'danger');
    }
  };

  return (
    <>
      <section className="checkout-hero mb-4">
        <span className="checkout-hero__eyebrow">Menu Management · Realtime Sync</span>
        <h1 className="checkout-hero__title">Quản lý Thực đơn ({products.length} món)</h1>
        <p className="checkout-hero__subtitle">Mọi thay đổi thêm/sửa/xóa món sẽ đồng bộ realtime sang giao diện khách hàng.</p>
      </section>

      <div className="checkout-card mb-4">
        <h2 className="h5 fw-bold mb-3">Thêm món mới</h2>
        <form onSubmit={handleCreate} className="row g-3">
          <div className="col-md-4">
            <label className="form-label small fw-semibold">Tên món</label>
            <input className="form-control" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          </div>
          <div className="col-md-3">
            <label className="form-label small fw-semibold">Nhóm</label>
            <select className="form-select" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>
              {categories.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </div>
          <div className="col-md-2">
            <label className="form-label small fw-semibold">Giá (₫)</label>
            <input type="number" min={1000} step={1000} className="form-control" required value={form.price} onChange={(e) => setForm({ ...form, price: Number(e.target.value) })} />
          </div>
          <div className="col-md-3">
            <label className="form-label small fw-semibold">URL ảnh (https://)</label>
            <input className="form-control" required value={form.imageUrl} onChange={(e) => setForm({ ...form, imageUrl: e.target.value })} />
          </div>
          <div className="col-md-9">
            <input className="form-control" required placeholder="Mô tả hương vị món..." value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
          </div>
          <div className="col-md-3">
            <button type="submit" className="btn btn-dark w-100 rounded-pill">+ Thêm món</button>
          </div>
        </form>
      </div>

      <div className="checkout-card">
        <div className="table-responsive">
          <table className="table table-sm align-middle mb-0">
            <thead className="table-light">
              <tr>
                <th>#</th>
                <th>Sản phẩm</th>
                <th>Nhóm</th>
                <th>Giá</th>
                <th className="text-end">Thao tác</th>
              </tr>
            </thead>
            <tbody>
              {products.map((p) => (
                <tr key={p.Id}>
                  <td className="text-muted small">{p.Id}</td>
                  <td>
                    <div className="d-flex align-items-center gap-2">
                      <img src={p.ImageUrl} alt={p.Name} style={{ width: 42, height: 42, objectFit: 'cover', borderRadius: 8 }} />
                      <div>
                        <div className="fw-semibold small">{p.Name}</div>
                        <div className="text-muted" style={{ fontSize: '0.75rem' }}>{p.Description}</div>
                      </div>
                    </div>
                  </td>
                  <td><span className="badge bg-light text-dark border">{p.Category}</span></td>
                  <td className="fw-bold text-warning text-nowrap">{formatMoney(p.Price)}</td>
                  <td className="text-end text-nowrap">
                    <button type="button" onClick={() => handleQuickPrice(p)} className="btn btn-sm btn-outline-dark rounded-pill me-1">Sửa giá</button>
                    <button type="button" onClick={() => handleDelete(p)} className="btn btn-sm btn-outline-danger rounded-pill">Xóa</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}
