import express from 'express';
import { db } from '../db.js';
import { requireAuth, requireRole } from '../security/auth.js';
import { logAudit } from '../security/audit.js';

const ALLOWED_STATUSES = [
  'Đang xử lý',
  'Đã thanh toán (Chuyển khoản MBBank)',
  'Đang pha chế',
  'Đang giao',
  'Hoàn thành',
  'Đã hủy'
];

function hydrateOrder(o) {
  const items = db.prepare('SELECT * FROM OrderItems WHERE OrderId = ?').all(o.OrderId);
  const subtotal = items.reduce((s, i) => s + i.Price * i.Quantity, 0);
  const discountAmount = Number(o.DiscountAmount || 0);
  const total = Math.max(0, subtotal - discountAmount);
  return {
    orderId: o.OrderId,
    userEmail: o.UserEmail || '',
    customerName: o.CustomerName,
    phone: o.Phone,
    address: o.Address,
    paymentMethod: o.PaymentMethod,
    isVnPay: o.PaymentMethod === 'VNPay',
    status: o.Status,
    voucherCode: o.VoucherCode || '',
    discountAmount,
    subtotal,
    vnpayTransactionNo: o.VnPayTransactionNo || '',
    vnpayResponseCode: o.VnPayResponseCode || '',
    paidAt: o.PaidAt || '',
    createdAt: o.CreatedAt,
    total,
    items: items.map((i) => ({
      productId: i.ProductId,
      name: i.Name,
      price: i.Price,
      quantity: i.Quantity,
      total: i.Price * i.Quantity
    }))
  };
}

export default function createOrdersRouter(io) {
  const router = express.Router();

  router.get('/mine', (req, res) => {
    if (!req.user) {
      return res.json({ isLoggedIn: false, orders: [] });
    }
    const rows = db
      .prepare('SELECT * FROM Orders WHERE lower(UserEmail) = lower(?) ORDER BY CreatedAt DESC, OrderId DESC')
      .all(req.user.email);
    return res.json({ isLoggedIn: true, orders: rows.map(hydrateOrder) });
  });

  router.get('/manage', requireRole('Admin', 'Staff'), (req, res) => {
    const pageSize = 10;
    const status = String(req.query.status || '').trim();
    const requestedPage = Number(req.query.page || 1);

    const all = db
      .prepare('SELECT * FROM Orders ORDER BY CreatedAt DESC, OrderId DESC')
      .all()
      .filter((o) => !status || o.Status.toLowerCase().includes(status.toLowerCase()));

    const totalCount = all.length;
    const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));
    const currentPage = Math.max(1, Math.min(totalPages, requestedPage || 1));
    const paged = all.slice((currentPage - 1) * pageSize, currentPage * pageSize).map(hydrateOrder);

    return res.json({
      orders: paged,
      selectedStatus: status,
      currentPage,
      totalPages,
      totalCount,
      pageSize
    });
  });

  router.get('/:id', requireAuth, (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) return res.status(400).json({ success: false, message: 'Mã đơn không hợp lệ.' });

    const orderRow = db.prepare('SELECT * FROM Orders WHERE OrderId = ?').get(id);
    const isPriv = ['Admin', 'Staff'].includes(req.user.role);
    if (!orderRow || (!isPriv && String(orderRow.UserEmail || '').toLowerCase() !== req.user.email.toLowerCase())) {
      logAudit(req, 'ORDER_ACCESS_DENIED', 'Warning', `Người dùng ${req.user.email} cố truy cập đơn hàng #${id} không thuộc sở hữu (chống IDOR).`);
      return res.status(404).json({ success: false, message: 'Không tìm thấy đơn hàng.' });
    }

    return res.json({ order: hydrateOrder(orderRow) });
  });

  router.post('/:id/status', requireRole('Admin', 'Staff'), (req, res) => {
    const id = Number(req.params.id);
    const status = String(req.body?.status || '').trim();
    if (!ALLOWED_STATUSES.includes(status)) {
      return res.status(400).json({ success: false, message: 'Trạng thái không hợp lệ.' });
    }

    const row = db.prepare('SELECT * FROM Orders WHERE OrderId = ?').get(id);
    if (!row) return res.status(404).json({ success: false, message: `Không tìm thấy đơn hàng #${id}.` });

    const isNowPaid = status.includes('Đã thanh toán');
    if (isNowPaid && !row.PaidAt) {
      const pad = (n) => String(n).padStart(2, '0');
      const now = new Date();
      const paidAt = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}T${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}`;
      db.prepare('UPDATE Orders SET Status = ?, PaidAt = ? WHERE OrderId = ?').run(status, paidAt, id);
    } else {
      db.prepare('UPDATE Orders SET Status = ? WHERE OrderId = ?').run(status, id);
    }
    logAudit(req, 'ORDER_STATUS_UPDATED', 'Info', `Cập nhật đơn hàng #${id} sang trạng thái "${status}".`);

    const payload = {
      orderId: id,
      status,
      transactionNo: row.VnPayTransactionNo || null,
      paidAt: row.PaidAt || null,
      isPaid: Boolean(row.PaidAt) || status.includes('Đã thanh toán'),
      updatedAt: new Date().toTimeString().slice(0, 8)
    };
    if (io) {
      io.to(`order:${id}`).emit('OrderStatusUpdated', payload);
      io.to('admins').emit('OrderStatusUpdated', payload);
      if (row.UserEmail) {
        io.to(`user:${row.UserEmail.toLowerCase()}`).emit('OrderStatusUpdated', payload);
      }
    }

    return res.json({ success: true, order: payload });
  });

  return router;
}
