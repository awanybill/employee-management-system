import { createHash, randomBytes } from 'node:crypto';
import jwt, { type SignOptions } from 'jsonwebtoken';
import type { Env } from '../config/env.js';
import { unauthorized } from './httpError.js';

export const JWT_ISSUER = 'ems-api';
export const JWT_AUDIENCE = 'ems-clients';

export function newSecretToken(): string {
  return randomBytes(32).toString('base64url');
}

export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export type AccessClaims = {
  sub: string;
  tv: number;
  type: 'access';
};

export function signAccessToken(env: Env, userId: number, tokenVersion: number): string {
  const options: SignOptions = {
    expiresIn: env.JWT_ACCESS_EXPIRES_IN as SignOptions['expiresIn'],
    issuer: JWT_ISSUER,
    audience: JWT_AUDIENCE,
    algorithm: 'HS256',
  };
  return jwt.sign({ sub: String(userId), tv: tokenVersion, type: 'access' }, env.JWT_ACCESS_SECRET, options);
}

export function verifyAccessToken(env: Env, token: string): AccessClaims {
  try {
    const payload = jwt.verify(token, env.JWT_ACCESS_SECRET, {
      algorithms: ['HS256'],
      issuer: JWT_ISSUER,
      audience: JWT_AUDIENCE,
    });
    if (typeof payload === 'string' || payload.type !== 'access') {
      throw unauthorized();
    }
    const sub = Number(payload.sub);
    const tv = Number(payload.tv);
    if (!Number.isInteger(sub) || sub <= 0 || !Number.isInteger(tv) || tv < 0) {
      throw unauthorized();
    }
    return { sub: String(sub), tv, type: 'access' };
  } catch (error) {
    if (error instanceof jwt.JsonWebTokenError || error instanceof jwt.TokenExpiredError) {
      throw unauthorized();
    }
    throw error;
  }
}
