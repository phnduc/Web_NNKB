import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { apiFetch } from '../api';
import { useCart } from '../context/CartContext';

const QUICK_PROMPTS = [
  { label: 'Cà phê tỉnh táo', prompt: 'Gợi ý cà phê tỉnh táo' },
  { label: 'Dưới 45k', prompt: 'Món dưới 45k' },
  { label: 'Arabica vs Robusta', prompt: 'Arabica khác Robusta thế nào?' },
  { label: 'Bàn trống', prompt: 'Quán còn bàn trống không?' }
];

function formatMeta(mode, tokens) {
  if (mode === 'llm') return `AI · ${tokens || 0} tokens`;
  if (mode === 'action') return 'Thao tác nhanh · 0 token';
  if (mode === 'cache') return 'Cache · 0 token';
  if (mode === 'guardrail') return 'Chặn ngoài chủ đề · 0 token';
  return 'Tư vấn nhanh · 0 token';
}

export default function NangAiWidget({ onOpenBooking }) {
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [messages, setMessages] = useState([
    {
      id: 'welcome',
      isUser: false,
      text: 'Chào bạn! Mình là Nắng AI chuyên tư vấn cà phê, hương vị, pha chế, đặt món & đặt bàn tại Coffee Nắng.'
    }
  ]);
  const bodyRef = useRef(null);
  const { refreshCart } = useCart();
  const navigate = useNavigate();

  useEffect(() => {
    if (bodyRef.current) {
      bodyRef.current.scrollTop = bodyRef.current.scrollHeight;
    }
  }, [messages, open]);

  const ask = async (raw) => {
    const text = String(raw || '').trim();
    if (!text || sending) return;
    setMessages((prev) => [...prev, { id: `u-${Date.now()}`, isUser: true, text }]);
    setInput('');
    setSending(true);
    try {
      const data = await apiFetch('/api/ai/ask', { method: 'POST', body: { message: text } });
      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          isUser: false,
          text: data.reply || 'Bạn muốn tư vấn món cà phê nào ạ?',
          meta: formatMeta(data.mode, data.tokens),
          actionLabel: data.actionLabel,
          actionUrl: data.actionUrl
        }
      ]);
      if (typeof data.cartCount === 'number') {
        refreshCart();
      }
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          id: `e-${Date.now()}`,
          isUser: false,
          text: err.status === 429 ? 'Bạn đang hỏi quá nhanh, đợi vài giây rồi hỏi tiếp nhé!' : err.message || 'Tạm thời Nắng AI không kết nối được.',
          meta: err.status === 429 ? 'Rate limit · 0 token' : ''
        }
      ]);
    } finally {
      setSending(false);
    }
  };

  const handleActionClick = (url) => {
    if (!url || !url.startsWith('/')) return;
    if (url.startsWith('/?openBooking=true') && onOpenBooking) {
      const params = new URLSearchParams(url.split('?')[1] || '');
      onOpenBooking({
        time: params.get('time') || '',
        guests: Number(params.get('guests') || 2)
      });
      setOpen(false);
      return;
    }
    navigate(url);
    setOpen(false);
  };

  return (
    <div className="position-fixed" style={{ right: '1.4rem', bottom: '5.5rem', zIndex: 1060 }}>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="btn btn-warning btn-lg rounded-circle shadow-lg d-flex justify-content-center align-items-center"
        style={{ width: 56, height: 56 }}
        aria-label="Mở trợ lý Nắng AI"
        title="Trợ lý ảo Nắng AI"
      >
        <span className="fs-3">💬</span>
      </button>

      {open && (
        <div className="card shadow-lg" style={{ width: 350, maxWidth: '90vw', position: 'absolute', bottom: 68, right: 0 }}>
          <div className="card-header bg-dark text-warning fw-bold d-flex justify-content-between align-items-center">
            <span>☕ Nắng AI · Chuyên Cà Phê</span>
            <button type="button" onClick={() => setOpen(false)} className="btn-close btn-close-white" aria-label="Đóng" />
          </div>
          <div className="card-body" style={{ height: 320, overflowY: 'auto', backgroundColor: '#f8f9fa' }} ref={bodyRef}>
            <div className="d-flex flex-wrap gap-1 mb-3">
              {QUICK_PROMPTS.map((q) => (
                <button
                  key={q.label}
                  type="button"
                  onClick={() => ask(q.prompt)}
                  className="btn btn-outline-secondary btn-sm rounded-pill py-0 px-2"
                >
                  {q.label}
                </button>
              ))}
            </div>
            {messages.map((m) => (
              <div key={m.id} className={`d-flex flex-row ${m.isUser ? 'justify-content-end' : 'justify-content-start'} mb-3`}>
                <div className={`p-3 border rounded-4 shadow-sm text-dark ${m.isUser ? 'bg-warning' : 'bg-white'}`} style={{ maxWidth: '88%' }}>
                  <p className={`small mb-0 ${m.isUser ? 'fw-medium' : ''}`}>{m.text}</p>
                  {!m.isUser && m.actionLabel && m.actionUrl && (
                    <div className="mt-2">
                      <button
                        type="button"
                        onClick={() => handleActionClick(m.actionUrl)}
                        className="btn btn-sm btn-warning rounded-pill fw-semibold px-3"
                      >
                        {m.actionLabel}
                      </button>
                    </div>
                  )}
                  {!m.isUser && m.meta && (
                    <div className="text-muted mt-1" style={{ fontSize: '0.7rem' }}>{m.meta}</div>
                  )}
                </div>
              </div>
            ))}
            {sending && (
              <div className="d-flex flex-row justify-content-start mb-2">
                <div className="p-2 px-3 border bg-white rounded-4 small text-muted">☕ Đang tìm câu trả lời...</div>
              </div>
            )}
          </div>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              ask(input);
            }}
            className="card-footer d-flex align-items-center p-2 bg-white gap-2"
          >
            <input
              type="text"
              className="form-control form-control-sm border-dark"
              placeholder="Hỏi cà phê, đặt bàn, đặt món..."
              maxLength={200}
              value={input}
              onChange={(e) => setInput(e.target.value)}
            />
            <button type="submit" disabled={sending} className="btn btn-dark btn-sm px-3">
              Gửi
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
