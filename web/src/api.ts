export class ApiError extends Error {
  status: number;
  code: string;
  details?: unknown;

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export function apiBase(): string {
  const configured = import.meta.env.VITE_API_URL?.trim();
  return (configured && configured.length > 0 ? configured : 'http://localhost:3000').replace(/\/$/, '');
}

let accessToken: string | null = null;
let refreshInFlight: Promise<string | null> | null = null;

export function setAccessToken(token: string | null): void {
  accessToken = token;
}

export function getAccessToken(): string | null {
  return accessToken;
}

type ErrorBody = { error?: { code?: string; message?: string; details?: unknown } };

async function parse(response: Response): Promise<unknown> {
  const text = await response.text();
  if (!text) return null;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return null;
  }
}

function fail(response: Response, payload: unknown): never {
  const body = payload as ErrorBody | null;
  throw new ApiError(
    response.status,
    body?.error?.code ?? 'ERROR',
    body?.error?.message ?? `Request failed (${response.status}).`,
    body?.error?.details,
  );
}

/** Web refresh uses the httpOnly cookie. The body must not also contain a refresh token. */
export async function refreshAccessToken(): Promise<string | null> {
  if (!refreshInFlight) {
    refreshInFlight = (async () => {
      const response = await fetch(`${apiBase()}/api/v1/auth/refresh`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({}),
      });
      const payload = await parse(response);
      if (!response.ok) return null;
      const token = (payload as { data?: { accessToken?: string } } | null)?.data?.accessToken;
      if (!token) return null;
      accessToken = token;
      return token;
    })().finally(() => {
      refreshInFlight = null;
    });
  }
  return refreshInFlight;
}

export async function api<T>(path: string, options: RequestInit = {}, allowRefresh = true): Promise<T> {
  const headers = new Headers(options.headers);
  headers.set('Accept', 'application/json');
  if (options.body !== undefined && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json');
  if (accessToken) headers.set('Authorization', `Bearer ${accessToken}`);
  const response = await fetch(`${apiBase()}${path}`, { ...options, headers, credentials: 'include' });
  const isAuthEntry = path.startsWith('/api/v1/auth/login') || path.startsWith('/api/v1/auth/refresh');
  if (response.status === 401 && allowRefresh && !isAuthEntry) {
    const next = await refreshAccessToken();
    if (next) return api<T>(path, options, false);
  }
  const payload = await parse(response);
  if (!response.ok) fail(response, payload);
  return ((payload as { data?: T } | null)?.data ?? null) as T;
}

export function errorText(error: unknown): string {
  if (error instanceof ApiError) {
    const details = Array.isArray(error.details)
      ? error.details
          .map((item) => {
            if (item && typeof item === 'object' && 'message' in item) return String((item as { message: unknown }).message);
            return '';
          })
          .filter(Boolean)
          .join(' ')
      : '';
    return details ? `${error.message} ${details}` : error.message;
  }
  return error instanceof Error ? error.message : 'Something went wrong.';
}

export function passwordOk(value: string): boolean {
  return value.length >= 8 && value.length <= 72 && /[A-Za-z]/.test(value) && /[0-9]/.test(value);
}
