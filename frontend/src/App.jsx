import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import { CartProvider } from './context/CartContext';
import { RealtimeProvider } from './context/RealtimeContext';

import CustomerLayout from './components/CustomerLayout';
import AdminLayout from './components/AdminLayout';

import HomePage from './pages/HomePage';
import ProductsPage from './pages/ProductsPage';
import ProductDetailPage from './pages/ProductDetailPage';
import CartPage from './pages/CartPage';
import CheckoutPage from './pages/CheckoutPage';
import VnPayMockPage from './pages/VnPayMockPage';
import OrderConfirmationPage from './pages/OrderConfirmationPage';
import OrdersPage from './pages/OrdersPage';
import OrderDetailPage from './pages/OrderDetailPage';
import LoginPage from './pages/LoginPage';
import RegisterPage from './pages/RegisterPage';
import AccessDeniedPage from './pages/AccessDeniedPage';
import PortalPage from './pages/PortalPage';
import TableQrLandingPage from './pages/TableQrLandingPage';

import AdminDashboardPage from './pages/admin/AdminDashboardPage';
import AdminRevenuePage from './pages/admin/AdminRevenuePage';
import AdminOrdersPage from './pages/admin/AdminOrdersPage';
import AdminReservationsPage from './pages/admin/AdminReservationsPage';
import AdminTableQrPage from './pages/admin/AdminTableQrPage';
import AdminProductsPage from './pages/admin/AdminProductsPage';
import AdminUsersPage from './pages/admin/AdminUsersPage';
import AdminSecurityPage from './pages/admin/AdminSecurityPage';
import AdminAuditLogsPage from './pages/admin/AdminAuditLogsPage';
import AdminBackupPage from './pages/admin/AdminBackupPage';

function RequireRoles({ roles, children }) {
  const { user, loading } = useAuth();
  if (loading) return <div className="text-center py-5 text-muted">Đang kiểm tra quyền truy cập...</div>;
  if (!user) return <Navigate to="/login" replace />;
  if (!roles.includes(user.role)) return <Navigate to="/access-denied" replace />;
  return children;
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <CartProvider>
          <RealtimeProvider>
            <Routes>
              {/* Khu vực Khách hàng & Công khai */}
              <Route element={<CustomerLayout />}>
                <Route path="/" element={<HomePage />} />
                <Route path="/products" element={<ProductsPage />} />
                <Route path="/products/:id" element={<ProductDetailPage />} />
                <Route path="/cart" element={<CartPage />} />
                <Route path="/checkout" element={<CheckoutPage />} />
                <Route path="/vnpay-mock" element={<VnPayMockPage />} />
                <Route path="/order-confirmation/:id" element={<OrderConfirmationPage />} />
                <Route path="/orders" element={<OrdersPage />} />
                <Route path="/orders/:id" element={<OrderDetailPage />} />
                <Route path="/login" element={<LoginPage />} />
                <Route path="/register" element={<RegisterPage />} />
                <Route path="/access-denied" element={<AccessDeniedPage />} />
                <Route path="/portal" element={<PortalPage />} />
                <Route path="/order/table/:tableNumber" element={<TableQrLandingPage />} />
                <Route
                  path="/staff/orders"
                  element={
                    <RequireRoles roles={['Staff', 'Admin']}>
                      <AdminOrdersPage />
                    </RequireRoles>
                  }
                />
              </Route>

              {/* Khu vực Quản trị viên riêng biệt (Admin Control Center) */}
              <Route
                path="/admin"
                element={
                  <RequireRoles roles={['Admin']}>
                    <AdminLayout />
                  </RequireRoles>
                }
              >
                <Route index element={<AdminDashboardPage />} />
                <Route path="revenue" element={<AdminRevenuePage />} />
                <Route path="orders" element={<AdminOrdersPage />} />
                <Route path="reservations" element={<AdminReservationsPage />} />
                <Route path="table-qr" element={<AdminTableQrPage />} />
                <Route path="products" element={<AdminProductsPage />} />
                <Route path="users" element={<AdminUsersPage />} />
                <Route path="security" element={<AdminSecurityPage />} />
                <Route path="audit-logs" element={<AdminAuditLogsPage />} />
                <Route path="backup" element={<AdminBackupPage />} />
                <Route path="account-security" element={<PortalPage adminMode />} />
              </Route>

              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </RealtimeProvider>
        </CartProvider>
      </AuthProvider>
    </BrowserRouter>
  );
}
