import type { NextFunction, Request, Response } from 'express';
import { forbidden, unauthorized } from '../utils/httpError.js';

export function requirePermission(code: string) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.auth) {
      next(unauthorized());
      return;
    }
    if (!req.auth.permissions.has(code)) {
      next(forbidden());
      return;
    }
    next();
  };
}
