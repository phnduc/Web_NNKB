import crypto from 'node:crypto';
import QRCode from 'qrcode';
import { loadConfig } from '../config.js';
import { getClientIp } from '../security/audit.js';

const MOCK_TMN_CODE = 'CAFEMOCK';
const EPHEMERAL_MOCK_SECRET = crypto.randomBytes(32).toString('hex');

function getVnPayCfg() {
  return loadConfig().vnpay || {};
}

export function getVnPayMode() {
  const cfg = getVnPayCfg();
  const hasReal = Boolean(cfg.tmnCode && cfg.hashSecret);
  const isMock = !hasReal && cfg.useMockWhenUnconfigured !== false;
  return {
    hasReal,
    isMock,
    isConfigured: hasReal || isMock,
    effectiveTmnCode: hasReal ? cfg.tmnCode : MOCK_TMN_CODE,
    effectiveHashSecret: hasReal ? cfg.hashSecret : EPHEMERAL_MOCK_SECRET,
    cfg
  };
}

function vnpUrlEncode(val) {
  return encodeURIComponent(String(val)).replace(/%20/g, '+');
}

function buildSortedQuery(paramsObj) {
  const keys = Object.keys(paramsObj).sort();
  const parts = [];
  for (const k of keys) {
    const v = paramsObj[k];
    if (v === undefined || v === null || v === '') continue;
    parts.push(`${vnpUrlEncode(k)}=${vnpUrlEncode(v)}`);
  }
  return parts.join('&');
}

function computeHmacSha512(secret, data) {
  return crypto.createHmac('sha512', secret).update(data, 'utf8').digest('hex').toLowerCase();
}

function formatVnDate(date) {
  const vn = new Date(date.getTime() + 7 * 3600 * 1000);
  const pad = (n) => String(n).padStart(2, '0');
  return (
    `${vn.getUTCFullYear()}${pad(vn.getUTCMonth() + 1)}${pad(vn.getUTCDate())}` +
    `${pad(vn.getUTCHours())}${pad(vn.getUTCMinutes())}${pad(vn.getUTCSeconds())}`
  );
}

export function createVnPayPaymentUrl(order, req, customTxnRef = null) {
  const { isMock, effectiveTmnCode, effectiveHashSecret, cfg } = getVnPayMode();
  const origin = `${req.protocol}://${req.get('host')}`;
  const returnUrl = cfg.returnUrl || `${origin}/api/cart/vnpay-return`;

  const now = new Date();
  const expire = new Date(now.getTime() + 15 * 60 * 1000);
  const amount = Math.round(Number(order.total || 0)) * 100;
  const txnRef = customTxnRef || `${order.orderId}_${Math.floor(now.getTime() / 1000)}`;
  const orderInfo = order.orderId > 0
    ? `Thanh toan don hang ${order.orderId} - Coffee Nang`
    : 'Thanh toan don hang khach - Coffee Nang';

  const vnpParams = {
    vnp_Version: cfg.version || '2.1.0',
    vnp_Command: cfg.command || 'pay',
    vnp_TmnCode: effectiveTmnCode,
    vnp_Amount: String(amount),
    vnp_CurrCode: cfg.currCode || 'VND',
    vnp_TxnRef: txnRef,
    vnp_OrderInfo: orderInfo,
    vnp_OrderType: 'other',
    vnp_Locale: cfg.locale || 'vn',
    vnp_ReturnUrl: returnUrl,
    vnp_IpAddr: getClientIp(req),
    vnp_CreateDate: formatVnDate(now),
    vnp_ExpireDate: formatVnDate(expire)
  };

  const signData = buildSortedQuery(vnpParams);
  const secureHash = computeHmacSha512(effectiveHashSecret, signData);

  if (isMock) {
    const isLocalDev = origin.includes('localhost:5126') && !req.headers['x-forwarded-host'];
    const frontendOrigin = isLocalDev ? (loadConfig().frontendOrigin || origin) : origin;
    return `${frontendOrigin}/vnpay-mock?${signData}&vnp_SecureHash=${secureHash}`;
  }

  const baseUrl = cfg.baseUrl || 'https://sandbox.vnpayment.vn/paymentv2/vpcpay.html';
  return `${baseUrl}?${signData}&vnp_SecureHash=${secureHash}`;
}

export function createMockReturnUrl({ returnUrl, txnRef, amount, orderInfo, bankCode, responseCode }) {
  const { effectiveTmnCode, effectiveHashSecret } = getVnPayMode();
  const transactionStatus = responseCode === '00' ? '00' : '02';
  const transactionNo = responseCode === '00' ? String(Date.now()).slice(-8) : '0';

  const vnpParams = {
    vnp_Amount: String(amount),
    vnp_BankCode: bankCode || 'NCB',
    vnp_CardType: 'ATM',
    vnp_OrderInfo: orderInfo || 'Thanh toan Coffee Nang',
    vnp_PayDate: formatVnDate(new Date()),
    vnp_ResponseCode: responseCode,
    vnp_TmnCode: effectiveTmnCode,
    vnp_TransactionNo: transactionNo,
    vnp_TransactionStatus: transactionStatus,
    vnp_TxnRef: txnRef
  };

  const signData = buildSortedQuery(vnpParams);
  const secureHash = computeHmacSha512(effectiveHashSecret, signData);
  return `${returnUrl}?${signData}&vnp_SecureHash=${secureHash}`;
}

export function validateVnPaySignature(queryObj) {
  const { isConfigured, effectiveHashSecret } = getVnPayMode();
  if (!isConfigured) return false;

  const receivedHash = String(queryObj.vnp_SecureHash || '').toLowerCase();
  if (!receivedHash) return false;

  const filtered = {};
  for (const [k, v] of Object.entries(queryObj)) {
    if (!k.startsWith('vnp_') || k === 'vnp_SecureHash' || k === 'vnp_SecureHashType') continue;
    const str = String(v ?? '');
    if (str !== '') filtered[k] = str;
  }

  const signData = buildSortedQuery(filtered);
  const expectedHash = computeHmacSha512(effectiveHashSecret, signData);
  const a = Buffer.from(expectedHash, 'utf8');
  const b = Buffer.from(receivedHash, 'utf8');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export async function generateVnPayQrDataUri(payload) {
  return QRCode.toDataURL(payload, { margin: 1, width: 220 });
}
