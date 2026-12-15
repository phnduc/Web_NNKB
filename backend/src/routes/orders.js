import express from 'express';
import { db } from '../db.js';
import { requireAuth, requireRole } from '../security/auth.js';
import { logAudit } from '../security/audit.js';
import { getOrderSession } from '../realtime.js';

const ALLOWED_STATUSES = [
  'Đang xử lý',
  'Đã thanh toán',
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
    tableNumber: o.TableNumber || '',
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
    const channel = String(req.query.channel || '').trim(); // '' | 'table' | 'delivery'
    const tableFilter = String(req.query.table || '').trim().toUpperCase();
    const requestedPage = Number(req.query.page || 1);

    const rawAll = db
      .prepare('SELECT * FROM Orders ORDER BY CreatedAt DESC, OrderId DESC')
      .all();

    const filtered = rawAll.filter((o) => {
      if (status && !o.Status.toLowerCase().includes(status.toLowerCase())) return false;
      if (channel === 'table' && !o.TableNumber) return false;
      if (channel === 'delivery' && o.TableNumber) return false;
      if (tableFilter && String(o.TableNumber || '').toUpperCase() !== tableFilter) return false;
      return true;
    });

    const totalCount = filtered.length;
    const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));
    const currentPage = Math.max(1, Math.min(totalPages, requestedPage || 1));
    const paged = filtered.slice((currentPage - 1) * pageSize, currentPage * pageSize).map(hydrateOrder);

    // Gom đơn theo từng bàn phục vụ chế độ "Lên đơn theo bàn"
    const tables = db.prepare('SELECT * FROM CafeTables ORDER BY TableNumber').all();
    const tableOrdersMap = new Map();
    for (const o of rawAll) {
      if (!o.TableNumber) continue;
      const key = String(o.TableNumber).toUpperCase();
      if (!tableOrdersMap.has(key)) tableOrdersMap.set(key, []);
      tableOrdersMap.get(key).push(hydrateOrder(o));
    }

    const tableBoard = tables.map((t) => {
      const code = String(t.TableNumber).toUpperCase();
      const allForTable = tableOrdersMap.get(code) || [];
      const isPaidOrDone = (o) =>
        Boolean(o.paidAt) ||
        o.status.includes('Đã thanh toán') ||
        o.status.includes('Hoàn thành');
      const activeOrders = allForTable.filter(
        (o) => !isPaidOrDone(o) && !o.status.toLowerCase().includes('hủy')
      );
      const recentPaidOrders = allForTable
        .filter((o) => isPaidOrDone(o))
        .slice(0, 5);
      return {
        id: t.Id,
        tableNumber: t.TableNumber,
        name: t.Name,
        area: t.Area,
        capacity: t.Capacity,
        isActive: t.IsActive === 1,
        activeCount: activeOrders.length,
        activeTotal: activeOrders.reduce((s, o) => s + o.total, 0),
        activeOrders,
        recentPaidOrders
      };
    });

    const totalActiveTableOrders = tableBoard.reduce((s, t) => s + t.activeCount, 0);

    return res.json({
      orders: paged,
      tableBoard,
      totalActiveTableOrders,
      selectedStatus: status,
      selectedChannel: channel,
      selectedTable: tableFilter,
      currentPage,
      totalPages,
      totalCount,
      pageSize
    });
  });

  router.get('/:id', (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) return res.status(400).json({ success: false, message: 'Mã đơn không hợp lệ.' });

    const orderRow = db.prepare('SELECT * FROM Orders WHERE OrderId = ?').get(id);
    const isGuestSessionOwner = Array.isArray(req.sessionStore?.guestOrderIds) && req.sessionStore.guestOrderIds.includes(id);

    if (!req.user) {
      if (orderRow && !orderRow.UserEmail && isGuestSessionOwner) {
        return res.json({ order: hydrateOrder(orderRow) });
      }
      return res.status(401).json({ success: false, message: 'Vui lòng đăng nhập để xem chi tiết đơn hàng.' });
    }

    const isPriv = ['Admin', 'Staff'].includes(req.user.role);
    const isOwner = orderRow && String(orderRow.UserEmail || '').toLowerCase() === req.user.email.toLowerCase();
    if (!orderRow || (!isPriv && !isOwner && !isGuestSessionOwner)) {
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
      tableNumber: row.TableNumber || '',
      userEmail: row.UserEmail || '',
      status,
      transactionNo: row.VnPayTransactionNo || null,
      paidAt: isNowPaid ? (row.PaidAt || new Date().toISOString()) : (row.PaidAt || null),
      isPaid: Boolean(row.PaidAt) || isNowPaid,
      updatedAt: new Date().toTimeString().slice(0, 8)
    };
    if (io) {
      let target = io.to('admins').to(`order:${id}`);
      if (row.TableNumber) {
        target = target.to(`table:${String(row.TableNumber).toUpperCase()}`);
      }
      if (row.UserEmail) {
        target = target.to(`user:${row.UserEmail.toLowerCase()}`);
      } else {
        const guestSid = getOrderSession(id);
        if (guestSid) target = target.to(`session:${guestSid}`);
      }
      target.emit('OrderStatusUpdated', payload);

      if (row.TableNumber) {
        io.emit('TableAvailabilityChanged', {
          tableNumber: row.TableNumber,
          orderId: id,
          status,
          reason: 'table_order_status_updated'
        });
      }
    }

    return res.json({ success: true, order: payload });
  });

  return router;
}
