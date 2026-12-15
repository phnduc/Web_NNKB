import express from 'express';
import { db, formatLocalDateTime } from '../db.js';
import { loadConfig } from '../config.js';
import { logAudit } from '../security/audit.js';
import {
  getVnPayMode,
  createVnPayPaymentUrl,
  createMockReturnUrl,
  validateVnPaySignature,
  generateVnPayQrDataUri
} from '../services/vnpay.js';
import { evaluateVoucher, listCheckoutVouchers } from '../services/voucher.js';
import { buildOrderVietQrInfo, getBankTransferConfig, verifySePayWebhookAuth } from '../services/vietqr.js';
import { registerOrderSession, getOrderSession } from '../realtime.js';

const MIN_QTY = 1;
const MAX_QTY = 20;

export default function createCartRouter(io) {
  const router = express.Router();

  function cartPayload(cart) {
    const items = cart.map((i) => ({ ...i, total: i.price * i.quantity }));
    return {
      items,
      totalCount: items.reduce((s, i) => s + i.quantity, 0),
      totalAmount: items.reduce((s, i) => s + i.total, 0)
    };
  }

  function broadcastOrderCreated(order) {
    if (!io) return;
    io.to('admins').emit('NewOrderReceived', {
      orderId: order.orderId,
      tableNumber: order.tableNumber || '',
      customerName: order.customerName,
      userEmail: order.userEmail || '(Chưa gắn email)',
      paymentMethod: order.paymentMethod,
      isVnPay: order.paymentMethod === 'VNPay',
      total: order.total,
      status: order.status,
      items: order.items || [],
      createdAt: order.createdAt
    });
    if (order.tableNumber) {
      io.emit('TableAvailabilityChanged', {
        tableNumber: order.tableNumber,
        orderId: order.orderId,
        reason: 'table_order_created'
      });
    }
  }

  function broadcastOrderStatusUpdated(order) {
    if (!io) return;
    const isPaid = Boolean(order.paidAt) || String(order.status || '').includes('Đã thanh toán');
    const payload = {
      orderId: order.orderId,
      tableNumber: order.tableNumber || '',
      userEmail: order.userEmail || '',
      status: order.status,
      transactionNo: order.vnpayTransactionNo || null,
      paidAt: order.paidAt || null,
      isPaid,
      updatedAt: new Date().toTimeString().slice(0, 8)
    };
    let target = io.to('admins').to(`order:${order.orderId}`);
    if (order.tableNumber) {
      target = target.to(`table:${String(order.tableNumber).toUpperCase()}`);
    }
    if (order.userEmail) {
      target = target.to(`user:${order.userEmail.toLowerCase()}`);
    } else {
      const guestSid = getOrderSession(order.orderId);
      if (guestSid) target = target.to(`session:${guestSid}`);
    }
    target.emit('OrderStatusUpdated', payload);

    if (order.tableNumber && isPaid) {
      io.emit('TableAvailabilityChanged', {
        tableNumber: order.tableNumber,
        orderId: order.orderId,
        status: order.status,
        reason: 'table_order_paid'
      });
    }
  }

  router.get('/', (req, res) => {
    res.json({
      ...cartPayload(req.sessionStore.cart),
      vouchers: listCheckoutVouchers(req.user?.email || null)
    });
  });

  router.post('/apply-voucher', (req, res) => {
    const sessionItems = req.sessionStore.cart;
    if (!sessionItems.length) {
      return res.status(400).json({ success: false, message: 'Giỏ hàng đang trống.' });
    }
    let subtotal = 0;
    for (const item of sessionItems) {
      const dbProd = db.prepare('SELECT Price FROM Products WHERE Id = ?').get(item.productId);
      if (dbProd && item.quantity >= MIN_QTY) {
        subtotal += dbProd.Price * Math.min(MAX_QTY, item.quantity);
      }
    }
    const paymentMethod = req.body?.paymentMethod === 'VNPay' ? 'VNPay' : 'Tiền mặt';
    const result = evaluateVoucher({
      rawCode: req.body?.voucherCode,
      subtotal,
      paymentMethod,
      userEmail: req.user?.email || null
    });
    if (!result.valid) {
      return res.status(400).json({ success: false, subtotal, ...result });
    }
    return res.json({ success: true, subtotal, ...result });
  });

  router.post('/add', (req, res) => {
    const productId = Number(req.body?.productId);
    const quantity = Number(req.body?.quantity ?? 1);
    if (!Number.isInteger(quantity) || quantity < MIN_QTY || quantity > MAX_QTY) {
      logAudit(req, 'CART_INVALID_QUANTITY', 'Warning', `Số lượng giỏ hàng không hợp lệ (${quantity}) cho SP #${productId}.`);
      return res.status(400).json({ success: false, message: `Số lượng mỗi món phải từ ${MIN_QTY} đến ${MAX_QTY}.` });
    }
    const product = db.prepare('SELECT * FROM Products WHERE Id = ?').get(productId);
    if (!product) {
      return res.status(404).json({ success: false, message: 'Không tìm thấy sản phẩm.' });
    }

    const cart = req.sessionStore.cart;
    const existing = cart.find((i) => i.productId === product.Id);
    if (existing) {
      existing.quantity = Math.min(MAX_QTY, existing.quantity + quantity);
      existing.price = product.Price;
      existing.name = product.Name;
      existing.imageUrl = product.ImageUrl;
    } else {
      cart.push({
        productId: product.Id,
        name: product.Name,
        price: product.Price,
        imageUrl: product.ImageUrl,
        quantity
      });
    }

    return res.json({
      success: true,
      productName: product.Name,
      message: `Đã thêm ${product.Name} vào giỏ hàng.`,
      ...cartPayload(cart)
    });
  });

  router.post('/update', (req, res) => {
    const productId = Number(req.body?.productId);
    const quantity = Number(req.body?.quantity);
    const cart = req.sessionStore.cart;
    if (!Number.isInteger(quantity) || quantity <= 0) {
      req.sessionStore.cart = cart.filter((i) => i.productId !== productId);
    } else {
      const target = cart.find((i) => i.productId === productId);
      if (target) target.quantity = Math.min(MAX_QTY, quantity);
    }
    return res.json({ success: true, ...cartPayload(req.sessionStore.cart) });
  });

  router.post('/remove', (req, res) => {
    const productId = Number(req.body?.productId);
    req.sessionStore.cart = req.sessionStore.cart.filter((i) => i.productId !== productId);
    return res.json({ success: true, ...cartPayload(req.sessionStore.cart) });
  });

  router.post('/checkout', async (req, res) => {
    if (req.user?.role === 'Admin') {
      return res.status(403).json({ success: false, message: 'Tài khoản Quản trị viên không thực hiện mua hàng.' });
    }
    const sessionItems = req.sessionStore.cart;
    if (!sessionItems.length) {
      return res.status(400).json({ success: false, message: 'Giỏ hàng đang trống.' });
    }

    const rawTableNumber = String(req.body?.tableNumber || '').trim().toUpperCase();
    let tableRow = null;
    if (rawTableNumber) {
      tableRow = db.prepare('SELECT * FROM CafeTables WHERE upper(TableNumber) = ?').get(rawTableNumber);
      if (!tableRow) {
        return res.status(400).json({ success: false, message: `Không tìm thấy bàn ${rawTableNumber}.` });
      }
      if (tableRow.IsActive !== 1) {
        return res.status(400).json({ success: false, message: `Bàn ${tableRow.TableNumber} hiện đang tạm đóng phục vụ.` });
      }
    }

    const isTableOrder = Boolean(tableRow);
    const tableNumber = tableRow ? tableRow.TableNumber : null;
    const rawCustomerName = String(req.body?.customerName || '').trim();
    const customerName = rawCustomerName || (isTableOrder ? `Khách bàn ${tableNumber}` : '');
    const rawPhone = String(req.body?.phone || '').trim();
    const phone = rawPhone || (isTableOrder ? 'Tại quán' : '');
    const note = String(req.body?.note || '').trim().slice(0, 200);
    const rawAddress = String(req.body?.address || '').trim();
    const address = isTableOrder
      ? `Tại quán · ${tableRow.TableNumber} (${tableRow.Name} - ${tableRow.Area})${note ? ` · Ghi chú: ${note}` : ''}`
      : rawAddress;
    const rawPayMethod = String(req.body?.paymentMethod || 'Tiền mặt');
    const paymentMethod =
      rawPayMethod === 'VNPay'
        ? 'VNPay'
        : rawPayMethod === 'VietQR'
          ? 'Chuyển khoản'
          : 'Tiền mặt';
    const rawVoucherCode = String(req.body?.voucherCode || '').trim();

    if (customerName.length < 2) return res.status(400).json({ success: false, message: 'Vui lòng nhập họ tên người nhận.' });
    if (isTableOrder) {
      if (rawPhone && !/^0\d{8,10}$/.test(rawPhone)) {
        return res.status(400).json({ success: false, message: 'Số điện thoại không hợp lệ (bắt đầu bằng 0, 9–11 số).' });
      }
    } else {
      if (!/^0\d{8,10}$/.test(phone)) return res.status(400).json({ success: false, message: 'Số điện thoại không hợp lệ (bắt đầu bằng 0, 9–11 số).' });
      if (address.length < 5) return res.status(400).json({ success: false, message: 'Vui lòng nhập địa chỉ giao hàng chi tiết.' });
    }

    // Đối chiếu lại giá gốc từ Database (chống giả mạo giá Session)
    const verifiedItems = [];
    for (const item of sessionItems) {
      const dbProd = db.prepare('SELECT * FROM Products WHERE Id = ?').get(item.productId);
      if (!dbProd || item.quantity < MIN_QTY) continue;
      verifiedItems.push({
        productId: dbProd.Id,
        name: dbProd.Name,
        price: dbProd.Price,
        quantity: Math.max(MIN_QTY, Math.min(MAX_QTY, item.quantity))
      });
    }

    if (!verifiedItems.length) {
      return res.status(400).json({ success: false, message: 'Không có sản phẩm hợp lệ trong giỏ hàng.' });
    }

    const subtotal = verifiedItems.reduce((s, i) => s + i.price * i.quantity, 0);
    const createdAt = formatLocalDateTime(new Date());
    const userEmail = req.user?.email || null;

    let appliedVoucherCode = null;
    let discountAmount = 0;
    if (rawVoucherCode) {
      const check = evaluateVoucher({
        rawCode: rawVoucherCode,
        subtotal,
        paymentMethod,
        userEmail
      });
      if (!check.valid) {
        return res.status(400).json({ success: false, message: check.message });
      }
      appliedVoucherCode = check.code;
      discountAmount = check.discountAmount;
    }

    const total = Math.max(0, subtotal - discountAmount);

    const rememberGuestOrder = (orderId) => {
      if (!Array.isArray(req.sessionStore.guestOrderIds)) req.sessionStore.guestOrderIds = [];
      if (!req.sessionStore.guestOrderIds.includes(orderId)) {
        req.sessionStore.guestOrderIds.push(orderId);
      }
      if (req.sessionId) registerOrderSession(orderId, req.sessionId);
    };
    const tableTag = tableNumber ? `, bàn ${tableNumber}` : '';

    if (paymentMethod === 'VNPay') {
      const mode = getVnPayMode();
      if (!mode.isConfigured) {
        return res.status(400).json({ success: false, message: 'Chưa cấu hình cổng thanh toán VNPay.' });
      }

      const info = db
        .prepare(`
          INSERT INTO Orders (UserEmail, CustomerName, Phone, Address, PaymentMethod, Status, VoucherCode, DiscountAmount, TableNumber, CreatedAt)
          VALUES (?, ?, ?, ?, 'VNPay', 'Chờ thanh toán VNPay', ?, ?, ?, ?)
        `)
        .run(userEmail, customerName, phone, address, appliedVoucherCode, discountAmount, tableNumber, createdAt);
      const orderId = Number(info.lastInsertRowid);
      rememberGuestOrder(orderId);
      const insertItem = db.prepare('INSERT INTO OrderItems (OrderId, ProductId, Name, Price, Quantity) VALUES (?, ?, ?, ?, ?)');
      for (const it of verifiedItems) {
        insertItem.run(orderId, it.productId, it.name, it.price, it.quantity);
      }

      const orderObj = {
        orderId, userEmail, customerName, phone, address, tableNumber: tableNumber || '', paymentMethod,
        status: 'Chờ thanh toán VNPay', voucherCode: appliedVoucherCode || '', discountAmount, subtotal, total,
        createdAt, items: verifiedItems
      };
      logAudit(req, 'ORDER_CREATED', 'Info', `Tạo đơn hàng #${orderId} (VNPay${tableTag}, tổng ${total.toLocaleString('vi-VN')} ₫${appliedVoucherCode ? `, voucher ${appliedVoucherCode}` : ''}).`);
      broadcastOrderCreated(orderObj);
      req.sessionStore.cart = [];

      const paymentUrl = createVnPayPaymentUrl(orderObj, req);
      return res.json({ success: true, redirectUrl: paymentUrl, order: orderObj });
    }

    if (paymentMethod === 'Chuyển khoản') {
      const info = db
        .prepare(`
          INSERT INTO Orders (UserEmail, CustomerName, Phone, Address, PaymentMethod, Status, VoucherCode, DiscountAmount, TableNumber, CreatedAt)
          VALUES (?, ?, ?, ?, 'Chuyển khoản', 'Chờ chuyển khoản', ?, ?, ?, ?)
        `)
        .run(userEmail, customerName, phone, address, appliedVoucherCode, discountAmount, tableNumber, createdAt);
      const orderId = Number(info.lastInsertRowid);
      rememberGuestOrder(orderId);
      const insertItem = db.prepare('INSERT INTO OrderItems (OrderId, ProductId, Name, Price, Quantity) VALUES (?, ?, ?, ?, ?)');
      for (const it of verifiedItems) {
        insertItem.run(orderId, it.productId, it.name, it.price, it.quantity);
      }

      const orderObj = {
        orderId, userEmail, customerName, phone, address, tableNumber: tableNumber || '', paymentMethod,
        status: 'Chờ chuyển khoản', voucherCode: appliedVoucherCode || '', discountAmount, subtotal, total,
        createdAt, items: verifiedItems
      };
      logAudit(req, 'ORDER_CREATED', 'Info', `Tạo đơn hàng #${orderId} (Chuyển khoản${tableTag}, tổng ${total.toLocaleString('vi-VN')} ₫${appliedVoucherCode ? `, voucher ${appliedVoucherCode}` : ''}).`);
      broadcastOrderCreated(orderObj);
      req.sessionStore.cart = [];

      const bankTransfer = await buildOrderVietQrInfo(orderId, total);
      return res.json({ success: true, order: orderObj, bankTransfer });
    }

    // Tiền mặt
    const info = db
      .prepare(`
        INSERT INTO Orders (UserEmail, CustomerName, Phone, Address, PaymentMethod, Status, VoucherCode, DiscountAmount, TableNumber, CreatedAt)
        VALUES (?, ?, ?, ?, 'Tiền mặt', 'Đang xử lý', ?, ?, ?, ?)
      `)
      .run(userEmail, customerName, phone, address, appliedVoucherCode, discountAmount, tableNumber, createdAt);
    const orderId = Number(info.lastInsertRowid);
    rememberGuestOrder(orderId);
    const insertItem = db.prepare('INSERT INTO OrderItems (OrderId, ProductId, Name, Price, Quantity) VALUES (?, ?, ?, ?, ?)');
    for (const it of verifiedItems) {
      insertItem.run(orderId, it.productId, it.name, it.price, it.quantity);
    }

    const orderObj = {
      orderId, userEmail, customerName, phone, address, tableNumber: tableNumber || '', paymentMethod,
      status: 'Đang xử lý', voucherCode: appliedVoucherCode || '', discountAmount, subtotal, total,
      createdAt, items: verifiedItems
    };
    logAudit(req, 'ORDER_CREATED', 'Info', `Tạo đơn hàng #${orderId} (Tiền mặt${tableTag}, tổng ${total.toLocaleString('vi-VN')} ₫${appliedVoucherCode ? `, voucher ${appliedVoucherCode}` : ''}).`);
    broadcastOrderCreated(orderObj);
    req.sessionStore.cart = [];

    return res.json({ success: true, order: orderObj });
  });

  router.get('/vnpay-mock-info', async (req, res) => {
    const mode = getVnPayMode();
    if (!mode.isMock || !validateVnPaySignature(req.query)) {
      return res.status(400).json({ success: false, message: 'Yêu cầu VNPay Sandbox giả lập không hợp lệ.' });
    }
    const txnRef = String(req.query.vnp_TxnRef || '');
    const rawAmount = String(req.query.vnp_Amount || '0');
    const orderInfo = String(req.query.vnp_OrderInfo || '');
    const returnUrl = String(req.query.vnp_ReturnUrl || `${req.protocol}://${req.get('host')}/api/cart/vnpay-return`);
    const qrPayload = createMockReturnUrl({
      returnUrl,
      txnRef,
      amount: rawAmount,
      orderInfo,
      bankCode: 'VNPAYQR',
      responseCode: '00'
    });
    const qrDataUri = await generateVnPayQrDataUri(qrPayload);
    return res.json({
      success: true,
      txnRef,
      rawAmount,
      displayAmount: Number(rawAmount) / 100,
      orderInfo,
      returnUrl,
      tmnCode: String(req.query.vnp_TmnCode || ''),
      qrDataUri
    });
  });

  router.post('/vnpay-mock-complete', (req, res) => {
    const mode = getVnPayMode();
    if (!mode.isMock) return res.status(400).json({ success: false, message: 'Không ở chế độ VNPay Mock.' });
    const { txnRef, rawAmount, orderInfo, returnUrl, bankCode, responseCode } = req.body || {};
    const safeReturn = returnUrl && String(returnUrl).includes('/api/cart/vnpay-return')
      ? returnUrl
      : `${req.protocol}://${req.get('host')}/api/cart/vnpay-return`;
    const callbackUrl = createMockReturnUrl({
      returnUrl: safeReturn,
      txnRef,
      amount: rawAmount,
      orderInfo,
      bankCode: bankCode || 'NCB',
      responseCode: responseCode || '00'
    });
    return res.json({ success: true, callbackUrl });
  });

  router.get('/vnpay-return', (req, res) => {
    const reqOrigin = `${req.protocol}://${req.get('host')}`;
    const isLocalDev = reqOrigin.includes('localhost:5126') && !req.headers['x-forwarded-host'];
    const frontendOrigin = isLocalDev ? (loadConfig().frontendOrigin || reqOrigin) : reqOrigin;
    if (!validateVnPaySignature(req.query)) {
      logAudit(req, 'VNPAY_INVALID_SIGNATURE', 'Critical', `Chữ ký VNPay Return không hợp lệ cho TxnRef=${req.query.vnp_TxnRef || ''}.`);
      return res.redirect(`${frontendOrigin}/orders?error=${encodeURIComponent('Xác thực chữ ký thanh toán từ VNPay không hợp lệ.')}`);
    }

    const txnRef = String(req.query.vnp_TxnRef || '');
    const responseCode = String(req.query.vnp_ResponseCode || '');
    const transactionStatus = String(req.query.vnp_TransactionStatus || '');
    const transactionNo = String(req.query.vnp_TransactionNo || '');
    const orderId = Number(txnRef.split('_')[0]);

    const orderRow = db.prepare('SELECT * FROM Orders WHERE OrderId = ?').get(orderId);
    if (!orderRow) {
      return res.redirect(`${frontendOrigin}/orders?error=${encodeURIComponent(`Không tìm thấy đơn hàng #${orderId}.`)}`);
    }

    const items = db.prepare('SELECT * FROM OrderItems WHERE OrderId = ?').all(orderId);
    const subtotal = items.reduce((s, i) => s + i.Price * i.Quantity, 0);
    const total = Math.max(0, subtotal - Number(orderRow.DiscountAmount || 0));
    const expectedAmount = Math.round(total) * 100;
    const vnpAmount = Number(req.query.vnp_Amount);

    if (vnpAmount !== expectedAmount) {
      logAudit(req, 'VNPAY_AMOUNT_MISMATCH', 'Critical', `Số tiền VNPay (${vnpAmount}) không khớp với đơn #${orderId} (${expectedAmount}).`);
      return res.redirect(`${frontendOrigin}/orders?error=${encodeURIComponent('Số tiền giao dịch VNPay không khớp với đơn hàng.')}`);
    }

    const isPaid = responseCode === '00' && transactionStatus === '00';
    const newStatus = isPaid ? 'Đã thanh toán (VNPay)' : `Thanh toán VNPay thất bại (mã ${responseCode})`;
    const paidAt = isPaid ? formatLocalDateTime(new Date()) : null;

    db.prepare('UPDATE Orders SET Status = ?, VnPayTransactionNo = ?, VnPayResponseCode = ?, PaidAt = ? WHERE OrderId = ?').run(
      newStatus,
      transactionNo,
      responseCode,
      paidAt,
      orderId
    );

    broadcastOrderStatusUpdated({
      orderId,
      tableNumber: orderRow.TableNumber || '',
      userEmail: orderRow.UserEmail,
      status: newStatus,
      vnpayTransactionNo: transactionNo,
      paidAt
    });

    return res.redirect(`${frontendOrigin}/order-confirmation/${orderId}?vnpay=${isPaid ? 'success' : 'failed'}&code=${encodeURIComponent(responseCode)}`);
  });

  router.get('/vnpay-ipn', (req, res) => {
    if (!validateVnPaySignature(req.query)) {
      logAudit(req, 'VNPAY_IPN_INVALID_SIGNATURE', 'Critical', 'IPN VNPay có chữ ký không hợp lệ.');
      return res.json({ RspCode: '97', Message: 'Invalid signature' });
    }
    const orderId = Number(String(req.query.vnp_TxnRef || '').split('_')[0]);
    const orderRow = db.prepare('SELECT * FROM Orders WHERE OrderId = ?').get(orderId);
    if (!orderRow) return res.json({ RspCode: '01', Message: 'Order not found' });

    const items = db.prepare('SELECT * FROM OrderItems WHERE OrderId = ?').all(orderId);
    const subtotal = items.reduce((s, i) => s + i.Price * i.Quantity, 0);
    const total = Math.max(0, subtotal - Number(orderRow.DiscountAmount || 0));
    if (Number(req.query.vnp_Amount) !== Math.round(total) * 100) {
      return res.json({ RspCode: '04', Message: 'Invalid amount' });
    }
    if (orderRow.VnPayResponseCode === '00') {
      return res.json({ RspCode: '02', Message: 'Order already confirmed' });
    }

    const responseCode = String(req.query.vnp_ResponseCode || '');
    const transactionStatus = String(req.query.vnp_TransactionStatus || '');
    const transactionNo = String(req.query.vnp_TransactionNo || '');
    const isPaid = responseCode === '00' && transactionStatus === '00';
    const newStatus = isPaid ? 'Đã thanh toán (VNPay)' : `Thanh toán VNPay thất bại (mã ${responseCode})`;
    const paidAt = isPaid ? formatLocalDateTime(new Date()) : null;

    db.prepare('UPDATE Orders SET Status = ?, VnPayTransactionNo = ?, VnPayResponseCode = ?, PaidAt = ? WHERE OrderId = ?').run(
      newStatus,
      transactionNo,
      responseCode,
      paidAt,
      orderId
    );
    broadcastOrderStatusUpdated({
      orderId,
      tableNumber: orderRow.TableNumber || '',
      userEmail: orderRow.UserEmail,
      status: newStatus,
      vnpayTransactionNo: transactionNo,
      paidAt
    });
    return res.json({ RspCode: '00', Message: 'Confirm Success' });
  });

  router.get('/bank-qr/:orderId', async (req, res) => {
    const orderId = Number(req.params.orderId);
    if (!Number.isInteger(orderId)) return res.status(400).json({ success: false, message: 'Mã đơn không hợp lệ.' });

    const orderRow = db.prepare('SELECT * FROM Orders WHERE OrderId = ?').get(orderId);
    if (!orderRow) return res.status(404).json({ success: false, message: 'Không tìm thấy đơn hàng.' });

    if (orderRow.UserEmail) {
      const isPriv = req.user && ['Admin', 'Staff'].includes(req.user.role);
      const isOwner = req.user && req.user.email.toLowerCase() === orderRow.UserEmail.toLowerCase();
      if (!isPriv && !isOwner) {
        return res.status(403).json({ success: false, message: 'Không có quyền xem mã QR đơn này.' });
      }
    }

    const items = db.prepare('SELECT Price, Quantity FROM OrderItems WHERE OrderId = ?').all(orderId);
    const subtotal = items.reduce((s, i) => s + i.Price * i.Quantity, 0);
    const total = Math.max(0, subtotal - Number(orderRow.DiscountAmount || 0));
    const bankTransfer = await buildOrderVietQrInfo(orderId, total);
    return res.json({
      success: true,
      orderId,
      status: orderRow.Status,
      isPaid: Boolean(orderRow.PaidAt) || String(orderRow.Status || '').includes('Đã thanh toán'),
      bankTransfer
    });
  });

  router.post('/vnpay-retry/:orderId', (req, res) => {
    const orderId = Number(req.params.orderId);
    if (!Number.isInteger(orderId)) return res.status(400).json({ success: false, message: 'Mã đơn không hợp lệ.' });

    const orderRow = db.prepare('SELECT * FROM Orders WHERE OrderId = ?').get(orderId);
    if (!orderRow) return res.status(404).json({ success: false, message: 'Không tìm thấy đơn hàng.' });

    if (orderRow.UserEmail) {
      const isPriv = req.user && ['Admin', 'Staff'].includes(req.user.role);
      const isOwner = req.user && req.user.email.toLowerCase() === orderRow.UserEmail.toLowerCase();
      if (!isPriv && !isOwner) {
        logAudit(req, 'VNPAY_RETRY_IDOR_BLOCKED', 'Warning', `Chặn tạo lại link VNPay trái phép cho đơn #${orderId}.`);
        return res.status(403).json({ success: false, message: 'Bạn không có quyền thanh toán đơn hàng này.' });
      }
    }

    const statusLower = String(orderRow.Status || '').toLowerCase();
    if (orderRow.PaidAt || statusLower.includes('đã thanh toán') || statusLower.includes('hoàn thành')) {
      return res.status(400).json({ success: false, message: 'Đơn hàng này đã được thanh toán.' });
    }
    if (statusLower.includes('hủy')) {
      return res.status(400).json({ success: false, message: 'Đơn hàng đã bị hủy, không thể thanh toán lại.' });
    }

    const mode = getVnPayMode();
    if (!mode.isConfigured) {
      return res.status(400).json({ success: false, message: 'Chưa cấu hình cổng thanh toán VNPay.' });
    }

    const items = db.prepare('SELECT Price, Quantity FROM OrderItems WHERE OrderId = ?').all(orderId);
    const subtotal = items.reduce((s, i) => s + i.Price * i.Quantity, 0);
    const total = Math.max(0, subtotal - Number(orderRow.DiscountAmount || 0));

    db.prepare("UPDATE Orders SET PaymentMethod = 'VNPay', Status = 'Chờ thanh toán VNPay' WHERE OrderId = ?").run(orderId);
    const paymentUrl = createVnPayPaymentUrl({ orderId, total }, req);
    logAudit(req, 'VNPAY_RETRY_CREATED', 'Info', `Tạo lại liên kết thanh toán VNPay cho đơn #${orderId} (${total.toLocaleString('vi-VN')} ₫).`);

    return res.json({ success: true, redirectUrl: paymentUrl });
  });

  return router;
}

export function createSePayWebhookHandler(io) {
  return (req, res) => {
    const cfg = getBankTransferConfig();
    if (!cfg.sepayWebhookApiKey || !verifySePayWebhookAuth(req, cfg.sepayWebhookApiKey)) {
      logAudit(req, 'SEPAY_WEBHOOK_UNAUTHORIZED', 'Critical', 'Từ chối Webhook SePay do sai hoặc thiếu ApiKey.');
      return res.status(401).json({ success: false, message: 'Unauthorized webhook' });
    }

    const body = req.body || {};
    if (String(body.transferType || '').toLowerCase() !== 'in') {
      return res.json({ success: true, ignored: true });
    }

    const content = String(body.content || body.description || '');
    const amount = Number(body.transferAmount || 0);
    const refCode = String(body.referenceCode || body.id || `SEPAY-${Date.now()}`);

    const m = content.match(/(?:CAFENANG\s*DH|DH)\s*(\d+)/i);
    if (!m) {
      return res.json({ success: true, ignored: true, reason: 'No order reference in content' });
    }

    const orderId = Number(m[1]);
    const orderRow = db.prepare('SELECT * FROM Orders WHERE OrderId = ?').get(orderId);
    if (!orderRow) {
      return res.json({ success: true, ignored: true, reason: 'Order not found' });
    }

    if (String(orderRow.Status || '').includes('Đã thanh toán')) {
      return res.json({ success: true, alreadyPaid: true });
    }

    const items = db.prepare('SELECT Price, Quantity FROM OrderItems WHERE OrderId = ?').all(orderId);
    const subtotal = items.reduce((s, i) => s + i.Price * i.Quantity, 0);
    const expectedTotal = Math.max(0, Math.round(subtotal - Number(orderRow.DiscountAmount || 0)));

    if (amount < expectedTotal) {
      logAudit(
        req,
        'BANK_TRANSFER_UNDERPAID',
        'Warning',
        `Đơn #${orderId} nhận chuyển khoản thiếu (${amount.toLocaleString('vi-VN')}₫ < ${expectedTotal.toLocaleString('vi-VN')}₫).`
      );
      return res.json({ success: true, underpaid: true });
    }

    const paidAt = formatLocalDateTime(new Date());
    const newStatus = 'Đã thanh toán';
    db.prepare('UPDATE Orders SET Status = ?, VnPayTransactionNo = ?, PaidAt = ? WHERE OrderId = ?').run(
      newStatus,
      refCode,
      paidAt,
      orderId
    );

    logAudit(
      req,
      'BANK_TRANSFER_PAID_AUTO',
      'Info',
      `SePay tự động xác nhận chuyển khoản cho đơn #${orderId}${orderRow.TableNumber ? ` (Bàn ${orderRow.TableNumber} tự động mở lại)` : ''} (+${amount.toLocaleString('vi-VN')}₫, mã ${refCode}).`
    );

    if (io) {
      const payload = {
        orderId,
        tableNumber: orderRow.TableNumber || '',
        userEmail: orderRow.UserEmail || '',
        status: newStatus,
        transactionNo: refCode,
        paidAt,
        isPaid: true,
        updatedAt: new Date().toTimeString().slice(0, 8)
      };
      let target = io.to('admins').to(`order:${orderId}`);
      if (orderRow.TableNumber) {
        target = target.to(`table:${String(orderRow.TableNumber).toUpperCase()}`);
      }
      if (orderRow.UserEmail) {
        target = target.to(`user:${orderRow.UserEmail.toLowerCase()}`);
      } else {
        const guestSid = getOrderSession(orderId);
        if (guestSid) target = target.to(`session:${guestSid}`);
      }
      target.emit('OrderStatusUpdated', payload);
      io.to('admins').emit('RevenueUpdated', { reason: 'bank_transfer_paid', orderId });
      if (orderRow.TableNumber) {
        io.emit('TableAvailabilityChanged', {
          tableNumber: orderRow.TableNumber,
          orderId,
          status: newStatus,
          reason: 'table_order_paid'
        });
      }
    }

    return res.json({ success: true, orderId, status: newStatus });
  };
}
