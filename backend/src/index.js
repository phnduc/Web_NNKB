import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import cookieParser from 'cookie-parser';
import { Server as SocketIOServer } from 'socket.io';
import { BACKEND_ROOT, loadConfig } from './config.js';
import { initDatabase } from './db.js';
import { securityHeadersMiddleware } from './security/headers.js';
import { wafMiddleware } from './security/waf.js';
import { globalRateLimiter } from './security/rateLimit.js';
import { attachAuthMiddleware, csrfProtectionMiddleware } from './security/auth.js';
import { setAuditSocketIo } from './security/audit.js';
import { attachRealtime } from './realtime.js';

import authRouter from './routes/auth.js';
import productsRouter from './routes/products.js';
import createCartRouter, { createSePayWebhookHandler } from './routes/cart.js';
import createOrdersRouter from './routes/orders.js';
import createReservationsRouter from './routes/reservations.js';
import createAiRouter from './routes/ai.js';
import createAdminRouter from './routes/admin.js';

initDatabase();

const cfg = loadConfig();
const app = express();
const server = http.createServer(app);
const io = new SocketIOServer(server, {
  cors: {
    origin: true,
    credentials: true
  }
});

setAuditSocketIo(io);
attachRealtime(io);

app.set('trust proxy', 1);
app.use(securityHeadersMiddleware);
app.use(cookieParser());
app.use(express.json({ limit: '8mb' }));
app.use(express.urlencoded({ extended: true, limit: '8mb' }));

// CORS cho dev server React (Vite)
app.use((req, res, next) => {
  const origin = req.headers.origin;
  if (origin && (origin === cfg.frontendOrigin || origin.startsWith('http://localhost:') || origin.startsWith('http://127.0.0.1:'))) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Access-Control-Allow-Credentials', 'true');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-CSRF-Token, X-Requested-With');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
  }
  if (req.method === 'OPTIONS') return res.sendStatus(204);
  next();
});

const uploadsDir = path.join(BACKEND_ROOT, 'data', 'uploads');
fs.mkdirSync(path.join(uploadsDir, 'products'), { recursive: true });
app.use('/api/uploads', express.static(uploadsDir, { maxAge: '7d' }));

app.use(attachAuthMiddleware);
app.use(wafMiddleware);
app.use('/api', globalRateLimiter);

// Webhook SePay gọi server-to-server (xác thực bằng header Authorization: Apikey <secret>, không dùng cookie CSRF)
app.post('/api/cart/sepay-webhook', createSePayWebhookHandler(io));

app.use('/api', csrfProtectionMiddleware);

app.get('/api/health', (req, res) => {
  res.json({ ok: true, service: 'Web_NNKB Coffee Nắng API', timestamp: new Date().toISOString() });
});

app.use('/api', authRouter);
app.use('/api/products', productsRouter);
app.use('/api/cart', createCartRouter(io));
app.use('/api/orders', createOrdersRouter(io));
app.use('/api/reservations', createReservationsRouter(io));
app.use('/api/ai', createAiRouter(io));
app.use('/api/admin', createAdminRouter(io));

// Phục vụ bản build React production (frontend/dist) khi chạy 1 cổng duy nhất
const frontendDist = path.resolve(BACKEND_ROOT, '..', 'frontend', 'dist');
if (fs.existsSync(frontendDist)) {
  app.use(express.static(frontendDist));
  app.get('*', (req, res) => {
    if (req.path.startsWith('/api/')) {
      return res.status(404).json({ success: false, message: 'Không tìm thấy endpoint.' });
    }
    return res.sendFile(path.join(frontendDist, 'index.html'));
  });
}

server.listen(cfg.port, () => {
  console.log(`☕ Coffee Nắng Backend đang chạy tại http://localhost:${cfg.port}`);
});
