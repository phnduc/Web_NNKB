import { useEffect, useState } from 'react';
import { apiFetch, formatMoney } from '../../api';
import { useRealtime } from '../../context/RealtimeContext';

const DEFAULT_IMAGE_URL = 'https://images.unsplash.com/photo-1514432324607-a09d9b4aefdd?auto=format&fit=crop&w=800&q=80';

function readFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Không thể đọc tệp ảnh.'));
    reader.readAsDataURL(file);
  });
}

export default function AdminProductsPage() {
  const { pushToast } = useRealtime();
  const [categories, setCategories] = useState([]);
  const [products, setProducts] = useState([]);
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [uploadingCreate, setUploadingCreate] = useState(false);
  const [uploadingEdit, setUploadingEdit] = useState(false);
  const [savingEdit, setSavingEdit] = useState(false);

  const [form, setForm] = useState({
    name: '',
    category: 'Cà Phê Phin',
    price: 45000,
    description: '',
    imageUrl: DEFAULT_IMAGE_URL
  });

  const [editItem, setEditItem] = useState(null);

  const load = async () => {
    const res = await apiFetch('/api/admin/products');
    setCategories(res.categories || []);
    setProducts(res.products || []);
  };

  useEffect(() => {
    load();
  }, []);

  const uploadImageFile = async (file, onSuccess, setUploading) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      pushToast('Tệp không hợp lệ', 'Vui lòng chọn tệp hình ảnh (JPG, PNG, WebP, GIF).', 'warning');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      pushToast('Ảnh quá lớn', 'Vui lòng chọn ảnh có dung lượng tối đa 5MB.', 'warning');
      return;
    }
    setUploading(true);
    try {
      const dataUrl = await readFileAsDataUrl(file);
      const res = await apiFetch('/api/admin/products/upload-image', {
        method: 'POST',
        body: { dataUrl }
      });
      onSuccess(res.imageUrl);
      pushToast('Tải ảnh thành công', 'Ảnh mới đã sẵn sàng để lưu.', 'success');
    } catch (err) {
      pushToast('Lỗi tải ảnh', err.message || 'Không thể tải ảnh lên máy chủ.', 'danger');
    } finally {
      setUploading(false);
    }
  };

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

  const openEditModal = (p) => {
    setEditItem({
      id: p.Id,
      name: p.Name,
      category: p.Category,
      price: Number(p.Price),
      description: p.Description,
      imageUrl: p.ImageUrl
    });
  };

  const handleSaveEdit = async (e) => {
    e.preventDefault();
    if (!editItem) return;
    setSavingEdit(true);
    try {
      const res = await apiFetch(`/api/admin/products/${editItem.id}`, {
        method: 'PUT',
        body: {
          name: editItem.name,
          category: editItem.category,
          price: Number(editItem.price),
          description: editItem.description,
          imageUrl: editItem.imageUrl
        }
      });
      pushToast('Cập nhật thành công', res.message, 'success');
      setEditItem(null);
      load();
    } catch (err) {
      pushToast('Lỗi cập nhật', err.message, 'danger');
    } finally {
      setSavingEdit(false);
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

  const filteredProducts = products.filter((p) => {
    if (categoryFilter && p.Category !== categoryFilter) return false;
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      return (
        p.Name.toLowerCase().includes(q) ||
        p.Description.toLowerCase().includes(q) ||
        p.Category.toLowerCase().includes(q)
      );
    }
    return true;
  });

  return (
    <>
      <section className="checkout-hero mb-4">
        <span className="checkout-hero__eyebrow">Menu Management · Realtime Sync</span>
        <h1 className="checkout-hero__title">Quản lý Thực đơn ({products.length} món)</h1>
        <p className="checkout-hero__subtitle">
          Thêm mới, đổi ảnh đồ uống (tải trực tiếp từ máy hoặc dán link), chỉnh sửa giá/mô tả — đồng bộ realtime sang giao diện khách hàng.
        </p>
      </section>

      <div className="checkout-card mb-4">
        <h2 className="h5 fw-bold mb-3">Thêm món mới</h2>
        <form onSubmit={handleCreate} className="row g-3 align-items-end">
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
            <label className="form-label small fw-semibold">Ảnh món (tải lên hoặc dán URL)</label>
            <div className="input-group">
              <input
                className="form-control"
                required
                value={form.imageUrl}
                onChange={(e) => setForm({ ...form, imageUrl: e.target.value })}
                placeholder="https://... hoặc tải ảnh"
              />
              <label className={`btn btn-outline-dark mb-0 ${uploadingCreate ? 'disabled' : ''}`} title="Tải ảnh từ máy tính">
                {uploadingCreate ? '...' : '📁'}
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp,image/gif"
                  hidden
                  disabled={uploadingCreate}
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    e.target.value = '';
                    uploadImageFile(file, (url) => setForm((prev) => ({ ...prev, imageUrl: url })), setUploadingCreate);
                  }}
                />
              </label>
            </div>
          </div>
          <div className="col-md-8">
            <input className="form-control" required placeholder="Mô tả hương vị món..." value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
          </div>
          <div className="col-md-1 d-flex justify-content-center">
            <img
              src={form.imageUrl}
              alt="Xem trước"
              style={{ width: 42, height: 42, objectFit: 'cover', borderRadius: 8, border: '1px solid #dee2e6' }}
            />
          </div>
          <div className="col-md-3">
            <button type="submit" className="btn btn-dark w-100 rounded-pill">+ Thêm món</button>
          </div>
        </form>
      </div>

      <div className="checkout-card">
        <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-3">
          <h2 className="h5 fw-bold mb-0">Danh sách đồ uống ({filteredProducts.length}/{products.length})</h2>
          <div className="d-flex flex-wrap gap-2">
            <input
              type="search"
              className="form-control form-control-sm rounded-pill px-3"
              style={{ width: 220 }}
              placeholder="Tìm tên món..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            <select
              className="form-select form-select-sm rounded-pill"
              style={{ width: 'auto' }}
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
            >
              <option value="">Tất cả nhóm</option>
              {categories.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </div>
        </div>

        <div className="table-responsive">
          <table className="table table-sm align-middle mb-0">
            <thead className="table-light">
              <tr>
                <th>#</th>
                <th>Sản phẩm (bấm ảnh để đổi)</th>
                <th>Nhóm</th>
                <th>Giá</th>
                <th className="text-end">Thao tác</th>
              </tr>
            </thead>
            <tbody>
              {!filteredProducts.length ? (
                <tr><td colSpan="5" className="text-center text-muted py-4">Không tìm thấy món phù hợp.</td></tr>
              ) : (
                filteredProducts.map((p) => (
                  <tr key={p.Id}>
                    <td className="text-muted small">{p.Id}</td>
                    <td>
                      <div className="d-flex align-items-center gap-2">
                        <img
                          src={p.ImageUrl}
                          alt={p.Name}
                          onClick={() => openEditModal(p)}
                          title="Bấm để chỉnh sửa ảnh & thông tin món"
                          style={{ width: 48, height: 48, objectFit: 'cover', borderRadius: 10, cursor: 'pointer', border: '1px solid #e5e7eb' }}
                        />
                        <div>
                          <div className="fw-semibold small">{p.Name}</div>
                          <div className="text-muted" style={{ fontSize: '0.75rem' }}>{p.Description}</div>
                        </div>
                      </div>
                    </td>
                    <td><span className="badge bg-light text-dark border">{p.Category}</span></td>
                    <td className="fw-bold text-warning text-nowrap">{formatMoney(p.Price)}</td>
                    <td className="text-end text-nowrap">
                      <button
                        type="button"
                        onClick={() => openEditModal(p)}
                        className="btn btn-sm btn-outline-dark rounded-pill me-1"
                      >
                        ✏️ Sửa / Đổi ảnh
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDelete(p)}
                        className="btn btn-sm btn-outline-danger rounded-pill"
                      >
                        Xóa
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modal Chỉnh sửa món & Đổi ảnh */}
      {editItem && (
        <div
          className="position-fixed top-0 start-0 w-100 h-100 d-flex align-items-center justify-content-center p-3"
          style={{ background: 'rgba(15, 23, 42, 0.55)', backdropFilter: 'blur(4px)', zIndex: 1080 }}
          onClick={() => !savingEdit && setEditItem(null)}
        >
          <div
            className="bg-white rounded-4 shadow-lg p-4 w-100"
            style={{ maxWidth: 620, maxHeight: '92vh', overflowY: 'auto' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="d-flex justify-content-between align-items-center mb-3">
              <div>
                <span className="badge bg-warning text-dark rounded-pill mb-1">Chỉnh sửa Thực đơn #{editItem.id}</span>
                <h3 className="h5 fw-bold mb-0">Cập nhật thông tin &amp; ảnh đồ uống</h3>
              </div>
              <button type="button" className="btn-close" disabled={savingEdit} onClick={() => setEditItem(null)} aria-label="Đóng" />
            </div>

            <form onSubmit={handleSaveEdit} className="row g-3">
              {/* Xem trước & Đổi ảnh */}
              <div className="col-12">
                <div className="p-3 rounded-4 border bg-light d-flex flex-wrap align-items-center gap-3">
                  <img
                    src={editItem.imageUrl}
                    alt={editItem.name}
                    style={{ width: 112, height: 112, objectFit: 'cover', borderRadius: 14, border: '2px solid #fff', boxShadow: '0 2px 8px rgba(0,0,0,0.12)' }}
                  />
                  <div className="flex-grow-1" style={{ minWidth: 220 }}>
                    <label className="form-label small fw-bold mb-1">Ảnh đồ uống</label>
                    <div className="d-flex flex-wrap gap-2 mb-2">
                      <label className={`btn btn-sm btn-dark rounded-pill px-3 mb-0 ${uploadingEdit ? 'disabled' : ''}`}>
                        {uploadingEdit ? 'Đang tải ảnh lên...' : '📁 Tải ảnh mới từ máy'}
                        <input
                          type="file"
                          accept="image/jpeg,image/png,image/webp,image/gif"
                          hidden
                          disabled={uploadingEdit}
                          onChange={(e) => {
                            const file = e.target.files?.[0];
                            e.target.value = '';
                            uploadImageFile(
                              file,
                              (url) => setEditItem((prev) => (prev ? { ...prev, imageUrl: url } : prev)),
                              setUploadingEdit
                            );
                          }}
                        />
                      </label>
                      <span className="small text-muted align-self-center">JPG, PNG, WebP (tối đa 5MB)</span>
                    </div>
                    <input
                      type="text"
                      className="form-control form-control-sm"
                      required
                      placeholder="Hoặc dán URL ảnh (https://... hoặc /api/uploads/...)"
                      value={editItem.imageUrl}
                      onChange={(e) => setEditItem({ ...editItem, imageUrl: e.target.value })}
                    />
                  </div>
                </div>
              </div>

              <div className="col-md-6">
                <label className="form-label small fw-semibold">Tên đồ uống *</label>
                <input
                  className="form-control"
                  required
                  value={editItem.name}
                  onChange={(e) => setEditItem({ ...editItem, name: e.target.value })}
                />
              </div>

              <div className="col-md-3">
                <label className="form-label small fw-semibold">Nhóm</label>
                <select
                  className="form-select"
                  value={editItem.category}
                  onChange={(e) => setEditItem({ ...editItem, category: e.target.value })}
                >
                  {categories.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              </div>

              <div className="col-md-3">
                <label className="form-label small fw-semibold">Giá (₫) *</label>
                <input
                  type="number"
                  min={1000}
                  step={1000}
                  className="form-control"
                  required
                  value={editItem.price}
                  onChange={(e) => setEditItem({ ...editItem, price: Number(e.target.value) })}
                />
              </div>

              <div className="col-12">
                <label className="form-label small fw-semibold">Mô tả hương vị *</label>
                <textarea
                  rows={2}
                  className="form-control"
                  required
                  value={editItem.description}
                  onChange={(e) => setEditItem({ ...editItem, description: e.target.value })}
                />
              </div>

              <div className="col-12 d-flex justify-content-end gap-2 pt-2 border-top">
                <button
                  type="button"
                  disabled={savingEdit}
                  onClick={() => setEditItem(null)}
                  className="btn btn-outline-secondary rounded-pill px-4"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={savingEdit || uploadingEdit}
                  className="btn btn-dark rounded-pill px-4 fw-semibold"
                >
                  {savingEdit ? 'Đang lưu...' : '💾 Lưu thay đổi'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
