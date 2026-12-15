import { useEffect, useState, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { apiFetch } from '../api';
import { useAuth } from '../context/AuthContext';
import { useRealtime } from '../context/RealtimeContext';

function defaultSlotLocal() {
  const d = new Date(Date.now() + 60 * 60 * 1000);
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:00`;
}

export default function ReservationModal({ open, initialTime = '', initialGuests = 2, onClose }) {
  const { user } = useAuth();
  const { lastEvent } = useRealtime();

  const [selectedTime, setSelectedTime] = useState(initialTime || defaultSlotLocal());
  const [guests, setGuests] = useState(initialGuests || 2);
  const [availability, setAvailability] = useState(null);
  const [selectedTableId, setSelectedTableId] = useState(null);
  const [customerName, setCustomerName] = useState('');
  const [phone, setPhone] = useState('');
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  useEffect(() => {
    if (open) {
      if (initialTime) setSelectedTime(initialTime);
      if (initialGuests) setGuests(initialGuests);
      if (user?.fullName && !customerName) setCustomerName(user.fullName);
      setError('');
      setSuccessMsg('');
    }
  }, [open, initialTime, initialGuests, user?.fullName]);

  const loadAvailability = useCallback(async () => {
    try {
      const data = await apiFetch(
        `/api/reservations/availability?time=${encodeURIComponent(selectedTime)}&guests=${encodeURIComponent(guests)}`
      );
      setAvailability(data);
      const firstAvail = data.tables?.find((t) => t.isAvailable);
      setSelectedTableId((prev) => {
        if (prev && data.tables?.some((t) => t.id === prev && t.isAvailable)) return prev;
        return firstAvail ? firstAvail.id : null;
      });
    } catch {
      // ignore
    }
  }, [selectedTime, guests]);

  useEffect(() => {
    if (open) loadAvailability();
  }, [open, loadAvailability]);

  useEffect(() => {
    if (open && lastEvent?.type === 'TableAvailabilityChanged') {
      loadAvailability();
    }
  }, [open, lastEvent, loadAvailability]);

  if (!open) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!selectedTableId) {
      setError('Vui lòng chọn 1 bàn trống phù hợp.');
      return;
    }
    setSubmitting(true);
    setError('');
    setSuccessMsg('');
    try {
      const res = await apiFetch('/api/reservations', {
        method: 'POST',
        body: {
          cafeTableId: selectedTableId,
          guestCount: guests,
          reservationTime: selectedTime,
          customerName,
          phone,
          note
        }
      });
      setSuccessMsg(res.message);
      setNote('');
      loadAvailability();
    } catch (err) {
      setError(err.message || 'Không thể đặt bàn lúc này.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="booking-modal-backdrop" onClick={onClose}>
      <div className="booking-modal-dialog" onClick={(e) => e.stopPropagation()}>
        <div className="d-flex justify-content-between align-items-start gap-3 mb-3">
          <div>
            <span className="badge bg-warning text-dark rounded-pill mb-1">Đặt bàn Realtime · Coffee Nắng</span>
            <h2 className="h4 fw-bold mb-1">Chọn bàn trống tại Coffee Nắng</h2>
            <p className="small text-muted mb-0">
              {availability
                ? `Khung giờ ${availability.selectedTimeDisplay}: còn ${availability.availableTablesCount}/${availability.totalTablesCount} bàn trống (${availability.suitableAvailableCount} bàn phù hợp ${guests} người).`
                : 'Đang tải sơ đồ bàn trống...'}
            </p>
          </div>
          <button type="button" className="btn-close" onClick={onClose} aria-label="Đóng" />
        </div>

        {successMsg && (
          <div className="alert alert-success d-flex flex-wrap justify-content-between align-items-center gap-2">
            <span>{successMsg}</span>
            {user && (
              <Link to="/portal?tab=reservations" onClick={onClose} className="btn btn-sm btn-success rounded-pill">
                Xem thông tin đặt bàn
              </Link>
            )}
          </div>
        )}
        {error && <div className="alert alert-danger">{error}</div>}

        <div className="row g-3 mb-3">
          <div className="col-md-7">
            <label className="form-label small fw-semibold">Thời gian đến</label>
            <input
              type="datetime-local"
              className="form-control"
              value={selectedTime}
              onChange={(e) => setSelectedTime(e.target.value)}
            />
          </div>
          <div className="col-md-5">
            <label className="form-label small fw-semibold">Số người</label>
            <select className="form-select" value={guests} onChange={(e) => setGuests(Number(e.target.value))}>
              {[1, 2, 3, 4, 5, 6, 7, 8].map((n) => (
                <option key={n} value={n}>{n} người</option>
              ))}
            </select>
          </div>
        </div>

        <div className="mb-4">
          <div className="small fw-semibold mb-2">Sơ đồ bàn trực tiếp (chọn bàn trống):</div>
          <div className="table-slot-grid">
            {(availability?.tables || []).map((t) => (
              <button
                key={t.id}
                type="button"
                disabled={!t.isAvailable}
                onClick={() => setSelectedTableId(t.id)}
                className={`table-slot-btn ${selectedTableId === t.id ? 'is-selected' : ''}`}
              >
                <div className="d-flex justify-content-between align-items-center mb-1">
                  <span className="badge bg-dark">{t.tableNumber}</span>
                  <span className={`badge ${t.isBooked ? 'bg-danger' : t.fitsGuests ? 'bg-success' : 'bg-secondary'}`}>
                    {t.isOccupied ? 'Đang có khách' : t.isBooked ? 'Đã đặt' : t.fitsGuests ? 'Trống' : `Tối đa ${t.capacity}`}
                  </span>
                </div>
                <div className="small fw-semibold text-truncate">{t.name}</div>
                <div className="text-muted" style={{ fontSize: '0.72rem' }}>
                  {t.capacity} người · {t.area}
                </div>
              </button>
            ))}
          </div>
        </div>

        <form onSubmit={handleSubmit} className="row g-3 border-top pt-3">
          <div className="col-md-4">
            <label className="form-label small fw-semibold">Họ và tên *</label>
            <input
              type="text"
              className="form-control"
              required
              value={customerName}
              onChange={(e) => setCustomerName(e.target.value)}
              placeholder="Nguyễn Văn A"
            />
          </div>
          <div className="col-md-4">
            <label className="form-label small fw-semibold">Số điện thoại *</label>
            <input
              type="tel"
              className="form-control"
              required
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="0909123456"
            />
          </div>
          <div className="col-md-4">
            <label className="form-label small fw-semibold">Ghi chú (không bắt buộc)</label>
            <input
              type="text"
              className="form-control"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Gần cửa sổ, có ổ điện..."
            />
          </div>
          <div className="col-12 d-flex justify-content-end gap-2">
            <button type="button" className="btn btn-outline-secondary rounded-pill px-4" onClick={onClose}>
              Đóng
            </button>
            <button type="submit" disabled={submitting || !selectedTableId} className="btn btn-dark rounded-pill px-4 fw-semibold">
              {submitting ? 'Đang xác nhận...' : 'Xác nhận đặt bàn'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
