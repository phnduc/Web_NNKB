import { db } from '../db.js';
import { getClientIp, logAudit } from './audit.js';

const WAF_RULES = [
  {
    name: 'SQL_INJECTION',
    regex: /(?:\b(?:union\s+select|select\s+.+\s+from|drop\s+table|insert\s+into|delete\s+from|exec\s*\(|sleep\s*\()\b|(?:'|\")\s*(?:or|and)\s+\d+\s*=\s*\d+|--\s*$|;\s*drop\s+)/i
  },
  {
    name: 'XSS_ATTACK',
    regex: /(?:<\s*script\b|javascript\s*:|on(?:error|load|click|mouseover|focus)\s*=|<\s*iframe\b|<\s*svg\b[^>]*on\w+\s*=)/i
  },
  {
    name: 'PATH_TRAVERSAL',
    regex: /(?:\.\.[\/\\]|%2e%2e(?:%2f|%5c)|\/etc\/passwd|c:\\windows\\win\.ini)/i
  }
];

export function isIpBlocked(ip) {
  const row = db.prepare('SELECT * FROM BlockedIps WHERE IpAddress = ?').get(ip);
  if (!row) return null;
  if (row.IsPermanent === 1) return row;
  if (row.ExpiresAtUtc && new Date(row.ExpiresAtUtc).getTime() > Date.now()) {
    return row;
  }
  return null;
}

export function blockIpRecord({ ipAddress, reason, durationMinutes = 60, isPermanent = false, blockedBy = 'WAF-AutoBan', req = null }) {
  const nowIso = new Date().toISOString();
  const expiresIso = isPermanent ? null : new Date(Date.now() + durationMinutes * 60 * 1000).toISOString();
  const existing = db.prepare('SELECT * FROM BlockedIps WHERE IpAddress = ?').get(ipAddress);

  if (existing) {
    db.prepare(`
      UPDATE BlockedIps
      SET Reason = ?, BlockedAtUtc = ?, ExpiresAtUtc = ?, ViolationCount = ViolationCount + 1, IsPermanent = ?, BlockedBy = ?
      WHERE IpAddress = ?
    `).run(reason, nowIso, expiresIso, isPermanent ? 1 : 0, blockedBy, ipAddress);
  } else {
    db.prepare(`
      INSERT INTO BlockedIps (IpAddress, Reason, BlockedAtUtc, ExpiresAtUtc, ViolationCount, IsPermanent, BlockedBy)
      VALUES (?, ?, ?, ?, 1, ?, ?)
    `).run(ipAddress, reason, nowIso, expiresIso, isPermanent ? 1 : 0, blockedBy);
  }

  logAudit(req, 'WAF_IP_BLOCKED', 'Critical', `Chặn IP ${ipAddress}: ${reason} (${isPermanent ? 'Vĩnh viễn' : `${durationMinutes} phút`}).`);
}

export function unblockIpRecord(id, req = null) {
  const existing = db.prepare('SELECT * FROM BlockedIps WHERE Id = ?').get(id);
  if (!existing) return false;
  db.prepare('DELETE FROM BlockedIps WHERE Id = ?').run(id);
  logAudit(req, 'WAF_IP_UNBLOCKED', 'Info', `Gỡ chặn IP ${existing.IpAddress}.`);
  return true;
}

export function wafMiddleware(req, res, next) {
  const ip = getClientIp(req);

  // Cho phép Admin vào quản lý WAF nếu tự lỡ không bị block; kiểm tra blacklist trước
  const blocked = isIpBlocked(ip);
  if (blocked) {
    logAudit(req, 'WAF_BLOCKED_IP_DENIED', 'Warning', `Từ chối request từ IP đang bị chặn (${ip}): ${blocked.Reason}`);
    return res.status(403).json({
      success: false,
      message: 'Địa chỉ IP của bạn đang bị tường lửa WAF tạm chặn do hành vi bất thường.'
    });
  }

  // Không quét nội dung trang tĩnh / socket.io handshake thuần
  const rawQuery = req.originalUrl || '';
  const bodyStr = req.body && typeof req.body === 'object' ? JSON.stringify(req.body) : '';
  let decodedQuery = rawQuery;
  try {
    decodedQuery = decodeURIComponent(rawQuery);
  } catch {
    decodedQuery = rawQuery;
  }

  const inspectText = `${decodedQuery}\n${bodyStr}`;
  for (const rule of WAF_RULES) {
    if (rule.regex.test(inspectText)) {
      logAudit(
        req,
        `WAF_${rule.name}`,
        'Critical',
        `WAF chặn tấn công ${rule.name} từ IP ${ip} tại ${req.method} ${req.path}.`
      );
      return res.status(403).json({
        success: false,
        code: `WAF_${rule.name}`,
        message: `Yêu cầu bị tường lửa ứng dụng (WAF) chặn vì phát hiện dấu hiệu ${rule.name}.`
      });
    }
  }

  return next();
}
