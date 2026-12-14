import type { CookieOptions } from 'express';
import type { Env } from '../config/env.js';

export const REFRESH_COOKIE = 'ems_refresh';

export function refreshCookieOptions(env: Env): CookieOptions {
  return {
    httpOnly: true,
    secure: env.COOKIE_SECURE === 'true',
    sameSite: 'strict',
    path: '/api/v1/auth',
    maxAge: env.REFRESH_TOKEN_DAYS * 24 * 60 * 60 * 1000,
  };
}

export function clearRefreshCookieOptions(env: Env): CookieOptions {
  const { maxAge: _maxAge, ...options } = refreshCookieOptions(env);
  return options;
}
