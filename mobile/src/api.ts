import * as SecureStore from 'expo-secure-store';

const ACCESS = 'ems_access';
const REFRESH = 'ems_refresh';

export class ApiError extends Error {
  status: number;
  code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export function apiBase(): string {
  const configured = process.env.EXPO_PUBLIC_API_URL?.trim();
  return (configured && configured.length > 0 ? configured : 'http://localhost:3000').replace(/\/$/, '');
}

let accessToken: string | null = null;
let refreshToken: string | null = null;
let refreshInFlight: Promise<boolean> | null = null;

export async function hydrateTokens(): Promise<boolean> {
  accessToken = await SecureStore.getItemAsync(ACCESS);
  refreshToken = await SecureStore.getItemAsync(REFRESH);
  return Boolean(refreshToken);
}

async function persist(access: string, refresh: string): Promise<void> {
  accessToken = access;
  refreshToken = refresh;
  await SecureStore.setItemAsync(ACCESS, access);
  await SecureStore.setItemAsync(REFRESH, refresh);
}

export async function clearSession(): Promise<void> {
  accessToken = null;
  refreshToken = null;
  await SecureStore.deleteItemAsync(ACCESS);
  await SecureStore.deleteItemAsync(REFRESH);
}

async function parse(response: Response): Promise<{ data?: unknown; error?: { code?: string; message?: string } } | null> {
  const text = await response.text();
  if (!text) return null;
  try {
    return JSON.parse(text) as { data?: unknown; error?: { code?: string; message?: string } };
  } catch {
    return null;
  }
}

export async function refreshSession(): Promise<boolean> {
  if (!refreshToken) return false;
  if (!refreshInFlight) {
    const current = refreshToken;
    refreshInFlight = (async () => {
      const response = await fetch(`${apiBase()}/api/v1/auth/refresh`, {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json',
          'X-Client': 'mobile',
        },
        body: JSON.stringify({ refreshToken: current }),
      });
      const payload = await parse(response);
      const data = payload?.data as { accessToken?: string; refreshToken?: string } | undefined;
      if (!response.ok || !data?.accessToken || !data.refreshToken) {
        await clearSession();
        return false;
      }
      await persist(data.accessToken, data.refreshToken);
      return true;
    })().finally(() => {
      refreshInFlight = null;
    });
  }
  return refreshInFlight;
}

export async function api<T>(path: string, options: RequestInit = {}, allowRefresh = true): Promise<T> {
  const headers = new Headers(options.headers);
  headers.set('Accept', 'application/json');
  headers.set('X-Client', 'mobile');
  if (options.body !== undefined && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json');
  if (accessToken) headers.set('Authorization', `Bearer ${accessToken}`);
  const response = await fetch(`${apiBase()}${path}`, { ...options, headers });
  const isEntry = path.startsWith('/api/v1/auth/login') || path.startsWith('/api/v1/auth/refresh');
  if (response.status === 401 && allowRefresh && !isEntry) {
    const ok = await refreshSession();
    if (ok) return api<T>(path, options, false);
  }
  const payload = await parse(response);
  if (!response.ok) {
    throw new ApiError(response.status, payload?.error?.code ?? 'ERROR', payload?.error?.message ?? `Request failed (${response.status}).`);
  }
  return (payload?.data ?? null) as T;
}

export async function login(email: string, password: string): Promise<{ mustChangePassword: boolean }> {
  const data = await api<{ accessToken: string; refreshToken: string; mustChangePassword: boolean }>('/api/v1/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email, password }),
  });
  if (!data.refreshToken) throw new ApiError(500, 'MISSING_REFRESH', 'The API did not return a mobile refresh token.');
  await persist(data.accessToken, data.refreshToken);
  return { mustChangePassword: data.mustChangePassword };
}

export async function logout(): Promise<void> {
  const token = refreshToken;
  try {
    if (token) {
      await api('/api/v1/auth/logout', { method: 'POST', body: JSON.stringify({ refreshToken: token }) }, false);
    }
  } catch {
    // Local sign-out still happens if the network call fails.
  }
  await clearSession();
}

export function passwordOk(value: string): boolean {
  return value.length >= 8 && value.length <= 72 && /[A-Za-z]/.test(value) && /[0-9]/.test(value);
}
