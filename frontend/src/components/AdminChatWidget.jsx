import { useEffect, useRef, useState } from 'react';
import { useRealtime } from '../context/RealtimeContext';

const THREADS_PER_PAGE = 10;

export default function AdminChatWidget() {
  const { socketRef, connected } = useRealtime();
  const [open, setOpen] = useState(false);
  const [threads, setThreads] = useState([]);
  const [threadPage, setThreadPage] = useState(1);
  const [selectedKey, setSelectedKey] = useState('');
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState('');
  const [shaking, setShaking] = useState(false);

  const openRef = useRef(open);
  const selectedRef = useRef(selectedKey);
  const listRef = useRef(null);
  openRef.current = open;
  selectedRef.current = selectedKey;

  useEffect(() => {
    const socket = socketRef.current;
    if (!socket) return;

    const onThreads = (list) => {
      setThreads(list || []);
    };

    const onHistory = (payload) => {
      if (payload?.conversationKey === selectedRef.current) {
        setMessages(payload.messages || []);
      }
    };

    const onMessage = (msg) => {
      const isCustomer = !['Admin', 'Staff'].includes(msg.senderRole);
      if (msg.conversationKey === selectedRef.current) {
        setMessages((prev) => [...prev, msg]);
        if (isCustomer && openRef.current) {
          // Đang mở đúng hội thoại này -> đánh dấu đã đọc ngay để không bị kẹt số chưa đọc
          socket.emit('AdminMarkRead', msg.conversationKey);
          return;
        }
      }
      if (isCustomer && (!openRef.current || msg.conversationKey !== selectedRef.current)) {
        setShaking(true);
        setTimeout(() => setShaking(false), 1100);
      }
    };

    socket.on('AdminChatThreads', onThreads);
    socket.on('ChatHistory', onHistory);
    socket.on('ReceiveChatMessage', onMessage);
    return () => {
      socket.off('AdminChatThreads', onThreads);
      socket.off('ChatHistory', onHistory);
      socket.off('ReceiveChatMessage', onMessage);
    };
  }, [socketRef, connected]);

  useEffect(() => {
    if (listRef.current) listRef.current.scrollTop = listRef.current.scrollHeight;
  }, [messages, open, selectedKey]);

  const selectThread = (convKey) => {
    setSelectedKey(convKey);
    socketRef.current?.emit('AdminSelectConversation', convKey);
  };

  const handleToggleOpen = () => {
    setOpen((prev) => {
      const next = !prev;
      if (next) {
        if (selectedRef.current) {
          socketRef.current?.emit('AdminSelectConversation', selectedRef.current);
        } else if (threads.length === 1) {
          const onlyKey = threads[0].conversationKey;
          setSelectedKey(onlyKey);
          socketRef.current?.emit('AdminSelectConversation', onlyKey);
        }
      }
      return next;
    });
  };

  const sendReply = (e) => {
    e.preventDefault();
    const text = input.trim();
    if (!text || !selectedKey || !socketRef.current) return;
    socketRef.current.emit('SendChatMessage', { conversationKey: selectedKey, message: text });
    setInput('');
  };

  const totalUnread = threads.reduce((sum, t) => sum + Number(t.unreadCount || 0), 0);
  const selectedThread = threads.find((t) => t.conversationKey === selectedKey);
  const totalThreadPages = Math.max(1, Math.ceil(threads.length / THREADS_PER_PAGE));
  const safeThreadPage = Math.min(threadPage, totalThreadPages);
  const pagedThreads = threads.slice(
    (safeThreadPage - 1) * THREADS_PER_PAGE,
    safeThreadPage * THREADS_PER_PAGE
  );

  useEffect(() => {
    if (threadPage > totalThreadPages) {
      setThreadPage(totalThreadPages);
    }
  }, [threadPage, totalThreadPages]);

  return (
    <div className="position-fixed" style={{ right: '1.4rem', bottom: '1.4rem', zIndex: 1060 }}>
      <button
        type="button"
        onClick={handleToggleOpen}
        className={`btn btn-dark rounded-pill shadow-lg px-3 py-2 d-flex align-items-center gap-2 position-relative ${shaking ? 'shop-chat-shake' : ''}`}
      >
        <span>💬</span>
        <span className="small fw-semibold">Chat khách hàng</span>
        {totalUnread > 0 && <span className="shop-chat-badge">{totalUnread > 9 ? '9+' : totalUnread}</span>}
      </button>

      {open && (
        <div
          className="card shadow-lg border-0 overflow-hidden"
          style={{ width: 540, maxWidth: '94vw', position: 'absolute', bottom: 56, right: 0 }}
        >
          <div className="card-header bg-dark text-white d-flex justify-content-between align-items-center">
            <div>
              <div className="fw-bold small">
                {selectedThread ? `Đang chat: ${selectedThread.customerDisplayName}` : 'Hộp thư khách hàng (Realtime)'}
              </div>
              <div style={{ fontSize: '0.72rem', opacity: 0.78 }}>
                {totalUnread > 0 ? `${totalUnread} tin chưa đọc · ` : ''}{connected ? '● Trực tuyến' : '○ Ngoại tuyến'}
              </div>
            </div>
            <button type="button" onClick={() => setOpen(false)} className="btn-close btn-close-white" aria-label="Đóng" />
          </div>

          <div className="d-flex" style={{ height: 400 }}>
            {threads.length >= 1 && (
              <div className="border-end bg-light d-flex flex-column" style={{ width: 200, flexShrink: 0 }}>
                <div className="p-2 small fw-bold text-muted border-bottom d-flex justify-content-between align-items-center">
                  <span>Khách ({threads.length})</span>
                  {totalUnread > 0 && <span className="badge bg-danger rounded-pill">{totalUnread}</span>}
                </div>
                <div className="flex-grow-1" style={{ overflowY: 'auto' }}>
                  {pagedThreads.map((t) => {
                    const uCount = Number(t.unreadCount || 0);
                    const active = t.conversationKey === selectedKey;
                    return (
                      <button
                        key={t.conversationKey}
                        type="button"
                        onClick={() => selectThread(t.conversationKey)}
                        className={`w-100 text-start border-0 border-bottom p-2 ${active ? 'bg-warning bg-opacity-25' : 'bg-transparent'}`}
                      >
                        <div className="d-flex justify-content-between align-items-center gap-1">
                          <span className={`small text-truncate ${uCount > 0 ? 'fw-bold text-dark' : 'fw-semibold'}`}>{t.customerDisplayName}</span>
                          {uCount > 0 && <span className="badge bg-danger rounded-pill">{uCount}</span>}
                        </div>
                        <div className="text-muted text-truncate" style={{ fontSize: '0.74rem' }}>{t.lastMessage}</div>
                      </button>
                    );
                  })}
                </div>
                <div className="border-top bg-white px-2 py-1 d-flex justify-content-between align-items-center" style={{ fontSize: '0.72rem' }}>
                  <button
                    type="button"
                    disabled={safeThreadPage <= 1}
                    onClick={() => setThreadPage((p) => Math.max(1, p - 1))}
                    className="btn btn-outline-secondary btn-sm py-0 px-2"
                    style={{ fontSize: '0.72rem', lineHeight: 1.4 }}
                    title="Trang trước"
                  >
                    ‹
                  </button>
                  <span className="text-muted fw-semibold">
                    Trang {safeThreadPage}/{totalThreadPages}
                  </span>
                  <button
                    type="button"
                    disabled={safeThreadPage >= totalThreadPages}
                    onClick={() => setThreadPage((p) => Math.min(totalThreadPages, p + 1))}
                    className="btn btn-outline-secondary btn-sm py-0 px-2"
                    style={{ fontSize: '0.72rem', lineHeight: 1.4 }}
                    title="Trang sau"
                  >
                    ›
                  </button>
                </div>
              </div>
            )}

            <div className="d-flex flex-column flex-grow-1" style={{ minWidth: 0 }}>
              <div className="flex-grow-1 p-3" style={{ overflowY: 'auto', background: '#f8f6f2' }} ref={listRef}>
                {!selectedKey ? (
                  <div className="text-center text-muted small py-5">
                    {threads.length ? 'Bấm chọn 1 khách hàng bên trái để xem và trả lời.' : 'Chưa có khách hàng nào nhắn tin.'}
                  </div>
                ) : !messages.length ? (
                  <div className="text-center text-muted small py-5">Chưa có tin nhắn trong hội thoại này.</div>
                ) : (
                  messages.map((m) => {
                    const isSelf = ['Admin', 'Staff'].includes(m.senderRole);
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
              <form onSubmit={sendReply} className="border-top bg-white p-2 d-flex gap-2">
                <input
                  type="text"
                  className="form-control form-control-sm"
                  placeholder={selectedKey ? 'Nhập câu trả lời gửi khách...' : 'Chọn khách hàng trước...'}
                  disabled={!selectedKey}
                  maxLength={500}
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                />
                <button type="submit" disabled={!selectedKey} className="btn btn-dark btn-sm px-3 text-nowrap">Gửi</button>
              </form>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
