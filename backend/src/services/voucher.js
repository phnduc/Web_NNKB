import { db } from '../db.js';
import { buildMemberVouchers, computeMembershipProfile } from '../seedData.js';

export function getUserSpendStats(userEmail) {
  if (!userEmail) return { totalOrdersCount: 0, totalSpent: 0 };
  const orders = db
    .prepare('SELECT OrderId, Status, DiscountAmount FROM Orders WHERE lower(UserEmail) = lower(?)')
    .all(userEmail);
  let totalSpent = 0;
  let validOrdersCount = 0;
  for (const o of orders) {
    if (String(o.Status || '').toLowerCase().includes('hủy')) continue;
    validOrdersCount += 1;
    const items = db.prepare('SELECT Price, Quantity FROM OrderItems WHERE OrderId = ?').all(o.OrderId);
    const sub = items.reduce((s, i) => s + i.Price * i.Quantity, 0);
    totalSpent += Math.max(0, sub - Number(o.DiscountAmount || 0));
  }
  return { totalOrdersCount: validOrdersCount, totalSpent };
}

export function listCheckoutVouchers(userEmail) {
  const { totalOrdersCount, totalSpent } = getUserSpendStats(userEmail);
  return buildMemberVouchers(totalOrdersCount, totalSpent);
}

const VOUCHER_RULES = {
  NANGWELCOME20: {
    requiredRank: 0,
    minSubtotal: 40000,
    calc: (sub) => Math.min(50000, Math.round(sub * 0.2)),
    label: 'Giảm 20% (tối đa 50.000 ₫)'
  },
  VNPAY15K: {
    requiredRank: 0,
    requirePaymentMethod: 'VNPay',
    minSubtotal: 70000,
    calc: (sub) => Math.min(15000, sub),
    label: 'Giảm thẳng 15.000 ₫ qua VNPay'
  },
  FREESHIPNANG: {
    requiredRank: 0,
    minSubtotal: 90000,
    calc: (sub) => Math.min(15000, sub),
    label: 'Ưu đãi miễn phí giao hàng (-15.000 ₫)'
  },
  VIPHATNANG30: {
    requiredRank: 1,
    requiredTierLabel: 'Thành viên Bạc (chi tiêu từ 200.000 ₫ hoặc 3 đơn hàng)',
    minSubtotal: 0,
    calc: (sub) => Math.min(50000, Math.round(sub * 0.3)),
    label: 'Đặc quyền Hạng Bạc · Giảm 30% (tối đa 50.000 ₫)'
  },
  SILVER25K: {
    requiredRank: 1,
    requiredTierLabel: 'Thành viên Bạc (chi tiêu từ 200.000 ₫ hoặc 3 đơn hàng)',
    minSubtotal: 100000,
    calc: (sub) => Math.min(25000, sub),
    label: 'Hạng Bạc · Giảm thẳng 25.000 ₫'
  },
  GOLD35: {
    requiredRank: 2,
    requiredTierLabel: 'Thành viên Vàng (chi tiêu từ 500.000 ₫ hoặc 8 đơn hàng)',
    minSubtotal: 60000,
    calc: (sub) => Math.min(80000, Math.round(sub * 0.35)),
    label: 'Đặc quyền Hạng Vàng · Giảm 35% (tối đa 80.000 ₫)'
  },
  GOLD50K: {
    requiredRank: 2,
    requiredTierLabel: 'Thành viên Vàng (chi tiêu từ 500.000 ₫ hoặc 8 đơn hàng)',
    minSubtotal: 140000,
    calc: (sub) => Math.min(50000, sub),
    label: 'Hạng Vàng · Giảm thẳng 50.000 ₫'
  },
  GOLDFREEDRINK: {
    requiredRank: 2,
    requiredTierLabel: 'Thành viên Vàng (chi tiêu từ 500.000 ₫ hoặc 8 đơn hàng)',
    minSubtotal: 100000,
    calc: (sub) => Math.min(45000, sub),
    label: 'Hạng Vàng · Tặng 1 ly trị giá 45.000 ₫'
  },
  DIAMOND45: {
    requiredRank: 3,
    requiredTierLabel: 'Thành viên Kim Cương (chi tiêu từ 1.200.000 ₫ hoặc 18 đơn hàng)',
    minSubtotal: 80000,
    calc: (sub) => Math.min(120000, Math.round(sub * 0.45)),
    label: 'Siêu VIP Kim Cương · Giảm 45% (tối đa 120.000 ₫)'
  },
  DIAMOND100K: {
    requiredRank: 3,
    requiredTierLabel: 'Thành viên Kim Cương (chi tiêu từ 1.200.000 ₫ hoặc 18 đơn hàng)',
    minSubtotal: 220000,
    calc: (sub) => Math.min(100000, sub),
    label: 'Kim Cương · Giảm thẳng 100.000 ₫'
  },
  DIAMONDFREE: {
    requiredRank: 3,
    requiredTierLabel: 'Thành viên Kim Cương (chi tiêu từ 1.200.000 ₫ hoặc 18 đơn hàng)',
    minSubtotal: 80000,
    calc: (sub) => Math.min(60000, sub),
    label: 'Kim Cương · Tặng miễn phí 60.000 ₫'
  }
};

export function evaluateVoucher({ rawCode, subtotal, paymentMethod = 'Tiền mặt', userEmail = null }) {
  const code = String(rawCode || '').trim().toUpperCase();
  if (!code) {
    return { valid: false, code: '', discountAmount: 0, finalTotal: subtotal, message: 'Vui lòng nhập mã voucher.' };
  }

  const safeSubtotal = Math.max(0, Number(subtotal) || 0);
  const rule = VOUCHER_RULES[code];
  if (!rule) {
    return {
      valid: false,
      code,
      discountAmount: 0,
      finalTotal: safeSubtotal,
      message: `Mã voucher "${code}" không tồn tại hoặc đã hết hạn.`
    };
  }

  if (rule.requiredRank > 0) {
    if (!userEmail) {
      return {
        valid: false,
        code,
        discountAmount: 0,
        finalTotal: safeSubtotal,
        message: `Vui lòng đăng nhập tài khoản đạt ${rule.requiredTierLabel} để dùng mã ${code}.`
      };
    }
    const { totalOrdersCount, totalSpent } = getUserSpendStats(userEmail);
    const { currentTier } = computeMembershipProfile(totalOrdersCount, totalSpent);
    if (currentTier.rank < rule.requiredRank) {
      return {
        valid: false,
        code,
        discountAmount: 0,
        finalTotal: safeSubtotal,
        message: `Mã ${code} chỉ mở khóa từ ${rule.requiredTierLabel}. Hạng hiện tại của bạn: ${currentTier.name}.`
      };
    }
  }

  if (rule.requirePaymentMethod && paymentMethod !== rule.requirePaymentMethod) {
    return {
      valid: false,
      code,
      discountAmount: 0,
      finalTotal: safeSubtotal,
      message: `Mã ${code} chỉ áp dụng khi chọn phương thức thanh toán ${rule.requirePaymentMethod}.`
    };
  }

  if (safeSubtotal < rule.minSubtotal) {
    return {
      valid: false,
      code,
      discountAmount: 0,
      finalTotal: safeSubtotal,
      message: `Mã ${code} áp dụng cho đơn từ ${rule.minSubtotal.toLocaleString('vi-VN')} ₫.`
    };
  }

  const discount = Math.max(0, Math.min(safeSubtotal, rule.calc(safeSubtotal)));
  return {
    valid: true,
    code,
    discountAmount: discount,
    finalTotal: Math.max(0, safeSubtotal - discount),
    label: rule.label,
    message: `Áp dụng thành công ${code}: giảm ${discount.toLocaleString('vi-VN')} ₫!`
  };
}
