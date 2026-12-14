import { badRequest } from './httpError.js';

export function assertPasswordPolicy(password: string): void {
  if (password.length < 8 || password.length > 72) {
    throw badRequest('Password must be between 8 and 72 characters.');
  }
  if (!/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) {
    throw badRequest('Password must contain at least one letter and one number.');
  }
}
