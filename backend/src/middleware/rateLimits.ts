import rateLimit from 'express-rate-limit';
import type { Env } from '../config/env.js';

function limited(windowMs: number, limit: number) {
  return rateLimit({
    windowMs,
    limit,
    standardHeaders: true,
    legacyHeaders: false,
    validate: { xForwardedForHeader: false, trustProxy: false },
    handler: (_req, res) => {
      res.status(429).json({
        success: false,
        error: { code: 'RATE_LIMITED', message: 'Too many requests. Try again later.' },
      });
    },
  });
}

export function apiRateLimit(env: Env) {
  return limited(env.RATE_LIMIT_API_WINDOW_MS, env.RATE_LIMIT_API_MAX);
}

export function loginRateLimit(env: Env) {
  return limited(env.RATE_LIMIT_LOGIN_WINDOW_MS, env.RATE_LIMIT_LOGIN_MAX);
}

export function forgotRateLimit(env: Env) {
  return limited(env.RATE_LIMIT_FORGOT_WINDOW_MS, env.RATE_LIMIT_FORGOT_MAX);
}
