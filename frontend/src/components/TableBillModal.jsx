import { formatDateTimeVi, formatMoney } from '../api';

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function summarizeOrders(orders = []) {
  const itemMap = new Map();
  let subtotal = 0;
  let discountAmount = 0;
  let total = 0;
  const voucherCodes = [];
  const paymentMethods = [];
  const txNos = [];
  const notes = [];

  for (const o of orders) {
    subtotal += Number(o.subtotal || 0);
    discountAmount += Number(o.discountAmount || 0);
    total += Number(o.total || 0);
    if (o.voucherCode && !voucherCodes.includes(o.voucherCode)) voucherCodes.push(o.voucherCode);
    if (o.paymentMethod && !paymentMethods.includes(o.paymentMethod)) paymentMethods.push(o.paymentMethod);
    if (o.vnpayTransactionNo && !txNos.includes(o.vnpayTransactionNo)) txNos.push(o.vnpayTransactionNo);
    if (o.address?.includes('Ghi chú:')) {
      const noteText = o.address.split('Ghi chú:')[1]?.trim();
      if (noteText && !notes.includes(noteText)) notes.push(noteText);
    }
    for (const it of o.items || []) {
      const key = `${it.productId || it.name}::${it.price}`;
      if (itemMap.has(key)) {
        const cur = itemMap.get(key);
        cur.quantity += Number(it.quantity || 0);
        cur.total += Number(it.price || 0) * Number(it.quantity || 0);
      } else {
        itemMap.set(key, {
          name: it.name,
          price: Number(it.price || 0),
          quantity: Number(it.quantity || 0),
          total: Number(it.price || 0) * Number(it.quantity || 0)
        });
      }
    }
  }

  const allPaid = orders.length > 0 && orders.every((o) => Boolean(o.paidAt) || String(o.status || '').includes('Đã thanh toán') || String(o.status || '').includes('Hoàn thành'));
  const paidOrder = orders.find((o) => o.paidAt);

  return {
    items: [...itemMap.values()],
    subtotal: subtotal || [...itemMap.values()].reduce((s, i) => s + i.total, 0),
    discountAmount,
    total,
    voucherCodes,
    paymentMethods,
    txNos,
    notes,
    allPaid,
    paidAt: paidOrder?.paidAt || ''
  };
}

export default function TableBillModal({ billData, cashierName = 'Thu ngân', onClose }) {
  if (!billData || !billData.orders?.length) return null;

  const { orders, tableNumber, tableName, tableArea } = billData;
  const summary = summarizeOrders(orders);
  const firstOrder = orders[0];
  const orderIdsLabel = orders.map((o) => `#${o.orderId}`).join(', ');
  const printedAt = formatDateTimeVi(new Date().toISOString());

  const handlePrint = () => {
    const rowsHtml = summary.items
      .map(
        (it) => `
          <tr>
            <td style="padding:5px 0;vertical-align:top;">${escapeHtml(it.name)}</td>
            <td style="padding:5px 4px;text-align:center;vertical-align:top;">${it.quantity}</td>
            <td style="padding:5px 4px;text-align:right;vertical-align:top;white-space:nowrap;">${escapeHtml(formatMoney(it.price))}</td>
            <td style="padding:5px 0;text-align:right;font-weight:700;vertical-align:top;white-space:nowrap;">${escapeHtml(formatMoney(it.total))}</td>
          </tr>
        `
      )
      .join('');

    const html = `<!doctype html>
<html lang="vi">
<head>
  <meta charset="utf-8" />
  <title>Hóa đơn ${escapeHtml(tableNumber ? `Bàn ${tableNumber}` : orderIdsLabel)} - Cà Phê Nắng</title>
  <style>
    @page { size: 80mm auto; margin: 4mm; }
    * { box-sizing: border-box; }
    body {
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      color: #111;
      margin: 0;
      padding: 8px;
      width: 76mm;
      max-width: 100%;
      margin-left: auto;
      margin-right: auto;
      font-size: 12px;
      line-height: 1.45;
    }
    .center { text-align: center; }
    .brand { font-size: 17px; font-weight: 800; letter-spacing: 0.5px; }
    .sub { font-size: 10.5px; color: #444; }
    .divider { border-top: 1px dashed #333; margin: 8px 0; }
    .title { font-size: 14px; font-weight: 800; margin: 4px 0 2px; text-transform: uppercase; }
    .table-tag {
      display: inline-block;
      border: 1.5px solid #111;
      border-radius: 999px;
      padding: 2px 12px;
      font-weight: 800;
      font-size: 13px;
      margin: 4px 0 6px;
    }
    .meta { width: 100%; font-size: 11px; border-collapse: collapse; }
    .meta td { padding: 2px 0; }
    .meta td:last-child { text-align: right; font-weight: 600; }
    .items { width: 100%; border-collapse: collapse; font-size: 11.5px; }
    .items th { border-bottom: 1px solid #222; padding: 4px 0; font-size: 11px; text-align: left; }
    .items th:nth-child(2) { text-align: center; }
    .items th:nth-child(3), .items th:nth-child(4) { text-align: right; }
    .totals { width: 100%; border-collapse: collapse; font-size: 12px; }
    .totals td { padding: 2.5px 0; }
    .totals td:last-child { text-align: right; }
    .grand { font-size: 15px; font-weight: 800; border-top: 1px solid #111; padding-top: 6px !important; }
    .status-box {
      margin-top: 8px;
      padding: 4px 8px;
      border: 1px solid #111;
      text-align: center;
      font-weight: 700;
      font-size: 11.5px;
    }
    .footer { margin-top: 10px; font-size: 10.5px; color: #333; text-align: center; }
  </style>
</head>
<body>
  <div class="center">
    <div class="brand">☕ CÀ PHÊ NẮNG</div>
    <div class="sub">235 Hoàng Quốc Việt, Nghĩa Đô, Hà Nội</div>
    <div class="sub">Hotline: 0909 123 456</div>
    <div class="divider"></div>
    <div class="title">HÓA ĐƠN THANH TOÁN</div>
    ${
      tableNumber
        ? `<div class="table-tag">BÀN ${escapeHtml(tableNumber)}</div>
           ${tableName ? `<div class="sub">${escapeHtml(tableName)}${tableArea ? ` · ${escapeHtml(tableArea)}` : ''}</div>` : ''}`
        : `<div class="table-tag">ĐƠN GIAO HÀNG</div>`
    }
  </div>

  <div class="divider"></div>
  <table class="meta">
    <tr><td>Mã đơn:</td><td>${escapeHtml(orderIdsLabel)}</td></tr>
    <tr><td>Khách hàng:</td><td>${escapeHtml(firstOrder.customerName || 'Khách lẻ')}</td></tr>
    <tr><td>Thời gian đặt:</td><td>${escapeHtml(formatDateTimeVi(firstOrder.createdAt))}</td></tr>
    ${summary.paidAt ? `<tr><td>Thanh toán lúc:</td><td>${escapeHtml(formatDateTimeVi(summary.paidAt))}</td></tr>` : ''}
    <tr><td>Giờ in bill:</td><td>${escapeHtml(printedAt)}</td></tr>
    <tr><td>Thu ngân:</td><td>${escapeHtml(cashierName)}</td></tr>
    <tr><td>Thanh toán:</td><td>${escapeHtml(summary.paymentMethods.join(', ') || 'Tiền mặt')}</td></tr>
    ${summary.txNos.length ? `<tr><td>Mã GD:</td><td>${escapeHtml(summary.txNos.join(', '))}</td></tr>` : ''}
  </table>

  <div class="divider"></div>
  <table class="items">
    <thead>
      <tr>
        <th>Món</th>
        <th>SL</th>
        <th>Đ.giá</th>
        <th>T.tiền</th>
      </tr>
    </thead>
    <tbody>
      ${rowsHtml}
    </tbody>
  </table>

  <div class="divider"></div>
  <table class="totals">
    <tr><td>Tạm tính</td><td>${escapeHtml(formatMoney(summary.subtotal))}</td></tr>
    ${
      summary.discountAmount > 0
        ? `<tr><td>Giảm giá (${escapeHtml(summary.voucherCodes.join(', '))})</td><td>-${escapeHtml(formatMoney(summary.discountAmount))}</td></tr>`
        : ''
    }
    <tr><td class="grand">TỔNG CỘNG</td><td class="grand">${escapeHtml(formatMoney(summary.total))}</td></tr>
  </table>

  ${summary.notes.length ? `<div class="divider"></div><div class="sub"><strong>Ghi chú:</strong> ${escapeHtml(summary.notes.join(' · '))}</div>` : ''}

  <div class="status-box">
    ${summary.allPaid ? '✓ ĐÃ THANH TOÁN ĐỦ' : '⏳ CHƯA THANH TOÁN'}
  </div>

  <div class="footer">
    <div>Cảm ơn Quý khách đã ghé thăm Cà Phê Nắng!</div>
    <div>Hẹn gặp lại Quý khách lần sau ♥</div>
  </div>
</body>
</html>`;

    const iframe = document.createElement('iframe');
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.style.border = '0';
    document.body.appendChild(iframe);

    const doc = iframe.contentWindow.document;
    doc.open();
    doc.write(html);
    doc.close();

    iframe.onload = () => {
      try {
        iframe.contentWindow.focus();
        iframe.contentWindow.print();
      } finally {
        setTimeout(() => {
          if (iframe.parentNode) iframe.parentNode.removeChild(iframe);
        }, 1200);
      }
    };
  };

  return (
    <div
      className="position-fixed top-0 start-0 w-100 h-100 d-flex align-items-center justify-content-center p-3"
      style={{ background: 'rgba(15, 23, 42, 0.55)', backdropFilter: 'blur(4px)', zIndex: 1080 }}
      onClick={onClose}
    >
      <div
        className="bg-white rounded-4 shadow-lg p-4 w-100"
        style={{ maxWidth: 440, maxHeight: '92vh', overflowY: 'auto' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="d-flex justify-content-between align-items-center mb-3">
          <h3 className="h6 fw-bold mb-0">🧾 Xem trước Hóa đơn thanh toán</h3>
          <button type="button" className="btn-close" onClick={onClose} aria-label="Đóng" />
        </div>

        {/* Khung bill mô phỏng khổ K80 */}
        <div
          className="border rounded-3 p-3 bg-light"
          style={{ fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace', fontSize: '0.84rem' }}
        >
          <div className="text-center">
            <div className="fw-bold fs-5">☕ CÀ PHÊ NẮNG</div>
            <div className="small text-muted">235 Hoàng Quốc Việt, Nghĩa Đô, Hà Nội</div>
            <div className="small text-muted">Hotline: 0909 123 456</div>
            <hr className="my-2 border-dark" style={{ borderStyle: 'dashed' }} />
            <div className="fw-bold text-uppercase">HÓA ĐƠN THANH TOÁN</div>
            <div className="my-1">
              <span className="badge bg-dark text-warning rounded-pill px-3 py-1 fs-6">
                {tableNumber ? `🪑 BÀN ${tableNumber}` : '🛵 ĐƠN GIAO HÀNG'}
              </span>
            </div>
            {tableName && (
              <div className="small text-muted">
                {tableName}{tableArea ? ` · ${tableArea}` : ''}
              </div>
            )}
          </div>

          <hr className="my-2 border-dark" style={{ borderStyle: 'dashed' }} />
          <div className="d-flex justify-content-between small">
            <span className="text-muted">Mã đơn:</span>
            <strong>{orderIdsLabel}</strong>
          </div>
          <div className="d-flex justify-content-between small">
            <span className="text-muted">Khách hàng:</span>
            <strong>{firstOrder.customerName}</strong>
          </div>
          <div className="d-flex justify-content-between small">
            <span className="text-muted">Thời gian đặt:</span>
            <span>{formatDateTimeVi(firstOrder.createdAt)}</span>
          </div>
          {summary.paidAt && (
            <div className="d-flex justify-content-between small">
              <span className="text-muted">Thanh toán lúc:</span>
              <span className="text-success fw-semibold">{formatDateTimeVi(summary.paidAt)}</span>
            </div>
          )}
          <div className="d-flex justify-content-between small">
            <span className="text-muted">Thu ngân:</span>
            <span>{cashierName}</span>
          </div>
          <div className="d-flex justify-content-between small">
            <span className="text-muted">Phương thức:</span>
            <span>{summary.paymentMethods.join(', ') || 'Tiền mặt'}</span>
          </div>
          {summary.txNos.length > 0 && (
            <div className="d-flex justify-content-between small">
              <span className="text-muted">Mã giao dịch:</span>
              <span>{summary.txNos.join(', ')}</span>
            </div>
          )}

          <hr className="my-2 border-dark" style={{ borderStyle: 'dashed' }} />
          <table className="table table-sm table-borderless mb-1 small">
            <thead>
              <tr className="border-bottom border-dark">
                <th>Món</th>
                <th className="text-center">SL</th>
                <th className="text-end">Đ.giá</th>
                <th className="text-end">T.tiền</th>
              </tr>
            </thead>
            <tbody>
              {summary.items.map((it, idx) => (
                <tr key={idx}>
                  <td>{it.name}</td>
                  <td className="text-center">{it.quantity}</td>
                  <td className="text-end text-nowrap">{formatMoney(it.price)}</td>
                  <td className="text-end fw-bold text-nowrap">{formatMoney(it.total)}</td>
                </tr>
              ))}
            </tbody>
          </table>

          <hr className="my-2 border-dark" style={{ borderStyle: 'dashed' }} />
          <div className="d-flex justify-content-between small">
            <span>Tạm tính</span>
            <span>{formatMoney(summary.subtotal)}</span>
          </div>
          {summary.discountAmount > 0 && (
            <div className="d-flex justify-content-between small text-success">
              <span>Giảm giá ({summary.voucherCodes.join(', ')})</span>
              <span>-{formatMoney(summary.discountAmount)}</span>
            </div>
          )}
          <div className="d-flex justify-content-between fw-bold fs-6 pt-2 mt-1 border-top border-dark">
            <span>TỔNG CỘNG</span>
            <span>{formatMoney(summary.total)}</span>
          </div>

          {summary.notes.length > 0 && (
            <div className="small text-primary mt-2 pt-2 border-top">
              <strong>Ghi chú:</strong> {summary.notes.join(' · ')}
            </div>
          )}

          <div className={`text-center fw-bold small py-1 px-2 mt-2 rounded border ${summary.allPaid ? 'bg-success-subtle text-success border-success' : 'bg-warning-subtle text-dark border-warning'}`}>
            {summary.allPaid ? '✓ ĐÃ THANH TOÁN ĐỦ' : '⏳ CHƯA THANH TOÁN'}
          </div>
          <div className="text-center small text-muted mt-2">
            Cảm ơn Quý khách · Hẹn gặp lại! ♥
          </div>
        </div>

        <div className="d-flex justify-content-end gap-2 mt-3">
          <button type="button" className="btn btn-outline-secondary rounded-pill px-3" onClick={onClose}>
            Đóng
          </button>
          <button type="button" className="btn btn-dark rounded-pill px-4 fw-semibold" onClick={handlePrint}>
            🖨️ In hóa đơn
          </button>
        </div>
      </div>
    </div>
  );
}
