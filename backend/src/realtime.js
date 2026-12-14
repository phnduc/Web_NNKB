import { db, formatLocalDateTime } from './db.js';
import { verifyToken, AUTH_COOKIE_NAME, SID_COOKIE_NAME } from './security/auth.js';

const onlineSockets = new Map();
let visitsDayKey = new Date().toISOString().slice(0, 10);
const uniqueVisitorsToday = new Set();

function refreshDayTracker() {
  const today = new Date().toISOString().slice(0, 10);
  if (today !== visitsDayKey) {
    visitsDayKey = today;
    uniqueVisitorsToday.clear();
  }
}

export function getOnlineStats() {
  refreshDayTracker();
  const byVisitor = new Map();
  for (const info of onlineSockets.values()) {
    const existing = byVisitor.get(info.visitorKey);
    if (!existing || ['Admin', 'Staff'].includes(info.role)) {
      byVisitor.set(info.visitorKey, info.role);
    }
  }

  let onlineAdmins = 0;
  let onlineCustomers = 0;
  let onlineGuests = 0;
  for (const role of byVisitor.values()) {
    if (role === 'Admin' || role === 'Staff') onlineAdmins += 1;
    else if (role === 'Customer') onlineCustomers += 1;
    else onlineGuests += 1;
  }

  return {
    onlineUsers: byVisitor.size,
    onlineConnections: onlineSockets.size,
    onlineCustomers,
    onlineGuests,
    onlineAdmins,
    totalVisitsToday: Math.max(uniqueVisitorsToday.size, byVisitor.size),
    updatedAt: new Date().toTimeString().slice(0, 8)
  };
}

function parseCookies(cookieHeader) {
  const result = {};
  if (!cookieHeader) return result;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx < 0) continue;
    const k = part.slice(0, idx).trim();
    const v = decodeURIComponent(part.slice(idx + 1).trim());
    result[k] = v;
  }
  return result;
}

function getConversationKey(socketUser, sid) {
  if (socketUser?.email) return `user:${socketUser.email.toLowerCase()}`;
  return `guest:${(sid || socketUser?.guestId || 'anon').slice(0, 12)}`;
}

function getAdminThreads() {
  const rows = db
    .prepare(`
      SELECT ConversationKey, CustomerDisplayName, SenderName, SenderRole, Message, SentAt, IsReadByAdmin
      FROM ChatMessages
      WHERE ConversationKey != ''
      ORDER BY Id DESC
      LIMIT 400
    `)
    .all();

  const map = new Map();
  for (const row of rows) {
    const isUnreadCustomerMsg = !['Admin', 'Staff'].includes(row.SenderRole) && row.IsReadByAdmin === 0;
    if (!map.has(row.ConversationKey)) {
      map.set(row.ConversationKey, {
        conversationKey: row.ConversationKey,
        customerDisplayName: row.CustomerDisplayName || row.SenderName || 'Khách hàng',
        lastMessage: row.Message,
        lastSenderRole: row.SenderRole,
        lastSentAt: row.SentAt,
        messageCount: 1,
        unreadCount: isUnreadCustomerMsg ? 1 : 0
      });
    } else {
      const existing = map.get(row.ConversationKey);
      existing.messageCount += 1;
      if (isUnreadCustomerMsg) existing.unreadCount += 1;
      if (!existing.customerDisplayName && row.CustomerDisplayName) {
        existing.customerDisplayName = row.CustomerDisplayName;
      }
    }
  }
  return [...map.values()];
}

function markConversationReadByAdmin(conversationKey) {
  if (!conversationKey) return;
  db.prepare("UPDATE ChatMessages SET IsReadByAdmin = 1 WHERE ConversationKey = ? AND IsReadByAdmin = 0").run(conversationKey);
}

function getMessagesForConversation(conversationKey) {
  return db
    .prepare(`
      SELECT Id AS id, ConversationKey AS conversationKey, CustomerDisplayName AS customerDisplayName,
             SenderName AS senderName, SenderRole AS senderRole, Message AS message, SentAt AS sentAt
      FROM ChatMessages
      WHERE ConversationKey = ?
      ORDER BY Id DESC
      LIMIT 60
    `)
    .all(conversationKey)
    .reverse();
}

export function attachRealtime(io) {
  io.on('connection', (socket) => {
    const cookies = parseCookies(socket.handshake.headers.cookie);
    const decoded = verifyToken(cookies[AUTH_COOKIE_NAME]);
    const sid = cookies[SID_COOKIE_NAME] || socket.id.slice(0, 12);

    let socketUser = null;
    if (decoded?.id) {
      const row = db.prepare('SELECT Id, FullName, Email, Role, IsActive FROM Users WHERE Id = ?').get(decoded.id);
      if (row && row.IsActive === 1) {
        socketUser = { id: row.Id, fullName: row.FullName, email: row.Email, role: row.Role };
      }
    }

    const isStaffOrAdmin = socketUser && ['Admin', 'Staff'].includes(socketUser.role);
    const ownConvKey = getConversationKey(socketUser, sid);

    refreshDayTracker();
    const visitorKey = socketUser?.email ? `user:${socketUser.email.toLowerCase()}` : `guest:${sid}`;
    onlineSockets.set(socket.id, {
      visitorKey,
      role: socketUser?.role || 'Guest',
      connectedAt: Date.now()
    });
    uniqueVisitorsToday.add(visitorKey);
    io.emit('OnlineStatsUpdated', getOnlineStats());

    socket.on('disconnect', () => {
      onlineSockets.delete(socket.id);
      io.emit('OnlineStatsUpdated', getOnlineStats());
    });

    if (isStaffOrAdmin) {
      socket.join('admins');
      socket.emit('AdminChatThreads', getAdminThreads());
    } else {
      if (socketUser?.email) {
        socket.join(`user:${socketUser.email.toLowerCase()}`);
      }
      socket.join(`chat:${ownConvKey}`);
      socket.emit('ChatHistory', {
        conversationKey: ownConvKey,
        messages: getMessagesForConversation(ownConvKey)
      });
    }

    socket.on('JoinOrderRoom', (orderId) => {
      if (Number.isInteger(Number(orderId))) {
        socket.join(`order:${Number(orderId)}`);
      }
    });

    socket.on('AdminSelectConversation', (conversationKey) => {
      if (!isStaffOrAdmin || !conversationKey) return;
      markConversationReadByAdmin(conversationKey);
      socket.emit('ChatHistory', {
        conversationKey,
        messages: getMessagesForConversation(conversationKey)
      });
      io.to('admins').emit('AdminChatThreads', getAdminThreads());
    });

    socket.on('AdminMarkRead', (conversationKey) => {
      if (!isStaffOrAdmin || !conversationKey) return;
      markConversationReadByAdmin(conversationKey);
      io.to('admins').emit('AdminChatThreads', getAdminThreads());
    });

    socket.on('SendChatMessage', (payload) => {
      const rawMsg = String(payload?.message || '').trim();
      if (!rawMsg) return;
      const safeMsg = rawMsg.slice(0, 500);
      const sentAt = formatLocalDateTime(new Date());

      let conversationKey = ownConvKey;
      let customerDisplayName = socketUser?.fullName || String(payload?.senderName || 'Khách hàng').trim().slice(0, 80) || 'Khách hàng';
      let senderName = customerDisplayName;
      let senderRole = socketUser?.role || 'Guest';
      let isReadByAdmin = 0;

      if (isStaffOrAdmin) {
        conversationKey = String(payload?.conversationKey || '').trim();
        if (!conversationKey) return;
        const prev = db.prepare('SELECT CustomerDisplayName FROM ChatMessages WHERE ConversationKey = ? ORDER BY Id DESC LIMIT 1').get(conversationKey);
        customerDisplayName = prev?.CustomerDisplayName || conversationKey;
        senderName = socketUser.fullName;
        senderRole = socketUser.role;
        isReadByAdmin = 1;
        markConversationReadByAdmin(conversationKey);
      }

      const info = db
        .prepare(`
          INSERT INTO ChatMessages (ConversationKey, CustomerDisplayName, SenderName, SenderRole, Message, SentAt, IsReadByAdmin)
          VALUES (?, ?, ?, ?, ?, ?, ?)
        `)
        .run(conversationKey, customerDisplayName, senderName, senderRole, safeMsg, sentAt, isReadByAdmin);

      const msgObj = {
        id: Number(info.lastInsertRowid),
        conversationKey,
        customerDisplayName,
        senderName,
        senderRole,
        message: safeMsg,
        sentAt
      };

      io.to(`chat:${conversationKey}`).emit('ReceiveChatMessage', msgObj);
      io.to('admins').emit('ReceiveChatMessage', msgObj);
      io.to('admins').emit('AdminChatThreads', getAdminThreads());
    });
  });
}
