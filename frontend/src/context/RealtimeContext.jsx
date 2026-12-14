import { createContext, useContext, useEffect, useRef, useState, useCallback } from 'react';
import { io } from 'socket.io-client';
import { useAuth } from './AuthContext';

const RealtimeContext = createContext(null);

export function RealtimeProvider({ children }) {
  const { user } = useAuth();
  const socketRef = useRef(null);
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

    socket.on('connect', () => setConnected(true));
    socket.on('disconnect', () => setConnected(false));

    socket.on('NewOrderReceived', (order) => {
      setLastEvent({ type: 'NewOrderReceived', payload: order, ts: Date.now() });
      pushToast(`Đơn hàng mới #${order.orderId}`, `${order.customerName} · ${Number(order.total || 0).toLocaleString('vi-VN')} ₫`, 'success');
    });

    socket.on('OrderStatusUpdated', (payload) => {
      setLastEvent({ type: 'OrderStatusUpdated', payload, ts: Date.now() });
      pushToast(`Cập nhật đơn #${payload.orderId}`, `Trạng thái mới: ${payload.status}`, 'info');
    });

    socket.on('ReservationCreated', (res) => {
      setLastEvent({ type: 'ReservationCreated', payload: res, ts: Date.now() });
      pushToast(`Đặt bàn mới #${res.id}`, `${res.tableNumber} · ${res.customerName} (${res.guestCount} người)`, 'success');
    });

    socket.on('ReservationStatusUpdated', (res) => {
      setLastEvent({ type: 'ReservationStatusUpdated', payload: res, ts: Date.now() });
      pushToast(`Đặt bàn #${res.id} (${res.tableNumber})`, `Trạng thái: ${res.status}`, res.status === 'Đã hủy' ? 'warning' : 'info');
    });

    socket.on('TableAvailabilityChanged', (payload) => {
      setLastEvent({ type: 'TableAvailabilityChanged', payload, ts: Date.now() });
    });

    socket.on('MenuUpdated', (payload) => {
      setLastEvent({ type: 'MenuUpdated', payload, ts: Date.now() });
      if (payload?.message) pushToast('Cập nhật Thực đơn', payload.message, 'info');
    });

    socket.on('AuditLogAdded', (log) => {
      setLastEvent({ type: 'AuditLogAdded', payload: log, ts: Date.now() });
      if (log.severity === 'Critical') {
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

  return (
    <RealtimeContext.Provider value={{ socketRef, connected, toasts, pushToast, lastEvent, onlineStats }}>
      {children}
    </RealtimeContext.Provider>
  );
}

export function useRealtime() {
  return useContext(RealtimeContext);
}
