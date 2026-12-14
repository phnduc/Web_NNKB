import { useRealtime } from '../context/RealtimeContext';

export default function ToastStack() {
  const { toasts } = useRealtime();
  if (!toasts.length) return null;

  return (
    <div style={{ position: 'fixed', top: '1rem', right: '1rem', zIndex: 1095, width: '320px', maxWidth: '90vw' }}>
      {toasts.map((t) => {
        const border =
          t.variant === 'danger' ? '#dc2626' : t.variant === 'warning' ? '#d97706' : t.variant === 'success' ? '#16a34a' : '#2563eb';
        return (
          <div
            key={t.id}
            className="bg-white shadow-lg rounded-3 p-3 mb-2"
            style={{ borderLeft: `4px solid ${border}` }}
          >
            <div className="fw-bold small text-dark">{t.title}</div>
            <div className="small text-muted">{t.body}</div>
          </div>
        );
      })}
    </div>
  );
}
