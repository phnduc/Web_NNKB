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

const BTN_SIZE = 56;
const MARGIN = 12;
const POS_STORAGE_KEY = 'cafenang_nang_ai_pos';

function clamp(val, min, max) {
  return Math.max(min, Math.min(max, val));
}

function getDefaultBtnPos() {
  if (typeof window === 'undefined') return { x: 24, y: 24 };
  return {
    x: Math.max(MARGIN, window.innerWidth - BTN_SIZE - 22),
    y: Math.max(MARGIN, window.innerHeight - BTN_SIZE - 88)
  };
}

function loadSavedBtnPos() {
  if (typeof window === 'undefined') return { x: 24, y: 24 };
  try {
    const raw = localStorage.getItem(POS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Number.isFinite(parsed?.x) && Number.isFinite(parsed?.y)) {
        return {
          x: clamp(parsed.x, MARGIN, Math.max(MARGIN, window.innerWidth - BTN_SIZE - MARGIN)),
          y: clamp(parsed.y, MARGIN, Math.max(MARGIN, window.innerHeight - BTN_SIZE - MARGIN))
        };
      }
    }
  } catch {
    // ignore
  }
  return getDefaultBtnPos();
}

function computeInitialPanelPos(btnPos) {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const panelW = Math.min(350, Math.round(vw * 0.92));
  const panelH = 445;

  // Nếu nút nằm nửa phải màn hình -> canh phải theo nút; ngược lại canh trái
  const rawX = btnPos.x + BTN_SIZE / 2 > vw / 2 ? btnPos.x + BTN_SIZE - panelW : btnPos.x;
  // Ưu tiên mở phía trên nút; nếu không đủ chỗ thì mở phía dưới
  const rawY = btnPos.y - panelH - 12 >= MARGIN ? btnPos.y - panelH - 12 : btnPos.y + BTN_SIZE + 12;

  return {
    x: clamp(rawX, MARGIN, Math.max(MARGIN, vw - panelW - MARGIN)),
    y: clamp(rawY, MARGIN, Math.max(MARGIN, vh - panelH - MARGIN))
  };
}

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
  const [btnPos, setBtnPos] = useState(loadSavedBtnPos);
  const [panelPos, setPanelPos] = useState(() => computeInitialPanelPos(loadSavedBtnPos()));
  const [draggingTarget, setDraggingTarget] = useState(null); // null | 'btn' | 'panel'
  const [messages, setMessages] = useState([
    {
      id: 'welcome',
      isUser: false,
      text: 'Chào bạn! Mình là Nắng AI chuyên tư vấn cà phê, hương vị, pha chế, đặt món & đặt bàn tại Coffee Nắng.'
    }
  ]);

  const bodyRef = useRef(null);
  const panelRef = useRef(null);
  const dragRef = useRef({
    target: null,
    pointerId: null,
    startX: 0,
    startY: 0,
    originX: 0,
    originY: 0,
    moved: false
  });

  const { refreshCart } = useCart();
  const navigate = useNavigate();

  useEffect(() => {
    if (bodyRef.current) {
      bodyRef.current.scrollTop = bodyRef.current.scrollHeight;
    }
  }, [messages, open]);

  // Giữ nút & khung chat luôn nằm trong vùng nhìn thấy khi đổi kích thước cửa sổ
  useEffect(() => {
    const onResize = () => {
      setBtnPos((prev) => ({
        x: clamp(prev.x, MARGIN, Math.max(MARGIN, window.innerWidth - BTN_SIZE - MARGIN)),
        y: clamp(prev.y, MARGIN, Math.max(MARGIN, window.innerHeight - BTN_SIZE - MARGIN))
      }));
      setPanelPos((prev) => {
        const w = panelRef.current?.offsetWidth || Math.min(350, Math.round(window.innerWidth * 0.92));
        const h = panelRef.current?.offsetHeight || 445;
        return {
          x: clamp(prev.x, MARGIN, Math.max(MARGIN, window.innerWidth - w - MARGIN)),
          y: clamp(prev.y, MARGIN, Math.max(MARGIN, window.innerHeight - h - MARGIN))
        };
      });
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  // Xử lý kéo thả toàn màn hình (chuột + cảm ứng)
  useEffect(() => {
    const onPointerMove = (e) => {
      const d = dragRef.current;
      if (!d.target) return;
      const dx = e.clientX - d.startX;
      const dy = e.clientY - d.startY;
      if (!d.moved && Math.hypot(dx, dy) > 5) {
        d.moved = true;
      }
      if (!d.moved) return;

      if (d.target === 'btn') {
        const nextX = clamp(d.originX + dx, MARGIN, Math.max(MARGIN, window.innerWidth - BTN_SIZE - MARGIN));
        const nextY = clamp(d.originY + dy, MARGIN, Math.max(MARGIN, window.innerHeight - BTN_SIZE - MARGIN));
        setBtnPos({ x: nextX, y: nextY });
      } else if (d.target === 'panel') {
        const w = panelRef.current?.offsetWidth || Math.min(350, Math.round(window.innerWidth * 0.92));
        const h = panelRef.current?.offsetHeight || 445;
        const nextX = clamp(d.originX + dx, MARGIN, Math.max(MARGIN, window.innerWidth - w - MARGIN));
        const nextY = clamp(d.originY + dy, MARGIN, Math.max(MARGIN, window.innerHeight - h - MARGIN));
        setPanelPos({ x: nextX, y: nextY });
      }
    };

    const onPointerUp = () => {
      const d = dragRef.current;
      if (!d.target) return;
      if (d.target === 'btn' && d.moved) {
        setBtnPos((curr) => {
          try {
            localStorage.setItem(POS_STORAGE_KEY, JSON.stringify(curr));
          } catch {
            // ignore
          }
          return curr;
        });
      }
      dragRef.current.target = null;
      setDraggingTarget(null);
    };

    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerUp);
    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
    };
  }, []);

  const startBtnDrag = (e) => {
    if (e.button !== undefined && e.button !== 0) return;
    dragRef.current = {
      target: 'btn',
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      originX: btnPos.x,
      originY: btnPos.y,
      moved: false
    };
    setDraggingTarget('btn');
  };

  const handleBtnClick = () => {
    if (dragRef.current.moved) {
      dragRef.current.moved = false;
      return;
    }
    setOpen((prev) => {
      const next = !prev;
      if (next) {
        setPanelPos(computeInitialPanelPos(btnPos));
      }
      return next;
    });
  };

  const startPanelDrag = (e) => {
    if (e.target.closest('button')) return;
    if (e.button !== undefined && e.button !== 0) return;
    e.preventDefault();
    dragRef.current = {
      target: 'panel',
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      originX: panelPos.x,
      originY: panelPos.y,
      moved: false
    };
    setDraggingTarget('panel');
  };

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
    <>
      <button
        type="button"
        onPointerDown={startBtnDrag}
        onClick={handleBtnClick}
        className="btn btn-warning btn-lg rounded-circle shadow-lg d-flex justify-content-center align-items-center position-fixed"
        style={{
          left: btnPos.x,
          top: btnPos.y,
          width: BTN_SIZE,
          height: BTN_SIZE,
          zIndex: 1060,
          cursor: draggingTarget === 'btn' ? 'grabbing' : 'grab',
          touchAction: 'none',
          userSelect: 'none'
        }}
        aria-label="Mở hoặc kéo trợ lý Nắng AI"
        title="Trợ lý ảo Nắng AI (có thể kéo di chuyển)"
      >
        <span className="fs-3">💬</span>
      </button>

      {open && (
        <div
          ref={panelRef}
          className="card shadow-lg position-fixed"
          style={{
            left: panelPos.x,
            top: panelPos.y,
            width: 350,
            maxWidth: '92vw',
            zIndex: 1065
          }}
        >
          <div
            onPointerDown={startPanelDrag}
            className="card-header bg-dark text-warning fw-bold d-flex justify-content-between align-items-center"
            style={{
              cursor: draggingTarget === 'panel' ? 'grabbing' : 'grab',
              touchAction: 'none',
              userSelect: 'none'
            }}
            title="Giữ và kéo thanh này để di chuyển khung chat"
          >
            <span className="d-flex align-items-center gap-2">
              <span style={{ opacity: 0.65, fontSize: '0.85rem' }}>⋮⋮</span>
              <span>☕ Nắng AI · Chuyên Cà Phê</span>
            </span>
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
    </>
  );
}
