import { useEffect, useState } from 'react';
import { apiFetch, formatDateTimeVi } from '../../api';
import { useRealtime } from '../../context/RealtimeContext';

export default function AdminBackupPage() {
  const { pushToast } = useRealtime();
  const [backups, setBackups] = useState([]);
  const [creating, setCreating] = useState(false);

  const load = async () => {
    const res = await apiFetch('/api/admin/backups');
    setBackups(res.backups || []);
  };

  useEffect(() => {
    load();
  }, []);

  const handleCreate = async () => {
    setCreating(true);
    try {
      const res = await apiFetch('/api/admin/backups', { method: 'POST' });
      pushToast('Sao lưu thành công', res.message, 'success');
      load();
    } catch (err) {
      pushToast('Lỗi sao lưu', err.message, 'danger');
    } finally {
      setCreating(false);
    }
  };

  return (
    <>
      <section className="checkout-hero mb-4 d-flex flex-wrap justify-content-between align-items-end gap-3">
        <div>
          <span className="checkout-hero__eyebrow">Business Continuity · SQLite Backup</span>
          <h1 className="checkout-hero__title">Sao lưu &amp; Phục hồi cơ sở dữ liệu</h1>
          <p className="checkout-hero__subtitle">Tạo nhanh bản sao lưu dữ liệu SQLite (`cafeweb.db`) và tải về lưu trữ ngoại tuyến an toàn.</p>
        </div>
        <button type="button" disabled={creating} onClick={handleCreate} className="btn btn-warning rounded-pill px-4 fw-bold">
          {creating ? 'Đang sao lưu...' : '+ Tạo bản sao lưu ngay'}
        </button>
      </section>

      <div className="checkout-card">
        <div className="table-responsive">
          <table className="table align-middle mb-0">
            <thead className="table-light">
              <tr>
                <th>Tên tệp sao lưu</th>
                <th>Dung lượng</th>
                <th>Thời gian tạo</th>
                <th className="text-end">Tải xuống</th>
              </tr>
            </thead>
            <tbody>
              {!backups.length ? (
                <tr><td colSpan="4" className="text-center text-muted py-4">Chưa có bản sao lưu nào. Bấm "Tạo bản sao lưu ngay" ở góc trên.</td></tr>
              ) : (
                backups.map((b) => (
                  <tr key={b.fileName}>
                    <td><code>{b.fileName}</code></td>
                    <td>{b.sizeKb} KB</td>
                    <td className="small">{formatDateTimeVi(b.createdAt)}</td>
                    <td className="text-end">
                      <a href={`/api/admin/backups/${encodeURIComponent(b.fileName)}`} className="btn btn-sm btn-outline-dark rounded-pill px-3">
                        Tải về (.db)
                      </a>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}
