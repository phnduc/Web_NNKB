import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { BACKEND_ROOT } from './config.js';
import { SEED_PRODUCTS, SEED_TABLES, SEED_USERS } from './seedData.js';
import { hashPassword } from './security/password.js';

export const DATA_DIR = path.join(BACKEND_ROOT, 'data');
export const DB_PATH = path.join(DATA_DIR, 'cafeweb.db');

fs.mkdirSync(DATA_DIR, { recursive: true });

export const db = new DatabaseSync(DB_PATH);
db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');

export function initDatabase() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS Users (
      Id TEXT PRIMARY KEY,
      FullName TEXT NOT NULL,
      Email TEXT NOT NULL UNIQUE,
      Password TEXT NOT NULL,
      Role TEXT NOT NULL DEFAULT 'Customer',
      CreatedAt TEXT NOT NULL,
      PasswordChangedAt TEXT NOT NULL,
      FailedLoginCount INTEGER NOT NULL DEFAULT 0,
      LockoutEndUtc TEXT NULL,
      IsTwoFactorEnabled INTEGER NOT NULL DEFAULT 0,
      TwoFactorSecret TEXT NULL,
      BackupCodesHash TEXT NULL,
      IsActive INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS PasswordHistories (
      Id INTEGER PRIMARY KEY AUTOINCREMENT,
      UserId TEXT NOT NULL,
      PasswordHash TEXT NOT NULL,
      CreatedAt TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS Products (
      Id INTEGER PRIMARY KEY AUTOINCREMENT,
      Name TEXT NOT NULL,
      Category TEXT NOT NULL DEFAULT 'Cà Phê Phin',
      Description TEXT NOT NULL,
      Price REAL NOT NULL,
      ImageUrl TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS Orders (
      OrderId INTEGER PRIMARY KEY AUTOINCREMENT,
      UserEmail TEXT NULL,
      CustomerName TEXT NOT NULL,
      Phone TEXT NOT NULL,
      Address TEXT NOT NULL,
      PaymentMethod TEXT NOT NULL,
      Status TEXT NOT NULL,
      VoucherCode TEXT NULL,
      DiscountAmount REAL NOT NULL DEFAULT 0,
      VnPayTransactionNo TEXT NULL,
      VnPayResponseCode TEXT NULL,
      PaidAt TEXT NULL,
      TableNumber TEXT NULL,
      CreatedAt TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS OrderItems (
      Id INTEGER PRIMARY KEY AUTOINCREMENT,
      OrderId INTEGER NOT NULL,
      ProductId INTEGER NOT NULL,
      Name TEXT NOT NULL,
      Price REAL NOT NULL,
      Quantity INTEGER NOT NULL,
      FOREIGN KEY (OrderId) REFERENCES Orders(OrderId) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS CafeTables (
      Id INTEGER PRIMARY KEY AUTOINCREMENT,
      TableNumber TEXT NOT NULL UNIQUE,
      Name TEXT NOT NULL,
      Capacity INTEGER NOT NULL DEFAULT 2,
      Area TEXT NOT NULL,
      IsActive INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS TableReservations (
      Id INTEGER PRIMARY KEY AUTOINCREMENT,
      CafeTableId INTEGER NOT NULL,
      TableNumber TEXT NOT NULL,
      TableName TEXT NOT NULL,
      TableArea TEXT NOT NULL,
      UserEmail TEXT NULL,
      CustomerName TEXT NOT NULL,
      Phone TEXT NOT NULL,
      GuestCount INTEGER NOT NULL,
      ReservationTime TEXT NOT NULL,
      Note TEXT NOT NULL DEFAULT '',
      Status TEXT NOT NULL DEFAULT 'Đã xác nhận',
      CreatedAt TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS ChatMessages (
      Id INTEGER PRIMARY KEY AUTOINCREMENT,
      ConversationKey TEXT NOT NULL DEFAULT 'general',
      CustomerDisplayName TEXT NOT NULL DEFAULT '',
      SenderName TEXT NOT NULL,
      SenderRole TEXT NOT NULL,
      Message TEXT NOT NULL,
      SentAt TEXT NOT NULL,
      IsReadByAdmin INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS SecurityAuditLogs (
      Id INTEGER PRIMARY KEY AUTOINCREMENT,
      TimestampUtc TEXT NOT NULL,
      EventType TEXT NOT NULL,
      Severity TEXT NOT NULL,
      UserEmail TEXT NOT NULL,
      UserRole TEXT NOT NULL,
      IpAddress TEXT NOT NULL,
      UserAgent TEXT NOT NULL,
      RequestPath TEXT NOT NULL,
      HttpMethod TEXT NOT NULL,
      Details TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS BlockedIps (
      Id INTEGER PRIMARY KEY AUTOINCREMENT,
      IpAddress TEXT NOT NULL UNIQUE,
      Reason TEXT NOT NULL,
      BlockedAtUtc TEXT NOT NULL,
      ExpiresAtUtc TEXT NULL,
      ViolationCount INTEGER NOT NULL DEFAULT 1,
      IsPermanent INTEGER NOT NULL DEFAULT 0,
      BlockedBy TEXT NOT NULL DEFAULT 'WAF-AutoBan'
    );

    CREATE TABLE IF NOT EXISTS OperatingExpenses (
      Id INTEGER PRIMARY KEY AUTOINCREMENT,
      Title TEXT NOT NULL,
      Category TEXT NOT NULL DEFAULT 'Nguyên liệu',
      Amount REAL NOT NULL,
      ExpenseDate TEXT NOT NULL,
      Note TEXT NOT NULL DEFAULT '',
      CreatedAt TEXT NOT NULL
    );
  `);

  // Bổ sung cột VoucherCode & DiscountAmount nếu DB đã khởi tạo trước đó
  const orderCols = db.prepare('PRAGMA table_info("Orders")').all().map((c) => c.name);
  if (!orderCols.includes('VoucherCode')) {
    db.exec('ALTER TABLE Orders ADD COLUMN VoucherCode TEXT NULL;');
  }
  if (!orderCols.includes('DiscountAmount')) {
    db.exec('ALTER TABLE Orders ADD COLUMN DiscountAmount REAL NOT NULL DEFAULT 0;');
  }
  if (!orderCols.includes('TableNumber')) {
    db.exec('ALTER TABLE Orders ADD COLUMN TableNumber TEXT NULL;');
  }

  const chatCols = db.prepare('PRAGMA table_info("ChatMessages")').all().map((c) => c.name);
  if (!chatCols.includes('IsReadByAdmin')) {
    db.exec('ALTER TABLE ChatMessages ADD COLUMN IsReadByAdmin INTEGER NOT NULL DEFAULT 1;');
  }

  // Seed Users
  const findUser = db.prepare('SELECT Id FROM Users WHERE lower(Email) = lower(?)');
  const insertUser = db.prepare(`
    INSERT INTO Users (Id, FullName, Email, Password, Role, CreatedAt, PasswordChangedAt, IsTwoFactorEnabled, IsActive)
    VALUES (?, ?, ?, ?, ?, ?, ?, 0, 1)
  `);
  const insertHistory = db.prepare(`
    INSERT INTO PasswordHistories (UserId, PasswordHash, CreatedAt) VALUES (?, ?, ?)
  `);

  const nowIso = new Date().toISOString();
  for (const u of SEED_USERS) {
    if (!findUser.get(u.email)) {
      const id = crypto.randomUUID();
      const hashed = hashPassword(u.password);
      insertUser.run(id, u.fullName, u.email, hashed, u.role, nowIso, nowIso);
      insertHistory.run(id, hashed, nowIso);
    }
  }

  // Seed 42 Products
  const findProduct = db.prepare('SELECT Id FROM Products WHERE lower(Name) = lower(?)');
  const insertProduct = db.prepare(`
    INSERT INTO Products (Name, Category, Description, Price, ImageUrl) VALUES (?, ?, ?, ?, ?)
  `);
  for (const p of SEED_PRODUCTS) {
    if (!findProduct.get(p.name)) {
      insertProduct.run(p.name, p.category, p.description, p.price, p.imageUrl);
    }
  }

  // Seed 12 Tables
  const findTable = db.prepare('SELECT Id FROM CafeTables WHERE upper(TableNumber) = upper(?)');
  const insertTable = db.prepare(`
    INSERT INTO CafeTables (TableNumber, Name, Capacity, Area, IsActive) VALUES (?, ?, ?, ?, ?)
  `);
  for (const t of SEED_TABLES) {
    if (!findTable.get(t.tableNumber)) {
      insertTable.run(t.tableNumber, t.name, t.capacity, t.area, t.isActive);
    }
  }
}

export function formatLocalDateTime(date = new Date()) {
  const pad = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

export function formatDisplayDateTime(isoOrLocal) {
  const d = new Date(isoOrLocal);
  if (Number.isNaN(d.getTime())) return String(isoOrLocal || '');
  const pad = (n) => String(n).padStart(2, '0');
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
