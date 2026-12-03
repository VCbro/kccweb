import { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { api, setUnauthorizedHandler } from './api.js';

const Ctx = createContext(null);

export function AuthProvider({ children }) {
  const [state, setState] = useState({ loading: true, user: null, sites: [], settings: {} });

  const refresh = useCallback(async () => {
    try {
      const me = await api.get('/auth/me');
      setState({ loading: false, user: me.user, sites: me.sites, settings: me.settings || {} });
    } catch {
      setState({ loading: false, user: null, sites: [] });
    }
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(() => setState({ loading: false, user: null, sites: [] }));
    refresh();
  }, [refresh]);

  const login = async (username, password) => {
    await api.post('/auth/login', { username, password });
    await refresh();
  };
  const logout = async (all) => {
    await api.post(all ? '/auth/logout-all' : '/auth/logout').catch(() => {});
    setState({ loading: false, user: null, sites: [] });
  };

  const u = state.user;
  const can = {
    admin: u && (u.role === 'admin' || u.role === 'super_admin'),
    super: u?.role === 'super_admin',
    stock: Boolean(state.settings?.stock), // stock section switched on in Settings
  };
  return <Ctx.Provider value={{ ...state, refresh, login, logout, can }}>{children}</Ctx.Provider>;
}

export const useAuth = () => useContext(Ctx);
