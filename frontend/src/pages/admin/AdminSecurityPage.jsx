import { useEffect, useState } from 'react';
import { apiFetch, formatDateTimeVi } from '../../api';
import { useRealtime } from '../../context/RealtimeContext';

export default function AdminSecurityPage() {
  const { pushToast } = useRealtime();
  const [blockedIps, setBlockedIps] = useState([]);
  const [currentIp, setCurrentIp] = useState('');
  const [form, setForm] = useState({ ipAddress: '', reason: '', durationMinutes: 60, isPermanent: false });

  const load = async () => {
    const res = await apiFetch('/api/admin/security');
    setBlockedIps(res.blockedIps || []);
    setCurrentIp(res.currentIp || '');
  };

  useEffect(() => {
    load();
  }, []);

  const handleBlock = async (e) => {
    e.preventDefault();
    try {
      const res = await apiFetch('/api/admin/security/block', { method: 'POST', body: form });
      pushToast('WAF Chặn IP', res.message, 'warning');
      setForm({ ipAddress: '', reason: '', durationMinutes: 60, isPermanent: false });
      load();
    } catch (err) {
      pushToast('Không thể chặn IP', err.message, 'danger');
    }
  };

  const handleUnblock = async (id) => {
    try {
      const res = await apiFetch(`/api/admin/security/unblock/${id}`, { method: 'DELETE' });
      pushToast('Đã gỡ chặn IP', res.message, 'success');
      load();
    } catch (err) {
      pushToast('Lỗi', err.message, 'danger');
    }
  };

  return (
    <>
      <section className="checkout-hero mb-4">
        <span className="checkout-hero__eyebrow">WAF &amp; HIPS · Intrusion Prevention</span>
        <h1 className="checkout-hero__title">Tường lửa WAF &amp; Danh sách chặn IP</h1>
        <p className="checkout-hero__subtitle">Tự động chặn SQL Injection, XSS, Path Traversal và quản lý IP Blacklist. IP hiện tại của bạn: <code>{currentIp}</code>.</p>
      </section>

      <div className="checkout-card mb-4">
        <h2 className="h5 fw-bold mb-3">Chặn IP thủ công</h2>
        <form onSubmit={handleBlock} className="row g-3 align-items-end">
          <div className="col-md-3">
            <label className="form-label small fw-semibold">Địa chỉ IP</label>
            <input className="form-control" required placeholder="203.0.113.10" value={form.ipAddress} onChange={(e) => setForm({ ...form, ipAddress: e.target.value })} />
          </div>
          <div className="col-md-4">
            <label className="form-label small fw-semibold">Lý do</label>
            <input className="form-control" placeholder="Dò quét lỗ hổng / Brute-Force" value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} />
          </div>
          <div className="col-md-2">
            <label className="form-label small fw-semibold">Thời gian (phút)</label>
            <input type="number" min={5} max={43200} className="form-control" disabled={form.isPermanent} value={form.durationMinutes} onChange={(e) => setForm({ ...form, durationMinutes: Number(e.target.value) })} />
          </div>
          <div className="col-md-3 d-flex align-items-center gap-2">
            <div className="form-check me-2">
              <input id="permBlock" type="checkbox" className="form-check-input" checked={form.isPermanent} onChange={(e) => setForm({ ...form, isPermanent: e.target.checked })} />
              <label htmlFor="permBlock" className="form-check-label small">Vĩnh viễn</label>
            </div>
            <button type="submit" className="btn btn-danger rounded-pill px-3 flex-grow-1">Chặn IP</button>
          </div>
        </form>
      </div>

      <div className="checkout-card">
        <h2 className="h5 fw-bold mb-3">Danh sách IP bị chặn ({blockedIps.length})</h2>
        <div className="table-responsive">
          <table className="table table-sm align-middle mb-0">
            <thead className="table-light">
              <tr>
                <th>IP</th>
                <th>Lý do</th>
                <th>Thời điểm chặn</th>
                <th>Hết hạn</th>
                <th>Nguồn chặn</th>
                <th className="text-end">Thao tác</th>
              </tr>
            </thead>
            <tbody>
              {!blockedIps.length ? (
                <tr><td colSpan="6" className="text-center text-muted py-4">Chưa có địa chỉ IP nào bị chặn.</td></tr>
              ) : (
                blockedIps.map((b) => (
                  <tr key={b.Id}>
                    <td><code>{b.IpAddress}</code></td>
                    <td className="small">{b.Reason}</td>
                    <td className="small text-nowrap">{formatDateTimeVi(b.BlockedAtUtc)}</td>
                    <td className="small text-nowrap">{b.IsPermanent ? <span className="badge bg-danger">Vĩnh viễn</span> : formatDateTimeVi(b.ExpiresAtUtc)}</td>
                    <td className="small">{b.BlockedBy}</td>
                    <td className="text-end">
                      <button type="button" onClick={() => handleUnblock(b.Id)} className="btn btn-sm btn-outline-success rounded-pill px-3">Gỡ chặn</button>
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
