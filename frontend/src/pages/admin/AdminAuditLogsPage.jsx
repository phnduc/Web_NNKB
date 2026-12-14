import { useCallback, useEffect, useState } from 'react';
import { apiFetch } from '../../api';
import Pagination from '../../components/Pagination';

function fmtUtcFull(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso || '');
  const p = (n) => String(n).padStart(2, '0');
  return `${p(d.getUTCDate())}/${p(d.getUTCMonth() + 1)}/${d.getUTCFullYear()} ${p(d.getUTCHours())}:${p(d.getUTCMinutes())}:${p(d.getUTCSeconds())}`;
}

export default function AdminAuditLogsPage() {
  const [severity, setSeverity] = useState('');
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);

  const load = useCallback(async (sev = severity, pg = page) => {
    const qs = new URLSearchParams({ page: String(pg) });
    if (sev) qs.set('severity', sev);
    const res = await apiFetch(`/api/admin/audit-logs?${qs.toString()}`);
    setData(res);
  }, [severity, page]);

  useEffect(() => {
    load(severity, page);
  }, [severity, page, load]);

  return (
    <>
      <section className="checkout-hero mb-4">
        <span className="checkout-hero__eyebrow">Security Monitoring · SIEM-Ready Audit Logs (15 dòng/trang)</span>
        <h1 className="checkout-hero__title">Nhật ký Giám sát Bảo mật</h1>
        <p className="checkout-hero__subtitle">Ghi nhận song song vào SQLite và file <code>logs/security-YYYYMMDD.jsonl</code> phục vụ tích hợp SIEM.</p>
      </section>

      <div className="checkout-card mb-3 d-flex justify-content-between align-items-center flex-wrap gap-2">
        <div className="d-flex gap-2 align-items-center flex-wrap">
          <select
            className="form-select form-select-sm"
            style={{ width: 'auto' }}
            value={severity}
            onChange={(e) => { setSeverity(e.target.value); setPage(1); }}
          >
            <option value="">Tất cả mức độ</option>
            <option value="Critical">Critical</option>
            <option value="Warning">Warning</option>
            <option value="Info">Info</option>
          </select>
        </div>
        <a href="/api/admin/audit-logs/export" className="btn btn-sm btn-outline-primary rounded-pill px-3">
          Xuất JSON cho SIEM
        </a>
      </div>

      <div className="checkout-card">
        <div className="table-responsive">
          <table className="table table-sm align-middle mb-0">
            <thead className="table-light">
              <tr>
                <th>#</th>
                <th>Thời gian (UTC)</th>
                <th>Mức độ</th>
                <th>Loại sự kiện</th>
                <th>Tài khoản</th>
                <th>IP</th>
                <th>Đường dẫn</th>
                <th>Chi tiết</th>
              </tr>
            </thead>
            <tbody>
              {!data?.items?.length ? (
                <tr><td colSpan="8" className="text-center text-muted py-4">Chưa có nhật ký bảo mật nào.</td></tr>
              ) : (
                data.items.map((log) => {
                  const badge = log.Severity === 'Critical' ? 'bg-danger' : log.Severity === 'Warning' ? 'bg-warning text-dark' : 'bg-info text-dark';
                  return (
                    <tr key={log.Id}>
                      <td className="small text-muted">{log.Id}</td>
                      <td className="small text-nowrap">{fmtUtcFull(log.TimestampUtc)}</td>
                      <td><span className={`badge ${badge}`}>{log.Severity}</span></td>
                      <td className="small fw-semibold">{log.EventType}</td>
                      <td className="small">{log.UserEmail} <span className="text-muted">({log.UserRole})</span></td>
                      <td className="small"><code>{log.IpAddress}</code></td>
                      <td className="small text-nowrap"><code>{log.HttpMethod} {log.RequestPath}</code></td>
                      <td className="small">{log.Details}</td>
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
            itemLabel="dòng nhật ký"
            onPageChange={setPage}
          />
        )}
      </div>
    </>
  );
}
