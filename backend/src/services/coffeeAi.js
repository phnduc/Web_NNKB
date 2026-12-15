import { db, formatLocalDateTime } from '../db.js';
import { loadConfig } from '../config.js';
import { CATEGORY_ORDER } from '../seedData.js';
import { logAudit } from '../security/audit.js';

const SLOT_CONFLICT_MINUTES = 90;
const aiCache = new Map();

const PRICE_LIMIT_REGEX = /(?:duoi|<=|<|tam|khoang|toi da)\s*(\d{2,3})\s*(k|nghin|ngan|000)?/i;
const TABLE_BOOKING_INTENT_REGEX = /\b(?:dat|book|giu|doi|chuyen|thay doi|huy|bo)\b.{0,22}\bban\b|\bban trong\b|\bdoi\s+(?:gio|lich)\s+dat\b/i;
const TABLE_CANCEL_INTENT_REGEX = /\b(?:huy|bo|xoa)\b.{0,18}\bban\b/i;
const TABLE_SWITCH_INTENT_REGEX = /\b(?:doi|chuyen|thay doi|sua)\b.{0,22}\b(?:ban|gio dat|lich dat)\b/i;
const DRINK_ORDER_INTENT_REGEX = /\b(?:dat\w*|mua|order|them|lay|giao|ship|cho toi|cho minh|cho em|goi)\b/i;
const GUEST_COUNT_REGEX = /(\d{1,2})\s*(?:nguoi|khach|cho|ghe)\b/i;
const TIME_REGEX = /\b(\d{1,2})\s*(?:gio|g|h|:)\s*(\d{1,2})?\s*(sang|trua|chieu|toi|dem|am|pm)?\b/i;
const DATE_REGEX = /\b(\d{1,2})[\/\-](\d{1,2})(?:[\/\-](\d{2,4}))?\b/i;
const PHONE_REGEX = /\b(0\d{8,10})\b/;
const RESERVATION_ID_REGEX = /(?:#|ma\s*|don\s*)(\d{1,6})\b/i;
const EXPLICIT_TABLE_REGEX = /\bb0?(\d{1,2})\b|\bban\s*(?:so\s*)?0?(\d{1,2})\b(?!\s*(?:nguoi|khach|cho|ghe))/gi;

const COFFEE_DOMAIN_KEYWORDS = [
  'ca phe', 'cafe', 'coffee', 'espresso', 'americano', 'latte', 'cappuccino', 'macchiato',
  'cold brew', 'phin', 'bac xiu', 'arabica', 'robusta', 'rang', 'xay', 'caffeine', 'cafein',
  'matcha', 'frappe', 'da xay', 'tra sua', 'tra trai cay', 'tra dao', 'hi-tea', 'topping',
  'banh', 'croissant', 'tiramisu', 'mochi', 'cheesecake', 'menu', 'thuc don', 'mon', 'gia',
  'bao nhieu', 'ngon', 'dang', 'ngot', 'beo', 'chua', 'tinh tao', 'mat', 'nong', 'da',
  'dat ban', 'ban trong', 'gio mo cua', 'dia chi', 'quan', 'vnpay', 'thanh toan', 'voucher',
  'goi y', 'tu van', 'uong gi', 'it duong', 'sua', 'kem muoi', 'pha che', 'pour over', 'v60',
  'do uong', 'dat mon', 'gio hang', 'ban', 'giao hang', 'giao ve', 'ship'
];

const GREETING_KEYWORDS = ['xin chao', 'chao', 'hello', 'hi', 'alo', 'hey'];

const OFF_TOPIC_BLOCK_KEYWORDS = [
  'viet code', 'lap trinh', 'python', 'javascript', 'c#', 'java', 'html', 'sql',
  'giai toan', 'phuong trinh', 'tich phan', 'vat ly', 'hoa hoc', 'lich su the gioi',
  'chinh tri', 'chung khoan', 'bitcoin', 'crypto', 'xo so', 'du doan bong da',
  'viet bai van', 'dich sang tieng', 'thoi tiet'
];

export function normalizeVietnamese(input) {
  return String(input || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'd')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

function fmtMoney(n) {
  return `${Math.round(Number(n || 0)).toLocaleString('vi-VN')}₫`;
}

function pad2(n) {
  return String(n).padStart(2, '0');
}

function fmtHHmm(d) {
  return `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}

function fmtDDMMYYYY(d) {
  return `${pad2(d.getDate())}/${pad2(d.getMonth() + 1)}/${d.getFullYear()}`;
}

function fmtIsoLocalMinute(d) {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}T${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}

function getBookedTableIdsForTime(targetDate) {
  const rows = db.prepare("SELECT CafeTableId, ReservationTime FROM TableReservations WHERE Status NOT IN ('Đã hủy', 'Hoàn thành')").all();
  const targetMs = targetDate.getTime();
  const conflictMs = SLOT_CONFLICT_MINUTES * 60 * 1000;
  const set = new Set();
  for (const r of rows) {
    const ms = new Date(r.ReservationTime).getTime();
    if (!Number.isNaN(ms) && Math.abs(ms - targetMs) < conflictMs) {
      set.add(r.CafeTableId);
    }
  }

  // Bàn đang có đơn gọi món tại bàn (QR) chưa thanh toán/hoàn thành cũng được tính là đang có khách
  const activeOrders = db
    .prepare(`
      SELECT TableNumber, CreatedAt
      FROM Orders
      WHERE TableNumber IS NOT NULL
        AND trim(TableNumber) != ''
        AND PaidAt IS NULL
        AND Status NOT LIKE '%Đã thanh toán%'
        AND Status NOT LIKE '%Hoàn thành%'
        AND lower(Status) NOT LIKE '%hủy%'
    `)
    .all();
  const nowMs = Date.now();
  const occupyMs = 120 * 60 * 1000;
  if (activeOrders.length) {
    const tableIdByCode = new Map(
      db.prepare('SELECT Id, TableNumber FROM CafeTables').all().map((t) => [String(t.TableNumber).toUpperCase(), t.Id])
    );
    for (const o of activeOrders) {
      const code = String(o.TableNumber || '').trim().toUpperCase();
      const tid = tableIdByCode.get(code);
      if (!tid) continue;
      const createdMs = new Date(o.CreatedAt).getTime();
      if (Math.abs(targetMs - nowMs) <= occupyMs || (!Number.isNaN(createdMs) && Math.abs(targetMs - createdMs) < conflictMs)) {
        set.add(tid);
      }
    }
  }
  return set;
}

function extractRequestedTableNumber(norm) {
  const matches = [...norm.matchAll(EXPLICIT_TABLE_REGEX)];
  if (!matches.length) return null;
  const last = matches[matches.length - 1];
  const raw = last[1] || last[2];
  const num = Number(raw);
  return num >= 1 && num <= 99 ? `B${String(num).padStart(2, '0')}` : null;
}

function tryParseBookingSlot(norm, existingSlot = null) {
  const now = new Date();
  let date = existingSlot
    ? new Date(existingSlot.getFullYear(), existingSlot.getMonth(), existingSlot.getDate())
    : new Date(now.getFullYear(), now.getMonth(), now.getDate());
  let hasExplicitDate = false;

  const dateMatch = norm.match(DATE_REGEX);
  if (dateMatch) {
    const day = Number(dateMatch[1]);
    const month = Number(dateMatch[2]);
    let year = now.getFullYear();
    if (dateMatch[3]) {
      const py = Number(dateMatch[3]);
      year = py < 100 ? 2000 + py : py;
    }
    const candidate = new Date(year, month - 1, day);
    if (candidate.getMonth() !== month - 1 || candidate.getDate() !== day) {
      return { ok: false, error: `Ngày ${day}/${month} không hợp lệ, bạn kiểm tra lại ngày đặt bàn nhé!` };
    }
    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    if (!dateMatch[3] && candidate < todayStart) {
      candidate.setFullYear(year + 1);
    }
    date = candidate;
    hasExplicitDate = true;
  } else if (norm.includes('ngay kia') || norm.includes('ngay mot')) {
    date = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 2);
    hasExplicitDate = true;
  } else if (norm.includes('ngay mai') || /\bmai\b/.test(norm)) {
    date = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
    hasExplicitDate = true;
  }

  const timeMatch = norm.match(TIME_REGEX);
  if (timeMatch) {
    let hour = Number(timeMatch[1]);
    const minute = timeMatch[2] ? Number(timeMatch[2]) : 0;
    const period = (timeMatch[3] || '').toLowerCase();

    if (['chieu', 'toi', 'pm'].includes(period) && hour >= 1 && hour < 12) hour += 12;
    else if (period === 'trua' && hour >= 1 && hour < 11) hour += 12;
    else if (['sang', 'am'].includes(period) && hour === 12) hour = 0;

    if (hour < 0 || hour > 23 || minute < 0 || minute > 59) {
      return { ok: false, error: 'Giờ đặt bàn chưa hợp lệ (0–23h). Bạn nhắn lại ví dụ "17h" hoặc "5 giờ chiều" nhé!' };
    }
    const slot = new Date(date.getFullYear(), date.getMonth(), date.getDate(), hour, minute, 0);
    if (!hasExplicitDate && !existingSlot && slot.getTime() < now.getTime() - 5 * 60 * 1000) {
      slot.setDate(slot.getDate() + 1);
    }
    return { ok: true, slotTime: slot, hasExplicitDateOrTime: true };
  }

  if (existingSlot) {
    const slot = new Date(date.getFullYear(), date.getMonth(), date.getDate(), existingSlot.getHours(), existingSlot.getMinutes(), 0);
    return { ok: true, slotTime: slot, hasExplicitDateOrTime: hasExplicitDate };
  }

  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  if (hasExplicitDate && date > todayStart) {
    return { ok: true, slotTime: new Date(date.getFullYear(), date.getMonth(), date.getDate(), 17, 0, 0), hasExplicitDateOrTime: true };
  }

  const fb = new Date(now.getTime() + 60 * 60 * 1000);
  return { ok: true, slotTime: new Date(fb.getFullYear(), fb.getMonth(), fb.getDate(), fb.getHours(), 0, 0), hasExplicitDateOrTime: false };
}

function broadcastCreatedReservation(io, resRow, req) {
  logAudit(req, 'TABLE_RESERVED', 'Info', `Đặt bàn #${resRow.Id} qua Nắng AI (${resRow.TableNumber}) cho ${resRow.GuestCount} người lúc ${resRow.ReservationTime}.`);
  const dt = new Date(resRow.ReservationTime);
  const payload = {
    id: resRow.Id,
    tableNumber: resRow.TableNumber,
    tableName: resRow.TableName,
    tableArea: resRow.TableArea,
    customerName: resRow.CustomerName,
    phone: resRow.Phone,
    userEmail: resRow.UserEmail || '',
    guestCount: resRow.GuestCount,
    reservationTime: fmtIsoLocalMinute(dt),
    reservationTimeHour: fmtHHmm(dt),
    reservationTimeDate: fmtDDMMYYYY(dt),
    reservationTimeDisplay: `${fmtHHmm(dt)} · ${fmtDDMMYYYY(dt)}`,
    note: resRow.Note,
    status: resRow.Status,
    updatedAt: fmtHHmm(new Date())
  };
  if (io) {
    io.to('admins').emit('ReservationCreated', payload);
    io.emit('TableAvailabilityChanged', {
      tableId: resRow.CafeTableId,
      tableNumber: resRow.TableNumber,
      reservationTime: fmtIsoLocalMinute(dt),
      reason: 'reserved'
    });
  }
}

function broadcastCancelledReservation(io, resRow, req, updatedBy) {
  logAudit(req, 'TABLE_RESERVATION_CANCELLED', 'Info', `Đã hủy đặt bàn #${resRow.Id} (${resRow.TableNumber}) qua Nắng AI.`);
  const dt = new Date(resRow.ReservationTime);
  const payload = {
    id: resRow.Id,
    tableNumber: resRow.TableNumber,
    tableName: resRow.TableName,
    status: 'Đã hủy',
    guestCount: resRow.GuestCount,
    reservationTimeDisplay: `${fmtHHmm(dt)} · ${fmtDDMMYYYY(dt)}`,
    updatedBy,
    updatedAt: fmtHHmm(new Date())
  };
  if (io) {
    io.to('admins').emit('ReservationStatusUpdated', payload);
    if (resRow.UserEmail) {
      io.to(`user:${resRow.UserEmail.toLowerCase()}`).emit('ReservationStatusUpdated', payload);
    }
    io.emit('TableAvailabilityChanged', {
      tableId: resRow.CafeTableId,
      tableNumber: resRow.TableNumber,
      reservationTime: fmtIsoLocalMinute(dt),
      reason: 'cancelled'
    });
  }
}

function handleTableAction(norm, req, io) {
  const tables = db.prepare('SELECT * FROM CafeTables WHERE IsActive = 1 ORDER BY TableNumber').all();
  if (!tables.length) {
    return { reply: 'Hiện quán đang cập nhật danh sách bàn. Bạn gọi hotline 0909 123 456 để giữ chỗ nhanh nhé!', mode: 'action', tokens: 0 };
  }

  if (req.user?.role === 'Admin') {
    return {
      reply: 'Bạn đang đăng nhập tài khoản Quản trị viên. Bạn có thể quản lý, đổi hoặc hủy lịch đặt bàn trong bảng Quản lý đặt bàn nhé!',
      mode: 'action',
      tokens: 0,
      actionLabel: 'Quản lý đặt bàn',
      actionUrl: '/admin/reservations'
    };
  }

  const userEmail = req.user?.email || null;

  // 1. HỦY BÀN
  if (TABLE_CANCEL_INTENT_REGEX.test(norm)) {
    if (!userEmail) {
      return { reply: 'Bạn vui lòng đăng nhập tài khoản đã đặt bàn để mình xác minh và hủy lịch giúp bạn nhé!', mode: 'action', tokens: 0, actionLabel: 'Đăng nhập', actionUrl: '/login' };
    }
    const myActive = db
      .prepare("SELECT * FROM TableReservations WHERE lower(UserEmail) = lower(?) AND Status != 'Đã hủy' ORDER BY CreatedAt DESC, Id DESC")
      .all(userEmail);
    if (!myActive.length) {
      return { reply: 'Tài khoản của bạn hiện không có lịch đặt bàn nào đang hoạt động để hủy.', mode: 'action', tokens: 0, actionLabel: 'Xem lịch đặt bàn', actionUrl: '/portal?tab=reservations' };
    }
    const idMatch = norm.match(RESERVATION_ID_REGEX);
    const target = idMatch ? myActive.find((r) => r.Id === Number(idMatch[1])) : myActive[0];
    if (!target) {
      return {
        reply: `Mình không tìm thấy đơn đặt bàn #${idMatch[1]} đang hoạt động. Bạn hiện có: ${myActive.slice(0, 3).map((r) => `#${r.Id} (${r.TableNumber})`).join(', ')}.`,
        mode: 'action',
        tokens: 0,
        actionLabel: 'Xem đặt bàn của tôi',
        actionUrl: '/portal?tab=reservations'
      };
    }

    db.prepare("UPDATE TableReservations SET Status = 'Đã hủy' WHERE Id = ?").run(target.Id);
    target.Status = 'Đã hủy';
    broadcastCancelledReservation(io, target, req, 'Khách hàng (Nắng AI)');

    const dt = new Date(target.ReservationTime);
    return {
      reply: `✅ Đã hủy đặt bàn #${target.Id} (${target.TableNumber} - ${target.TableName} · ${fmtHHmm(dt)} ${fmtDDMMYYYY(dt)}). Bàn đã mở trống trở lại!`,
      mode: 'action',
      tokens: 0,
      actionLabel: 'Xem lịch đặt bàn',
      actionUrl: '/portal?tab=reservations'
    };
  }

  // 2. ĐỔI BÀN / ĐỔI GIỜ -> HỦY BÀN CŨ TRƯỚC, ĐẶT BÀN MỚI
  if (TABLE_SWITCH_INTENT_REGEX.test(norm)) {
    if (!userEmail) {
      return { reply: 'Để đổi bàn và tự động hủy bàn cũ, bạn vui lòng đăng nhập tài khoản đã đặt bàn nhé!', mode: 'action', tokens: 0, actionLabel: 'Đăng nhập', actionUrl: '/login' };
    }
    const myActive = db
      .prepare("SELECT * FROM TableReservations WHERE lower(UserEmail) = lower(?) AND Status != 'Đã hủy' ORDER BY CreatedAt DESC, Id DESC")
      .all(userEmail);
    if (!myActive.length) {
      return { reply: 'Bạn chưa có lịch đặt bàn nào đang hoạt động để đổi. Bạn thử nhắn "Đặt bàn 2 người 17h hôm nay" để đặt mới nhé!', mode: 'action', tokens: 0, actionLabel: 'Mở bảng đặt bàn', actionUrl: '/?openBooking=true' };
    }
    const idMatch = norm.match(RESERVATION_ID_REGEX);
    const oldRes = (idMatch && myActive.find((r) => r.Id === Number(idMatch[1]))) || myActive[0];
    const guestMatch = norm.match(GUEST_COUNT_REGEX);
    const newGuestCount = guestMatch ? Math.max(1, Math.min(8, Number(guestMatch[1]))) : oldRes.GuestCount;
    const oldSlot = new Date(oldRes.ReservationTime);
    const parsed = tryParseBookingSlot(norm, oldSlot);
    if (!parsed.ok) {
      return { reply: parsed.error, mode: 'action', tokens: 0 };
    }
    const { slotTime: newSlotTime, hasExplicitDateOrTime } = parsed;
    if (newSlotTime.getTime() < Date.now() - 5 * 60 * 1000) {
      return { reply: `Khung giờ ${fmtHHmm(newSlotTime)} ${fmtDDMMYYYY(newSlotTime)} đã qua rồi. Bạn chọn giờ từ hiện tại trở đi nhé!`, mode: 'action', tokens: 0 };
    }

    const booked = getBookedTableIdsForTime(newSlotTime);
    if (Math.abs(newSlotTime.getTime() - oldSlot.getTime()) < SLOT_CONFLICT_MINUTES * 60 * 1000) {
      booked.delete(oldRes.CafeTableId);
    }

    const reqTableNo = extractRequestedTableNumber(norm);
    let newTable = null;
    if (reqTableNo) {
      newTable = tables.find((t) => t.TableNumber.toUpperCase() === reqTableNo.toUpperCase());
      if (!newTable) return { reply: `Quán không có mã bàn ${reqTableNo}. Hiện quán có từ B01 đến B12.`, mode: 'action', tokens: 0 };
      if (newTable.Capacity < newGuestCount) return { reply: `${newTable.TableNumber} chỉ tối đa ${newTable.Capacity} người, không đủ cho ${newGuestCount} người.`, mode: 'action', tokens: 0 };
      if (booked.has(newTable.Id)) return { reply: `${newTable.TableNumber} đã có khách đặt lúc ${fmtHHmm(newSlotTime)} ${fmtDDMMYYYY(newSlotTime)}. Bàn cũ #${oldRes.Id} (${oldRes.TableNumber}) vẫn được giữ nguyên!`, mode: 'action', tokens: 0 };
    } else {
      const candidates = tables
        .filter((t) => t.Capacity >= newGuestCount && !booked.has(t.Id))
        .sort((a, b) => a.Capacity - b.Capacity || a.TableNumber.localeCompare(b.TableNumber));
      newTable = candidates.find((t) => hasExplicitDateOrTime || t.Id !== oldRes.CafeTableId);
      if (!newTable) {
        return { reply: `Khung giờ ${fmtHHmm(newSlotTime)} ${fmtDDMMYYYY(newSlotTime)} không còn bàn trống khác cho ${newGuestCount} người. Đơn cũ #${oldRes.Id} vẫn giữ nguyên!`, mode: 'action', tokens: 0 };
      }
    }

    // Hủy bàn cũ trước
    db.prepare("UPDATE TableReservations SET Status = 'Đã hủy' WHERE Id = ?").run(oldRes.Id);
    oldRes.Status = 'Đã hủy';
    broadcastCancelledReservation(io, oldRes, req, 'Khách hàng (Đổi bàn qua Nắng AI)');

    // Đặt bàn mới
    const createdAt = formatLocalDateTime(new Date());
    const resTimeStr = formatLocalDateTime(newSlotTime);
    const info = db
      .prepare(`
        INSERT INTO TableReservations
          (CafeTableId, TableNumber, TableName, TableArea, UserEmail, CustomerName, Phone, GuestCount, ReservationTime, Note, Status, CreatedAt)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Đã xác nhận', ?)
      `)
      .run(newTable.Id, newTable.TableNumber, newTable.Name, newTable.Area, userEmail, oldRes.CustomerName, oldRes.Phone, newGuestCount, resTimeStr, `Đổi từ #${oldRes.Id} (${oldRes.TableNumber}) qua Nắng AI`, createdAt);

    const newRow = db.prepare('SELECT * FROM TableReservations WHERE Id = ?').get(info.lastInsertRowid);
    broadcastCreatedReservation(io, newRow, req);

    return {
      reply: `🔄 Đã hủy bàn cũ #${oldRes.Id} (${oldRes.TableNumber}) và đổi thành công sang #${newRow.Id}: ${newRow.TableNumber} (${newRow.TableName} · ${newRow.TableArea}) cho ${newRow.GuestCount} người lúc ${fmtHHmm(newSlotTime)} ngày ${fmtDDMMYYYY(newSlotTime)}!`,
      mode: 'action',
      tokens: 0,
      actionLabel: 'Xem thông tin đặt bàn',
      actionUrl: '/portal?tab=reservations'
    };
  }

  // 3. HỎI BÀN TRỐNG
  if (!/\b(dat|book|giu)\b/i.test(norm)) {
    const nextHour = new Date(Date.now() + 60 * 60 * 1000);
    const previewSlot = new Date(nextHour.getFullYear(), nextHour.getMonth(), nextHour.getDate(), nextHour.getHours(), 0, 0);
    const booked = getBookedTableIdsForTime(previewSlot);
    const available = Math.max(0, tables.length - booked.size);
    return {
      reply: `Khung giờ ${fmtHHmm(previewSlot)} hôm nay quán còn ${available}/${tables.length} bàn trống (bàn 2, 4, 6 và 8 người). Bạn có thể nhắn "Đặt bàn 2 người lúc 17h ngày ${fmtDDMMYYYY(new Date()).slice(0, 5)}" để mình đặt ngay!`,
      mode: 'action',
      tokens: 0,
      actionLabel: 'Mở bảng chọn bàn',
      actionUrl: '/?openBooking=true'
    };
  }

  // 4. ĐẶT BÀN MỚI
  const guestMatch = norm.match(GUEST_COUNT_REGEX);
  const guestCount = guestMatch ? Math.max(1, Math.min(8, Number(guestMatch[1]))) : 2;
  const parsed = tryParseBookingSlot(norm, null);
  if (!parsed.ok) {
    return { reply: parsed.error, mode: 'action', tokens: 0, actionLabel: 'Mở bảng đặt bàn', actionUrl: `/?openBooking=true&guests=${guestCount}` };
  }
  const { slotTime } = parsed;
  if (slotTime.getTime() < Date.now() - 5 * 60 * 1000) {
    return { reply: `Khung giờ ${fmtHHmm(slotTime)} ${fmtDDMMYYYY(slotTime)} đã qua mất rồi. Bạn chọn giờ từ hiện tại trở đi nhé!`, mode: 'action', tokens: 0, actionLabel: 'Chọn khung giờ khác', actionUrl: `/?openBooking=true&guests=${guestCount}` };
  }

  const bookedIds = getBookedTableIdsForTime(slotTime);
  const reqTableNo = extractRequestedTableNumber(norm);
  let chosenTable = null;
  if (reqTableNo) {
    chosenTable = tables.find((t) => t.TableNumber.toUpperCase() === reqTableNo.toUpperCase());
    if (!chosenTable) return { reply: `Quán không có mã bàn ${reqTableNo}. Hiện quán có các bàn từ B01 đến B12.`, mode: 'action', tokens: 0 };
    if (chosenTable.Capacity < guestCount) return { reply: `${chosenTable.TableNumber} chỉ tối đa ${chosenTable.Capacity} người, không đủ cho ${guestCount} người.`, mode: 'action', tokens: 0 };
    if (bookedIds.has(chosenTable.Id)) {
      return { reply: `${chosenTable.TableNumber} đã có khách đặt lúc ${fmtHHmm(slotTime)} ngày ${fmtDDMMYYYY(slotTime)}. Bạn chọn bàn khác nhé!`, mode: 'action', tokens: 0, actionLabel: 'Xem bàn trống khác', actionUrl: `/?openBooking=true&time=${fmtIsoLocalMinute(slotTime)}&guests=${guestCount}` };
    }
  } else {
    chosenTable = tables
      .filter((t) => t.Capacity >= guestCount && !bookedIds.has(t.Id))
      .sort((a, b) => a.Capacity - b.Capacity || a.TableNumber.localeCompare(b.TableNumber))[0];
  }

  if (!chosenTable) {
    return {
      reply: `Rất tiếc, khung giờ ${fmtHHmm(slotTime)} ngày ${fmtDDMMYYYY(slotTime)} đã hết bàn trống cho ${guestCount} người.`,
      mode: 'action',
      tokens: 0,
      actionLabel: 'Xem bàn trống khung giờ khác',
      actionUrl: `/?openBooking=true&time=${fmtIsoLocalMinute(slotTime)}&guests=${guestCount}`
    };
  }

  const phoneMatch = norm.match(PHONE_REGEX);
  const extractedPhone = phoneMatch ? phoneMatch[1] : null;

  if (userEmail || extractedPhone) {
    const customerName = req.user?.fullName || 'Khách đặt qua Nắng AI';
    let phone = extractedPhone || 'Đặt qua Nắng AI';
    if (!extractedPhone && userEmail) {
      const prev = db
        .prepare("SELECT Phone FROM TableReservations WHERE lower(UserEmail) = lower(?) AND Phone != 'Đặt qua Nắng AI' ORDER BY Id DESC LIMIT 1")
        .get(userEmail);
      if (prev?.Phone) phone = prev.Phone;
    }

    const info = db
      .prepare(`
        INSERT INTO TableReservations
          (CafeTableId, TableNumber, TableName, TableArea, UserEmail, CustomerName, Phone, GuestCount, ReservationTime, Note, Status, CreatedAt)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'Đặt trực tiếp qua Nắng AI', 'Đã xác nhận', ?)
      `)
      .run(chosenTable.Id, chosenTable.TableNumber, chosenTable.Name, chosenTable.Area, userEmail, customerName, phone, guestCount, formatLocalDateTime(slotTime), formatLocalDateTime(new Date()));

    const newRow = db.prepare('SELECT * FROM TableReservations WHERE Id = ?').get(info.lastInsertRowid);
    broadcastCreatedReservation(io, newRow, req);

    return {
      reply: `✅ Đã đặt bàn thành công (#${newRow.Id})! ${newRow.TableNumber} (${newRow.TableName} · ${newRow.TableArea}) cho ${newRow.GuestCount} người lúc ${fmtHHmm(slotTime)} ngày ${fmtDDMMYYYY(slotTime)}.`,
      mode: 'action',
      tokens: 0,
      actionLabel: userEmail ? 'Xem thông tin đặt bàn' : 'Xem trang chủ',
      actionUrl: userEmail ? '/portal?tab=reservations' : '/'
    };
  }

  return {
    reply: `Bàn ${chosenTable.TableNumber} (${chosenTable.Name} · ${chosenTable.Area}) đang trống cho ${guestCount} người lúc ${fmtHHmm(slotTime)} ngày ${fmtDDMMYYYY(slotTime)}. Bạn bấm nút bên dưới để xác nhận ngay hoặc nhắn kèm SĐT nhé!`,
    mode: 'action',
    tokens: 0,
    actionLabel: 'Xác nhận đặt bàn ngay',
    actionUrl: `/?openBooking=true&time=${fmtIsoLocalMinute(slotTime)}&guests=${guestCount}`
  };
}

function extractPrecedingQuantity(text, matchIdx) {
  if (matchIdx <= 0) return 1;
  const prefix = text.slice(Math.max(0, matchIdx - 16), matchIdx);
  const m = prefix.match(/(\d{1,2})\s*(?:ly|coc|phan|cai|chiec|mon|tui|hop)?\s*$/);
  if (m) return Math.max(1, Math.min(20, Number(m[1])));
  return 1;
}

function extractDeliveryAddress(rawMessage) {
  const m = String(rawMessage || '').match(
    /(?:về\s+địa\s+chỉ|địa\s+chỉ\s+giao(?:\s+hàng)?|địa\s+chỉ|giao(?:\s+hàng)?\s+(?:về|tới|đến)|ship(?:\s+hàng)?\s+(?:về|tới|đến)|ve\s+dia\s+chi|dia\s+chi|giao(?:\s+hang)?\s+(?:ve|toi|den)|ship(?:\s+hang)?\s+(?:ve|toi|den))\s*[:\-]?\s*([^;\n]+)/i
  );
  if (!m) return '';
  const cleaned = m[1]
    .replace(/(?:,|\s)*(?:sđt|sdt|điện\s*thoại|dien\s*thoai|dt)?\s*[:\-]?\s*0\d{8,10}.*$/i, '')
    .replace(/(?:\s+(?:cho\s+tôi|cho\s+mình|cho\s+em|giúp\s+tôi|giúp\s+mình|nhé|nha|ạ|nhé!))+$/i, '')
    .replace(/[,.\-\s]+$/g, '')
    .trim();
  return cleaned.length >= 2 ? cleaned.slice(0, 260) : '';
}

function handleDrinkOrder(rawMessage, norm, products, req, io) {
  if (req.user?.role === 'Admin') {
    return {
      reply: 'Tài khoản Quản trị viên không thực hiện mua hàng. Bạn quản lý thực đơn tại bảng Quản trị nhé!',
      mode: 'action',
      tokens: 0,
      actionLabel: 'Quản lý thực đơn',
      actionUrl: '/admin/products'
    };
  }

  let working = norm;
  const added = [];
  const ordered = products
    .map((p) => ({ product: p, nameNorm: normalizeVietnamese(p.Name) }))
    .sort((a, b) => b.nameNorm.length - a.nameNorm.length);

  // 1. Khớp tên đầy đủ
  for (const { product, nameNorm } of ordered) {
    if (!nameNorm) continue;
    const idx = working.indexOf(nameNorm);
    if (idx < 0) continue;
    const qty = extractPrecedingQuantity(working, idx);
    added.push({ product, qty });
    working = working.slice(0, idx) + ' '.repeat(nameNorm.length) + working.slice(idx + nameNorm.length);
  }

  // 2. Khớp tên gọi tắt phổ biến (đồ uống & bánh)
  if (!added.length) {
    const aliases = [
      ['banh mi que pate', 'banh mi que pate'],
      ['banh mi pate', 'banh mi que pate'],
      ['banh mi que cha bong', 'banh mi que cha bong'],
      ['banh mi cha bong', 'banh mi que cha bong'],
      ['banh mi que', 'banh mi que'],
      ['croissant trung muoi', 'croissant trung muoi'],
      ['croissant bo', 'croissant bo'],
      ['croissant', 'croissant'],
      ['bac xiu foam dua', 'bac xiu foam dua'],
      ['bac xiu bot bien', 'bac xiu bot bien'],
      ['bac xiu', 'bac xiu'],
      ['ca phe muoi', 'ca phe muoi'],
      ['ca phe sua da', 'ca phe sua'],
      ['ca phe sua', 'ca phe sua'],
      ['ca phe den da', 'ca phe den'],
      ['ca phe den', 'ca phe den'],
      ['cold brew cam sa', 'cold brew cam sa'],
      ['cold brew kim quat', 'cold brew kim quat'],
      ['cold brew', 'cold brew'],
      ['tra dao cam sa', 'tra dao'],
      ['tra dao', 'tra dao'],
      ['tra vai', 'hi-tea vai'],
      ['hi-tea vai', 'hi-tea vai'],
      ['hi-tea dao', 'hi-tea dao'],
      ['tra lai nhan sen', 'tra lai nhan sen'],
      ['matcha kyoto', 'matcha latte kyoto'],
      ['matcha tay bac', 'matcha latte tay bac'],
      ['coco matcha', 'coco matcha'],
      ['matcha', 'matcha'],
      ['americano yuzu', 'americano yuzu'],
      ['americano', 'americano'],
      ['espresso', 'espresso'],
      ['cappuccino', 'cappuccino'],
      ['macchiato', 'macchiato'],
      ['latte hanh nhan', 'latte hanh nhan'],
      ['latte', 'latte'],
      ['shan sua', 'shan sua'],
      ['tra sua', 'tra sua'],
      ['mocha frappe', 'mocha frappe'],
      ['frappe', 'frappe'],
      ['tiramisu', 'tiramisu'],
      ['cheesecake', 'cheesecake'],
      ['mousse', 'mousse'],
      ['mochi', 'mochi']
    ];
    for (const [alias, kw] of aliases) {
      const idx = working.indexOf(alias);
      if (idx < 0) continue;
      const prod = products.find((p) => normalizeVietnamese(p.Name).includes(kw));
      if (!prod) continue;
      const qty = extractPrecedingQuantity(working, idx);
      added.push({ product: prod, qty });
      working = working.slice(0, idx) + ' '.repeat(alias.length) + working.slice(idx + alias.length);
    }
  }

  // 3. Khớp gần đúng theo nhiều từ khóa tên món (khi khách gõ rút gọn tên món bất kỳ)
  if (!added.length) {
    const queryWords = new Set(working.split(' ').filter((w) => w.length >= 2));
    let best = null;
    for (const { product, nameNorm } of ordered) {
      const words = nameNorm.split(' ').filter((w) => w.length >= 2);
      const hits = words.filter((w) => queryWords.has(w));
      if (hits.length >= 2 && (!best || hits.length > best.hits.length)) {
        best = { product, hits };
      }
    }
    if (best) {
      const firstHitIdx = working.indexOf(best.hits[0]);
      const qty = extractPrecedingQuantity(working, firstHitIdx);
      added.push({ product: best.product, qty });
    }
  }

  if (added.length) {
    const phoneMatch = norm.match(PHONE_REGEX);
    const extractedPhone = phoneMatch ? phoneMatch[1] : '';
    const extractedAddress = extractDeliveryAddress(rawMessage);
    const summary = added.map((e) => `${e.qty}× ${e.product.Name} (${fmtMoney(e.product.Price * e.qty)})`).join(', ');

    // Nếu khách nhắn ĐỦ MÓN + ĐỊA CHỈ + SĐT -> Tạo luôn đơn hàng COD thật vào SQLite + phát realtime!
    if (extractedPhone && extractedAddress) {
      const subtotal = added.reduce((s, e) => s + e.product.Price * e.qty, 0);
      const userEmail = req.user?.email || null;
      const customerName = req.user?.fullName || 'Khách đặt qua Nắng AI';
      const createdAt = formatLocalDateTime(new Date());

      const info = db
        .prepare(`
          INSERT INTO Orders (UserEmail, CustomerName, Phone, Address, PaymentMethod, Status, VoucherCode, DiscountAmount, CreatedAt)
          VALUES (?, ?, ?, ?, 'Tiền mặt', 'Đang xử lý', NULL, 0, ?)
        `)
        .run(userEmail, customerName, extractedPhone, extractedAddress, createdAt);
      const orderId = Number(info.lastInsertRowid);
      const insertItem = db.prepare('INSERT INTO OrderItems (OrderId, ProductId, Name, Price, Quantity) VALUES (?, ?, ?, ?, ?)');
      for (const e of added) {
        insertItem.run(orderId, e.product.Id, e.product.Name, e.product.Price, e.qty);
      }

      logAudit(req, 'ORDER_CREATED', 'Info', `Tạo đơn hàng #${orderId} qua Nắng AI (Tiền mặt, tổng ${fmtMoney(subtotal)}, giao về ${extractedAddress}).`);

      if (io) {
        io.to('admins').emit('NewOrderReceived', {
          orderId,
          customerName,
          userEmail: userEmail || '(Chưa gắn email)',
          paymentMethod: 'Tiền mặt',
          isVnPay: false,
          total: subtotal,
          status: 'Đang xử lý',
          createdAt
        });
      }

      return {
        reply: `✅ Đã đặt đơn hàng thành công (#${orderId})! ${summary} · Tổng: ${fmtMoney(subtotal)} · Giao về: ${extractedAddress} · SĐT: ${extractedPhone} · Thanh toán: Tiền mặt (COD).`,
        mode: 'action',
        tokens: 0,
        actionLabel: userEmail ? 'Xem chi tiết đơn hàng' : 'Xem xác nhận đơn',
        actionUrl: userEmail ? `/orders/${orderId}` : `/order-confirmation/${orderId}`
      };
    }

    // Chưa có địa chỉ/SĐT -> thêm thẳng vào giỏ hàng Session
    const cart = req.sessionStore.cart;
    for (const { product, qty } of added) {
      const existing = cart.find((c) => c.productId === product.Id);
      if (existing) {
        existing.quantity = Math.min(20, existing.quantity + qty);
      } else {
        cart.push({
          productId: product.Id,
          name: product.Name,
          price: product.Price,
          imageUrl: product.ImageUrl,
          quantity: qty
        });
      }
    }
    const totalQty = cart.reduce((s, i) => s + i.quantity, 0);
    const totalAmount = cart.reduce((s, i) => s + i.price * i.quantity, 0);
    return {
      reply: `🛒 Đã thêm vào giỏ hàng: ${summary}. Giỏ hàng hiện có ${totalQty} món · Tổng ${fmtMoney(totalAmount)}. Bạn bấm nút bên dưới để nhập địa chỉ & thanh toán (hoặc nhắn kèm "giao hàng về ... sđt ..." để mình chốt đơn COD ngay)!`,
      mode: 'action',
      tokens: 0,
      actionLabel: 'Xem giỏ hàng & Thanh toán',
      actionUrl: '/cart',
      cartCount: totalQty
    };
  }

  // Trường hợp bước 2: khách chỉ nhắn địa chỉ + SĐT (vd: "giao hàng về hà nội, sđt 0333513487 cho tôi") -> chốt thẳng đơn từ giỏ hàng hiện tại!
  const phoneOnlyMatch = norm.match(PHONE_REGEX);
  const extractedPhone2 = phoneOnlyMatch ? phoneOnlyMatch[1] : '';
  const extractedAddress2 = extractDeliveryAddress(rawMessage);
  const wantsDelivery = Boolean(extractedAddress2) || norm.includes('giao hang') || norm.includes('giao ve') || norm.includes('ship');

  if (wantsDelivery) {
    const cart = req.sessionStore.cart || [];
    if (!cart.length) {
      return {
        reply: 'Giỏ hàng của bạn hiện đang trống nên mình chưa có món để giao. Bạn nhắn tên món + số lượng (vd: "Đặt 3 Bánh Mì Que Pate giao về Hà Nội, sđt 0333513487") hoặc chọn món từ thực đơn nhé!',
        mode: 'action',
        tokens: 0,
        actionLabel: 'Xem thực đơn 42 món',
        actionUrl: '/products'
      };
    }

    if (!extractedPhone2 || !extractedAddress2) {
      const totalQty = cart.reduce((s, i) => s + i.quantity, 0);
      return {
        reply: `Trong giỏ hàng của bạn đang có ${totalQty} món. Bạn nhắn đủ cả địa chỉ và SĐT (vd: "Giao hàng về Hà Nội, sđt 0333513487") để mình chốt đơn COD ngay, hoặc bấm sang trang thanh toán nhé!`,
        mode: 'action',
        tokens: 0,
        actionLabel: 'Mở trang thanh toán',
        actionUrl: '/checkout'
      };
    }

    // Đối chiếu giá gốc từ DB cho từng món trong giỏ hàng
    const verifiedItems = [];
    for (const cItem of cart) {
      const dbProd = db.prepare('SELECT * FROM Products WHERE Id = ?').get(cItem.productId);
      if (!dbProd || cItem.quantity < 1) continue;
      verifiedItems.push({ product: dbProd, qty: Math.min(20, cItem.quantity) });
    }
    if (!verifiedItems.length) {
      return {
        reply: 'Giỏ hàng không có sản phẩm hợp lệ. Bạn chọn lại món trong thực đơn nhé!',
        mode: 'action',
        tokens: 0,
        actionLabel: 'Xem thực đơn',
        actionUrl: '/products'
      };
    }

    const subtotal = verifiedItems.reduce((s, e) => s + e.product.Price * e.qty, 0);
    const userEmail = req.user?.email || null;
    const customerName = req.user?.fullName || 'Khách đặt qua Nắng AI';
    const createdAt = formatLocalDateTime(new Date());

    const info = db
      .prepare(`
        INSERT INTO Orders (UserEmail, CustomerName, Phone, Address, PaymentMethod, Status, VoucherCode, DiscountAmount, CreatedAt)
        VALUES (?, ?, ?, ?, 'Tiền mặt', 'Đang xử lý', NULL, 0, ?)
      `)
      .run(userEmail, customerName, extractedPhone2, extractedAddress2, createdAt);
    const orderId = Number(info.lastInsertRowid);
    const insertItem = db.prepare('INSERT INTO OrderItems (OrderId, ProductId, Name, Price, Quantity) VALUES (?, ?, ?, ?, ?)');
    for (const e of verifiedItems) {
      insertItem.run(orderId, e.product.Id, e.product.Name, e.product.Price, e.qty);
    }

    req.sessionStore.cart = [];
    logAudit(req, 'ORDER_CREATED', 'Info', `Chốt đơn giỏ hàng #${orderId} qua Nắng AI (Tiền mặt, tổng ${fmtMoney(subtotal)}, giao về ${extractedAddress2}).`);

    if (io) {
      io.to('admins').emit('NewOrderReceived', {
        orderId,
        customerName,
        userEmail: userEmail || '(Chưa gắn email)',
        paymentMethod: 'Tiền mặt',
        isVnPay: false,
        total: subtotal,
        status: 'Đang xử lý',
        createdAt
      });
    }

    const summary = verifiedItems.map((e) => `${e.qty}× ${e.product.Name} (${fmtMoney(e.product.Price * e.qty)})`).join(', ');
    return {
      reply: `✅ Đã đặt đơn hàng thành công (#${orderId})! ${summary} · Tổng: ${fmtMoney(subtotal)} · Giao về: ${extractedAddress2} · SĐT: ${extractedPhone2} · Thanh toán: Tiền mặt (COD).`,
      mode: 'action',
      tokens: 0,
      actionLabel: userEmail ? 'Xem chi tiết đơn hàng' : 'Xem xác nhận đơn',
      actionUrl: userEmail ? `/orders/${orderId}` : `/order-confirmation/${orderId}`,
      cartCount: 0
    };
  }

  if (norm.includes('do uong') || norm.includes('dat mon') || norm.includes('dat nuoc') || norm.includes('mua do uong')) {
    return {
      reply: 'Bạn nhắn tên món + số lượng (vd: "Đặt 2 Bạc Xỉu và 3 Bánh Mì Que Pate về địa chỉ Hà Nội, 0909123456") để mình đặt đơn ngay nhé!',
      mode: 'action',
      tokens: 0,
      actionLabel: 'Xem thực đơn 42 món',
      actionUrl: '/products'
    };
  }

  return null;
}

function findRelevantProducts(norm, products, take = 5) {
  const tokens = [...new Set(norm.split(' ').filter((t) => t.length >= 2))];
  if (!tokens.length) return [];
  return products
    .map((p) => {
      const n = normalizeVietnamese(p.Name);
      const c = normalizeVietnamese(p.Category);
      const d = normalizeVietnamese(p.Description);
      let score = 0;
      if (norm.includes(n)) score += 10;
      if (norm.includes(c)) score += 6;
      for (const tk of tokens) {
        if (n.includes(tk)) score += 3;
        if (c.includes(tk)) score += 2;
        if (d.includes(tk)) score += 1;
      }
      return { product: p, score };
    })
    .filter((x) => x.score >= 3)
    .sort((a, b) => b.score - a.score || a.product.Price - b.product.Price)
    .slice(0, take)
    .map((x) => x.product);
}

function tryLocalReply(norm, products) {
  const isDeliveryAddress = norm.includes('ve dia chi') || norm.includes('giao ve') || norm.includes('ship ve');
  if ((!isDeliveryAddress && (norm.includes('dia chi') || norm.includes('o dau'))) || norm.includes('hotline') || norm.includes('lien he')) {
    return 'Coffee Nắng ở 235 Hoàng Quốc Việt, Nghĩa Đô, Hà Nội · Hotline: 0909 123 456 · Hỗ trợ đặt bàn, thanh toán Tiền mặt và VNPay.';
  }

  const priceMatch = norm.match(PRICE_LIMIT_REGEX);
  if (priceMatch) {
    const raw = Number(priceMatch[1]);
    const maxVnd = raw < 1000 ? raw * 1000 : raw;
    const under = products
      .filter((p) => p.Price <= maxVnd && p.Category !== 'Topping')
      .sort((a, b) => b.Price - a.Price)
      .slice(0, 5);
    if (under.length) {
      return `Các món từ ${fmtMoney(maxVnd)} trở xuống: ${under.map((p) => `${p.Name} (${fmtMoney(p.Price)})`).join(', ')}.`;
    }
  }

  const exact = products.find((p) => norm.includes(normalizeVietnamese(p.Name)));
  if (exact) {
    return `${exact.Name} (${exact.Category}) giá ${fmtMoney(exact.Price)} — ${exact.Description}`;
  }

  if (norm.includes('tinh tao') || norm.includes('dam da') || norm.includes('nhieu cafein') || norm.includes('nhieu caffeine') || norm.includes('chong buon ngu')) {
    return 'Để tỉnh táo nhanh, bạn chọn nhóm đậm vị: Espresso Đá (49.000₫), Cà Phê Đen Đá (35.000₫), Americano Classic (49.000₫) hoặc Cold Brew Truyền Thống (49.000₫ — ủ lạnh 24h giàu caffeine nhưng êm bụng).';
  }
  if (norm.includes('it dang') || norm.includes('ngot') || norm.includes('beo') || norm.includes('de uong')) {
    return 'Gu ngọt béo, ít đắng bạn thử: Bạc Xỉu Foam Dừa (49.000₫), Cà Phê Muối, Caramel Macchiato (65.000₫) hoặc Latte Hạnh Nhân (59.000₫) nhé!';
  }
  if (norm.includes('khong cafein') || norm.includes('khong caffeine') || norm.includes('khong mat ngu') || norm.includes('giai nhiet') || norm.includes('mat lanh')) {
    return 'Không lo mất ngủ & giải nhiệt mát lành có: Hi-Tea Vải (49.000₫), Hi-Tea Đào (49.000₫ — trà hoa Hibiscus không caffeine), Trà Đào Cam Sả (45.000₫) hoặc Trà Lài Nhãn Sen (55.000₫).';
  }
  if (norm.includes('arabica') && norm.includes('robusta')) {
    return 'Arabica thơm hương hoa quả, vị chua thanh, ít caffeine (~1.2–1.5%), hợp Espresso/Americano/Cold Brew. Robusta đậm đắng, hậu mạnh, gấp đôi caffeine (~2.2–2.7%), chuẩn gu cà phê phin Việt Nam.';
  }
  if (norm.includes('cold brew la gi') || norm.includes('u lanh la gi')) {
    return 'Cold Brew là cà phê ủ bằng nước lạnh 16–24 giờ thay vì nước sôi, giúp giảm 60% độ gắt/chua, vị mượt thanh và giữ hương thơm tự nhiên rất dễ uống.';
  }

  for (const cat of CATEGORY_ORDER) {
    if (norm.includes(normalizeVietnamese(cat))) {
      const inCat = products.filter((p) => p.Category.toLowerCase() === cat.toLowerCase()).slice(0, 5);
      if (inCat.length) {
        return `Nhóm ${cat} hiện có: ${inCat.map((p) => `${p.Name} (${fmtMoney(p.Price)})`).join(', ')}.`;
      }
    }
  }

  if (norm.includes('thuc don') || norm.includes('menu') || norm.includes('co mon gi') || norm.includes('co nhung gi')) {
    return `Coffee Nắng có ${products.length} món chia 11 nhóm: ${CATEGORY_ORDER.join(', ')}. Bạn gõ tên nhóm, gu vị (đậm, ngọt, dưới 45k) hoặc đặt món/đặt bàn ngay nhé!`;
  }

  return null;
}

async function callUltraLeanLlm(userMessage, topProducts) {
  const aiCfg = loadConfig().coffeeAi || {};
  const apiKey = String(aiCfg.apiKey || '').trim();
  if (!apiKey) return null;

  const systemPrompt =
    'Bạn là barista AI của Coffee Nắng tại 235 Hoàng Quốc Việt, Hà Nội (quán có ngồi tại chỗ, đặt bàn 2-8 người và giao hàng tận nơi tại Hà Nội). CHỈ trả lời về cà phê, pha chế, thực đơn và đặt bàn của quán; không bịa thông tin. Trả lời tiếng Việt ngắn gọn, tối đa 3 câu.';
  const contextLine = topProducts.length
    ? 'Món liên quan: ' + topProducts.map((p) => `${p.Name} ${fmtMoney(p.Price)}`).join('; ')
    : '';
  const compactPrompt = contextLine ? `${contextLine}\nKhách hỏi: ${userMessage}` : userMessage;
  const maxOut = Math.max(64, Math.min(256, Number(aiCfg.maxOutputTokens || 160)));

  try {
    if (String(aiCfg.provider || 'Gemini').toLowerCase() === 'openai') {
      const resp = await fetch(aiCfg.openAiEndpoint || 'https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`
        },
        body: JSON.stringify({
          model: aiCfg.model || 'gpt-4o-mini',
          max_tokens: maxOut,
          temperature: 0.4,
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: compactPrompt }
          ]
        }),
        signal: AbortSignal.timeout(12000)
      });
      if (!resp.ok) return null;
      const data = await resp.json();
      const text = data.choices?.[0]?.message?.content?.trim();
      if (!text) return null;
      return { reply: text, mode: 'llm', tokens: data.usage?.total_tokens || 0 };
    }

    const model = aiCfg.model || 'gemini-3.5-flash-lite';
    const body = JSON.stringify({
      systemInstruction: { parts: [{ text: systemPrompt }] },
      contents: [{ role: 'user', parts: [{ text: compactPrompt }] }],
      generationConfig: { maxOutputTokens: maxOut, temperature: 0.4 }
    });

    const endpoints = apiKey.startsWith('AQ.')
      ? [
          { url: `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, header: true },
          { url: `https://aiplatform.googleapis.com/v1/publishers/google/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`, header: false }
        ]
      : [{ url: `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, header: true }];

    for (const ep of endpoints) {
      const headers = { 'Content-Type': 'application/json' };
      if (ep.header) headers['x-goog-api-key'] = apiKey;
      const resp = await fetch(ep.url, { method: 'POST', headers, body, signal: AbortSignal.timeout(12000) });
      if (!resp.ok) continue;
      const data = await resp.json();
      const text = data.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
      if (!text) continue;
      return { reply: text, mode: 'llm', tokens: data.usageMetadata?.totalTokenCount || 0 };
    }
    return null;
  } catch {
    return null;
  }
}

export async function askCoffeeAi(rawMessage, req, io) {
  const aiCfg = loadConfig().coffeeAi || {};
  const maxInputChars = Number(aiCfg.maxInputChars || 200);
  let message = String(rawMessage || '').trim();
  if (!message) {
    return { reply: 'Bạn muốn Nắng AI tư vấn món cà phê, đặt bàn hay thêm đồ uống vào giỏ ạ?', mode: 'local', tokens: 0 };
  }
  if (message.length > maxInputChars) message = message.slice(0, maxInputChars);

  const norm = normalizeVietnamese(message);

  // Tầng 0: Chặn ngoài chủ đề (0 token)
  if (OFF_TOPIC_BLOCK_KEYWORDS.some((k) => norm.includes(k))) {
    return {
      reply: 'Mình là trợ lý chuyên về cà phê & thực đơn Coffee Nắng nên chỉ hỗ trợ tư vấn đồ uống, pha chế cà phê, đặt món và đặt bàn thôi ạ.',
      mode: 'guardrail',
      tokens: 0
    };
  }

  const products = db.prepare('SELECT * FROM Products ORDER BY Id').all();

  if (norm.length <= 20 && GREETING_KEYWORDS.some((g) => norm === g || norm.startsWith(`${g} `))) {
    return {
      reply: `Chào bạn! Mình là Nắng AI chuyên về cà phê. Quán có ${products.length} món và hỗ trợ đặt bàn/đặt món ngay trong khung chat. Bạn thích gu đậm, ngọt béo hay muốn đặt bàn?`,
      mode: 'local',
      tokens: 0
    };
  }

  const matchedProducts = findRelevantProducts(norm, products, 5);
  const isTableBooking = TABLE_BOOKING_INTENT_REGEX.test(norm);
  const isInDomain = isTableBooking || matchedProducts.length > 0 || COFFEE_DOMAIN_KEYWORDS.some((k) => norm.includes(k));

  if (!isInDomain) {
    return {
      reply: 'Xin lỗi, mình chỉ tập trung tư vấn về cà phê, đồ uống, bánh và đặt bàn tại Coffee Nắng. Bạn thử hỏi: "Gợi ý cà phê tỉnh táo", "Đặt 1 bàn 2 người 17h hôm nay" hoặc "Đặt 2 Bạc Xỉu" nhé!',
      mode: 'guardrail',
      tokens: 0
    };
  }

  // Tầng 1A: Thao tác thật (0 token)
  if (isTableBooking) {
    const tableReply = handleTableAction(norm, req, io);
    if (tableReply) return tableReply;
  } else if (DRINK_ORDER_INTENT_REGEX.test(norm)) {
    const orderReply = handleDrinkOrder(message, norm, products, req, io);
    if (orderReply) return orderReply;
  }

  // Tầng 1B: Bộ tư vấn cục bộ (0 token)
  const localReply = tryLocalReply(norm, products);
  if (localReply) {
    return { reply: localReply, mode: 'local', tokens: 0 };
  }

  // Kiểm tra Cache RAM
  const cached = aiCache.get(norm);
  if (cached && cached.exp > Date.now()) {
    return { reply: cached.reply, mode: 'cache', tokens: 0 };
  }

  // Tầng 2: Gemini / OpenAI siêu gọn
  const llm = await callUltraLeanLlm(message, matchedProducts.slice(0, 4));
  if (llm) {
    const ttlMs = Math.max(5, Math.min(180, Number(aiCfg.cacheMinutes || 30))) * 60 * 1000;
    aiCache.set(norm, { reply: llm.reply, exp: Date.now() + ttlMs });
    return llm;
  }

  const fallback = matchedProducts.length
    ? `Gợi ý phù hợp tại Coffee Nắng: ${matchedProducts.slice(0, 4).map((p) => `${p.Name} (${fmtMoney(p.Price)})`).join(' · ')}. Bạn muốn thêm món nào vào giỏ?`
    : 'Bạn có thể hỏi tên món (Cold Brew, Cà Phê Muối, Matcha Kyoto), mức giá (dưới 45k), gu vị hoặc nhắn đặt bàn / đặt món trực tiếp nhé!';
  return { reply: fallback, mode: 'local', tokens: 0 };
}
