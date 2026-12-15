import { createContext, useContext, useEffect, useRef, useState, useCallback } from 'react';
import { io } from 'socket.io-client';
import { useAuth } from './AuthContext';
import { useCart } from './CartContext';

const RealtimeContext = createContext(null);

export function RealtimeProvider({ children }) {
  const { user } = useAuth();
  const { activeTable } = useCart();
  const socketRef = useRef(null);
  const userRef = useRef(user);
  const activeTableRef = useRef(activeTable);
  userRef.current = user;
  activeTableRef.current = activeTable;

  const [connected, setConnected] = useState(false);
  const [toasts, setToasts] = useState([]);
  const [lastEvent, setLastEvent] = useState(null);
  const [onlineStats, setOnlineStats] = useState({
    onlineUsers: 1,
    onlineConnections: 1,
    onlineCustomers: 0,
    onlineGuests: 1,
    onlineAdmins: 0,
    totalVisitsToday: 1
  });

  const pushToast = useCallback((title, body, variant = 'info') => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setToasts((prev) => [...prev.slice(-4), { id, title, body, variant }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  }, []);

  useEffect(() => {
    const socket = io({ withCredentials: true, transports: ['websocket', 'polling'] });
    socketRef.current = socket;

    const syncTableRoom = () => {
      const currUser = userRef.current;
      const isPriv = currUser && ['Admin', 'Staff'].includes(currUser.role);
      const tableCode = activeTableRef.current?.tableNumber;
      if (!isPriv && tableCode) {
        socket.emit('JoinTableRoom', tableCode);
      } else {
        socket.emit('LeaveTableRoom');
      }
    };

    socket.on('connect', () => {
      setConnected(true);
      syncTableRoom();
    });
    socket.on('disconnect', () => setConnected(false));

    socket.on('NewOrderReceived', (order) => {
      const currUser = userRef.current;
      const isPriv = currUser && ['Admin', 'Staff'].includes(currUser.role);
      setLastEvent({ type: 'NewOrderReceived', payload: order, ts: Date.now() });
      if (!isPriv) return;
      const tablePrefix = order.tableNumber ? `🪑 Bàn ${order.tableNumber} · ` : '';
      pushToast(
        order.tableNumber ? `Đơn tại bàn ${order.tableNumber} (#${order.orderId})` : `Đơn hàng mới #${order.orderId}`,
        `${tablePrefix}${order.customerName} · ${Number(order.total || 0).toLocaleString('vi-VN')} ₫`,
        'success'
      );
    });

    socket.on('OrderStatusUpdated', (payload) => {
      const currUser = userRef.current;
      const isPriv = currUser && ['Admin', 'Staff'].includes(currUser.role);
      const currTable = activeTableRef.current?.tableNumber?.toUpperCase() || '';
      const eventTable = String(payload?.tableNumber || '').toUpperCase();

      // Nếu khách đang ngồi ở 1 bàn cụ thể (vd B01) -> bỏ qua thông báo của bàn khác (vd B02)
      if (!isPriv && currTable && eventTable && eventTable !== currTable) {
        return;
      }
      // Nếu đơn thuộc về 1 email khác (không phải bàn hiện tại) -> bỏ qua
      if (
        !isPriv &&
        payload?.userEmail &&
        currUser?.email &&
        payload.userEmail.toLowerCase() !== currUser.email.toLowerCase() &&
        (!currTable || eventTable !== currTable)
      ) {
        return;
      }

      setLastEvent({ type: 'OrderStatusUpdated', payload, ts: Date.now() });
      if (payload?.isPaid && payload?.tableNumber) {
        pushToast(
          `🪑 Bàn ${payload.tableNumber} đã thanh toán (#${payload.orderId})`,
          `Trạng thái: ${payload.status}${isPriv ? ` · Bàn ${payload.tableNumber} đã tự động mở lại!` : ''}`,
          'success'
        );
      } else {
        const prefix = payload?.tableNumber ? `Bàn ${payload.tableNumber} · ` : '';
        pushToast(`${prefix}Cập nhật đơn #${payload.orderId}`, `Trạng thái mới: ${payload.status}`, 'info');
      }
    });

    socket.on('ReservationCreated', (res) => {
      const currUser = userRef.current;
      const isPriv = currUser && ['Admin', 'Staff'].includes(currUser.role);
      setLastEvent({ type: 'ReservationCreated', payload: res, ts: Date.now() });
      if (!isPriv) return;
      pushToast(`Đặt bàn mới #${res.id}`, `${res.tableNumber} · ${res.customerName} (${res.guestCount} người)`, 'success');
    });

    socket.on('ReservationStatusUpdated', (res) => {
      const currUser = userRef.current;
      const isPriv = currUser && ['Admin', 'Staff'].includes(currUser.role);
      const currTable = activeTableRef.current?.tableNumber?.toUpperCase() || '';
      const eventTable = String(res?.tableNumber || '').toUpperCase();

      // Nếu khách đang ở bàn cụ thể (vd B01) -> chỉ nhận thông báo của bàn đó, không nhận hủy/đổi của bàn khác (vd B02)
      if (!isPriv && currTable && eventTable && eventTable !== currTable) {
        return;
      }
      // Nếu lịch đặt bàn thuộc tài khoản khác -> bỏ qua
      if (
        !isPriv &&
        res?.userEmail &&
        currUser?.email &&
        res.userEmail.toLowerCase() !== currUser.email.toLowerCase()
      ) {
        return;
      }

      setLastEvent({ type: 'ReservationStatusUpdated', payload: res, ts: Date.now() });
      pushToast(
        `Đặt bàn #${res.id} (${res.tableNumber})`,
        `Trạng thái: ${res.status}`,
        res.status === 'Đã hủy' ? 'warning' : 'info'
      );
    });

    socket.on('TableAvailabilityChanged', (payload) => {
      setLastEvent({ type: 'TableAvailabilityChanged', payload, ts: Date.now() });
    });

    socket.on('MenuUpdated', (payload) => {
      // Tự đồng bộ dữ liệu thực đơn ngầm, không bật toast làm phiền khách khi Admin chỉnh sửa
      setLastEvent({ type: 'MenuUpdated', payload, ts: Date.now() });
    });

    socket.on('AuditLogAdded', (log) => {
      const currUser = userRef.current;
      const isPriv = currUser && ['Admin', 'Staff'].includes(currUser.role);
      setLastEvent({ type: 'AuditLogAdded', payload: log, ts: Date.now() });
      if (isPriv && log.severity === 'Critical') {
        pushToast(`Cảnh báo bảo mật: ${log.eventType}`, log.details, 'danger');
      }
    });

    socket.on('RevenueUpdated', (payload) => {
      setLastEvent({ type: 'RevenueUpdated', payload, ts: Date.now() });
    });

    socket.on('OnlineStatsUpdated', (stats) => {
      if (stats) setOnlineStats(stats);
    });

    return () => {
      socket.disconnect();
      socketRef.current = null;
    };
  }, [user?.id, user?.role, pushToast]);

  // Đồng bộ phòng bàn realtime khi khách quét QR bàn mới hoặc thoát bàn
  useEffect(() => {
    const socket = socketRef.current;
    if (!socket || !connected) return;
    const isPriv = user && ['Admin', 'Staff'].includes(user.role);
    if (!isPriv && activeTable?.tableNumber) {
      socket.emit('JoinTableRoom', activeTable.tableNumber);
    } else {
      socket.emit('LeaveTableRoom');
    }
  }, [activeTable?.tableNumber, connected, user]);

  return (
    <RealtimeContext.Provider value={{ socketRef, connected, toasts, pushToast, lastEvent, onlineStats }}>
      {children}
    </RealtimeContext.Provider>
  );
}

export function useRealtime() {
  return useContext(RealtimeContext);
}
