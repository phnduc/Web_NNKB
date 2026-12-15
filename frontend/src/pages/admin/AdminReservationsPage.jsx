import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { apiFetch, formatDateTimeVi } from '../../api';
import { useRealtime } from '../../context/RealtimeContext';
import Pagination from '../../components/Pagination';

const RES_STATUSES = ['Đã xác nhận', 'Đã nhận bàn', 'Hoàn thành', 'Đã hủy'];

export default function AdminReservationsPage() {
  const { lastEvent, pushToast } = useRealtime();
  const [statusFilter, setStatusFilter] = useState('');
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [tableForm, setTableForm] = useState({ tableNumber: '', name: '', capacity: 4, area: '' });

  const load = useCallback(async (st = statusFilter, pg = page) => {
    const qs = new URLSearchParams({ page: String(pg) });
    if (st) qs.set('status', st);
    const res = await apiFetch(`/api/admin/reservations?${qs.toString()}`);
    setData(res);
  }, [statusFilter, page]);

  useEffect(() => {
    load(statusFilter, page);
  }, [statusFilter, page, load]);

  useEffect(() => {
    if (['ReservationCreated', 'ReservationStatusUpdated', 'TableAvailabilityChanged'].includes(lastEvent?.type)) {
      load(statusFilter, page);
    }
  }, [lastEvent, statusFilter, page, load]);

  const updateResStatus = async (id, nextStatus) => {
    try {
      await apiFetch(`/api/admin/reservations/${id}/status`, { method: 'POST', body: { status: nextStatus } });
      load(statusFilter, page);
    } catch (err) {
      pushToast('Lỗi cập nhật', err.message, 'danger');
    }
  };

  const handleAddTable = async (e) => {
    e.preventDefault();
    try {
      const res = await apiFetch('/api/admin/tables', { method: 'POST', body: tableForm });
      pushToast('Thêm bàn thành công', res.message, 'success');
      setTableForm({ tableNumber: '', name: '', capacity: 4, area: '' });
      load(statusFilter, page);
    } catch (err) {
      pushToast('Không thể thêm bàn', err.message, 'danger');
    }
  };

  const toggleTable = async (id) => {
    try {
      const res = await apiFetch(`/api/admin/tables/${id}/toggle`, { method: 'POST' });
      pushToast('Cập nhật bàn', res.message, 'info');
      load(statusFilter, page);
    } catch (err) {
      pushToast('Lỗi', err.message, 'danger');
    }
  };

  return (
    <>
      <section className="checkout-hero mb-4">
        <span className="checkout-hero__eyebrow">Admin Operations · Table &amp; Booking Control (10 đơn/trang)</span>
        <h1 className="checkout-hero__title">Quản lý Bàn &amp; Lịch đặt bàn</h1>
        <p className="checkout-hero__subtitle">Kiểm soát sơ đồ bàn (thêm, mở/đóng) và xử lý lịch đặt bàn realtime (mới nhất ở trên cùng).</p>
      </section>

      <div className="checkout-card mb-4">
        <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-3">
          <h2 className="h5 fw-bold mb-0">Lịch đặt bàn của khách hàng ({data?.totalCount || 0})</h2>
          <div className="d-flex flex-wrap gap-1">
            <button
              type="button"
              onClick={() => { setStatusFilter(''); setPage(1); }}
              className={`btn btn-sm rounded-pill px-3 ${!statusFilter ? 'btn-dark' : 'btn-outline-dark'}`}
            >
              Tất cả
            </button>
            {RES_STATUSES.map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => { setStatusFilter(st); setPage(1); }}
                className={`btn btn-sm rounded-pill px-3 ${statusFilter === st ? 'btn-dark' : 'btn-outline-dark'}`}
              >
                {st}
              </button>
            ))}
          </div>
        </div>

        <div className="table-responsive">
          <table className="table align-middle mb-0">
            <thead className="table-light">
              <tr>
                <th>Mã</th>
                <th>Số bàn &amp; Khu vực</th>
                <th>Khách hàng</th>
                <th>Số người</th>
                <th>Thời gian đến</th>
                <th>Trạng thái</th>
                <th>Cập nhật trạng thái</th>
              </tr>
            </thead>
            <tbody>
              {!data?.reservations?.length ? (
                <tr><td colSpan="7" className="text-center text-muted py-4">Chưa có lịch đặt bàn nào phù hợp.</td></tr>
              ) : (
                data.reservations.map((r) => {
                  const badge =
                    r.Status === 'Hoàn thành' ? 'bg-success' : r.Status === 'Đã nhận bàn' ? 'bg-primary' : r.Status === 'Đã hủy' ? 'bg-danger' : 'bg-warning text-dark';
                  return (
                    <tr key={r.Id}>
                      <td className="fw-bold">#{r.Id}</td>
                      <td>
                        <span className="badge bg-dark me-1">{r.TableNumber}</span>
                        <span className="fw-semibold">{r.TableName}</span>
                        <div className="small text-muted">{r.TableArea}</div>
                      </td>
                      <td>
                        <div className="fw-semibold">{r.CustomerName}</div>
                        <div className="small text-muted">{r.Phone}{r.UserEmail ? ` · ${r.UserEmail}` : ''}</div>
                        {r.Note && <div className="small text-primary">Ghi chú: {r.Note}</div>}
                      </td>
                      <td className="fw-semibold text-nowrap">{r.GuestCount} người</td>
                      <td className="small text-nowrap">{formatDateTimeVi(r.ReservationTime)}</td>
                      <td><span className={`badge ${badge}`}>{r.Status}</span></td>
                      <td>
                        <div className="d-flex flex-wrap gap-1">
                          {RES_STATUSES.map((st) => (
                            <button
                              key={st}
                              type="button"
                              disabled={r.Status === st}
                              onClick={() => updateResStatus(r.Id, st)}
                              className={`btn btn-sm rounded-pill px-2 ${r.Status === st ? 'btn-dark' : 'btn-outline-secondary'}`}
                            >
                              {st}
                            </button>
                          ))}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {data && (
          <Pagination
            currentPage={data.currentPage}
            totalPages={data.totalPages}
            totalCount={data.totalCount}
            pageSize={data.pageSize}
            itemLabel="lịch đặt bàn"
            onPageChange={setPage}
          />
        )}
      </div>

      <div className="row g-4">
        <div className="col-lg-5">
          <div className="checkout-card h-100">
            <h2 className="h5 fw-bold mb-3">Thêm bàn mới vào hệ thống</h2>
            <form onSubmit={handleAddTable} className="row g-3">
              <div className="col-sm-5">
                <label className="form-label small fw-semibold">Mã số bàn</label>
                <input className="form-control" required placeholder="B13" value={tableForm.tableNumber} onChange={(e) => setTableForm({ ...tableForm, tableNumber: e.target.value })} />
              </div>
              <div className="col-sm-7">
                <label className="form-label small fw-semibold">Sức chứa</label>
                <input type="number" min={1} max={20} className="form-control" required value={tableForm.capacity} onChange={(e) => setTableForm({ ...tableForm, capacity: Number(e.target.value) })} />
              </div>
              <div className="col-12">
                <label className="form-label small fw-semibold">Tên bàn</label>
                <input className="form-control" required placeholder="Bàn 13 - Sân thượng" value={tableForm.name} onChange={(e) => setTableForm({ ...tableForm, name: e.target.value })} />
              </div>
              <div className="col-12">
                <label className="form-label small fw-semibold">Khu vực</label>
                <input className="form-control" required placeholder="Tầng 2 · Ban công" value={tableForm.area} onChange={(e) => setTableForm({ ...tableForm, area: e.target.value })} />
              </div>
              <div className="col-12">
                <button type="submit" className="btn btn-dark w-100 rounded-pill">Thêm bàn mới</button>
              </div>
            </form>
          </div>
        </div>

        <div className="col-lg-7">
          <div className="checkout-card h-100">
            <div className="d-flex justify-content-between align-items-center flex-wrap gap-2 mb-3">
              <h2 className="h5 fw-bold mb-0">Danh sách bàn hiện có ({data?.tables?.length || 0} bàn)</h2>
              <Link to="/admin/table-qr" className="btn btn-sm btn-dark rounded-pill px-3">
                📱 Xem &amp; In QR các bàn
              </Link>
            </div>
            <div className="table-responsive">
              <table className="table table-sm align-middle mb-0">
                <thead className="table-light">
                  <tr>
                    <th>Mã</th>
                    <th>Tên &amp; Khu vực</th>
                    <th>Sức chứa</th>
                    <th>Trạng thái</th>
                    <th className="text-end">Thao tác</th>
                  </tr>
                </thead>
                <tbody>
                  {(data?.tables || []).map((t) => (
                    <tr key={t.Id}>
                      <td className="fw-bold">{t.TableNumber}</td>
                      <td>
                        <div className="fw-semibold">{t.Name}</div>
                        <div className="small text-muted">{t.Area}</div>
                      </td>
                      <td className="text-nowrap">{t.Capacity} người</td>
                      <td><span className={`badge ${t.IsActive ? 'bg-success' : 'bg-secondary'}`}>{t.IsActive ? 'Đang mở' : 'Tạm đóng'}</span></td>
                      <td className="text-end">
                        <button
                          type="button"
                          onClick={() => toggleTable(t.Id)}
                          className={`btn btn-sm rounded-pill px-3 ${t.IsActive ? 'btn-outline-danger' : 'btn-outline-success'}`}
                        >
                          {t.IsActive ? 'Tạm đóng' : 'Mở lại'}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
