import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { apiFetch, formatDateTimeVi, formatMoney } from '../../api';
import { useAuth } from '../../context/AuthContext';
import { useRealtime } from '../../context/RealtimeContext';
import Pagination from '../../components/Pagination';
import TableBillModal from '../../components/TableBillModal';

const ORDER_STATUSES = [
  'Đang xử lý',
  'Đã thanh toán',
  'Đang pha chế',
  'Đang giao',
  'Hoàn thành',
  'Đã hủy'
];

const TABLE_QUICK_STATUSES = ['Đang pha chế', 'Đã thanh toán', 'Đã hủy'];

function getBadgeClass(status = '') {
  if (status.includes('Hoàn thành') || status.includes('Đã thanh toán')) return 'bg-success';
  if (status.includes('hủy') || status.includes('thất bại')) return 'bg-danger';
  if (status.includes('pha chế') || status.includes('giao')) return 'bg-primary';
  if (status.includes('Chờ thanh toán') || status.includes('Chờ chuyển khoản')) return 'bg-warning text-dark';
  return 'bg-secondary';
}

export default function AdminOrdersPage() {
  const { user } = useAuth();
  const { lastEvent, pushToast } = useRealtime();
  const [viewMode, setViewMode] = useState('tables'); // 'tables' | 'list'
  const [statusFilter, setStatusFilter] = useState('');
  const [channelFilter, setChannelFilter] = useState(''); // '' | 'table' | 'delivery'
  const [tableFilter, setTableFilter] = useState('');
  const [onlyBusyTables, setOnlyBusyTables] = useState(false);
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [billModalData, setBillModalData] = useState(null);

  const load = useCallback(async (st = statusFilter, ch = channelFilter, tbl = tableFilter, pg = page) => {
    const qs = new URLSearchParams({ page: String(pg) });
    if (st) qs.set('status', st);
    if (ch) qs.set('channel', ch);
    if (tbl) qs.set('table', tbl);
    const res = await apiFetch(`/api/orders/manage?${qs.toString()}`);
    setData(res);
  }, [statusFilter, channelFilter, tableFilter, page]);

  useEffect(() => {
    load(statusFilter, channelFilter, tableFilter, page);
  }, [statusFilter, channelFilter, tableFilter, page, load]);

  useEffect(() => {
    if (['NewOrderReceived', 'OrderStatusUpdated', 'TableAvailabilityChanged'].includes(lastEvent?.type)) {
      load(statusFilter, channelFilter, tableFilter, page);
    }
  }, [lastEvent, statusFilter, channelFilter, tableFilter, page, load]);

  const updateStatus = async (orderId, nextStatus) => {
    try {
      await apiFetch(`/api/orders/${orderId}/status`, { method: 'POST', body: { status: nextStatus } });
      load(statusFilter, channelFilter, tableFilter, page);
    } catch (err) {
      pushToast('Lỗi cập nhật', err.message, 'danger');
    }
  };

  const openOrderBill = (order, tableMeta = null) => {
    const matchedTable =
      tableMeta ||
      (order.tableNumber
        ? (data?.tableBoard || []).find((t) => t.tableNumber.toUpperCase() === order.tableNumber.toUpperCase())
        : null);
    setBillModalData({
      tableNumber: order.tableNumber || matchedTable?.tableNumber || '',
      tableName: matchedTable?.name || '',
      tableArea: matchedTable?.area || '',
      orders: [order]
    });
  };

  const openTableBill = (tableObj, targetOrders) => {
    if (!targetOrders?.length) return;
    setBillModalData({
      tableNumber: tableObj.tableNumber,
      tableName: tableObj.name,
      tableArea: tableObj.area,
      orders: targetOrders
    });
  };

  const tableBoard = data?.tableBoard || [];
  const sortedTables = [...tableBoard].sort((a, b) => {
    if (b.activeCount !== a.activeCount) return b.activeCount - a.activeCount;
    return a.tableNumber.localeCompare(b.tableNumber);
  });
  const displayedTables = onlyBusyTables ? sortedTables.filter((t) => t.activeCount > 0) : sortedTables;

  return (
    <>
      <section className="checkout-hero mb-4 d-flex flex-wrap justify-content-between align-items-end gap-3">
        <div>
          <span className="checkout-hero__eyebrow">Socket.IO Live Board · Tự động mở bàn khi thanh toán &amp; In Bill</span>
          <h1 className="checkout-hero__title">Bảng điều khiển đơn hàng (Realtime)</h1>
          <p className="checkout-hero__subtitle">
            Khách quét QR đặt món sẽ khóa bàn và lên đơn tức thì. Khi khách thanh toán thành công (Chuyển khoản / VNPay / Tiền mặt), bàn <strong>tự động mở trống lại</strong> và sẵn sàng in hóa đơn.
          </p>
        </div>
        <div className="d-flex flex-wrap align-items-center gap-2">
          <Link to="/admin/table-qr" className="btn btn-warning text-dark btn-sm rounded-pill px-3 fw-semibold shadow-sm">
            📱 Mã QR các bàn
          </Link>
          <span className="realtime-pill realtime-pill--live">
            <span className="realtime-dot" /> Đang đồng bộ Realtime
          </span>
        </div>
      </section>

      {/* Thanh chuyển chế độ xem */}
      <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-3">
        <div className="btn-group" role="group">
          <button
            type="button"
            onClick={() => setViewMode('tables')}
            className={`btn rounded-start-pill px-4 fw-semibold ${viewMode === 'tables' ? 'btn-dark' : 'btn-outline-dark'}`}
          >
            🪑 Lên đơn theo bàn
            {Number(data?.totalActiveTableOrders || 0) > 0 && (
              <span className="badge bg-warning text-dark rounded-pill ms-2">
                {data.totalActiveTableOrders} đang phục vụ
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => setViewMode('list')}
            className={`btn rounded-end-pill px-4 fw-semibold ${viewMode === 'list' ? 'btn-dark' : 'btn-outline-dark'}`}
          >
            📋 Tất cả đơn hàng ({data?.totalCount || 0})
          </button>
        </div>

        {viewMode === 'tables' && (
          <div className="form-check form-switch mb-0">
            <input
              className="form-check-input"
              type="checkbox"
              id="onlyBusyTablesSwitch"
              checked={onlyBusyTables}
              onChange={(e) => setOnlyBusyTables(e.target.checked)}
            />
            <label className="form-check-label small fw-semibold" htmlFor="onlyBusyTablesSwitch">
              Chỉ hiện bàn đang có khách ({sortedTables.filter((t) => t.activeCount > 0).length})
            </label>
          </div>
        )}
      </div>

      {viewMode === 'tables' ? (
        <div className="row g-3">
          {!displayedTables.length ? (
            <div className="col-12">
              <div className="checkout-card text-center py-5">
                <div className="fs-2 mb-2">🪑</div>
                <p className="text-muted mb-3">Tất cả các bàn hiện đang trống và sẵn sàng đón khách.</p>
                <button type="button" onClick={() => setOnlyBusyTables(false)} className="btn btn-outline-dark rounded-pill px-4">
                  Hiển thị toàn bộ sơ đồ bàn
                </button>
              </div>
            </div>
          ) : (
            displayedTables.map((t) => {
              const hasActive = t.activeCount > 0;
              const paidList = t.recentPaidOrders || [];
              return (
                <div key={t.id} className="col-md-6 col-xl-4">
                  <div
                    className="checkout-card h-100 d-flex flex-column justify-content-between"
                    style={{
                      border: hasActive ? '2px solid #d97706' : '1px solid #e5e7eb',
                      background: hasActive ? '#fffbeb' : '#fff'
                    }}
                  >
                    <div>
                      <div className="d-flex justify-content-between align-items-start gap-2 mb-2 pb-2 border-bottom">
                        <div className="d-flex align-items-center gap-2">
                          <span className={`badge rounded-pill px-3 py-2 fs-6 ${hasActive ? 'bg-warning text-dark' : 'bg-dark'}`}>
                            🪑 {t.tableNumber}
                          </span>
                          <div>
                            <div className="fw-bold">{t.name}</div>
                            <div className="small text-muted">{t.area} · {t.capacity} chỗ</div>
                          </div>
                        </div>
                        {hasActive ? (
                          <span className="badge bg-danger rounded-pill px-2 py-1">
                            {t.activeCount} đơn chưa TT
                          </span>
                        ) : (
                          <span className="badge bg-success-subtle text-success border border-success rounded-pill px-2 py-1">
                            🟢 Trống · Sẵn sàng
                          </span>
                        )}
                      </div>

                      {hasActive ? (
                        <div className="d-flex flex-column gap-2 my-2">
                          {t.activeOrders.map((o) => (
                            <div key={o.orderId} className="p-2 rounded-3 bg-white border">
                              <div className="d-flex justify-content-between align-items-center gap-1 mb-1">
                                <Link to={`/orders/${o.orderId}`} className="fw-bold text-decoration-none">
                                  Đơn #{o.orderId}
                                </Link>
                                <span className={`badge ${getBadgeClass(o.status)}`}>{o.status}</span>
                              </div>
                              <div className="small text-muted mb-1">
                                {o.customerName} · {formatDateTimeVi(o.createdAt)} · {o.paymentMethod}
                              </div>
                              <ul className="list-unstyled mb-2 small">
                                {(o.items || []).map((it, idx) => (
                                  <li key={idx} className="d-flex justify-content-between">
                                    <span><strong>{it.quantity}×</strong> {it.name}</span>
                                    <span className="text-muted">{formatMoney(it.total)}</span>
                                  </li>
                                ))}
                              </ul>
                              {o.address?.includes('Ghi chú:') && (
                                <div className="small text-primary mb-2">
                                  📝 {o.address.split('Ghi chú:')[1]?.trim()}
                                </div>
                              )}
                              <div className="d-flex justify-content-between align-items-center flex-wrap gap-1 pt-1 border-top">
                                <strong className="text-warning small">{formatMoney(o.total)}</strong>
                                <div className="d-flex flex-wrap gap-1">
                                  <button
                                    type="button"
                                    onClick={() => openOrderBill(o, t)}
                                    className="btn btn-sm btn-outline-dark rounded-pill py-0 px-2"
                                    style={{ fontSize: '0.75rem' }}
                                    title="Xem & In bill đơn này"
                                  >
                                    🖨️ In bill
                                  </button>
                                  {TABLE_QUICK_STATUSES.map((st) => (
                                    <button
                                      key={st}
                                      type="button"
                                      disabled={o.status === st}
                                      onClick={() => updateStatus(o.orderId, st, t.tableNumber)}
                                      className={`btn btn-sm rounded-pill py-0 px-2 ${
                                        st === 'Đã thanh toán'
                                          ? 'btn-success'
                                          : st === 'Đang pha chế'
                                            ? 'btn-primary'
                                            : 'btn-outline-danger'
                                      }`}
                                      style={{ fontSize: '0.75rem' }}
                                      title={st === 'Đã thanh toán' ? 'Xác nhận thanh toán và tự động mở lại bàn' : ''}
                                    >
                                      {st === 'Đã thanh toán' ? '✓ Thanh toán' : st}
                                    </button>
                                  ))}
                                </div>
                              </div>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <div className="py-2">
                          <div className="text-muted small text-center mb-2">
                            Bàn hiện đang trống (tự mở lại khi khách thanh toán xong).
                          </div>
                        </div>
                      )}

                      {/* Đơn đã thanh toán gần đây của bàn -> In bill nhanh */}
                      {paidList.length > 0 && (
                        <div className="mt-2 pt-2 border-top">
                          <div className="small fw-semibold text-success mb-1">
                            ✅ Đã thanh toán gần đây (In bill):
                          </div>
                          <div className="d-flex flex-column gap-1">
                            {paidList.slice(0, 2).map((po) => (
                              <div
                                key={po.orderId}
                                className="d-flex justify-content-between align-items-center gap-2 px-2 py-1 rounded-3 bg-light border small"
                              >
                                <div className="text-truncate">
                                  <Link to={`/orders/${po.orderId}`} className="fw-bold text-decoration-none me-1">
                                    #{po.orderId}
                                  </Link>
                                  <span className="text-muted">{formatMoney(po.total)}</span>
                                  <span className="text-muted ms-1">· {po.paymentMethod}</span>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => openOrderBill(po, t)}
                                  className="btn btn-sm btn-dark rounded-pill py-0 px-2 flex-shrink-0"
                                  style={{ fontSize: '0.74rem' }}
                                >
                                  🖨️ In bill
                                </button>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>

                    <div className="d-flex justify-content-between align-items-center flex-wrap gap-2 pt-2 mt-2 border-top small">
                      <div>
                        {hasActive ? (
                          <button
                            type="button"
                            onClick={() => openTableBill(t, t.activeOrders)}
                            className="btn btn-sm btn-dark rounded-pill px-3"
                            style={{ fontSize: '0.78rem' }}
                          >
                            🖨️ In bill bàn {t.tableNumber} ({formatMoney(t.activeTotal)})
                          </button>
                        ) : paidList.length > 0 ? (
                          <button
                            type="button"
                            onClick={() => openOrderBill(paidList[0], t)}
                            className="btn btn-sm btn-outline-dark rounded-pill px-3"
                            style={{ fontSize: '0.78rem' }}
                          >
                            🖨️ In bill mới nhất
                          </button>
                        ) : (
                          <span className="text-muted">Chưa có hóa đơn</span>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setChannelFilter('table');
                          setTableFilter(t.tableNumber);
                          setPage(1);
                          setViewMode('list');
                        }}
                        className="btn btn-sm btn-link text-decoration-none p-0"
                      >
                        Lịch sử {t.tableNumber} →
                      </button>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      ) : (
        <div className="checkout-card">
          <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-3">
            <div className="d-flex flex-wrap align-items-center gap-2">
              <h2 className="h5 fw-bold mb-0">Lịch sử đơn hàng ({data?.totalCount || 0})</h2>
              <div className="btn-group btn-group-sm">
                <button
                  type="button"
                  onClick={() => { setChannelFilter(''); setTableFilter(''); setPage(1); }}
                  className={`btn ${!channelFilter ? 'btn-dark' : 'btn-outline-dark'}`}
                >
                  Tất cả
                </button>
                <button
                  type="button"
                  onClick={() => { setChannelFilter('table'); setPage(1); }}
                  className={`btn ${channelFilter === 'table' ? 'btn-warning text-dark fw-semibold' : 'btn-outline-dark'}`}
                >
                  🪑 Tại bàn
                </button>
                <button
                  type="button"
                  onClick={() => { setChannelFilter('delivery'); setTableFilter(''); setPage(1); }}
                  className={`btn ${channelFilter === 'delivery' ? 'btn-dark' : 'btn-outline-dark'}`}
                >
                  🛵 Giao hàng
                </button>
              </div>
              {channelFilter !== 'delivery' && tableBoard.length > 0 && (
                <select
                  className="form-select form-select-sm"
                  style={{ width: 'auto' }}
                  value={tableFilter}
                  onChange={(e) => {
                    const val = e.target.value;
                    setTableFilter(val);
                    if (val) setChannelFilter('table');
                    setPage(1);
                  }}
                >
                  <option value="">Tất cả các bàn</option>
                  {tableBoard.map((t) => (
                    <option key={t.id} value={t.tableNumber}>
                      Bàn {t.tableNumber} ({t.name})
                    </option>
                  ))}
                </select>
              )}
            </div>

            <div className="d-flex flex-wrap gap-1">
              <button
                type="button"
                onClick={() => { setStatusFilter(''); setPage(1); }}
                className={`btn btn-sm rounded-pill px-3 ${!statusFilter ? 'btn-dark' : 'btn-outline-dark'}`}
              >
                Mọi trạng thái
              </button>
              {ORDER_STATUSES.map((st) => (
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
            <table className="table align-middle table-hover mb-0">
              <thead className="table-light">
                <tr>
                  <th>Mã đơn</th>
                  <th>Bàn / Hình thức</th>
                  <th>Khách hàng &amp; Món</th>
                  <th>Thanh toán</th>
                  <th>Tổng</th>
                  <th>Trạng thái</th>
                  <th>Thao tác &amp; In bill</th>
                </tr>
              </thead>
              <tbody>
                {!data?.orders?.length ? (
                  <tr><td colSpan="7" className="text-center text-muted py-4">Chưa có đơn hàng nào phù hợp.</td></tr>
                ) : (
                  data.orders.map((o) => (
                    <tr key={o.orderId}>
                      <td className="fw-bold">
                        <Link to={`/orders/${o.orderId}`} className="text-decoration-none">#{o.orderId}</Link>
                      </td>
                      <td className="text-nowrap">
                        {o.tableNumber ? (
                          <span className="badge bg-warning text-dark rounded-pill px-3 py-2">
                            🪑 Bàn {o.tableNumber}
                          </span>
                        ) : (
                          <span className="badge bg-light text-dark border rounded-pill px-2 py-1">
                            🛵 Giao hàng
                          </span>
                        )}
                      </td>
                      <td>
                        <div className="fw-semibold">{o.customerName}</div>
                        <div className="small text-muted">
                          {formatDateTimeVi(o.createdAt)}
                          {o.userEmail ? ` · ${o.userEmail}` : ''}
                        </div>
                        {o.items?.length > 0 && (
                          <div className="small text-dark mt-1">
                            {o.items.map((i) => `${i.quantity}× ${i.name}`).join(' · ')}
                          </div>
                        )}
                      </td>
                      <td>{o.paymentMethod || (o.isVnPay ? 'VNPay' : 'Tiền mặt')}</td>
                      <td className="text-warning fw-bold">{formatMoney(o.total)}</td>
                      <td><span className={`badge ${getBadgeClass(o.status)}`}>{o.status}</span></td>
                      <td>
                        <div className="d-flex flex-wrap gap-1">
                          <button
                            type="button"
                            onClick={() => openOrderBill(o)}
                            className="btn btn-sm btn-dark rounded-pill px-2"
                          >
                            🖨️ In bill
                          </button>
                          {ORDER_STATUSES.map((st) => (
                            <button
                              key={st}
                              type="button"
                              disabled={o.status === st}
                              onClick={() => updateStatus(o.orderId, st, o.tableNumber)}
                              className={`btn btn-sm rounded-pill px-2 ${o.status === st ? 'btn-secondary' : 'btn-outline-secondary'}`}
                            >
                              {st}
                            </button>
                          ))}
                        </div>
                      </td>
                    </tr>
                  ))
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
              itemLabel="đơn hàng"
              onPageChange={setPage}
            />
          )}
        </div>
      )}

      <TableBillModal
        billData={billModalData}
        cashierName={user?.fullName || 'Quản trị viên'}
        onClose={() => setBillModalData(null)}
      />
    </>
  );
}
