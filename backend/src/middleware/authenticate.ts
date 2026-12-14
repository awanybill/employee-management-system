import type { NextFunction, Request, Response } from 'express';
import { loadAuthContext } from '../repositories/authRepository.js';
import type { AppDeps } from '../types/deps.js';
import { HttpError, unauthorized } from '../utils/httpError.js';
import { verifyAccessToken } from '../utils/tokens.js';

const PASSWORD_CHANGE_ALLOWED = new Set([
  '/api/v1/auth/change-password',
  '/api/v1/auth/logout',
  '/api/v1/auth/refresh',
  '/api/v1/auth/me',
]);

export function authenticate(deps: AppDeps) {
  return async (req: Request, _res: Response, next: NextFunction): Promise<void> => {
    try {
      const header = req.get('authorization') ?? '';
      const match = /^Bearer\s+(\S+)$/i.exec(header);
      if (!match) throw unauthorized();
      const claims = verifyAccessToken(deps.env, match[1]);
      const auth = await loadAuthContext(Number(claims.sub));
      if (!auth || auth.tokenVersion !== claims.tv || !auth.isActive) throw unauthorized();
      if (auth.employmentStatus === 'terminated' || auth.employmentStatus === 'suspended') throw unauthorized();
      req.auth = {
        userId: auth.userId,
        employeeId: auth.employeeId,
        email: auth.email,
        role: auth.role,
        permissions: auth.permissions,
        tokenVersion: auth.tokenVersion,
        mustChangePassword: auth.mustChangePassword,
        employmentStatus: auth.employmentStatus,
        firstName: auth.firstName,
        lastName: auth.lastName,
      };
      const path = req.originalUrl.split('?')[0];
      if (req.auth.mustChangePassword && !PASSWORD_CHANGE_ALLOWED.has(path)) {
        throw new HttpError(403, 'PASSWORD_CHANGE_REQUIRED', 'Change your password before using the rest of the system.');
      }
      next();
    } catch (error) {
      next(error);
    }
  };
}
