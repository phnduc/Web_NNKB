import crypto from 'node:crypto';
import QRCode from 'qrcode';

const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

export function generateSecretKey(numBytes = 20) {
  const bytes = crypto.randomBytes(numBytes);
  let bits = 0;
  let value = 0;
  let output = '';
  for (const byte of bytes) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) {
    output += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  }
  return output;
}

function base32Decode(encoded) {
  const clean = (encoded || '').toUpperCase().replace(/[^A-Z2-7]/g, '');
  let bits = 0;
  let value = 0;
  const out = [];
  for (const ch of clean) {
    const idx = BASE32_ALPHABET.indexOf(ch);
    if (idx === -1) continue;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}

function computeTotpAt(secretBase32, counter) {
  const key = base32Decode(secretBase32);
  const msg = Buffer.alloc(8);
  msg.writeBigUInt64BE(BigInt(counter), 0);
  const hmac = crypto.createHmac('sha1', key).update(msg).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const binary =
    ((hmac[offset] & 0x7f) << 24) |
    ((hmac[offset + 1] & 0xff) << 16) |
    ((hmac[offset + 2] & 0xff) << 8) |
    (hmac[offset + 3] & 0xff);
  return String(binary % 1000000).padStart(6, '0');
}

export function verifyTotpCode(secretBase32, code, windowSteps = 1) {
  const cleanCode = String(code || '').replace(/\s+/g, '');
  if (!/^\d{6}$/.test(cleanCode) || !secretBase32) {
    return false;
  }
  const nowCounter = Math.floor(Date.now() / 1000 / 30);
  for (let delta = -windowSteps; delta <= windowSteps; delta++) {
    const expected = computeTotpAt(secretBase32, nowCounter + delta);
    if (crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(cleanCode))) {
      return true;
    }
  }
  return false;
}

export function buildOtpAuthUri(email, secretBase32, issuer = 'CoffeeNang') {
  const label = encodeURIComponent(`${issuer}:${email}`);
  return `otpauth://totp/${label}?secret=${encodeURIComponent(secretBase32)}&issuer=${encodeURIComponent(issuer)}&algorithm=SHA1&digits=6&period=30`;
}

export async function generateQrDataUri(text) {
  return QRCode.toDataURL(text, { margin: 1, width: 220 });
}

export function generateBackupCodes(count = 6) {
  const codes = [];
  for (let i = 0; i < count; i++) {
    const raw = crypto.randomBytes(4).toString('hex').toUpperCase();
    codes.push(`${raw.slice(0, 4)}-${raw.slice(4, 8)}`);
  }
  return codes;
}

export function hashBackupCodes(codes) {
  return JSON.stringify(
    codes.map((c) => crypto.createHash('sha256').update(c.trim().toUpperCase()).digest('hex'))
  );
}

export function verifyAndConsumeBackupCode(storedHashJson, inputCode) {
  const clean = String(inputCode || '').trim().toUpperCase();
  if (!clean || !storedHashJson) {
    return { valid: false, remainingJson: storedHashJson, remainingCount: 0 };
  }
  let hashes = [];
  try {
    hashes = JSON.parse(storedHashJson);
    if (!Array.isArray(hashes)) return { valid: false, remainingJson: storedHashJson, remainingCount: 0 };
  } catch {
    return { valid: false, remainingJson: storedHashJson, remainingCount: 0 };
  }

  const candidateHex = crypto.createHash('sha256').update(clean).digest('hex');
  const candidateBuf = Buffer.from(candidateHex, 'utf8');
  let matchedIndex = -1;
  for (let i = 0; i < hashes.length; i++) {
    const hBuf = Buffer.from(String(hashes[i] || ''), 'utf8');
    if (hBuf.length === candidateBuf.length && crypto.timingSafeEqual(hBuf, candidateBuf)) {
      matchedIndex = i;
      break;
    }
  }

  if (matchedIndex === -1) {
    return { valid: false, remainingJson: storedHashJson, remainingCount: hashes.length };
  }

  const remaining = hashes.filter((_, idx) => idx !== matchedIndex);
  return {
    valid: true,
    remainingJson: JSON.stringify(remaining),
    remainingCount: remaining.length
  };
}
