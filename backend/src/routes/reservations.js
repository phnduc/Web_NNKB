import express from 'express';
import { db, formatLocalDateTime } from '../db.js';
import { requireAuth } from '../security/auth.js';
import { logAudit } from '../security/audit.js';
import { registerReservationSession, getReservationSession } from '../realtime.js';

const SLOT_CONFLICT_MINUTES = 90;
const ACTIVE_TABLE_OCCUPY_MINUTES = 120;

function normalizeSlotTime(raw) {
  if (raw) {
    const parsed = new Date(raw);
    if (!Number.isNaN(parsed.getTime())) return parsed;
  }
  const d = new Date(Date.now() + 60 * 60 * 1000);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate(), d.getHours(), 0, 0);
}

function pad2(n) {
  return String(n).padStart(2, '0');
}

function fmtIsoLocal(d) {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}T${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}

function fmtDisplay(d) {
  return `${pad2(d.getHours())}:${pad2(d.getMinutes())} ${pad2(d.getDate())}/${pad2(d.getMonth() + 1)}/${d.getFullYear()}`;
}

function getBookedTableIds(targetDate) {
  const rows = db.prepare("SELECT CafeTableId, ReservationTime FROM TableReservations WHERE Status NOT IN ('Đã hủy', 'Hoàn thành')").all();
  const targetMs = targetDate.getTime();
  const conflictMs = SLOT_CONFLICT_MINUTES * 60 * 1000;
  const booked = new Set();
  for (const r of rows) {
    const ms = new Date(r.ReservationTime).getTime();
    if (!Number.isNaN(ms) && Math.abs(ms - targetMs) < conflictMs) {
      booked.add(r.CafeTableId);
    }
  }
  return booked;
}

function getOccupiedTableNumbers(targetDate) {
  const rows = db
    .prepare(`
      SELECT TableNumber, CreatedAt, Status
      FROM Orders
      WHERE TableNumber IS NOT NULL
        AND trim(TableNumber) != ''
        AND PaidAt IS NULL
        AND Status NOT LIKE '%Đã thanh toán%'
        AND Status NOT LIKE '%Hoàn thành%'
        AND lower(Status) NOT LIKE '%hủy%'
    `)
    .all();

  const targetMs = targetDate.getTime();
  const nowMs = Date.now();
  const occupyMs = ACTIVE_TABLE_OCCUPY_MINUTES * 60 * 1000;
  const conflictMs = SLOT_CONFLICT_MINUTES * 60 * 1000;
  const occupied = new Set();

  for (const r of rows) {
    const code = String(r.TableNumber || '').trim().toUpperCase();
    if (!code) continue;
    const createdMs = new Date(r.CreatedAt).getTime();
    const nearNow = Math.abs(targetMs - nowMs) <= occupyMs;
    const nearOrder = !Number.isNaN(createdMs) && Math.abs(targetMs - createdMs) < conflictMs;
    if (nearNow || nearOrder) {
      occupied.add(code);
    }
  }
  return occupied;
}

export default function createReservationsRouter(io) {
  const router = express.Router();

  router.get('/table/:tableNumber', (req, res) => {
    const code = String(req.params.tableNumber || '').trim().toUpperCase();
    if (!code) return res.status(400).json({ success: false, message: 'Mã bàn không hợp lệ.' });
    const table = db.prepare('SELECT * FROM CafeTables WHERE upper(TableNumber) = ?').get(code);
    if (!table) {
      return res.status(404).json({ success: false, message: `Không tìm thấy bàn ${code}.` });
    }
    if (table.IsActive !== 1) {
      return res.status(400).json({ success: false, message: `Bàn ${table.TableNumber} hiện đang tạm đóng phục vụ.` });
    }
    return res.json({
      success: true,
      table: {
        id: table.Id,
        tableNumber: table.TableNumber,
        name: table.Name,
        capacity: table.Capacity,
        area: table.Area
      }
    });
  });

  router.get('/availability', (req, res) => {
    const selectedTime = normalizeSlotTime(req.query.time);
    const guests = Math.max(1, Math.min(8, Number(req.query.guests) || 2));
    const tables = db.prepare('SELECT * FROM CafeTables WHERE IsActive = 1 ORDER BY TableNumber').all();
    const bookedIds = getBookedTableIds(selectedTime);
    const occupiedNumbers = getOccupiedTableNumbers(selectedTime);

    const mapped = tables.map((t) => {
      const isOccupied = occupiedNumbers.has(String(t.TableNumber || '').toUpperCase());
      const isReserved = bookedIds.has(t.Id);
      const isBooked = isReserved || isOccupied;
      const fitsGuests = t.Capacity >= guests;
      return {
        id: t.Id,
        tableNumber: t.TableNumber,
        name: t.Name,
        capacity: t.Capacity,
        area: t.Area,
        isOccupied,
        isBooked,
        fitsGuests,
        isAvailable: !isBooked && fitsGuests
      };
    });

    return res.json({
      selectedTime: fmtIsoLocal(selectedTime),
      selectedTimeDisplay: fmtDisplay(selectedTime),
      selectedGuests: guests,
      totalTablesCount: mapped.length,
      availableTablesCount: mapped.filter((t) => !t.isBooked).length,
      bookedTablesCount: mapped.filter((t) => t.isBooked).length,
      suitableAvailableCount: mapped.filter((t) => t.isAvailable).length,
      tables: mapped
    });
  });

  router.post('/', (req, res) => {
    if (req.user?.role === 'Admin') {
      return res.status(403).json({ success: false, message: 'Tài khoản Admin quản lý bàn tại trang Quản trị.' });
    }
    const tableId = Number(req.body?.cafeTableId);
    const guestCount = Math.max(1, Math.min(12, Number(req.body?.guestCount) || 2));
    const customerName = String(req.body?.customerName || req.user?.fullName || '').trim();
    const phone = String(req.body?.phone || '').trim();
    const note = String(req.body?.note || '').trim().slice(0, 300);
    const reservationTime = normalizeSlotTime(req.body?.reservationTime);

    if (customerName.length < 2) return res.status(400).json({ success: false, message: 'Vui lòng nhập họ tên người đặt bàn.' });
    if (!/^0\d{8,10}$/.test(phone)) return res.status(400).json({ success: false, message: 'Số điện thoại không hợp lệ (bắt đầu bằng 0, 9–11 số).' });

    const table = db.prepare('SELECT * FROM CafeTables WHERE Id = ? AND IsActive = 1').get(tableId);
    if (!table) return res.status(400).json({ success: false, message: 'Bàn bạn chọn không tồn tại hoặc tạm ngưng phục vụ.' });
    if (guestCount > table.Capacity) {
      return res.status(400).json({ success: false, message: `${table.Name} chỉ tối đa ${table.Capacity} người. Vui lòng chọn bàn lớn hơn.` });
    }
    if (reservationTime.getTime() < Date.now() - 5 * 60 * 1000) {
      return res.status(400).json({ success: false, message: 'Thời gian đặt bàn phải từ hiện tại trở đi.' });
    }

    const bookedIds = getBookedTableIds(reservationTime);
    const occupiedNumbers = getOccupiedTableNumbers(reservationTime);
    if (occupiedNumbers.has(String(table.TableNumber || '').toUpperCase())) {
      return res.status(409).json({
        success: false,
        message: `${table.TableNumber} hiện đang có khách ngồi gọi món. Vui lòng chọn bàn khác hoặc đặt khung giờ sau.`
      });
    }
    if (bookedIds.has(table.Id)) {
      return res.status(409).json({
        success: false,
        message: `${table.TableNumber} đã có khách đặt trong khung giờ này (±${SLOT_CONFLICT_MINUTES} phút). Vui lòng chọn bàn khác hoặc đổi giờ.`
      });
    }

    const userEmail = req.user?.email || null;
    const resTimeStr = formatLocalDateTime(reservationTime);
    const createdAt = formatLocalDateTime(new Date());

    const info = db
      .prepare(`
        INSERT INTO TableReservations
          (CafeTableId, TableNumber, TableName, TableArea, UserEmail, CustomerName, Phone, GuestCount, ReservationTime, Note, Status, CreatedAt)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Đã xác nhận', ?)
      `)
      .run(table.Id, table.TableNumber, table.Name, table.Area, userEmail, customerName, phone, guestCount, resTimeStr, note, createdAt);

    const id = Number(info.lastInsertRowid);
    if (req.sessionId) registerReservationSession(id, req.sessionId);
    logAudit(req, 'TABLE_RESERVED', 'Info', `Đặt bàn #${id} (${table.TableNumber} - ${table.Name}) cho ${guestCount} người lúc ${fmtDisplay(reservationTime)}.`);

    const payload = {
      id,
      tableNumber: table.TableNumber,
      tableName: table.Name,
      tableArea: table.Area,
      customerName,
      phone,
      userEmail: userEmail || '',
      guestCount,
      reservationTime: fmtIsoLocal(reservationTime),
      reservationTimeHour: `${pad2(reservationTime.getHours())}:${pad2(reservationTime.getMinutes())}`,
      reservationTimeDate: `${pad2(reservationTime.getDate())}/${pad2(reservationTime.getMonth() + 1)}/${reservationTime.getFullYear()}`,
      reservationTimeDisplay: `${pad2(reservationTime.getHours())}:${pad2(reservationTime.getMinutes())} · ${pad2(reservationTime.getDate())}/${pad2(reservationTime.getMonth() + 1)}/${reservationTime.getFullYear()}`,
      note,
      status: 'Đã xác nhận',
      updatedAt: new Date().toTimeString().slice(0, 8)
    };

    if (io) {
      io.to('admins').emit('ReservationCreated', payload);
      io.emit('TableAvailabilityChanged', {
        tableId: table.Id,
        tableNumber: table.TableNumber,
        reservationTime: fmtIsoLocal(reservationTime),
        reason: 'reserved'
      });
    }

    return res.status(201).json({
      success: true,
      message: `Đặt bàn thành công! Mã #${id} · ${table.TableNumber} (${guestCount} người) lúc ${payload.reservationTimeDisplay}.`,
      reservation: payload
    });
  });

  router.post('/:id/cancel', requireAuth, (req, res) => {
    const id = Number(req.params.id);
    const existing = db.prepare('SELECT * FROM TableReservations WHERE Id = ?').get(id);
    if (!existing) return res.status(404).json({ success: false, message: 'Không tìm thấy lịch đặt bàn.' });

    const isPriv = ['Admin', 'Staff'].includes(req.user.role);
    if (!isPriv && String(existing.UserEmail || '').toLowerCase() !== req.user.email.toLowerCase()) {
      logAudit(req, 'TABLE_RESERVATION_CANCEL_DENIED', 'Warning', `Chặn hủy trái phép đặt bàn #${id}.`);
      return res.status(403).json({ success: false, message: 'Bạn không có quyền hủy lịch đặt bàn này.' });
    }
    if (existing.Status === 'Đã hủy') {
      return res.status(400).json({ success: false, message: 'Lịch đặt bàn này đã được hủy trước đó.' });
    }

    db.prepare("UPDATE TableReservations SET Status = 'Đã hủy' WHERE Id = ?").run(id);
    logAudit(req, 'TABLE_RESERVATION_CANCELLED', 'Info', `Đã hủy đặt bàn #${id} (${existing.TableNumber}).`);

    const dt = new Date(existing.ReservationTime);
    const payload = {
      id,
      tableNumber: existing.TableNumber,
      tableName: existing.TableName,
      status: 'Đã hủy',
      guestCount: existing.GuestCount,
      reservationTimeDisplay: `${pad2(dt.getHours())}:${pad2(dt.getMinutes())} · ${pad2(dt.getDate())}/${pad2(dt.getMonth() + 1)}/${dt.getFullYear()}`,
      updatedBy: isPriv ? 'Quản trị viên' : 'Khách hàng',
      updatedAt: new Date().toTimeString().slice(0, 8)
    };

    if (io) {
      let target = io.to('admins');
      if (existing.UserEmail) {
        target = target.to(`user:${existing.UserEmail.toLowerCase()}`);
      } else {
        const guestSid = getReservationSession(id);
        if (guestSid) target = target.to(`session:${guestSid}`);
      }
      target.emit('ReservationStatusUpdated', { ...payload, userEmail: existing.UserEmail || '' });
      io.emit('TableAvailabilityChanged', {
        tableId: existing.CafeTableId,
        tableNumber: existing.TableNumber,
        reservationTime: fmtIsoLocal(dt),
        reason: 'cancelled'
      });
    }

    return res.json({ success: true, message: `Đã hủy lịch đặt bàn #${id} (${existing.TableNumber}). Bàn đã mở trống trở lại.`, reservation: payload });
  });

  return router;
}
