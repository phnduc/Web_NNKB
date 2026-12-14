import { useCallback, useEffect, useState } from 'react';
import { apiFetch, formatMoney } from '../../api';
import { useRealtime } from '../../context/RealtimeContext';

const EXPENSE_CATEGORIES = ['Nguyên liệu', 'Mặt bằng', 'Điện nước', 'Lương nhân viên', 'Marketing', 'Khác'];

function getTodayStr() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export default function AdminRevenuePage() {
  const { lastEvent, pushToast } = useRealtime();
  const todayStr = getTodayStr();

  const [period, setPeriod] = useState('month');
  const [selectedDate, setSelectedDate] = useState(todayStr);
  const [selectedMonth, setSelectedMonth] = useState(todayStr.slice(0, 7));
  const [selectedYear, setSelectedYear] = useState(todayStr.slice(0, 4));
  const [cogsRate, setCogsRate] = useState(35);
  const [data, setData] = useState(null);

  const [expForm, setExpForm] = useState({
    title: '',
    category: 'Nguyên liệu',
    amount: '',
    expenseDate: todayStr,
    note: ''
  });
  const [savingExp, setSavingExp] = useState(false);

  const load = useCallback(async () => {
    const qs = new URLSearchParams({
      period,
      date: selectedDate,
      month: selectedMonth,
      year: selectedYear,
      cogsRate: String(cogsRate)
    });
    try {
      const res = await apiFetch(`/api/admin/revenue?${qs.toString()}`);
      setData(res);
    } catch {
      // ignore
    }
  }, [period, selectedDate, selectedMonth, selectedYear, cogsRate]);

  useEffect(() => {
    load();
  }, [load]);

  // Tự động cập nhật doanh thu & lãi/lỗ realtime mỗi khi có đơn mới, đổi trạng thái đơn hoặc thêm/xóa chi phí
  useEffect(() => {
    if (['NewOrderReceived', 'OrderStatusUpdated', 'RevenueUpdated'].includes(lastEvent?.type)) {
      load();
    }
  }, [lastEvent, load]);

  const handleAddExpense = async (e) => {
    e.preventDefault();
    setSavingExp(true);
    try {
      const res = await apiFetch('/api/admin/expenses', {
        method: 'POST',
        body: { ...expForm, amount: Number(expForm.amount) }
      });
      pushToast('Ghi nhận chi phí', res.message, 'info');
      setExpForm({ ...expForm, title: '', amount: '', note: '' });
      load();
    } catch (err) {
      pushToast('Lỗi thêm chi phí', err.message, 'danger');
    } finally {
      setSavingExp(false);
    }
  };

  const handleDeleteExpense = async (id) => {
    try {
      const res = await apiFetch(`/api/admin/expenses/${id}`, { method: 'DELETE' });
      pushToast('Đã xóa chi phí', res.message, 'warning');
      load();
    } catch (err) {
      pushToast('Lỗi xóa chi phí', err.message, 'danger');
    }
  };

  const years = [];
  const curYear = Number(todayStr.slice(0, 4));
  for (let y = curYear; y >= curYear - 4; y--) years.push(String(y));

  if (!data) return <div className="text-center py-5 text-muted">Đang tải thống kê doanh thu &amp; lãi/lỗ...</div>;

  const { quick, summary, series, topProducts } = data;
  const maxBar = Math.max(1, ...series.map((s) => Math.max(s.netRevenue, s.totalCost)));
  const isProfit = summary.netProfit >= 0;

  return (
    <>
      <section className="checkout-hero mb-4 d-flex flex-wrap justify-content-between align-items-end gap-3">
        <div>
          <span className="checkout-hero__eyebrow">Business Analytics · Realtime P&amp;L</span>
          <h1 className="checkout-hero__title">Thống kê Doanh thu &amp; Lãi / Lỗ</h1>
          <p className="checkout-hero__subtitle">
            Theo dõi doanh thu theo Ngày / Tháng / Năm, giá vốn, chi phí vận hành và lợi nhuận ròng cập nhật tức thì qua Socket.IO.
          </p>
        </div>
        <span className="realtime-pill realtime-pill--live">
          <span className="realtime-dot" /> Cập nhật Realtime
        </span>
      </section>

      {/* 3 thẻ tổng quan nhanh: Ngày · Tháng · Năm */}
      <div className="row g-3 mb-4">
        {[
          { key: 'day', info: quick.today, icon: '📅' },
          { key: 'month', info: quick.month, icon: '🗓️' },
          { key: 'year', info: quick.year, icon: '🏆' }
        ].map(({ key, info, icon }) => {
          const prof = info.netProfit >= 0;
          return (
            <div className="col-md-4" key={key}>
              <div
                className={`checkout-card py-3 h-100 ${period === key ? 'border border-2 border-warning' : ''}`}
                style={{ cursor: 'pointer' }}
                onClick={() => setPeriod(key)}
              >
                <div className="d-flex justify-content-between align-items-center mb-1">
                  <span className="small text-muted fw-semibold">{icon} {info.label}</span>
                  <span className="badge bg-light text-dark border">{info.orderCount} đơn</span>
                </div>
                <div className="fs-4 fw-bold text-dark">{formatMoney(info.netRevenue)}</div>
                <div className={`small fw-semibold mt-1 ${prof ? 'text-success' : 'text-danger'}`}>
                  {prof ? `▲ Lãi: +${formatMoney(info.netProfit)}` : `▼ Lỗ: -${formatMoney(Math.abs(info.netProfit))}`}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Bộ lọc kỳ thống kê & tỷ lệ giá vốn */}
      <div className="checkout-card mb-4">
        <div className="row g-3 align-items-end">
          <div className="col-md-4">
            <label className="form-label small fw-semibold">Chế độ thống kê</label>
            <div className="btn-group w-100">
              {[
                { id: 'day', label: 'Theo Ngày' },
                { id: 'month', label: 'Theo Tháng' },
                { id: 'year', label: 'Theo Năm' }
              ].map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setPeriod(t.id)}
                  className={`btn btn-sm ${period === t.id ? 'btn-dark fw-semibold' : 'btn-outline-dark'}`}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>

          <div className="col-md-4">
            <label className="form-label small fw-semibold">
              {period === 'day' ? 'Chọn ngày' : period === 'month' ? 'Chọn tháng' : 'Chọn năm'}
            </label>
            {period === 'day' && (
              <input type="date" className="form-control form-control-sm" value={selectedDate} onChange={(e) => setSelectedDate(e.target.value)} />
            )}
            {period === 'month' && (
              <input type="month" className="form-control form-control-sm" value={selectedMonth} onChange={(e) => setSelectedMonth(e.target.value)} />
            )}
            {period === 'year' && (
              <select className="form-select form-select-sm" value={selectedYear} onChange={(e) => setSelectedYear(e.target.value)}>
                {years.map((y) => <option key={y} value={y}>Năm {y}</option>)}
              </select>
            )}
          </div>

          <div className="col-md-4">
            <label className="form-label small fw-semibold d-flex justify-content-between">
              <span>Tỷ lệ giá vốn nguyên liệu (COGS)</span>
              <strong>{cogsRate}%</strong>
            </label>
            <input
              type="range"
              min={0}
              max={80}
              step={1}
              className="form-range"
              value={cogsRate}
              onChange={(e) => setCogsRate(Number(e.target.value))}
            />
          </div>
        </div>
      </div>

      {/* Báo cáo Lãi / Lỗ (P&L) & Biểu đồ */}
      <div className="row g-4 mb-4">
        <div className="col-lg-5">
          <div className="checkout-card h-100">
            <div className="d-flex justify-content-between align-items-center mb-3">
              <h2 className="h5 fw-bold mb-0">Báo cáo Lãi / Lỗ · {data.periodLabel}</h2>
              <span className={`badge fs-6 ${isProfit ? 'bg-success' : 'bg-danger'}`}>
                {isProfit ? 'ĐANG LÃI' : 'ĐANG LỖ'}
              </span>
            </div>

            <div className="d-flex justify-content-between py-2 border-bottom small">
              <span className="text-muted">Đơn hợp lệ / Đơn hủy</span>
              <strong>{summary.orderCount} đơn / <span className="text-danger">{summary.cancelledCount} hủy</span></strong>
            </div>
            <div className="d-flex justify-content-between py-2 border-bottom small">
              <span className="text-muted">Doanh thu gộp (trước voucher)</span>
              <strong>{formatMoney(summary.grossSales)}</strong>
            </div>
            <div className="d-flex justify-content-between py-2 border-bottom small">
              <span className="text-muted">Giảm giá Voucher</span>
              <strong className="text-warning">-{formatMoney(summary.totalDiscount)}</strong>
            </div>
            <div className="d-flex justify-content-between py-2 border-bottom">
              <span className="fw-semibold">Doanh thu thuần</span>
              <strong className="text-primary">{formatMoney(summary.netRevenue)}</strong>
            </div>
            <div className="d-flex justify-content-between py-2 border-bottom small">
              <span className="text-muted">Giá vốn ước tính ({summary.cogsRate}%)</span>
              <strong className="text-danger">-{formatMoney(summary.cogsAmount)}</strong>
            </div>
            <div className="d-flex justify-content-between py-2 border-bottom small">
              <span className="text-muted">Chi phí vận hành ({summary.expenses.length} khoản)</span>
              <strong className="text-danger">-{formatMoney(summary.operatingExpenses)}</strong>
            </div>

            <div className="d-flex justify-content-between align-items-center pt-3 mt-1">
              <div>
                <div className="fw-bold fs-5">{isProfit ? 'Lợi nhuận ròng (Lãi)' : 'Thua lỗ ròng (Lỗ)'}</div>
                <div className="small text-muted">Biên lợi nhuận: <strong>{summary.profitMargin}%</strong></div>
              </div>
              <div className={`fs-3 fw-bold ${isProfit ? 'text-success' : 'text-danger'}`}>
                {isProfit ? '+' : '-'}{formatMoney(Math.abs(summary.netProfit))}
              </div>
            </div>

            <div className="mt-3 pt-3 border-top d-flex justify-content-between small text-muted">
              <span>Tiền mặt (COD): <strong>{formatMoney(summary.cashRevenue)}</strong></span>
              <span>VNPay: <strong>{formatMoney(summary.vnpayRevenue)}</strong></span>
            </div>
          </div>
        </div>

        <div className="col-lg-7">
          <div className="checkout-card h-100 d-flex flex-column">
            <div className="d-flex justify-content-between align-items-center flex-wrap gap-2 mb-3">
              <h2 className="h5 fw-bold mb-0">
                Biểu đồ Doanh thu &amp; Chi phí ({period === 'day' ? '7 ngày gần nhất' : period === 'year' ? `12 tháng năm ${selectedYear}` : data.periodLabel})
              </h2>
              <div className="d-flex gap-3 small">
                <span><span className="badge bg-warning text-dark">■</span> Doanh thu</span>
                <span><span className="badge bg-danger">■</span> Tổng chi phí</span>
              </div>
            </div>

            <div className="d-flex align-items-end justify-content-between gap-2 flex-grow-1 pt-3 px-2" style={{ minHeight: 230, overflowX: 'auto' }}>
              {series.map((bar) => {
                const revH = Math.max(4, Math.round((bar.netRevenue / maxBar) * 180));
                const costH = Math.max(4, Math.round((bar.totalCost / maxBar) * 180));
                const prof = bar.netProfit >= 0;
                return (
                  <div
                    key={bar.key}
                    className="d-flex flex-column align-items-center flex-grow-1"
                    style={{ minWidth: 42 }}
                    title={`${bar.label} | Doanh thu: ${formatMoney(bar.netRevenue)} | Chi phí: ${formatMoney(bar.totalCost)} | ${prof ? 'Lãi' : 'Lỗ'}: ${formatMoney(Math.abs(bar.netProfit))} (${bar.orderCount} đơn)`}
                  >
                    <div className="d-flex align-items-end gap-1" style={{ height: 185 }}>
                      <div
                        className="rounded-top bg-warning"
                        style={{ width: 14, height: bar.netRevenue > 0 ? revH : 3, opacity: bar.netRevenue > 0 ? 1 : 0.25 }}
                      />
                      <div
                        className="rounded-top bg-danger"
                        style={{ width: 14, height: bar.totalCost > 0 ? costH : 3, opacity: bar.totalCost > 0 ? 0.85 : 0.2 }}
                      />
                    </div>
                    <div className="small text-muted mt-2 fw-semibold" style={{ fontSize: '0.72rem' }}>{bar.label}</div>
                    <div className={prof ? 'text-success' : 'text-danger'} style={{ fontSize: '0.68rem', fontWeight: 600 }}>
                      {bar.netProfit === 0 ? '0' : `${prof ? '+' : '-'}${Math.round(Math.abs(bar.netProfit) / 1000)}k`}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {/* Chi phí vận hành (để tính Lãi/Lỗ thực tế) & Top món bán chạy */}
      <div className="row g-4">
        <div className="col-lg-7">
          <div className="checkout-card h-100">
            <h2 className="h5 fw-bold mb-3">Ghi nhận &amp; Quản lý chi phí vận hành ({data.periodLabel})</h2>
            <form onSubmit={handleAddExpense} className="row g-2 mb-3">
              <div className="col-md-4">
                <input
                  className="form-control form-control-sm"
                  required
                  placeholder="Khoản chi (vd: Nhập hạt Arabica)"
                  value={expForm.title}
                  onChange={(e) => setExpForm({ ...expForm, title: e.target.value })}
                />
              </div>
              <div className="col-md-3">
                <select className="form-select form-select-sm" value={expForm.category} onChange={(e) => setExpForm({ ...expForm, category: e.target.value })}>
                  {EXPENSE_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              </div>
              <div className="col-md-2">
                <input
                  type="number"
                  min={1000}
                  step={1000}
                  className="form-control form-control-sm"
                  required
                  placeholder="Số tiền (₫)"
                  value={expForm.amount}
                  onChange={(e) => setExpForm({ ...expForm, amount: e.target.value })}
                />
              </div>
              <div className="col-md-3 d-flex gap-1">
                <input
                  type="date"
                  className="form-control form-control-sm"
                  value={expForm.expenseDate}
                  onChange={(e) => setExpForm({ ...expForm, expenseDate: e.target.value })}
                />
                <button type="submit" disabled={savingExp} className="btn btn-dark btn-sm text-nowrap px-3">
                  + Chi
                </button>
              </div>
            </form>

            <div className="table-responsive">
              <table className="table table-sm align-middle mb-0">
                <thead className="table-light">
                  <tr>
                    <th>Ngày</th>
                    <th>Khoản chi</th>
                    <th>Nhóm</th>
                    <th className="text-end">Số tiền</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {!summary.expenses.length ? (
                    <tr><td colSpan="5" className="text-center text-muted py-3 small">Chưa có khoản chi phí vận hành nào trong {data.periodLabel}.</td></tr>
                  ) : (
                    summary.expenses.map((e) => (
                      <tr key={e.Id}>
                        <td className="small text-nowrap">{e.ExpenseDate.split('-').reverse().join('/')}</td>
                        <td className="small fw-semibold">{e.Title}</td>
                        <td><span className="badge bg-light text-dark border">{e.Category}</span></td>
                        <td className="text-end small fw-bold text-danger">-{formatMoney(e.Amount)}</td>
                        <td className="text-end">
                          <button type="button" onClick={() => handleDeleteExpense(e.Id)} className="btn btn-sm btn-outline-danger py-0 px-2 rounded-pill">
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
        </div>

        <div className="col-lg-5">
          <div className="checkout-card h-100">
            <h2 className="h5 fw-bold mb-3">Top món bán chạy ({data.periodLabel})</h2>
            {!topProducts.length ? (
              <p className="text-muted small mb-0">Chưa có dữ liệu đơn hàng trong kỳ này.</p>
            ) : (
              <div className="d-flex flex-column gap-2">
                {topProducts.map((p, idx) => (
                  <div key={p.name} className="d-flex justify-content-between align-items-center border-bottom pb-2">
                    <div>
                      <span className="badge bg-dark me-2">#{idx + 1}</span>
                      <span className="fw-semibold small">{p.name}</span>
                      <div className="small text-muted ms-4">Đã bán: {p.quantity} món</div>
                    </div>
                    <strong className="text-warning">{formatMoney(p.revenue)}</strong>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </>
  );
}
