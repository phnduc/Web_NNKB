import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useCart } from '../context/CartContext';
import { formatMoney } from '../api';

export default function MiniCart() {
  const { totalCount, totalAmount, bumpTick } = useCart();
  const [bumping, setBumping] = useState(false);

  useEffect(() => {
    if (!bumpTick) return;
    setBumping(true);
    const id = setTimeout(() => setBumping(false), 420);
    return () => clearTimeout(id);
  }, [bumpTick]);

  return (
    <Link to="/cart" id="miniCartFab" className={`mini-cart-fab ${bumping ? 'is-bump' : ''}`} title="Xem giỏ hàng">
      <span style={{ fontSize: '1.25rem' }}>🛒</span>
      <div>
        <div className="small fw-bold lh-1">Giỏ hàng ({totalCount})</div>
        <div style={{ fontSize: '0.75rem', opacity: 0.88 }}>{formatMoney(totalAmount)}</div>
      </div>
    </Link>
  );
}
