import { db } from '../db.js';
import { buildMemberVouchers } from '../seedData.js';

export function getUserSpendStats(userEmail) {
  if (!userEmail) return { totalOrdersCount: 0, totalSpent: 0 };
  const orders = db
    .prepare('SELECT OrderId, Status, DiscountAmount FROM Orders WHERE lower(UserEmail) = lower(?)')
    .all(userEmail);
  let totalSpent = 0;
  for (const o of orders) {
    if (String(o.Status || '').toLowerCase().includes('hủy')) continue;
    const items = db.prepare('SELECT Price, Quantity FROM OrderItems WHERE OrderId = ?').all(o.OrderId);
    const sub = items.reduce((s, i) => s + i.Price * i.Quantity, 0);
    totalSpent += Math.max(0, sub - Number(o.DiscountAmount || 0));
  }
  return { totalOrdersCount: orders.length, totalSpent };
}

export function listCheckoutVouchers(userEmail) {
  const { totalOrdersCount, totalSpent } = getUserSpendStats(userEmail);
  return buildMemberVouchers(totalOrdersCount, totalSpent);
}

export function evaluateVoucher({ rawCode, subtotal, paymentMethod = 'Tiền mặt', userEmail = null }) {
  const code = String(rawCode || '').trim().toUpperCase();
  if (!code) {
    return { valid: false, code: '', discountAmount: 0, finalTotal: subtotal, message: 'Vui lòng nhập mã voucher.' };
  }

  const safeSubtotal = Math.max(0, Number(subtotal) || 0);

  if (code === 'NANGWELCOME20') {
    if (safeSubtotal < 40000) {
      return { valid: false, code, discountAmount: 0, finalTotal: safeSubtotal, message: 'Mã NANGWELCOME20 áp dụng cho đơn từ 40.000 ₫.' };
    }
    const discount = Math.min(50000, Math.round(safeSubtotal * 0.2));
    return {
      valid: true,
      code,
      discountAmount: discount,
      finalTotal: Math.max(0, safeSubtotal - discount),
      label: 'Giảm 20% (tối đa 50.000 ₫)',
      message: `Áp dụng thành công ${code}: giảm ${discount.toLocaleString('vi-VN')} ₫!`
    };
  }

  if (code === 'VNPAY15K') {
    if (paymentMethod !== 'VNPay') {
      return { valid: false, code, discountAmount: 0, finalTotal: safeSubtotal, message: 'Mã VNPAY15K chỉ áp dụng khi chọn phương thức thanh toán VNPay.' };
    }
    if (safeSubtotal < 70000) {
      return { valid: false, code, discountAmount: 0, finalTotal: safeSubtotal, message: 'Mã VNPAY15K áp dụng cho đơn từ 70.000 ₫.' };
    }
    const discount = Math.min(15000, safeSubtotal);
    return {
      valid: true,
      code,
      discountAmount: discount,
      finalTotal: Math.max(0, safeSubtotal - discount),
      label: 'Giảm thẳng 15.000 ₫ qua VNPay',
      message: `Áp dụng thành công ${code}: giảm ${discount.toLocaleString('vi-VN')} ₫!`
    };
  }

  if (code === 'FREESHIPNANG') {
    if (safeSubtotal < 90000) {
      return { valid: false, code, discountAmount: 0, finalTotal: safeSubtotal, message: 'Mã FREESHIPNANG áp dụng cho đơn từ 90.000 ₫.' };
    }
    const discount = Math.min(15000, safeSubtotal);
    return {
      valid: true,
      code,
      discountAmount: discount,
      finalTotal: Math.max(0, safeSubtotal - discount),
      label: 'Ưu đãi miễn phí giao hàng (-15.000 ₫)',
      message: `Áp dụng thành công ${code}: hỗ trợ phí giao hàng ${discount.toLocaleString('vi-VN')} ₫!`
    };
  }

  if (code === 'VIPHATNANG30') {
    if (!userEmail) {
      return { valid: false, code, discountAmount: 0, finalTotal: safeSubtotal, message: 'Vui lòng đăng nhập tài khoản Thành viên Bạc để dùng mã VIPHATNANG30.' };
    }
    const { totalOrdersCount, totalSpent } = getUserSpendStats(userEmail);
    if (totalOrdersCount < 3 && totalSpent < 200000) {
      return {
        valid: false,
        code,
        discountAmount: 0,
        finalTotal: safeSubtotal,
        message: 'Mã VIPHATNANG30 chỉ mở khóa khi đạt từ 3 đơn hàng hoặc chi tiêu từ 200.000 ₫.'
      };
    }
    const discount = Math.min(50000, Math.round(safeSubtotal * 0.3));
    return {
      valid: true,
      code,
      discountAmount: discount,
      finalTotal: Math.max(0, safeSubtotal - discount),
      label: 'Đặc quyền Thành viên Bạc · Giảm 30% (tối đa 50.000 ₫)',
      message: `Áp dụng thành công ${code}: giảm ${discount.toLocaleString('vi-VN')} ₫!`
    };
  }

  return {
    valid: false,
    code,
    discountAmount: 0,
    finalTotal: safeSubtotal,
    message: `Mã voucher "${code}" không tồn tại hoặc đã hết hạn.`
  };
}
