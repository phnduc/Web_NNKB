import crypto from 'node:crypto';
import QRCode from 'qrcode';
import { loadConfig } from '../config.js';

function tlv(tag, value) {
  const str = String(value ?? '');
  const len = String(Buffer.byteLength(str, 'utf8')).padStart(2, '0');
  return `${tag}${len}${str}`;
}

function crc16CcittFalse(str) {
  let crc = 0xffff;
  const buf = Buffer.from(str, 'utf8');
  for (const byte of buf) {
    crc ^= byte << 8;
    for (let i = 0; i < 8; i++) {
      if ((crc & 0x8000) !== 0) {
        crc = ((crc << 1) ^ 0x1021) & 0xffff;
      } else {
        crc = (crc << 1) & 0xffff;
      }
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}

/**
 * Tạo chuỗi chuẩn EMVCo / NAPAS VietQR (QRIBFTTA - Chuyển nhanh 247 đến số tài khoản).
 * MB Bank BIN mặc định: 970422.
 */
export function buildVietQrEmvString({ bankBin = '970422', accountNumber, amount, memo }) {
  const cleanAcc = String(accountNumber || '').replace(/\s+/g, '');
  const cleanMemo = String(memo || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .replace(/[^A-Za-z0-9 \-_.]/g, '')
    .slice(0, 50)
    .trim();

  const beneficiary = tlv('00', bankBin) + tlv('01', cleanAcc);
  const merchantAccountInfo = tlv('00', 'A000000727') + tlv('01', beneficiary) + tlv('02', 'QRIBFTTA');

  const roundedAmount = Math.max(0, Math.round(Number(amount || 0)));
  let payload =
    tlv('00', '01') +
    tlv('01', roundedAmount > 0 ? '12' : '11') +
    tlv('38', merchantAccountInfo) +
    tlv('53', '704');

  if (roundedAmount > 0) {
    payload += tlv('54', String(roundedAmount));
  }

  payload += tlv('58', 'VN');

  if (cleanMemo) {
    payload += tlv('62', tlv('08', cleanMemo));
  }

  payload += '6304';
  return payload + crc16CcittFalse(payload);
}

export function getBankTransferConfig() {
  const cfg = loadConfig().bankTransfer || {};
  return {
    bankCode: cfg.bankCode || 'MB',
    bankName: cfg.bankName || 'MB Bank (Ngân hàng Quân Đội)',
    bankBin: cfg.bankBin || '970422',
    accountNumber: String(cfg.accountNumber || '').trim(),
    accountName: String(cfg.accountName || '').trim(),
    transferPrefix: String(cfg.transferPrefix || 'CAFENANG DH').trim(),
    sepayWebhookApiKey: String(cfg.sepayWebhookApiKey || '').trim()
  };
}

export async function buildOrderVietQrInfo(orderId, totalAmount) {
  const bank = getBankTransferConfig();
  const isConfigured =
    Boolean(bank.accountNumber) &&
    !bank.accountNumber.toUpperCase().includes('DIEN_SO_TAI_KHOAN');
  const transferContent = `${bank.transferPrefix}${orderId}`.replace(/\s+/g, ' ').trim();
  const effectiveAccount = isConfigured ? bank.accountNumber : '0000000000';
  const emvPayload = buildVietQrEmvString({
    bankBin: bank.bankBin,
    accountNumber: effectiveAccount,
    amount: totalAmount,
    memo: transferContent
  });
  const qrDataUri = await QRCode.toDataURL(emvPayload, { margin: 1, width: 250 });

  return {
    bankCode: bank.bankCode,
    bankName: bank.bankName,
    bankBin: bank.bankBin,
    accountNumber: bank.accountNumber || 'Chưa cấu hình STK',
    accountName: bank.accountName || 'COFFEE NANG',
    amount: Math.max(0, Math.round(Number(totalAmount || 0))),
    transferContent,
    isConfigured,
    qrDataUri
  };
}

export function verifySePayWebhookAuth(req, expectedKey) {
  if (!expectedKey) return false;
  const authHeader = String(req.headers?.authorization || '').trim();
  // SePay gửi header dạng: "Apikey YOUR_SECRET_KEY" (hoặc "Bearer YOUR_SECRET_KEY")
  const match = authHeader.match(/^(?:Apikey|Bearer)\s+(.+)$/i);
  if (!match) return false;
  const received = Buffer.from(match[1].trim(), 'utf8');
  const expected = Buffer.from(expectedKey.trim(), 'utf8');
  return received.length === expected.length && crypto.timingSafeEqual(received, expected);
}
