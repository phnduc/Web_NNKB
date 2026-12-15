import { useEffect, useState } from 'react';
import { apiFetch, formatMoney } from '../../api';
import { useRealtime } from '../../context/RealtimeContext';

export default function AdminUsersPage() {
  const { pushToast } = useRealtime();
  const [users, setUsers] = useState([]);
  const [currentUserId, setCurrentUserId] = useState('');

  const load = async () => {
    const res = await apiFetch('/api/admin/users');
    setUsers(res.users || []);
    setCurrentUserId(res.currentUserId || '');
  };

  useEffect(() => {
    load();
  }, []);

  const changeRole = async (id, role) => {
    try {
      const res = await apiFetch(`/api/admin/users/${id}/role`, { method: 'POST', body: { role } });
      pushToast('Cập nhật RBAC', res.message, 'success');
      load();
    } catch (err) {
      pushToast('Không thể đổi vai trò', err.message, 'danger');
    }
  };

  const toggleActive = async (id) => {
    try {
      const res = await apiFetch(`/api/admin/users/${id}/toggle-active`, { method: 'POST' });
      pushToast('Cập nhật trạng thái', res.message, 'warning');
      load();
    } catch (err) {
      pushToast('Lỗi', err.message, 'danger');
    }
  };

  return (
    <>
      <section className="checkout-hero mb-4">
        <span className="checkout-hero__eyebrow">RBAC · Role-Based Access Control</span>
        <h1 className="checkout-hero__title">Quản lý Người dùng &amp; Phân quyền</h1>
        <p className="checkout-hero__subtitle">Phân quyền theo nguyên tắc Đặc quyền Tối thiểu (Customer, Staff, Admin) và khóa/mở khóa tài khoản.</p>
      </section>

      <div className="checkout-card">
        <div className="table-responsive">
          <table className="table align-middle mb-0">
            <thead className="table-light">
              <tr>
                <th>Tài khoản</th>
                <th>Hạng &amp; Chi tiêu</th>
                <th>Vai trò</th>
                <th>2FA</th>
                <th>Trạng thái</th>
                <th className="text-end">Thao tác</th>
              </tr>
            </thead>
            <tbody>
              {users.map((u) => {
                const isSelf = u.Id === currentUserId;
                return (
                  <tr key={u.Id}>
                    <td>
                      <div className="fw-semibold">{u.FullName} {isSelf && <span className="badge bg-warning text-dark">Bạn</span>}</div>
                      <div className="small text-muted">{u.Email}</div>
                    </td>
                    <td>
                      {u.memberTier ? (
                        <div>
                          <span
                            className="badge rounded-pill px-2 py-1"
                            style={{ background: u.memberTierBg || '#fef3c7', color: u.memberTierColor || '#92400e' }}
                          >
                            {u.memberTierIcon} {u.memberTier}
                          </span>
                          <div className="small text-muted mt-1">
                            {formatMoney(u.totalSpent || 0)} · {u.validOrdersCount || 0} đơn · {u.rewardPoints || 0}đ
                          </div>
                        </div>
                      ) : (
                        <span className="small text-muted">Nội bộ</span>
                      )}
                    </td>
                    <td>
                      <select
                        className="form-select form-select-sm"
                        style={{ width: 130 }}
                        disabled={isSelf}
                        value={u.Role}
                        onChange={(e) => changeRole(u.Id, e.target.value)}
                      >
                        <option value="Customer">Customer</option>
                        <option value="Staff">Staff</option>
                        <option value="Admin">Admin</option>
                      </select>
                    </td>
                    <td>
                      <span className={`badge ${u.IsTwoFactorEnabled ? 'bg-success' : 'bg-secondary'}`}>
                        {u.IsTwoFactorEnabled ? 'Bật 2FA' : 'Tắt'}
                      </span>
                    </td>
                    <td>
                      <span className={`badge ${u.IsActive ? 'bg-success' : 'bg-danger'}`}>
                        {u.IsActive ? 'Hoạt động' : 'Bị khóa'}
                      </span>
                    </td>
                    <td className="text-end">
                      <button
                        type="button"
                        disabled={isSelf}
                        onClick={() => toggleActive(u.Id)}
                        className={`btn btn-sm rounded-pill px-3 ${u.IsActive ? 'btn-outline-danger' : 'btn-outline-success'}`}
                      >
                        {u.IsActive ? 'Khóa tài khoản' : 'Mở khóa'}
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}
