import fs from 'node:fs';
import path from 'node:path';
import { BACKEND_ROOT } from '../config.js';
import { db } from '../db.js';

const LOG_DIR = path.join(BACKEND_ROOT, 'logs');
fs.mkdirSync(LOG_DIR, { recursive: true });

let ioInstance = null;

export function setAuditSocketIo(io) {
  ioInstance = io;
}

export function getClientIp(req) {
  if (!req) return '127.0.0.1';
  const cfIp = req.headers?.['cf-connecting-ip'];
  if (typeof cfIp === 'string' && cfIp.trim()) {
    return cfIp.trim();
  }
  const forwarded = req.headers?.['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.trim()) {
    return forwarded.split(',')[0].trim();
  }
  let ip = req.ip || req.socket?.remoteAddress || '127.0.0.1';
  if (ip.startsWith('::ffff:')) {
    ip = ip.slice(7);
  }
  if (ip === '::1') ip = '127.0.0.1';
  return ip;
}

export function formatUtcShort(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n) => String(n).padStart(2, '0');
  return `${pad(d.getUTCDate())}/${pad(d.getUTCMonth() + 1)} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())}`;
}

export function logAudit(req, eventType, severity, details, userEmailOverride = null, userRoleOverride = null) {
  const email = userEmailOverride || req?.user?.email || 'Anonymous';
  const role = userRoleOverride || req?.user?.role || 'Guest';
  const ip = getClientIp(req);
  const ua = String(req?.headers?.['user-agent'] || 'Unknown').slice(0, 300);
  const reqPath = String(req?.originalUrl || req?.path || '').slice(0, 300);
  const method = String(req?.method || '').slice(0, 16);
  const safeDetails = String(details || '').slice(0, 1000);
  const timestampUtc = new Date().toISOString();

  let insertedId = 0;
  try {
    const stmt = db.prepare(`
      INSERT INTO SecurityAuditLogs
        (TimestampUtc, EventType, Severity, UserEmail, UserRole, IpAddress, UserAgent, RequestPath, HttpMethod, Details)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const info = stmt.run(timestampUtc, eventType, severity, email, role, ip, ua, reqPath, method, safeDetails);
    insertedId = Number(info.lastInsertRowid || 0);
  } catch {
    // ignore db error
  }

  try {
    const dayTag = timestampUtc.slice(0, 10).replace(/-/g, '');
    const filePath = path.join(LOG_DIR, `security-${dayTag}.jsonl`);
    fs.appendFileSync(
      filePath,
      JSON.stringify({
        id: insertedId,
        timestampUtc,
        eventType,
        severity,
        userEmail: email,
        userRole: role,
        ipAddress: ip,
        userAgent: ua,
        requestPath: reqPath,
        httpMethod: method,
        details: safeDetails
      }) + '\n',
      'utf8'
    );
  } catch {
    // ignore file error
  }

  if (ioInstance) {
    ioInstance.to('admins').emit('AuditLogAdded', {
      id: insertedId,
      timestampUtc: formatUtcShort(timestampUtc),
      severity,
      eventType,
      userEmail: email,
      userRole: role,
      ipAddress: ip,
      details: safeDetails
    });
  }
}

export function getPagedAuditLogs({ page = 1, pageSize = 15, severity = '', eventType = '' } = {}) {
  const safeSize = Math.max(5, Math.min(100, Number(pageSize) || 15));
  const where = [];
  const params = [];
  if (severity && severity.trim()) {
    where.push('Severity = ?');
    params.push(severity.trim());
  }
  if (eventType && eventType.trim()) {
    where.push('EventType = ?');
    params.push(eventType.trim());
  }
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const totalCount = db.prepare(`SELECT COUNT(*) AS cnt FROM SecurityAuditLogs ${whereSql}`).get(...params).cnt;
  const totalPages = Math.max(1, Math.ceil(totalCount / safeSize));
  const currentPage = Math.max(1, Math.min(totalPages, Number(page) || 1));
  const offset = (currentPage - 1) * safeSize;

  const items = db
    .prepare(`SELECT * FROM SecurityAuditLogs ${whereSql} ORDER BY Id DESC LIMIT ? OFFSET ?`)
    .all(...params, safeSize, offset);

  return { items, totalCount, currentPage, totalPages, pageSize: safeSize };
}
