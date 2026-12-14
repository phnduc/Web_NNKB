export default function Pagination({ currentPage, totalPages, totalCount, pageSize, itemLabel, onPageChange }) {
  if (!totalCount) return null;
  const startItem = (currentPage - 1) * pageSize + 1;
  const endItem = Math.min(currentPage * pageSize, totalCount);
  const startPage = Math.max(1, currentPage - 2);
  const endPage = Math.min(totalPages, currentPage + 2);
  const pages = [];
  for (let p = startPage; p <= endPage; p++) pages.push(p);

  return (
    <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 pt-3 mt-3 border-top">
      <span className="small text-muted">
        Hiển thị <strong>{startItem}–{endItem}</strong> / <strong>{totalCount}</strong> {itemLabel} · Trang{' '}
        <strong>{currentPage}/{totalPages}</strong>
      </span>
      {totalPages > 1 && (
        <nav aria-label={`Phân trang ${itemLabel}`}>
          <ul className="pagination pagination-sm mb-0">
            <li className={`page-item ${currentPage <= 1 ? 'disabled' : ''}`}>
              <button type="button" className="page-link" onClick={() => onPageChange(currentPage - 1)} disabled={currentPage <= 1}>
                « Trước
              </button>
            </li>
            {startPage > 1 && (
              <>
                <li className="page-item">
                  <button type="button" className="page-link" onClick={() => onPageChange(1)}>1</button>
                </li>
                {startPage > 2 && <li className="page-item disabled"><span className="page-link">…</span></li>}
              </>
            )}
            {pages.map((p) => (
              <li key={p} className={`page-item ${p === currentPage ? 'active' : ''}`}>
                <button type="button" className="page-link" onClick={() => onPageChange(p)}>{p}</button>
              </li>
            ))}
            {endPage < totalPages && (
              <>
                {endPage < totalPages - 1 && <li className="page-item disabled"><span className="page-link">…</span></li>}
                <li className="page-item">
                  <button type="button" className="page-link" onClick={() => onPageChange(totalPages)}>{totalPages}</button>
                </li>
              </>
            )}
            <li className={`page-item ${currentPage >= totalPages ? 'disabled' : ''}`}>
              <button type="button" className="page-link" onClick={() => onPageChange(currentPage + 1)} disabled={currentPage >= totalPages}>
                Sau »
              </button>
            </li>
          </ul>
        </nav>
      )}
    </div>
  );
}
