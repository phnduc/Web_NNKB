import express from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import net from 'node:net';
import QRCode from 'qrcode';
import { BACKEND_ROOT } from '../config.js';
import { db, formatLocalDateTime } from '../db.js';
import { requireRole } from '../security/auth.js';
import { logAudit, getPagedAuditLogs, getClientIp } from '../security/audit.js';
import { blockIpRecord, unblockIpRecord } from '../security/waf.js';
import { listBackups, createBackup, resolveBackupPath } from '../services/backup.js';
import { CATEGORY_ORDER, computeMembershipProfile } from '../seedData.js';
import { getUserSpendStats } from '../services/voucher.js';
import { getOnlineStats, getReservationSession } from '../realtime.js';

const ALLOWED_RES_STATUSES = ['Đã xác nhận', 'Đã nhận bàn', 'Hoàn thành', 'Đã hủy'];
const ALLOWED_ROLES = ['Customer', 'Staff', 'Admin'];

function isSafeImageUrl(url) {
  const s = String(url || '').trim();
  return s.startsWith('https://') || s.startsWith('/');
}

function detectImageExtension(buf) {
  if (!buf || buf.length < 12) return null;
  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpg';
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return 'png';
  // GIF: 47 49 46 38
  if (buf[0] === 0x47 && buf[1] === 0x49 && buf[2] === 0x46 && buf[3] === 0x38) return 'gif';
  // WebP: RIFF....WEBP
  if (
    buf[0] === 0x52 && buf[1] === 0x49 && buf[2] === 0x46 && buf[3] === 0x46 &&
    buf[8] === 0x57 && buf[9] === 0x45 && buf[10] === 0x42 && buf[11] === 0x50
  ) {
    return 'webp';
  }
  return null;
}

export default function createAdminRouter(io) {
  const router = express.Router();
  router.use(requireRole('Admin'));

  // 1. Dashboard (phân trang sự kiện bảo mật 15 dòng/trang)
  router.get('/dashboard', (req, res) => {
    const since24h = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
    const orders = db.prepare('SELECT OrderId, Status, DiscountAmount FROM Orders').all();
    const orderItems = db.prepare('SELECT OrderId, Price, Quantity FROM OrderItems').all();
    const orderTotals = new Map();
    for (const it of orderItems) {
      orderTotals.set(it.OrderId, (orderTotals.get(it.OrderId) || 0) + it.Price * it.Quantity);
    }
    const totalRevenue = orders
      .filter((o) => !String(o.Status || '').toLowerCase().includes('hủy'))
      .reduce((s, o) => s + Math.max(0, (orderTotals.get(o.OrderId) || 0) - Number(o.DiscountAmount || 0)), 0);

    const totalUsers = db.prepare('SELECT COUNT(*) AS c FROM Users').get().c;
    const totalProducts = db.prepare('SELECT COUNT(*) AS c FROM Products').get().c;
    const totalTables = db.prepare('SELECT COUNT(*) AS c FROM CafeTables WHERE IsActive = 1').get().c;
    const activeReservations = db.prepare("SELECT COUNT(*) AS c FROM TableReservations WHERE Status NOT IN ('Đã hủy', 'Hoàn thành')").get().c;
    const failedLogins24h = db
      .prepare("SELECT COUNT(*) AS c FROM SecurityAuditLogs WHERE TimestampUtc >= ? AND EventType IN ('LOGIN_FAILED','LOGIN_2FA_FAILED','LOGIN_LOCKED_OUT')")
      .get(since24h).c;
    const wafBlocks24h = db
      .prepare("SELECT COUNT(*) AS c FROM SecurityAuditLogs WHERE TimestampUtc >= ? AND EventType LIKE 'WAF_%'")
      .get(since24h).c;

    const nowIso = new Date().toISOString();
    const activeBlockedIps = db
      .prepare('SELECT COUNT(*) AS c FROM BlockedIps WHERE IsPermanent = 1 OR (ExpiresAtUtc IS NOT NULL AND ExpiresAtUtc > ?)')
      .get(nowIso).c;

    const pagedLogs = getPagedAuditLogs({ page: Number(req.query.page || 1), pageSize: 15 });

    return res.json({
      stats: {
        totalUsers,
        totalProducts,
        totalOrders: orders.length,
        totalRevenue,
        totalTables,
        activeReservations,
        failedLogins24h,
        wafBlocks24h,
        activeBlockedIps,
        backupCount: listBackups().length,
        online: getOnlineStats()
      },
      auditLogs: pagedLogs
    });
  });

  // 1B. Thống kê Doanh thu & Lãi/Lỗ (Ngày / Tháng / Năm — cập nhật realtime)
  router.get('/revenue', (req, res) => {
    const period = ['day', 'month', 'year'].includes(String(req.query.period)) ? String(req.query.period) : 'month';
    const now = new Date();
    const pad2 = (n) => String(n).padStart(2, '0');
    const todayStr = `${now.getFullYear()}-${pad2(now.getMonth() + 1)}-${pad2(now.getDate())}`;
    const thisMonthStr = todayStr.slice(0, 7);
    const thisYearStr = String(now.getFullYear());

    const selectedDate = /^\d{4}-\d{2}-\d{2}$/.test(String(req.query.date || '')) ? String(req.query.date) : todayStr;
    const selectedMonth = /^\d{4}-\d{2}$/.test(String(req.query.month || '')) ? String(req.query.month) : thisMonthStr;
    const selectedYear = /^\d{4}$/.test(String(req.query.year || '')) ? String(req.query.year) : thisYearStr;
    const cogsRate = Math.max(0, Math.min(90, Number(req.query.cogsRate ?? 35)));

    const allOrders = db.prepare('SELECT * FROM Orders').all();
    const allItems = db.prepare('SELECT * FROM OrderItems').all();
    const allExpenses = db.prepare('SELECT * FROM OperatingExpenses ORDER BY ExpenseDate DESC, Id DESC').all();

    const itemsByOrder = new Map();
    for (const it of allItems) {
      if (!itemsByOrder.has(it.OrderId)) itemsByOrder.set(it.OrderId, []);
      itemsByOrder.get(it.OrderId).push(it);
    }

    const enrichedOrders = allOrders.map((o) => {
      const items = itemsByOrder.get(o.OrderId) || [];
      const gross = items.reduce((s, i) => s + i.Price * i.Quantity, 0);
      const discount = Number(o.DiscountAmount || 0);
      const net = Math.max(0, gross - discount);
      const stLower = String(o.Status || '').toLowerCase();
      const isCancelled = stLower.includes('hủy') || stLower.includes('thất bại');
      const dateStr = String(o.CreatedAt || '').slice(0, 10);
      return { ...o, items, gross, discount, net, isCancelled, dateStr };
    });

    function summarize(matchOrderFn, matchExpenseFn) {
      const matchedOrders = enrichedOrders.filter(matchOrderFn);
      const validOrders = matchedOrders.filter((o) => !o.isCancelled);
      const cancelledOrders = matchedOrders.filter((o) => o.isCancelled);
      const matchedExpenses = allExpenses.filter(matchExpenseFn);

      const grossSales = validOrders.reduce((s, o) => s + o.gross, 0);
      const totalDiscount = validOrders.reduce((s, o) => s + o.discount, 0);
      const netRevenue = validOrders.reduce((s, o) => s + o.net, 0);
      const cashRevenue = validOrders.filter((o) => o.PaymentMethod !== 'VNPay').reduce((s, o) => s + o.net, 0);
      const vnpayRevenue = validOrders.filter((o) => o.PaymentMethod === 'VNPay').reduce((s, o) => s + o.net, 0);
      const cogsAmount = Math.round((netRevenue * cogsRate) / 100);
      const operatingExpenses = matchedExpenses.reduce((s, e) => s + Number(e.Amount || 0), 0);
      const totalCost = cogsAmount + operatingExpenses;
      const netProfit = netRevenue - totalCost;
      const profitMargin = netRevenue > 0 ? Number(((netProfit / netRevenue) * 100).toFixed(1)) : 0;

      return {
        orderCount: validOrders.length,
        cancelledCount: cancelledOrders.length,
        grossSales,
        totalDiscount,
        netRevenue,
        cashRevenue,
        vnpayRevenue,
        cogsRate,
        cogsAmount,
        operatingExpenses,
        totalCost,
        netProfit,
        profitMargin,
        expenses: matchedExpenses,
        validOrders
      };
    }

    const todaySummary = summarize((o) => o.dateStr === todayStr, (e) => e.ExpenseDate === todayStr);
    const monthSummary = summarize((o) => o.dateStr.startsWith(thisMonthStr), (e) => e.ExpenseDate.startsWith(thisMonthStr));
    const yearSummary = summarize((o) => o.dateStr.startsWith(thisYearStr), (e) => e.ExpenseDate.startsWith(thisYearStr));

    let activeSummary;
    let series = [];
    let periodLabel = '';

    if (period === 'day') {
      periodLabel = `Ngày ${selectedDate.split('-').reverse().join('/')}`;
      activeSummary = summarize((o) => o.dateStr === selectedDate, (e) => e.ExpenseDate === selectedDate);
      const endDate = new Date(`${selectedDate}T00:00:00`);
      for (let i = 6; i >= 0; i--) {
        const d = new Date(endDate.getTime() - i * 86400000);
        const key = `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
        const s = summarize((o) => o.dateStr === key, (e) => e.ExpenseDate === key);
        series.push({
          key,
          label: `${pad2(d.getDate())}/${pad2(d.getMonth() + 1)}`,
          netRevenue: s.netRevenue,
          totalCost: s.totalCost,
          netProfit: s.netProfit,
          orderCount: s.orderCount
        });
      }
    } else if (period === 'year') {
      periodLabel = `Năm ${selectedYear}`;
      activeSummary = summarize((o) => o.dateStr.startsWith(selectedYear), (e) => e.ExpenseDate.startsWith(selectedYear));
      for (let m = 1; m <= 12; m++) {
        const key = `${selectedYear}-${pad2(m)}`;
        const s = summarize((o) => o.dateStr.startsWith(key), (e) => e.ExpenseDate.startsWith(key));
        series.push({
          key,
          label: `T${m}`,
          netRevenue: s.netRevenue,
          totalCost: s.totalCost,
          netProfit: s.netProfit,
          orderCount: s.orderCount
        });
      }
    } else {
      const [yStr, mStr] = selectedMonth.split('-');
      periodLabel = `Tháng ${mStr}/${yStr}`;
      activeSummary = summarize((o) => o.dateStr.startsWith(selectedMonth), (e) => e.ExpenseDate.startsWith(selectedMonth));
      const daysInMonth = new Date(Number(yStr), Number(mStr), 0).getDate();
      for (let d = 1; d <= daysInMonth; d++) {
        const key = `${selectedMonth}-${pad2(d)}`;
        const s = summarize((o) => o.dateStr === key, (e) => e.ExpenseDate === key);
        if (s.netRevenue > 0 || s.totalCost > 0 || d === 1 || d === daysInMonth || d % 5 === 0) {
          series.push({
            key,
            label: `${pad2(d)}/${mStr}`,
            netRevenue: s.netRevenue,
            totalCost: s.totalCost,
            netProfit: s.netProfit,
            orderCount: s.orderCount
          });
        }
      }
    }

    // Top 5 món bán chạy trong kỳ đang chọn
    const productStats = new Map();
    for (const o of activeSummary.validOrders) {
      for (const it of o.items) {
        const prev = productStats.get(it.Name) || { name: it.Name, quantity: 0, revenue: 0 };
        prev.quantity += it.Quantity;
        prev.revenue += it.Price * it.Quantity;
        productStats.set(it.Name, prev);
      }
    }
    const topProducts = [...productStats.values()]
      .sort((a, b) => b.revenue - a.revenue || b.quantity - a.quantity)
      .slice(0, 6);

    const { validOrders: _omit, ...cleanActive } = activeSummary;
    return res.json({
      period,
      periodLabel,
      selectedDate,
      selectedMonth,
      selectedYear,
      cogsRate,
      quick: {
        today: { label: `Hôm nay (${todayStr.split('-').reverse().join('/')})`, netRevenue: todaySummary.netRevenue, netProfit: todaySummary.netProfit, orderCount: todaySummary.orderCount },
        month: { label: `Tháng ${thisMonthStr.split('-').reverse().join('/')}`, netRevenue: monthSummary.netRevenue, netProfit: monthSummary.netProfit, orderCount: monthSummary.orderCount },
        year: { label: `Năm ${thisYearStr}`, netRevenue: yearSummary.netRevenue, netProfit: yearSummary.netProfit, orderCount: yearSummary.orderCount }
      },
      summary: cleanActive,
      series,
      topProducts
    });
  });

  router.post('/expenses', (req, res) => {
    const title = String(req.body?.title || '').trim();
    const category = String(req.body?.category || 'Nguyên liệu').trim();
    const amount = Number(req.body?.amount);
    const now = new Date();
    const pad2 = (n) => String(n).padStart(2, '0');
    const todayStr = `${now.getFullYear()}-${pad2(now.getMonth() + 1)}-${pad2(now.getDate())}`;
    const expenseDate = /^\d{4}-\d{2}-\d{2}$/.test(String(req.body?.expenseDate || '')) ? String(req.body.expenseDate) : todayStr;
    const note = String(req.body?.note || '').trim().slice(0, 200);

    if (title.length < 2 || !Number.isFinite(amount) || amount <= 0) {
      return res.status(400).json({ success: false, message: 'Vui lòng nhập tên khoản chi và số tiền lớn hơn 0.' });
    }

    const info = db
      .prepare('INSERT INTO OperatingExpenses (Title, Category, Amount, ExpenseDate, Note, CreatedAt) VALUES (?, ?, ?, ?, ?, ?)')
      .run(title.slice(0, 120), category.slice(0, 60), amount, expenseDate, note, formatLocalDateTime(now));

    logAudit(req, 'EXPENSE_CREATED', 'Info', `Admin ghi nhận chi phí "${title}" (${amount.toLocaleString('vi-VN')} ₫ · ${expenseDate}).`);
    if (io) io.to('admins').emit('RevenueUpdated', { reason: 'expense_created', id: Number(info.lastInsertRowid) });
    return res.status(201).json({ success: true, id: Number(info.lastInsertRowid), message: `Đã thêm chi phí "${title}" (${amount.toLocaleString('vi-VN')} ₫).` });
  });

  router.delete('/expenses/:id', (req, res) => {
    const id = Number(req.params.id);
    const existing = db.prepare('SELECT * FROM OperatingExpenses WHERE Id = ?').get(id);
    if (!existing) return res.status(404).json({ success: false, message: 'Không tìm thấy khoản chi phí.' });
    db.prepare('DELETE FROM OperatingExpenses WHERE Id = ?').run(id);
    logAudit(req, 'EXPENSE_DELETED', 'Warning', `Admin xóa khoản chi phí #${id}: "${existing.Title}".`);
    if (io) io.to('admins').emit('RevenueUpdated', { reason: 'expense_deleted', id });
    return res.json({ success: true, message: `Đã xóa chi phí "${existing.Title}".` });
  });

  // 2. Quản lý Bàn & Lịch đặt bàn (10 đơn/trang, mới nhất ở trên)
  router.get('/reservations', (req, res) => {
    const pageSize = 10;
    const status = String(req.query.status || '').trim();
    const requestedPage = Number(req.query.page || 1);

    const where = status ? 'WHERE Status = ?' : '';
    const params = status ? [status] : [];
    const totalCount = db.prepare(`SELECT COUNT(*) AS c FROM TableReservations ${where}`).get(...params).c;
    const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));
    const currentPage = Math.max(1, Math.min(totalPages, requestedPage || 1));
    const offset = (currentPage - 1) * pageSize;

    const reservations = db
      .prepare(`SELECT * FROM TableReservations ${where} ORDER BY CreatedAt DESC, Id DESC LIMIT ? OFFSET ?`)
      .all(...params, pageSize, offset);
    const tables = db.prepare('SELECT * FROM CafeTables ORDER BY TableNumber').all();

    return res.json({
      reservations,
      tables,
      selectedStatus: status,
      currentPage,
      totalPages,
      totalCount,
      pageSize
    });
  });

  router.get('/tables/qr-codes', async (req, res) => {
    const rawBase = String(req.query.baseUrl || '').trim().replace(/\/+$/, '');
    const proto = req.headers['x-forwarded-proto'] || req.protocol || 'http';
    const host = req.get('host');
    const inferredBase = host ? `${proto}://${host}` : 'http://localhost:5126';
    const baseUrl = /^https?:\/\/[^\s]+$/i.test(rawBase) ? rawBase : inferredBase;

    const tables = db.prepare('SELECT * FROM CafeTables ORDER BY TableNumber').all();
    const items = await Promise.all(
      tables.map(async (t) => {
        const orderUrl = `${baseUrl}/order/table/${encodeURIComponent(t.TableNumber)}`;
        const qrDataUri = await QRCode.toDataURL(orderUrl, {
          width: 300,
          margin: 2,
          color: { dark: '#1c1917', light: '#ffffff' }
        });
        return {
          id: t.Id,
          tableNumber: t.TableNumber,
          name: t.Name,
          capacity: t.Capacity,
          area: t.Area,
          isActive: t.IsActive === 1,
          orderUrl,
          qrDataUri
        };
      })
    );

    return res.json({ success: true, baseUrl, tables: items });
  });

  router.post('/tables', (req, res) => {
    const code = String(req.body?.tableNumber || '').trim().toUpperCase();
    const name = String(req.body?.name || '').trim();
    const area = String(req.body?.area || '').trim();
    const capacity = Math.max(1, Math.min(20, Number(req.body?.capacity) || 4));
    if (!code || !name || !area) return res.status(400).json({ success: false, message: 'Vui lòng nhập đầy đủ mã bàn, tên bàn và khu vực.' });
    const dup = db.prepare('SELECT Id FROM CafeTables WHERE upper(TableNumber) = ?').get(code);
    if (dup) return res.status(409).json({ success: false, message: `Mã bàn ${code} đã tồn tại.` });

    const info = db.prepare('INSERT INTO CafeTables (TableNumber, Name, Capacity, Area, IsActive) VALUES (?, ?, ?, ?, 1)').run(code, name, capacity, area);
    logAudit(req, 'TABLE_CREATED', 'Info', `Admin thêm bàn mới ${code} (${name}, ${capacity} người, ${area}).`);
    if (io) io.emit('TableAvailabilityChanged', { tableId: Number(info.lastInsertRowid), tableNumber: code, reason: 'table_created' });
    return res.status(201).json({ success: true, message: `Đã thêm bàn ${code} (${capacity} người).` });
  });

  router.post('/tables/:id/toggle', (req, res) => {
    const id = Number(req.params.id);
    const t = db.prepare('SELECT * FROM CafeTables WHERE Id = ?').get(id);
    if (!t) return res.status(404).json({ success: false, message: 'Không tìm thấy bàn.' });
    const nextActive = t.IsActive === 1 ? 0 : 1;
    db.prepare('UPDATE CafeTables SET IsActive = ? WHERE Id = ?').run(nextActive, id);
    logAudit(req, 'TABLE_STATUS_CHANGED', 'Info', `Admin ${nextActive ? 'mở phục vụ' : 'tạm đóng'} bàn ${t.TableNumber}.`);
    if (io) io.emit('TableAvailabilityChanged', { tableId: id, tableNumber: t.TableNumber, reason: nextActive ? 'table_enabled' : 'table_disabled' });
    return res.json({ success: true, isActive: nextActive === 1, message: `Đã ${nextActive ? 'mở phục vụ' : 'tạm đóng'} bàn ${t.TableNumber}.` });
  });

  router.post('/reservations/:id/status', (req, res) => {
    const id = Number(req.params.id);
    const status = String(req.body?.status || '').trim();
    if (!ALLOWED_RES_STATUSES.includes(status)) {
      return res.status(400).json({ success: false, message: 'Trạng thái đặt bàn không hợp lệ.' });
    }
    const existing = db.prepare('SELECT * FROM TableReservations WHERE Id = ?').get(id);
    if (!existing) return res.status(404).json({ success: false, message: `Không tìm thấy lịch đặt bàn #${id}.` });

    db.prepare('UPDATE TableReservations SET Status = ? WHERE Id = ?').run(status, id);
    logAudit(req, 'RESERVATION_STATUS_UPDATED', 'Info', `Admin cập nhật đặt bàn #${id} (${existing.TableNumber}) → "${status}".`);

    const dt = new Date(existing.ReservationTime);
    const pad2 = (n) => String(n).padStart(2, '0');
    const payload = {
      id,
      tableNumber: existing.TableNumber,
      tableName: existing.TableName,
      userEmail: existing.UserEmail || '',
      status,
      guestCount: existing.GuestCount,
      reservationTimeDisplay: `${pad2(dt.getHours())}:${pad2(dt.getMinutes())} · ${pad2(dt.getDate())}/${pad2(dt.getMonth() + 1)}/${dt.getFullYear()}`,
      updatedBy: 'Quản trị viên',
      updatedAt: new Date().toTimeString().slice(0, 8)
    };
    if (io) {
      let target = io.to('admins');
      if (existing.UserEmail) {
        target = target.to(`user:${existing.UserEmail.toLowerCase()}`);
      } else {
        const guestSid = getReservationSession(id);
        if (guestSid) target = target.to(`session:${guestSid}`);
      }
      target.emit('ReservationStatusUpdated', payload);
      io.emit('TableAvailabilityChanged', {
        tableId: existing.CafeTableId,
        tableNumber: existing.TableNumber,
        reason: status === 'Đã hủy' ? 'cancelled' : 'updated'
      });
    }
    return res.json({ success: true, reservation: payload });
  });

  // 3. Quản lý Sản phẩm
  router.get('/products', (req, res) => {
    const products = db.prepare('SELECT * FROM Products ORDER BY Id').all();
    return res.json({ categories: CATEGORY_ORDER, products });
  });

  router.post('/products/upload-image', (req, res) => {
    const dataUrl = String(req.body?.dataUrl || '').trim();
    const match = /^data:image\/(jpeg|jpg|png|webp|gif);base64,([A-Za-z0-9+/=\s]+)$/i.exec(dataUrl);
    if (!match) {
      return res.status(400).json({
        success: false,
        message: 'Định dạng ảnh không hợp lệ. Chỉ hỗ trợ JPG, PNG, WebP hoặc GIF.'
      });
    }

    const base64Body = match[2].replace(/\s+/g, '');
    const buf = Buffer.from(base64Body, 'base64');
    if (buf.length < 32 || buf.length > 5 * 1024 * 1024) {
      return res.status(400).json({
        success: false,
        message: 'Dung lượng ảnh không hợp lệ (tối đa 5MB).'
      });
    }

    const realExt = detectImageExtension(buf);
    if (!realExt) {
      return res.status(400).json({
        success: false,
        message: 'Tệp tải lên không phải ảnh hợp lệ (kiểm tra magic bytes thất bại).'
      });
    }

    const uploadDir = path.join(BACKEND_ROOT, 'data', 'uploads', 'products');
    fs.mkdirSync(uploadDir, { recursive: true });
    const fileName = `prod-${Date.now()}-${crypto.randomBytes(6).toString('hex')}.${realExt}`;
    fs.writeFileSync(path.join(uploadDir, fileName), buf);

    const imageUrl = `/api/uploads/products/${fileName}`;
    logAudit(req, 'PRODUCT_IMAGE_UPLOADED', 'Info', `Admin tải lên ảnh sản phẩm mới: ${fileName} (${Math.round(buf.length / 1024)} KB).`);
    return res.status(201).json({ success: true, imageUrl, message: 'Đã tải ảnh lên thành công.' });
  });

  router.post('/products', (req, res) => {
    const name = String(req.body?.name || '').trim();
    const category = String(req.body?.category || 'Cà Phê Phin').trim();
    const description = String(req.body?.description || '').trim();
    const price = Number(req.body?.price);
    const imageUrl = String(req.body?.imageUrl || '').trim();
    if (!name || !description || !Number.isFinite(price) || price < 1000 || !isSafeImageUrl(imageUrl)) {
      return res.status(400).json({ success: false, message: 'Dữ liệu sản phẩm không hợp lệ (ảnh phải dùng https:// hoặc /).' });
    }
    const info = db.prepare('INSERT INTO Products (Name, Category, Description, Price, ImageUrl) VALUES (?, ?, ?, ?, ?)').run(name, category, description, price, imageUrl);
    const id = Number(info.lastInsertRowid);
    logAudit(req, 'PRODUCT_CREATED', 'Info', `Admin thêm sản phẩm #${id}: ${name} (${price.toLocaleString('vi-VN')} ₫).`);
    if (io) io.emit('MenuUpdated', { action: 'created', productId: id, name, category, price, message: `Thực đơn vừa có món mới: ${name}.` });
    return res.status(201).json({ success: true, id, message: `Đã thêm sản phẩm "${name}".` });
  });

  router.put('/products/:id', (req, res) => {
    const id = Number(req.params.id);
    const existing = db.prepare('SELECT * FROM Products WHERE Id = ?').get(id);
    if (!existing) return res.status(404).json({ success: false, message: `Không tìm thấy sản phẩm #${id}.` });

    const name = String(req.body?.name || existing.Name).trim();
    const category = String(req.body?.category || existing.Category).trim();
    const description = String(req.body?.description || existing.Description).trim();
    const price = Number(req.body?.price ?? existing.Price);
    const imageUrl = String(req.body?.imageUrl || existing.ImageUrl).trim();
    if (!name || !Number.isFinite(price) || price < 1000 || !isSafeImageUrl(imageUrl)) {
      return res.status(400).json({ success: false, message: 'Dữ liệu cập nhật không hợp lệ.' });
    }

    db.prepare('UPDATE Products SET Name = ?, Category = ?, Description = ?, Price = ?, ImageUrl = ? WHERE Id = ?').run(name, category, description, price, imageUrl, id);
    logAudit(req, 'PRODUCT_UPDATED', 'Info', `Admin cập nhật sản phẩm #${id}: ${name} (${price.toLocaleString('vi-VN')} ₫).`);
    const updateMsg =
      existing.ImageUrl !== imageUrl && existing.Price === price
        ? `Món "${name}" vừa cập nhật hình ảnh mới.`
        : `Món "${name}" vừa được cập nhật (${price.toLocaleString('vi-VN')} ₫).`;
    if (io) io.emit('MenuUpdated', { action: 'updated', productId: id, name, category, price, imageUrl, message: updateMsg });
    return res.json({ success: true, message: `Đã cập nhật sản phẩm "${name}".` });
  });

  router.delete('/products/:id', (req, res) => {
    const id = Number(req.params.id);
    const existing = db.prepare('SELECT * FROM Products WHERE Id = ?').get(id);
    if (!existing) return res.status(404).json({ success: false, message: `Không tìm thấy sản phẩm #${id}.` });
    db.prepare('DELETE FROM Products WHERE Id = ?').run(id);
    logAudit(req, 'PRODUCT_DELETED', 'Warning', `Admin xóa sản phẩm #${id}: ${existing.Name}.`);
    if (io) io.emit('MenuUpdated', { action: 'deleted', productId: id, name: existing.Name, message: `Món "${existing.Name}" vừa được gỡ khỏi thực đơn.` });
    return res.json({ success: true, message: `Đã xóa sản phẩm "${existing.Name}".` });
  });

  // 4. Quản lý Người dùng & RBAC
  router.get('/users', (req, res) => {
    const rawUsers = db
      .prepare('SELECT Id, FullName, Email, Role, CreatedAt, PasswordChangedAt, IsTwoFactorEnabled, IsActive, FailedLoginCount, LockoutEndUtc FROM Users ORDER BY Role, Email')
      .all();
    const users = rawUsers.map((u) => {
      if (u.Role !== 'Customer') {
        return { ...u, memberTier: null, totalSpent: 0, validOrdersCount: 0, rewardPoints: 0 };
      }
      const { totalOrdersCount, totalSpent } = getUserSpendStats(u.Email);
      const profile = computeMembershipProfile(totalOrdersCount, totalSpent);
      return {
        ...u,
        memberTier: profile.currentTier.name,
        memberTierIcon: profile.currentTier.icon,
        memberTierBg: profile.currentTier.bg,
        memberTierColor: profile.currentTier.color,
        totalSpent,
        validOrdersCount: totalOrdersCount,
        rewardPoints: profile.rewardPoints
      };
    });
    return res.json({ users, currentUserId: req.user.id });
  });

  router.post('/users/:id/role', (req, res) => {
    const targetId = req.params.id;
    const role = String(req.body?.role || '');
    if (targetId === req.user.id) {
      return res.status(400).json({ success: false, message: 'Không thể tự thay đổi vai trò của chính mình.' });
    }
    if (!ALLOWED_ROLES.includes(role)) {
      return res.status(400).json({ success: false, message: 'Vai trò không hợp lệ.' });
    }
    const target = db.prepare('SELECT Email, Role FROM Users WHERE Id = ?').get(targetId);
    if (!target) return res.status(404).json({ success: false, message: 'Không tìm thấy người dùng.' });
    db.prepare('UPDATE Users SET Role = ? WHERE Id = ?').run(role, targetId);
    logAudit(req, 'RBAC_ROLE_CHANGED', 'Warning', `Admin đổi vai trò ${target.Email}: ${target.Role} → ${role}.`);
    return res.json({ success: true, message: `Đã đổi vai trò ${target.Email} thành ${role}.` });
  });

  router.post('/users/:id/toggle-active', (req, res) => {
    const targetId = req.params.id;
    if (targetId === req.user.id) {
      return res.status(400).json({ success: false, message: 'Không thể tự khóa tài khoản của chính mình.' });
    }
    const target = db.prepare('SELECT Email, IsActive FROM Users WHERE Id = ?').get(targetId);
    if (!target) return res.status(404).json({ success: false, message: 'Không tìm thấy người dùng.' });
    const next = target.IsActive === 1 ? 0 : 1;
    db.prepare('UPDATE Users SET IsActive = ?, FailedLoginCount = 0, LockoutEndUtc = NULL WHERE Id = ?').run(next, targetId);
    logAudit(req, next ? 'USER_UNLOCKED' : 'USER_LOCKED', 'Warning', `Admin ${next ? 'mở khóa' : 'khóa'} tài khoản ${target.Email}.`);
    return res.json({ success: true, isActive: next === 1, message: `Đã ${next ? 'mở khóa' : 'khóa'} tài khoản ${target.Email}.` });
  });

  // 5. WAF & IP Blacklist
  router.get('/security', (req, res) => {
    const blockedIps = db.prepare('SELECT * FROM BlockedIps ORDER BY BlockedAtUtc DESC').all();
    return res.json({ blockedIps, currentIp: getClientIp(req) });
  });

  router.post('/security/block', (req, res) => {
    const ipAddress = String(req.body?.ipAddress || '').trim();
    const reason = String(req.body?.reason || 'Chặn thủ công bởi Quản trị viên').trim();
    const durationMinutes = Math.max(5, Math.min(43200, Number(req.body?.durationMinutes) || 60));
    const isPermanent = Boolean(req.body?.isPermanent);

    if (!net.isIP(ipAddress)) {
      return res.status(400).json({ success: false, message: 'Địa chỉ IP không hợp lệ.' });
    }
    if (ipAddress === getClientIp(req)) {
      return res.status(400).json({ success: false, message: 'Không thể tự chặn địa chỉ IP đang dùng phiên quản trị hiện tại.' });
    }

    blockIpRecord({ ipAddress, reason, durationMinutes, isPermanent, blockedBy: req.user.email, req });
    return res.json({ success: true, message: `Đã thêm IP ${ipAddress} vào danh sách chặn WAF.` });
  });

  router.delete('/security/unblock/:id', (req, res) => {
    const ok = unblockIpRecord(Number(req.params.id), req);
    if (!ok) return res.status(404).json({ success: false, message: 'Không tìm thấy bản ghi IP.' });
    return res.json({ success: true, message: 'Đã gỡ chặn IP thành công.' });
  });

  // 6. Nhật ký Audit / SIEM (15 dòng/trang + Xuất JSON)
  router.get('/audit-logs', (req, res) => {
    const severity = String(req.query.severity || '').trim();
    const eventType = String(req.query.eventType || '').trim();
    const page = Number(req.query.page || 1);
    const result = getPagedAuditLogs({ page, pageSize: 15, severity, eventType });
    return res.json({ ...result, selectedSeverity: severity, selectedEventType: eventType });
  });

  router.get('/audit-logs/export', (req, res) => {
    const logs = db.prepare('SELECT * FROM SecurityAuditLogs ORDER BY Id DESC LIMIT 500').all();
    logAudit(req, 'AUDIT_LOG_EXPORTED', 'Info', `Admin xuất ${logs.length} dòng nhật ký bảo mật phục vụ SIEM.`);
    res.setHeader('Content-Disposition', `attachment; filename="cafeweb-audit-logs-${Date.now()}.json"`);
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    return res.send(JSON.stringify(logs, null, 2));
  });

  // 7. Sao lưu & Phục hồi DB
  router.get('/backups', (req, res) => {
    return res.json({ backups: listBackups() });
  });

  router.post('/backups', (req, res) => {
    const created = createBackup();
    logAudit(req, 'DATABASE_BACKUP_CREATED', 'Info', `Admin tạo bản sao lưu DB: ${created.fileName} (${created.sizeKb} KB).`);
    return res.status(201).json({ success: true, backup: created, message: `Đã tạo bản sao lưu ${created.fileName}.` });
  });

  router.get('/backups/:fileName', (req, res) => {
    const full = resolveBackupPath(req.params.fileName);
    if (!full) return res.status(404).json({ success: false, message: 'Không tìm thấy file sao lưu.' });
    return res.download(full);
  });

  return router;
}
