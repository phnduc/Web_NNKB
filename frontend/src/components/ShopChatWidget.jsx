import { useEffect, useRef, useState } from 'react';
import { useRealtime } from '../context/RealtimeContext';
import { useAuth } from '../context/AuthContext';

export default function ShopChatWidget() {
  const { socketRef, connected } = useRealtime();
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState('');
  const [guestName, setGuestName] = useState('');
  const [unread, setUnread] = useState(0);
  const [shaking, setShaking] = useState(false);
  const openRef = useRef(open);
  const listRef = useRef(null);

  openRef.current = open;

  useEffect(() => {
    const socket = socketRef.current;
    if (!socket) return;

    const onHistory = (payload) => {
      setMessages(payload?.messages || []);
    };
    const onMessage = (msg) => {
      setMessages((prev) => [...prev, msg]);
      const isFromShop = ['Admin', 'Staff'].includes(msg.senderRole);
      if (isFromShop && !openRef.current) {
        setUnread((u) => u + 1);
        setShaking(true);
        setTimeout(() => setShaking(false), 1100);
      }
    };

    socket.on('ChatHistory', onHistory);
    socket.on('ReceiveChatMessage', onMessage);
    return () => {
      socket.off('ChatHistory', onHistory);
      socket.off('ReceiveChatMessage', onMessage);
    };
  }, [socketRef, connected]);

  useEffect(() => {
    if (open) setUnread(0);
    if (listRef.current) listRef.current.scrollTop = listRef.current.scrollHeight;
  }, [open, messages]);

  const sendMessage = (e) => {
    e.preventDefault();
    const text = input.trim();
    if (!text || !socketRef.current) return;
    socketRef.current.emit('SendChatMessage', {
      message: text,
      senderName: user?.fullName || guestName.trim() || 'Khách hàng'
    });
    setInput('');
  };

  return (
    <div className="position-fixed" style={{ right: '1.4rem', bottom: '1.4rem', zIndex: 1055 }}>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className={`btn btn-dark rounded-pill shadow-lg px-3 py-2 d-flex align-items-center gap-2 position-relative ${shaking ? 'shop-chat-shake' : ''}`}
      >
        <span>☕</span>
        <span className="small fw-semibold">Chat quán</span>
        {unread > 0 && <span className="shop-chat-badge">{unread > 9 ? '9+' : unread}</span>}
      </button>

      {open && (
        <div className="card shadow-lg" style={{ width: 340, maxWidth: '90vw', position: 'absolute', bottom: 56, right: 0 }}>
          <div className="card-header bg-dark text-white d-flex justify-content-between align-items-center">
            <div>
              <div className="fw-bold small">Chat trực tiếp với Coffee Nắng</div>
              <div style={{ fontSize: '0.72rem', opacity: 0.78 }}>{connected ? '● Đang trực tuyến' : '○ Đang kết nối...'}</div>
            </div>
            <button type="button" onClick={() => setOpen(false)} className="btn-close btn-close-white" aria-label="Đóng" />
          </div>
          <div className="card-body p-3" style={{ height: 300, overflowY: 'auto', background: '#f8f6f2' }} ref={listRef}>
            {!messages.length ? (
              <div className="text-center text-muted small py-4">Gửi tin nhắn để nhân viên Coffee Nắng hỗ trợ ngay nhé!</div>
            ) : (
              messages.map((m) => {
                const isSelf = !['Admin', 'Staff'].includes(m.senderRole);
                return (
                  <div key={m.id || `${m.sentAt}-${Math.random()}`} className="mb-2 d-flex flex-column">
                    <div className={`p-2 px-3 shadow-sm ${isSelf ? 'shop-chat-bubble-self' : 'shop-chat-bubble-other'}`}>
                      <div className="d-flex justify-content-between gap-2 mb-1" style={{ fontSize: '0.7rem', opacity: 0.75 }}>
                        <strong>{m.senderName}</strong>
                        <span>{String(m.sentAt || '').slice(11, 16)}</span>
                      </div>
                      <div className="small">{m.message}</div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
          <form onSubmit={sendMessage} className="card-footer bg-white p-2">
            {!user && (
              <input
                type="text"
                className="form-control form-control-sm mb-2"
                placeholder="Tên của bạn (tùy chọn)..."
                value={guestName}
                onChange={(e) => setGuestName(e.target.value)}
              />
            )}
            <div className="d-flex gap-2">
              <input
                type="text"
                className="form-control form-control-sm"
                placeholder="Nhập tin nhắn gửi quán..."
                maxLength={500}
                value={input}
                onChange={(e) => setInput(e.target.value)}
              />
              <button type="submit" className="btn btn-dark btn-sm px-3">Gửi</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
