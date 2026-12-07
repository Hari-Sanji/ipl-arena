import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api, getToken, setToken } from './api.js';

const Ctx = createContext(null);

export function SessionProvider({ children }) {
  const [user, setUser] = useState(null);
  const [checking, setChecking] = useState(!!getToken());
  const [meta, setMeta] = useState(null);
  const [players, setPlayers] = useState(null);

  useEffect(() => {
    api('/meta').then(setMeta).catch(() => {});
    if (!getToken()) return;
    api('/auth/me')
      .then((d) => setUser(d.user))
      .catch(() => setToken(null))
      .finally(() => setChecking(false));
  }, []);

  const loadPlayers = useCallback(async (force = false) => {
    if (players && !force) return players;
    const d = await api('/players');
    const map = new Map(d.players.map((p) => [p.id, p]));
    setPlayers(map);
    return map;
  }, [players]);

  useEffect(() => {
    if (user) loadPlayers().catch(() => {});
    else setPlayers(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user]);

  const login = useCallback(({ token, user: u }) => {
    setToken(token);
    setUser(u);
  }, []);
  const logout = useCallback(() => {
    setToken(null);
    setUser(null);
  }, []);

  const value = useMemo(
    () => ({
      user,
      checking,
      meta,
      players,
      loadPlayers,
      login,
      logout,
      isAdmin: user?.role === 'admin',
      teamByCode: Object.fromEntries((meta?.teams || []).map((t) => [t.code, t])),
    }),
    [user, checking, meta, players, loadPlayers, login, logout],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export const useSession = () => useContext(Ctx);
