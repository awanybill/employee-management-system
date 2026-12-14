import type { Request } from 'express';
import type { RequestMeta } from '../types/deps.js';

export function requestMeta(req: Request): RequestMeta {
  const forwarded = req.ip ?? req.socket.remoteAddress ?? null;
  return {
    ip: forwarded ? forwarded.replace(/^::ffff:/, '').slice(0, 45) : null,
    userAgent: req.get('user-agent')?.slice(0, 255) ?? null,
    client: (req.get('x-client') ?? '').toLowerCase() === 'mobile' ? 'mobile' : 'web',
  };
}

export function refreshCookie(req: Request): string | undefined {
  const cookies = (req as Request & { cookies?: Record<string, unknown> }).cookies;
  const value = cookies?.ems_refresh;
  return typeof value === 'string' && value.length > 0 ? value : undefined;
}
