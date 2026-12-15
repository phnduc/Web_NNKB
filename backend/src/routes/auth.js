import crypto from 'node:crypto';
import express from 'express';
import { db } from '../db.js';
import { buildMemberVouchers, computeMembershipProfile } from '../seedData.js';
import { hashPassword, verifyPassword, validateStrongPassword } from '../security/password.js';
import {
  generateSecretKey,
  buildOtpAuthUri,
  generateQrDataUri,
  verifyTotpCode,
  generateBackupCodes,
  hashBackupCodes,
  verifyAndConsumeBackupCode
} from '../security/totp.js';
import {
  issueAuthCookie,
  clearAuthCookie,
  requireAuth,
  REMEMBER_EMAIL_COOKIE
} from '../security/auth.js';
import { authRateLimiter } from '../security/rateLimit.js';
import { logAudit } from '../security/audit.js';

const router = express.Router();
const MAX_FAILED_ATTEMPTS = 5;
const LOCKOUT_MINUTES = 15;

router.get('/auth/me', (req, res) => {
  res.json({
    authenticated: Boolean(req.user),
    user: req.user || null,
    rememberedEmail: req.cookies?.[REMEMBER_EMAIL_COOKIE] || '',
    csrfToken: req.csrfToken
  });
});

router.post('/auth/login', authRateLimiter, (req, res) => {
  const email = String(req.body?.email || '').trim();
  const password = String(req.body?.password || '');
  const rememberMe = Boolean(req.body?.rememberMe);

  if (!email || !password) {
    return res.status(400).json({ success: false, message: 'Vui lòng nhập đầy đủ email và mật khẩu.' });
  }

  const user = db.prepare('SELECT * FROM Users WHERE lower(Email) = lower(?)').get(email);
  if (!user) {
    logAudit(req, 'LOGIN_FAILED', 'Warning', `Đăng nhập thất bại: không tìm thấy tài khoản ${email}.`, email, 'Guest');
    return res.status(401).json({ success: false, message: 'Email hoặc mật khẩu không chính xác.' });
  }

  if (user.IsActive !== 1) {
    logAudit(req, 'LOGIN_DISABLED_ACCOUNT', 'Warning', `Tài khoản ${user.Email} đang bị khóa.`, user.Email, user.Role);
    return res.status(403).json({ success: false, message: 'Tài khoản của bạn đang bị tạm khóa. Vui lòng liên hệ Quản trị viên.' });
  }

  if (user.LockoutEndUtc && new Date(user.LockoutEndUtc).getTime() > Date.now()) {
    const mins = Math.max(1, Math.ceil((new Date(user.LockoutEndUtc).getTime() - Date.now()) / 60000));
    logAudit(req, 'LOGIN_LOCKED_OUT', 'Warning', `Từ chối đăng nhập do khóa Brute-Force (${user.Email}).`, user.Email, user.Role);
    return res.status(423).json({
      success: false,
      message: `Tài khoản đang tạm khóa do nhập sai nhiều lần. Vui lòng thử lại sau ${mins} phút.`
    });
  }

  if (!verifyPassword(password, user.Password)) {
    const failedCount = (user.FailedLoginCount || 0) + 1;
    let lockoutEnd = null;
    if (failedCount >= MAX_FAILED_ATTEMPTS) {
      lockoutEnd = new Date(Date.now() + LOCKOUT_MINUTES * 60 * 1000).toISOString();
      db.prepare('UPDATE Users SET FailedLoginCount = 0, LockoutEndUtc = ? WHERE Id = ?').run(lockoutEnd, user.Id);
      logAudit(req, 'LOGIN_LOCKED_OUT', 'Critical', `Khóa tài khoản ${user.Email} ${LOCKOUT_MINUTES} phút sau ${MAX_FAILED_ATTEMPTS} lần sai mật khẩu.`, user.Email, user.Role);
      return res.status(423).json({
        success: false,
        message: `Bạn đã nhập sai quá ${MAX_FAILED_ATTEMPTS} lần. Tài khoản bị khóa tạm ${LOCKOUT_MINUTES} phút.`
      });
    }

    db.prepare('UPDATE Users SET FailedLoginCount = ? WHERE Id = ?').run(failedCount, user.Id);
    logAudit(req, 'LOGIN_FAILED', 'Warning', `Sai mật khẩu lần ${failedCount}/${MAX_FAILED_ATTEMPTS} cho ${user.Email}.`, user.Email, user.Role);
    return res.status(401).json({
      success: false,
      message: `Email hoặc mật khẩu không chính xác (còn ${MAX_FAILED_ATTEMPTS - failedCount} lần thử).`
    });
  }

  db.prepare('UPDATE Users SET FailedLoginCount = 0, LockoutEndUtc = NULL WHERE Id = ?').run(user.Id);

  // Nếu tài khoản đã bật 2FA -> yêu cầu bước 2 xác minh OTP 6 số (hoặc mã dự phòng) trước khi cấp cookie đăng nhập
  if (user.IsTwoFactorEnabled === 1 && user.TwoFactorSecret) {
    req.sessionStore.pendingLogin2fa = {
      userId: user.Id,
      email: user.Email,
      rememberMe,
      attempts: 0,
      expiresAt: Date.now() + 5 * 60 * 1000
    };
    logAudit(req, 'LOGIN_2FA_REQUIRED', 'Info', `Yêu cầu xác thực 2FA bước 2 cho ${user.Email}.`, user.Email, user.Role);
    return res.json({
      success: true,
      requiresTwoFactor: true,
      email: user.Email,
      message: 'Mật khẩu chính xác. Vui lòng nhập mã OTP 6 số từ ứng dụng Authenticator (hoặc mã dự phòng).'
    });
  }

  issueAuthCookie(req, res, user, rememberMe);
  logAudit(req, 'LOGIN_SUCCESS', 'Info', `Đăng nhập thành công (${user.Role})${rememberMe ? ' · Nhớ tài khoản' : ''}.`, user.Email, user.Role);

  return res.json({
    success: true,
    requiresTwoFactor: false,
    user: {
      id: user.Id,
      fullName: user.FullName,
      email: user.Email,
      role: user.Role,
      isTwoFactorEnabled: user.IsTwoFactorEnabled === 1
    }
  });
});

router.post('/auth/verify-2fa', authRateLimiter, (req, res) => {
  const pending = req.sessionStore.pendingLogin2fa;
  if (!pending || pending.expiresAt < Date.now()) {
    req.sessionStore.pendingLogin2fa = null;
    return res.status(401).json({
      success: false,
      expired: true,
      message: 'Phiên xác thực 2FA đã hết hạn (5 phút). Vui lòng đăng nhập lại từ đầu.'
    });
  }

  const code = String(req.body?.code || '').trim();
  if (!code) {
    return res.status(400).json({ success: false, message: 'Vui lòng nhập mã OTP 6 số hoặc mã dự phòng.' });
  }

  const user = db.prepare('SELECT * FROM Users WHERE Id = ?').get(pending.userId);
  if (!user || user.IsActive !== 1 || user.IsTwoFactorEnabled !== 1 || !user.TwoFactorSecret) {
    req.sessionStore.pendingLogin2fa = null;
    return res.status(401).json({ success: false, expired: true, message: 'Tài khoản không hợp lệ. Vui lòng đăng nhập lại.' });
  }

  const isTotpOk = verifyTotpCode(user.TwoFactorSecret, code);
  let usedBackupCode = false;
  let remainingBackupCodes = null;

  if (!isTotpOk) {
    const backupCheck = verifyAndConsumeBackupCode(user.BackupCodesHash, code);
    if (backupCheck.valid) {
      usedBackupCode = true;
      remainingBackupCodes = backupCheck.remainingCount;
      db.prepare('UPDATE Users SET BackupCodesHash = ? WHERE Id = ?').run(backupCheck.remainingJson, user.Id);
      logAudit(
        req,
        'LOGIN_2FA_BACKUP_USED',
        'Warning',
        `Đăng nhập bằng mã dự phòng 2FA (${user.Email}, còn lại ${backupCheck.remainingCount} mã).`,
        user.Email,
        user.Role
      );
    } else {
      pending.attempts += 1;
      if (pending.attempts >= MAX_FAILED_ATTEMPTS) {
        req.sessionStore.pendingLogin2fa = null;
        logAudit(
          req,
          'LOGIN_2FA_FAILED',
          'Critical',
          `Hủy phiên đăng nhập ${user.Email} do nhập sai mã 2FA quá ${MAX_FAILED_ATTEMPTS} lần.`,
          user.Email,
          user.Role
        );
        return res.status(401).json({
          success: false,
          expired: true,
          message: `Bạn đã nhập sai mã 2FA quá ${MAX_FAILED_ATTEMPTS} lần. Phiên xác thực đã bị hủy, vui lòng đăng nhập lại.`
        });
      }

      logAudit(
        req,
        'LOGIN_2FA_FAILED',
        'Warning',
        `Sai mã 2FA lần ${pending.attempts}/${MAX_FAILED_ATTEMPTS} cho ${user.Email}.`,
        user.Email,
        user.Role
      );
      return res.status(401).json({
        success: false,
        message: `Mã OTP / mã dự phòng không đúng (còn ${MAX_FAILED_ATTEMPTS - pending.attempts} lần thử).`
      });
    }
  }

  req.sessionStore.pendingLogin2fa = null;
  issueAuthCookie(req, res, user, pending.rememberMe);
  logAudit(
    req,
    'LOGIN_2FA_SUCCESS',
    'Info',
    `Xác thực 2FA thành công và đăng nhập (${user.Role})${usedBackupCode ? ' [Backup Code]' : ' [TOTP]'}.`,
    user.Email,
    user.Role
  );

  return res.json({
    success: true,
    usedBackupCode,
    remainingBackupCodes,
    user: {
      id: user.Id,
      fullName: user.FullName,
      email: user.Email,
      role: user.Role,
      isTwoFactorEnabled: true
    }
  });
});

router.post('/auth/register', authRateLimiter, (req, res) => {
  const fullName = String(req.body?.fullName || '').trim();
  const email = String(req.body?.email || '').trim();
  const password = String(req.body?.password || '');
  const confirmPassword = String(req.body?.confirmPassword || '');

  if (fullName.length < 2 || fullName.length > 120) {
    return res.status(400).json({ success: false, message: 'Họ tên phải từ 2 đến 120 ký tự.' });
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return res.status(400).json({ success: false, message: 'Địa chỉ email không hợp lệ.' });
  }
  const pwdError = validateStrongPassword(password);
  if (pwdError) {
    return res.status(400).json({ success: false, message: pwdError });
  }
  if (password !== confirmPassword) {
    return res.status(400).json({ success: false, message: 'Mật khẩu xác nhận không khớp.' });
  }

  const existing = db.prepare('SELECT Id FROM Users WHERE lower(Email) = lower(?)').get(email);
  if (existing) {
    return res.status(409).json({ success: false, message: 'Email này đã được đăng ký.' });
  }

  const id = crypto.randomUUID();
  const nowIso = new Date().toISOString();
  const hashed = hashPassword(password);
  db.prepare(`
    INSERT INTO Users (Id, FullName, Email, Password, Role, CreatedAt, PasswordChangedAt, IsTwoFactorEnabled, IsActive)
    VALUES (?, ?, ?, ?, 'Customer', ?, ?, 0, 1)
  `).run(id, fullName, email, hashed, nowIso, nowIso);
  db.prepare('INSERT INTO PasswordHistories (UserId, PasswordHash, CreatedAt) VALUES (?, ?, ?)').run(id, hashed, nowIso);

  const created = db.prepare('SELECT * FROM Users WHERE Id = ?').get(id);
  issueAuthCookie(req, res, created, false);
  logAudit(req, 'USER_REGISTERED', 'Info', `Đăng ký tài khoản khách hàng mới: ${email}.`, email, 'Customer');

  return res.status(201).json({
    success: true,
    user: { id: created.Id, fullName: created.FullName, email: created.Email, role: created.Role, isTwoFactorEnabled: false }
  });
});

router.post('/auth/logout', (req, res) => {
  if (req.user) {
    logAudit(req, 'LOGOUT', 'Info', `Đăng xuất tài khoản ${req.user.email}.`);
  }
  clearAuthCookie(res);
  res.json({ success: true });
});

router.get('/account/portal', requireAuth, async (req, res) => {
  const user = db.prepare('SELECT * FROM Users WHERE Id = ?').get(req.user.id);
  if (!user) return res.status(404).json({ success: false, message: 'Không tìm thấy tài khoản.' });

  const orders = db
    .prepare('SELECT * FROM Orders WHERE lower(UserEmail) = lower(?) ORDER BY CreatedAt DESC, OrderId DESC')
    .all(user.Email)
    .map((o) => {
      const items = db.prepare('SELECT * FROM OrderItems WHERE OrderId = ?').all(o.OrderId);
      const subtotal = items.reduce((s, i) => s + i.Price * i.Quantity, 0);
      const discountAmount = Number(o.DiscountAmount || 0);
      const total = Math.max(0, subtotal - discountAmount);
      return {
        orderId: o.OrderId,
        customerName: o.CustomerName,
        phone: o.Phone,
        address: o.Address,
        tableNumber: o.TableNumber || '',
        paymentMethod: o.PaymentMethod,
        status: o.Status,
        voucherCode: o.VoucherCode || '',
        discountAmount,
        subtotal,
        vnpayTransactionNo: o.VnPayTransactionNo,
        paidAt: o.PaidAt,
        createdAt: o.CreatedAt,
        total,
        items: items.map((i) => ({ productId: i.ProductId, name: i.Name, price: i.Price, quantity: i.Quantity, total: i.Price * i.Quantity }))
      };
    });

  const reservations = db
    .prepare('SELECT * FROM TableReservations WHERE lower(UserEmail) = lower(?) ORDER BY CreatedAt DESC, Id DESC')
    .all(user.Email)
    .map((r) => ({
      id: r.Id,
      tableNumber: r.TableNumber,
      tableName: r.TableName,
      tableArea: r.TableArea,
      customerName: r.CustomerName,
      phone: r.Phone,
      guestCount: r.GuestCount,
      reservationTime: r.ReservationTime,
      note: r.Note,
      status: r.Status,
      createdAt: r.CreatedAt
    }));

  const completedOrders = orders.filter((o) => o.status.includes('Hoàn thành') || o.status.includes('Đã thanh toán'));
  const validOrders = orders.filter((o) => !o.status.toLowerCase().includes('hủy'));
  const totalSpent = validOrders.reduce((s, o) => s + o.total, 0);
  const membership = computeMembershipProfile(validOrders.length, totalSpent);
  const rewardPoints = membership.rewardPoints;
  const memberTier = membership.currentTier.name;
  const daysSincePasswordChange = Math.max(0, Math.floor((Date.now() - new Date(user.PasswordChangedAt).getTime()) / (24 * 3600 * 1000)));
  const activeReservationsCount = reservations.filter((r) => r.status !== 'Đã hủy' && r.status !== 'Hoàn thành').length;

  let pendingSetup = null;
  if (user.IsTwoFactorEnabled !== 1 && req.sessionStore.pending2faSecret) {
    const secret = req.sessionStore.pending2faSecret;
    const uri = buildOtpAuthUri(user.Email, secret);
    pendingSetup = {
      secretKey: secret,
      qrDataUri: await generateQrDataUri(uri)
    };
  }

  return res.json({
    user: {
      id: user.Id,
      fullName: user.FullName,
      email: user.Email,
      role: user.Role,
      createdAt: user.CreatedAt,
      passwordChangedAt: user.PasswordChangedAt,
      isTwoFactorEnabled: user.IsTwoFactorEnabled === 1
    },
    memberTier,
    membership,
    rewardPoints,
    totalOrdersCount: orders.length,
    validOrdersCount: validOrders.length,
    completedOrdersCount: completedOrders.length,
    totalSpent,
    daysSincePasswordChange,
    activeReservationsCount,
    orders,
    reservations,
    vouchers: buildMemberVouchers(validOrders.length, totalSpent),
    pending2fa: pendingSetup
  });
});

router.post('/account/profile', requireAuth, (req, res) => {
  const fullName = String(req.body?.fullName || '').trim();
  if (fullName.length < 2 || fullName.length > 120) {
    return res.status(400).json({ success: false, message: 'Họ tên phải từ 2 đến 120 ký tự.' });
  }
  db.prepare('UPDATE Users SET FullName = ? WHERE Id = ?').run(fullName, req.user.id);
  const updated = db.prepare('SELECT * FROM Users WHERE Id = ?').get(req.user.id);
  issueAuthCookie(req, res, updated, Boolean(req.cookies?.[REMEMBER_EMAIL_COOKIE]));
  logAudit(req, 'PROFILE_UPDATED', 'Info', `Cập nhật họ tên thành "${fullName}".`);
  return res.json({ success: true, message: 'Đã cập nhật thông tin tài khoản.', fullName });
});

router.post('/account/password', requireAuth, (req, res) => {
  const currentPassword = String(req.body?.currentPassword || '');
  const newPassword = String(req.body?.newPassword || '');
  const confirmPassword = String(req.body?.confirmPassword || '');

  const user = db.prepare('SELECT * FROM Users WHERE Id = ?').get(req.user.id);
  if (!user || !verifyPassword(currentPassword, user.Password)) {
    return res.status(400).json({ success: false, message: 'Mật khẩu hiện tại không đúng.' });
  }

  const pwdErr = validateStrongPassword(newPassword);
  if (pwdErr) return res.status(400).json({ success: false, message: pwdErr });
  if (newPassword !== confirmPassword) {
    return res.status(400).json({ success: false, message: 'Mật khẩu xác nhận không khớp.' });
  }

  // Kiểm tra 5 mật khẩu gần nhất
  const histories = db
    .prepare('SELECT PasswordHash FROM PasswordHistories WHERE UserId = ? ORDER BY Id DESC LIMIT 5')
    .all(user.Id);
  if (histories.some((h) => verifyPassword(newPassword, h.PasswordHash))) {
    return res.status(400).json({
      success: false,
      message: 'Không được sử dụng lại 5 mật khẩu gần nhất để đảm bảo an toàn.'
    });
  }

  const newHash = hashPassword(newPassword);
  const nowIso = new Date().toISOString();
  db.prepare('UPDATE Users SET Password = ?, PasswordChangedAt = ? WHERE Id = ?').run(newHash, nowIso, user.Id);
  db.prepare('INSERT INTO PasswordHistories (UserId, PasswordHash, CreatedAt) VALUES (?, ?, ?)').run(user.Id, newHash, nowIso);
  logAudit(req, 'PASSWORD_CHANGED', 'Info', `Đổi mật khẩu thành công cho ${user.Email}.`);
  return res.json({ success: true, message: 'Đổi mật khẩu thành công!' });
});

router.post('/account/2fa/start', requireAuth, async (req, res) => {
  const secret = generateSecretKey();
  req.sessionStore.pending2faSecret = secret;
  const uri = buildOtpAuthUri(req.user.email, secret);
  const qrDataUri = await generateQrDataUri(uri);
  return res.json({
    success: true,
    secretKey: secret,
    qrDataUri,
    message: 'Quét mã QR bằng Google Authenticator rồi nhập mã 6 số để xác minh bật 2FA.'
  });
});

router.post('/account/2fa/verify', requireAuth, (req, res) => {
  const code = String(req.body?.code || '').trim();
  const secret = req.sessionStore.pending2faSecret;
  if (!secret) {
    return res.status(400).json({ success: false, message: 'Vui lòng bấm "Thiết lập 2FA" để tạo mã QR trước.' });
  }
  if (!verifyTotpCode(secret, code)) {
    logAudit(req, '2FA_SETUP_VERIFY_FAILED', 'Warning', `Xác minh mã OTP bật 2FA thất bại cho ${req.user.email}.`);
    return res.status(400).json({ success: false, message: 'Mã OTP 6 số chưa chính xác hoặc đã hết hạn. Vui lòng thử lại!' });
  }

  const backupCodes = generateBackupCodes(6);
  db.prepare('UPDATE Users SET IsTwoFactorEnabled = 1, TwoFactorSecret = ?, BackupCodesHash = ? WHERE Id = ?').run(
    secret,
    hashBackupCodes(backupCodes),
    req.user.id
  );
  req.sessionStore.pending2faSecret = null;
  logAudit(req, '2FA_ENABLED', 'Info', `Đã xác minh OTP và bật 2FA thành công cho ${req.user.email}.`);

  return res.json({
    success: true,
    backupCodes,
    message: 'Đã xác minh thành công và bật xác thực 2 lớp (TOTP 2FA)!'
  });
});

router.post('/account/2fa/disable', requireAuth, (req, res) => {
  db.prepare('UPDATE Users SET IsTwoFactorEnabled = 0, TwoFactorSecret = NULL, BackupCodesHash = NULL WHERE Id = ?').run(req.user.id);
  req.sessionStore.pending2faSecret = null;
  logAudit(req, '2FA_DISABLED', 'Warning', `Đã tắt 2FA cho tài khoản ${req.user.email}.`);
  return res.json({ success: true, message: 'Đã tắt xác thực 2 lớp (2FA).' });
});

export default router;
