import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

export default function LoginPage() {
  const { login, verifyTwoFactor, rememberedEmail } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(false);
  const [twoFactorStep, setTwoFactorStep] = useState(false);
  const [twoFactorEmail, setTwoFactorEmail] = useState('');
  const [otpCode, setOtpCode] = useState('');
  const [infoMsg, setInfoMsg] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (rememberedEmail && !email) {
      setEmail(rememberedEmail);
      setRememberMe(true);
    }
  }, [rememberedEmail]);

  const redirectAfterLogin = (user) => {
    if (user?.role === 'Admin') {
      navigate('/admin', { replace: true });
    } else {
      navigate('/portal', { replace: true });
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    setError('');
    setInfoMsg('');
    try {
      const res = await login(email, password, rememberMe);
      if (res.requiresTwoFactor) {
        setTwoFactorStep(true);
        setTwoFactorEmail(res.email || email);
        setOtpCode('');
        setInfoMsg(res.message || 'Vui lòng nhập mã OTP 6 số từ Google Authenticator.');
        return;
      }
      redirectAfterLogin(res.user);
    } catch (err) {
      setError(err.message || 'Đăng nhập thất bại.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleVerify2fa = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    setError('');
    try {
      const res = await verifyTwoFactor(otpCode);
      redirectAfterLogin(res.user);
    } catch (err) {
      setError(err.message || 'Xác thực 2FA thất bại.');
      if (err.data?.expired) {
        setTwoFactorStep(false);
        setOtpCode('');
      }
    } finally {
      setSubmitting(false);
    }
  };

  if (twoFactorStep) {
    return (
      <div className="checkout-card mx-auto my-4" style={{ maxWidth: 460 }}>
        <div className="text-center mb-4">
          <div className="display-5 mb-2">🔐</div>
          <span className="badge bg-success rounded-pill mb-2">Bảo vệ 2 lớp · TOTP 2FA</span>
          <h2 className="fw-bold mb-1">Xác thực 2 yếu tố</h2>
          <p className="small text-muted mb-0">
            Tài khoản <strong>{twoFactorEmail}</strong> đang bật 2FA. Nhập mã OTP 6 số trên Google Authenticator hoặc mã dự phòng (<code>XXXX-XXXX</code>).
          </p>
        </div>

        {infoMsg && <div className="alert alert-info small py-2">{infoMsg}</div>}
        {error && <div className="alert alert-danger small py-2">{error}</div>}

        <form onSubmit={handleVerify2fa}>
          <div className="mb-3">
            <label className="form-label small fw-semibold">Mã OTP 6 số / Mã dự phòng</label>
            <input
              type="text"
              className="form-control form-control-lg text-center fw-bold"
              style={{ letterSpacing: '0.2em' }}
              placeholder="123456"
              maxLength={12}
              autoFocus
              required
              value={otpCode}
              onChange={(e) => setOtpCode(e.target.value)}
            />
          </div>
          <button type="submit" disabled={submitting} className="btn btn-dark w-100 rounded-pill py-2 fw-semibold mb-2">
            {submitting ? 'Đang kiểm tra mã...' : 'Xác minh & Đăng nhập'}
          </button>
          <button
            type="button"
            className="btn btn-outline-secondary w-100 rounded-pill py-2 small"
            onClick={() => {
              setTwoFactorStep(false);
              setOtpCode('');
              setError('');
              setInfoMsg('');
            }}
          >
            ← Quay lại nhập mật khẩu
          </button>
        </form>
      </div>
    );
  }

  return (
    <div className="checkout-card mx-auto my-4" style={{ maxWidth: 460 }}>
      <div className="text-center mb-4">
        <img src="/images/logo.jpg" alt="Cà Phê Nắng" style={{ width: 64, height: 64, borderRadius: '50%', objectFit: 'cover' }} className="mb-2 shadow-sm" />
        <h2 className="fw-bold mb-1">Đăng nhập Cà Phê Nắng</h2>
        <p className="small text-muted mb-0">Bảo vệ bởi PBKDF2-SHA512, Rate Limit, Lockout &amp; Xác thực 2 lớp (TOTP 2FA).</p>
      </div>

      {error && <div className="alert alert-danger small">{error}</div>}

      <form onSubmit={handleSubmit}>
        <div className="mb-3">
          <label className="form-label small fw-semibold">Email</label>
          <input type="email" className="form-control" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="demo@cafenang.vn" />
        </div>
        <div className="mb-2">
          <label className="form-label small fw-semibold">Mật khẩu</label>
          <input type="password" className="form-control" required value={password} onChange={(e) => setPassword(e.target.value)} placeholder="••••••••••••" />
        </div>
        <div className="form-check mb-3">
          <input
            id="rememberMeCheck"
            type="checkbox"
            className="form-check-input"
            checked={rememberMe}
            onChange={(e) => setRememberMe(e.target.checked)}
          />
          <label htmlFor="rememberMeCheck" className="form-check-label small text-muted">
            Nhớ tài khoản (lưu email &amp; giữ phiên 14 ngày)
          </label>
        </div>

        <button type="submit" disabled={submitting} className="btn btn-dark w-100 rounded-pill py-2 fw-semibold">
          {submitting ? 'Đang xác thực...' : 'Đăng nhập'}
        </button>
      </form>

      <div className="text-center mt-3 small">
        Chưa có tài khoản? <Link to="/register" className="fw-semibold">Đăng ký tài khoản mới</Link>
      </div>

      <div className="mt-4 pt-3 border-top small text-muted">
        <div className="fw-semibold mb-1">Tài khoản demo có sẵn:</div>
        <div>• Khách: <code>demo@cafenang.vn</code> / <code>Customer@Nang2026!</code></div>
        <div>• Barista: <code>staff@cafenang.vn</code> / <code>Staff@CafeNang2026!</code></div>
        <div>• Admin: <code>admin@cafenang.vn</code> / <code>Admin@CafeNang2026!</code></div>
      </div>
    </div>
  );
}
