import { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { apiFetch, setCsrfToken } from '../api';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [rememberedEmail, setRememberedEmail] = useState('');
  const [loading, setLoading] = useState(true);

  const refreshAuth = useCallback(async () => {
    try {
      const data = await apiFetch('/api/auth/me');
      if (data.csrfToken) setCsrfToken(data.csrfToken);
      setUser(data.authenticated ? data.user : null);
      setRememberedEmail(data.rememberedEmail || '');
    } catch {
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshAuth();
  }, [refreshAuth]);

  const login = async (email, password, rememberMe) => {
    const res = await apiFetch('/api/auth/login', {
      method: 'POST',
      body: { email, password, rememberMe }
    });
    if (!res.requiresTwoFactor) {
      await refreshAuth();
    }
    return res;
  };

  const verifyTwoFactor = async (code) => {
    const res = await apiFetch('/api/auth/verify-2fa', {
      method: 'POST',
      body: { code }
    });
    await refreshAuth();
    return res;
  };

  const register = async (fullName, email, password, confirmPassword) => {
    const res = await apiFetch('/api/auth/register', {
      method: 'POST',
      body: { fullName, email, password, confirmPassword }
    });
    await refreshAuth();
    return res;
  };

  const logout = async () => {
    await apiFetch('/api/auth/logout', { method: 'POST' });
    setUser(null);
    await refreshAuth();
  };

  return (
    <AuthContext.Provider value={{ user, rememberedEmail, loading, refreshAuth, login, verifyTwoFactor, register, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
