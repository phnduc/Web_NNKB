import { getClientIp, logAudit } from './audit.js';

function createBucketLimiter({ name, limit, windowMs }) {
  const buckets = new Map();

  // Dọn dẹp định kỳ mỗi 2 phút tránh tràn RAM
  setInterval(() => {
    const now = Date.now();
    for (const [key, entry] of buckets.entries()) {
      if (entry.resetAt <= now) {
        buckets.delete(key);
      }
    }
  }, 120000).unref();

  return (req, res, next) => {
    const ip = getClientIp(req);
    const key = `${name}:${ip}`;
    const now = Date.now();
    let entry = buckets.get(key);
    if (!entry || entry.resetAt <= now) {
      entry = { count: 0, resetAt: now + windowMs };
      buckets.set(key, entry);
    }
    entry.count += 1;

    if (entry.count > limit) {
      const retrySec = Math.max(1, Math.ceil((entry.resetAt - now) / 1000));
      logAudit(req, 'RATE_LIMIT_EXCEEDED', 'Warning', `IP ${ip} vượt ngưỡng tần suất (${name}: ${limit}/${windowMs / 1000}s) tại ${req.path}.`);
      res.setHeader('Retry-After', String(retrySec));
      return res.status(429).json({
        success: false,
        message: `Quá nhiều yêu cầu từ địa chỉ IP của bạn. Vui lòng thử lại sau ${retrySec} giây (HTTP 429).`
      });
    }

    return next();
  };
}

export const globalRateLimiter = createBucketLimiter({ name: 'global', limit: 120, windowMs: 60_000 });
export const authRateLimiter = createBucketLimiter({ name: 'auth', limit: 8, windowMs: 60_000 });
export const aiRateLimiter = createBucketLimiter({ name: 'ai', limit: 15, windowMs: 60_000 });
