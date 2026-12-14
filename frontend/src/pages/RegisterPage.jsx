import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

export default function RegisterPage() {
  const { register } = useAuth();
  const navigate = useNavigate();
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    setError('');
    try {
      await register(fullName, email, password, confirmPassword);
      navigate('/portal', { replace: true });
    } catch (err) {
      setError(err.message || 'Đăng ký thất bại.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="checkout-card mx-auto my-4" style={{ maxWidth: 480 }}>
      <h2 className="fw-bold text-center mb-1">Tạo tài khoản Cà Phê Nắng</h2>
      <p className="small text-muted text-center mb-4">Mật khẩu yêu cầu tối thiểu 12 ký tự (chữ hoa, thường, số, ký tự đặc biệt).</p>

      {error && <div className="alert alert-danger small">{error}</div>}

      <form onSubmit={handleSubmit}>
        <div className="mb-3">
          <label className="form-label small fw-semibold">Họ và tên</label>
          <input className="form-control" required value={fullName} onChange={(e) => setFullName(e.target.value)} />
        </div>
        <div className="mb-3">
          <label className="form-label small fw-semibold">Email</label>
          <input type="email" className="form-control" required value={email} onChange={(e) => setEmail(e.target.value)} />
        </div>
        <div className="mb-3">
          <label className="form-label small fw-semibold">Mật khẩu mạnh</label>
          <input type="password" className="form-control" required value={password} onChange={(e) => setPassword(e.target.value)} />
        </div>
        <div className="mb-4">
          <label className="form-label small fw-semibold">Nhập lại mật khẩu</label>
          <input type="password" className="form-control" required value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} />
        </div>
        <button type="submit" disabled={submitting} className="btn btn-dark w-100 rounded-pill py-2 fw-semibold">
          {submitting ? 'Đang tạo tài khoản...' : 'Đăng ký'}
        </button>
      </form>

      <div className="text-center mt-3 small">
        Đã có tài khoản? <Link to="/login" className="fw-semibold">Đăng nhập ngay</Link>
      </div>
    </div>
  );
}
