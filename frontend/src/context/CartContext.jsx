import { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { apiFetch } from '../api';

const CartContext = createContext(null);

export function CartProvider({ children }) {
  const [items, setItems] = useState([]);
  const [totalCount, setTotalCount] = useState(0);
  const [totalAmount, setTotalAmount] = useState(0);
  const [vouchers, setVouchers] = useState([]);
  const [bumpTick, setBumpTick] = useState(0);

  const applyCart = (data) => {
    setItems(data.items || []);
    setTotalCount(data.totalCount || 0);
    setTotalAmount(data.totalAmount || 0);
    if (Array.isArray(data.vouchers)) setVouchers(data.vouchers);
  };

  const refreshCart = useCallback(async () => {
    try {
      const data = await apiFetch('/api/cart');
      applyCart(data);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    refreshCart();
  }, [refreshCart]);

  const addToCart = async (productId, quantity = 1) => {
    const data = await apiFetch('/api/cart/add', {
      method: 'POST',
      body: { productId, quantity }
    });
    applyCart(data);
    setBumpTick((t) => t + 1);
    return data;
  };

  const updateQty = async (productId, quantity) => {
    const data = await apiFetch('/api/cart/update', {
      method: 'POST',
      body: { productId, quantity }
    });
    applyCart(data);
    return data;
  };

  const removeFromCart = async (productId) => {
    const data = await apiFetch('/api/cart/remove', {
      method: 'POST',
      body: { productId }
    });
    applyCart(data);
    return data;
  };

  return (
    <CartContext.Provider value={{ items, totalCount, totalAmount, vouchers, bumpTick, refreshCart, addToCart, updateQty, removeFromCart }}>
      {children}
    </CartContext.Provider>
  );
}

export function useCart() {
  return useContext(CartContext);
}
