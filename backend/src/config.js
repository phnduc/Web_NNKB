import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
export const BACKEND_ROOT = path.resolve(__dirname, '..');

function readJsonSafe(filePath) {
  try {
    if (!fs.existsSync(filePath)) return {};
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch {
    return {};
  }
}

export function loadConfig() {
  const base = readJsonSafe(path.join(BACKEND_ROOT, 'config.json'));
  const local = readJsonSafe(path.join(BACKEND_ROOT, 'config.local.json'));

  const vnpay = {
    ...(base.vnpay || {}),
    ...(local.vnpay || {})
  };
  if (process.env.VNPAY_TMN_CODE) vnpay.tmnCode = process.env.VNPAY_TMN_CODE;
  if (process.env.VNPAY_HASH_SECRET) vnpay.hashSecret = process.env.VNPAY_HASH_SECRET;
  if (process.env.VNPAY_RETURN_URL) vnpay.returnUrl = process.env.VNPAY_RETURN_URL;

  const coffeeAi = {
    ...(base.coffeeAi || {}),
    ...(local.coffeeAi || {})
  };
  if (process.env.COFFEE_AI_API_KEY) coffeeAi.apiKey = process.env.COFFEE_AI_API_KEY;
  if (process.env.COFFEE_AI_MODEL) coffeeAi.model = process.env.COFFEE_AI_MODEL;
  if (process.env.COFFEE_AI_PROVIDER) coffeeAi.provider = process.env.COFFEE_AI_PROVIDER;

  const bankTransfer = {
    ...(base.bankTransfer || {}),
    ...(local.bankTransfer || {})
  };
  if (process.env.BANK_CODE) bankTransfer.bankCode = process.env.BANK_CODE;
  if (process.env.BANK_NAME) bankTransfer.bankName = process.env.BANK_NAME;
  if (process.env.BANK_BIN) bankTransfer.bankBin = process.env.BANK_BIN;
  if (process.env.BANK_ACCOUNT_NUMBER) bankTransfer.accountNumber = process.env.BANK_ACCOUNT_NUMBER;
  if (process.env.BANK_ACCOUNT_NAME) bankTransfer.accountName = process.env.BANK_ACCOUNT_NAME;
  if (process.env.SEPAY_WEBHOOK_API_KEY) bankTransfer.sepayWebhookApiKey = process.env.SEPAY_WEBHOOK_API_KEY;

  return {
    port: Number(process.env.PORT || local.port || base.port || 5126),
    frontendOrigin: process.env.FRONTEND_ORIGIN || local.frontendOrigin || base.frontendOrigin || '',
    vnpay,
    bankTransfer,
    coffeeAi
  };
}
