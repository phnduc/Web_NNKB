import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { BACKEND_ROOT } from '../config.js';
import { db } from '../db.js';

const KEY_FILE = path.join(BACKEND_ROOT, 'data', 'session-secret.key');
fs.mkdirSync(path.dirname(KEY_FILE), { recursive: true });

function loadOrCreateSecret() {
  if (fs.existsSync(KEY_FILE)) {
    const val = fs.readFileSync(KEY_FILE, 'utf8').trim();
    if (val.length >= 32) return val;
  }
  const secret = crypto.randomBytes(48).toString('hex');
  fs.writeFileSync(KEY_FILE, secret, { mode: 0o600 });
  return secret;
}

const SESSION_SECRET = loadOrCreateSecret();
export const AUTH_COOKIE_NAME = 'CafeWeb.Auth';
export const REMEMBER_EMAIL_COOKIE = 'CafeWeb.RememberEmail';
export const SID_COOKIE_NAME = 'CafeWeb.Sid';
export const CSRF_COOKIE_NAME = 'CafeWeb.Csrf';

// In-memory cart & guest pending order store keyed by signed session ID
const sessionStore = new Map();

export function getOrCreateSessionId(req, res) {
  let sid = req.cookies?.[SID_COOKIE_NAME];
  if (!sid || !/^[a-f0-9]{32}$/.test(sid)) {
    sid = crypto.randomBytes(16).toString('hex');
    if (res) {
      res.cookie(SID_COOKIE_NAME, sid, {
        httpOnly: true,
        sameSite: 'lax',
        secure: req.secure || req.headers['x-forwarded-proto'] === 'https',
        maxAge: 24 * 60 * 60 * 1000
      });
    }
  }
  if (!sessionStore.has(sid)) {
    sessionStore.set(sid, { cart: [], guestPendingOrder: null, pending2faSecret: null });
  }
  return { sid, store: sessionStore.get(sid) };
}

export function signToken(payloadObj) {
  const payloadB64 = Buffer.from(JSON.stringify(payloadObj)).toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(payloadB64).digest('base64url');
  return `${payloadB64}.${sig}`;
}

export function verifyToken(token) {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payloadB64, sig] = parts;
  const expected = crypto.createHmac('sha256', SESSION_SECRET).update(payloadB64).digest('base64url');
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8'));
    if (parsed.exp && parsed.exp < Date.now()) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function issueAuthCookie(req, res, user, rememberMe = false) {
  const maxAgeMs = rememberMe ? 14 * 24 * 60 * 60 * 1000 : 30 * 60 * 1000;
  const token = signToken({
    id: user.Id,
    email: user.Email,
    fullName: user.FullName,
    role: user.Role,
    exp: Date.now() + maxAgeMs
  });
  const isSecure = req.secure || req.headers['x-forwarded-proto'] === 'https';

  res.cookie(AUTH_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: isSecure,
    maxAge: maxAgeMs
  });

  if (rememberMe) {
    res.cookie(REMEMBER_EMAIL_COOKIE, user.Email, {
      httpOnly: true,
      sameSite: 'lax',
      secure: isSecure,
      maxAge: 30 * 24 * 60 * 60 * 1000
    });
  } else {
    res.clearCookie(REMEMBER_EMAIL_COOKIE);
  }
}

export function clearAuthCookie(res) {
  res.clearCookie(AUTH_COOKIE_NAME);
}

export function attachAuthMiddleware(req, res, next) {
  // Đảm bảo có CSRF token cookie (double-submit pattern chống CSRF)
  let csrfToken = req.cookies?.[CSRF_COOKIE_NAME];
  if (!csrfToken || !/^[a-f0-9]{32}$/.test(csrfToken)) {
    csrfToken = crypto.randomBytes(16).toString('hex');
    res.cookie(CSRF_COOKIE_NAME, csrfToken, {
      httpOnly: false, // JS frontend đọc để gắn header X-CSRF-Token
      sameSite: 'lax',
      secure: req.secure || req.headers['x-forwarded-proto'] === 'https',
      maxAge: 24 * 60 * 60 * 1000
    });
  }
  req.csrfToken = csrfToken;

  const { sid, store } = getOrCreateSessionId(req, res);
  req.sessionId = sid;
  req.sessionStore = store;

  const authCookie = req.cookies?.[AUTH_COOKIE_NAME];
  const decoded = verifyToken(authCookie);
  if (decoded?.id) {
    const dbUser = db.prepare('SELECT Id, FullName, Email, Role, IsActive, IsTwoFactorEnabled, PasswordChangedAt FROM Users WHERE Id = ?').get(decoded.id);
    if (dbUser && dbUser.IsActive === 1) {
      req.user = {
        id: dbUser.Id,
        fullName: dbUser.FullName,
        email: dbUser.Email,
        role: dbUser.Role,
        isTwoFactorEnabled: dbUser.IsTwoFactorEnabled === 1,
        passwordChangedAt: dbUser.PasswordChangedAt
      };
    }
  }
  next();
}

export function csrfProtectionMiddleware(req, res, next) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
    return next();
  }
  const cookieToken = req.cookies?.[CSRF_COOKIE_NAME];
  const headerToken = req.headers['x-csrf-token'];
  if (!cookieToken || !headerToken || cookieToken !== headerToken) {
    return res.status(403).json({
      success: false,
      message: 'Thiếu hoặc sai Anti-CSRF Token. Vui lòng tải lại trang và thử lại.'
    });
  }
  return next();
}

export function requireAuth(req, res, next) {
  if (!req.user) {
    return res.status(401).json({ success: false, message: 'Vui lòng đăng nhập để tiếp tục.' });
  }
  return next();
}

export function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ success: false, message: 'Vui lòng đăng nhập để tiếp tục.' });
    }
    if (!roles.includes(req.user.role)) {
      return res.status(403).json({ success: false, message: 'Bạn không có quyền truy cập chức năng này (RBAC).' });
    }
    return next();
  };
}
