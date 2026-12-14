import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { api, refreshAccessToken, setAccessToken } from './api';
import type { LoginResult, Me } from './types';

type AuthState = {
  me: Me | null;
  ready: boolean;
  login: (email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  reload: () => Promise<void>;
  can: (permission: string) => boolean;
};

const AuthContext = createContext<AuthState | null>(null);

async function loadMe(): Promise<Me> {
  return api<Me>('/api/v1/auth/me');
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [me, setMe] = useState<Me | null>(null);
  const [ready, setReady] = useState(false);

  const reload = async () => {
    setMe(await loadMe());
  };

  useEffect(() => {
    let cancelled = false;
    refreshAccessToken()
      .then(async (token) => {
        if (!token || cancelled) return;
        const profile = await loadMe();
        if (!cancelled) setMe(profile);
      })
      .catch(() => {
        setAccessToken(null);
      })
      .finally(() => {
        if (!cancelled) setReady(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const value = useMemo<AuthState>(
    () => ({
      me,
      ready,
      can: (permission) => Boolean(me?.permissions.includes(permission)),
      reload,
      login: async (email, password) => {
        const result = await api<LoginResult>('/api/v1/auth/login', {
          method: 'POST',
          body: JSON.stringify({ email, password }),
        });
        setAccessToken(result.accessToken);
        setMe(await loadMe());
      },
      logout: async () => {
        try {
          await api('/api/v1/auth/logout', { method: 'POST', body: JSON.stringify({}) }, false);
        } catch {
          // The cookie is cleared locally even if the API is unreachable.
        }
        setAccessToken(null);
        setMe(null);
      },
    }),
    [me, ready],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthState {
  const value = useContext(AuthContext);
  if (!value) throw new Error('useAuth must be used inside AuthProvider.');
  return value;
}
