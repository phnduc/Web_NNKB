import fs from 'node:fs';
import path from 'node:path';
import { BACKEND_ROOT } from '../config.js';
import { DB_PATH } from '../db.js';

export const BACKUP_DIR = path.join(BACKEND_ROOT, 'backups');
fs.mkdirSync(BACKUP_DIR, { recursive: true });

export function listBackups() {
  if (!fs.existsSync(BACKUP_DIR)) return [];
  return fs
    .readdirSync(BACKUP_DIR)
    .filter((name) => name.endsWith('.db'))
    .map((name) => {
      const fullPath = path.join(BACKUP_DIR, name);
      const stat = fs.statSync(fullPath);
      return {
        fileName: name,
        sizeKb: Math.max(1, Math.round(stat.size / 1024)),
        createdAt: stat.mtime.toISOString()
      };
    })
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export function createBackup() {
  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  const fileName = `cafeweb-backup-${stamp}.db`;
  const target = path.join(BACKUP_DIR, fileName);
  fs.copyFileSync(DB_PATH, target);
  const stat = fs.statSync(target);
  return {
    fileName,
    sizeKb: Math.max(1, Math.round(stat.size / 1024)),
    createdAt: stat.mtime.toISOString()
  };
}

export function resolveBackupPath(fileName) {
  const safeName = path.basename(String(fileName || ''));
  if (!safeName.endsWith('.db') || safeName !== fileName) return null;
  const full = path.join(BACKUP_DIR, safeName);
  return fs.existsSync(full) ? full : null;
}
