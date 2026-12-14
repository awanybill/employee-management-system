import bcrypt from 'bcrypt';
import { getPool, withTransaction } from '../db/pool.js';
import { mysqlUtcToDate } from '../db/sql.js';
import {
  bumpTokenVersion,
  findRefreshToken,
  findResetToken,
  findUserByEmail,
  insertRefreshToken,
  insertResetToken,
  invalidateUnusedTokens,
  isAccountLocked,
  loadAuthContext,
  markResetTokenUsed,
  recordFailedLogin,
  recordSuccessfulLogin,
  revokeAllRefreshTokens,
  revokeRefreshToken,
  updatePassword,
} from '../repositories/authRepository.js';
import type { AppDeps, RequestMeta } from '../types/deps.js';
import { badRequest, unauthorized } from '../utils/httpError.js';
import { assertPasswordPolicy } from '../utils/passwords.js';
import { hashToken, newSecretToken, signAccessToken } from '../utils/tokens.js';

const LOGIN_FAILURE = 'Invalid email or password.';
const RESET_MESSAGE = 'If an account exists for that email, a reset link has been sent.';

let dummyHash: string | null = null;

async function burnPasswordTime(password: string, rounds: number): Promise<void> {
  dummyHash ??= await bcrypt.hash('not-a-real-account', rounds);
  await bcrypt.compare(password, dummyHash);
}

function refreshExpiry(deps: AppDeps): Date {
  return new Date(deps.now().getTime() + deps.env.REFRESH_TOKEN_DAYS * 24 * 60 * 60 * 1000);
}

async function issueRefreshToken(deps: AppDeps, userId: number, meta: RequestMeta): Promise<string> {
  const refreshToken = newSecretToken();
  await insertRefreshToken(getPool(), {
    userId,
    tokenHash: hashToken(refreshToken),
    expiresAt: refreshExpiry(deps),
    userAgent: meta.userAgent,
    ipAddress: meta.ip,
  });
  return refreshToken;
}

export async function login(deps: AppDeps, email: string, password: string, meta: RequestMeta) {
  const user = await findUserByEmail(email.toLowerCase());
  if (!user) {
    await burnPasswordTime(password, deps.env.BCRYPT_SALT_ROUNDS);
    throw unauthorized(LOGIN_FAILURE);
  }
  const locked = isAccountLocked(user.lockedUntil, deps.now());
  const passwordOk = await bcrypt.compare(password, user.passwordHash);
  const usable = user.isActive && user.employmentStatus !== 'terminated' && user.employmentStatus !== 'suspended';
  if (!usable || locked || !passwordOk) {
    if (usable && !locked && !passwordOk) {
      await recordFailedLogin(user.userId, user.failedLoginAttempts, deps.now());
    }
    throw unauthorized(LOGIN_FAILURE);
  }
  await recordSuccessfulLogin(user.userId, deps.now());
  const refreshToken = await issueRefreshToken(deps, user.userId, meta);
  return {
    accessToken: signAccessToken(deps.env, user.userId, user.tokenVersion),
    refreshToken,
    expiresIn: deps.env.JWT_ACCESS_EXPIRES_IN,
    mustChangePassword: user.mustChangePassword,
    user: {
      id: user.userId,
      email: user.email,
      role: user.role,
      employeeId: user.employeeId,
    },
  };
}

export async function refreshSession(deps: AppDeps, rawToken: string, meta: RequestMeta) {
  const outcome = await withTransaction(async (connection) => {
    const stored = await findRefreshToken(connection, hashToken(rawToken), true);
    if (!stored) return { kind: 'invalid' as const };
    if (stored.revokedAt) {
      await revokeAllRefreshTokens(connection, stored.userId, deps.now());
      await bumpTokenVersion(connection, stored.userId);
      return { kind: 'reuse' as const };
    }
    if (mysqlUtcToDate(stored.expiresAt).getTime() <= deps.now().getTime()) return { kind: 'invalid' as const };
    const account = await loadAuthContext(stored.userId);
    if (!account || !account.isActive || account.employmentStatus === 'terminated' || account.employmentStatus === 'suspended') {
      await revokeRefreshToken(connection, stored.id, deps.now());
      return { kind: 'invalid' as const };
    }
    await revokeRefreshToken(connection, stored.id, deps.now());
    const refreshToken = newSecretToken();
    await insertRefreshToken(connection, {
      userId: account.userId,
      tokenHash: hashToken(refreshToken),
      expiresAt: refreshExpiry(deps),
      userAgent: meta.userAgent,
      ipAddress: meta.ip,
    });
    return {
      kind: 'ok' as const,
      accessToken: signAccessToken(deps.env, account.userId, account.tokenVersion),
      refreshToken,
      expiresIn: deps.env.JWT_ACCESS_EXPIRES_IN,
    };
  });
  if (outcome.kind === 'reuse') throw unauthorized('This session is no longer valid. Sign in again.');
  if (outcome.kind !== 'ok') throw unauthorized();
  return {
    accessToken: outcome.accessToken,
    refreshToken: outcome.refreshToken,
    expiresIn: outcome.expiresIn,
  };
}

export async function logout(deps: AppDeps, rawToken: string): Promise<void> {
  const stored = await findRefreshToken(getPool(), hashToken(rawToken), false);
  if (!stored || stored.revokedAt) return;
  await revokeRefreshToken(getPool(), stored.id, deps.now());
}

export async function forgotPassword(deps: AppDeps, email: string, meta: RequestMeta): Promise<{ message: string }> {
  const user = await findUserByEmail(email.toLowerCase());
  if (user && user.isActive && user.employmentStatus !== 'terminated' && user.employmentStatus !== 'suspended') {
    const token = newSecretToken();
    const expiresAt = new Date(deps.now().getTime() + 30 * 60 * 1000);
    await withTransaction(async (connection) => {
      await invalidateUnusedTokens(connection, user.userId, 'password_reset', deps.now());
      await insertResetToken(connection, {
        userId: user.userId,
        tokenHash: hashToken(token),
        purpose: 'password_reset',
        expiresAt,
        ip: meta.ip,
      });
    });
    try {
      await deps.mailer.send({
        to: user.email,
        subject: 'Reset your EMS password',
        text: [
          `A password reset was requested for ${user.email}.`,
          'This link can be used once and expires in 30 minutes.',
          `${deps.env.WEB_APP_URL}/reset-password?token=${encodeURIComponent(token)}`,
          'If you did not ask for this, you can ignore the email.',
        ].join('\n'),
      });
    } catch (error) {
      console.error(`Password reset email failed: ${error instanceof Error ? error.message : 'unknown error'}`);
    }
  }
  return { message: RESET_MESSAGE };
}

export async function resetPassword(deps: AppDeps, rawToken: string, newPassword: string) {
  assertPasswordPolicy(newPassword);
  const stored = await findResetToken(hashToken(rawToken));
  if (!stored || stored.usedAt || mysqlUtcToDate(stored.expiresAt).getTime() <= deps.now().getTime()) {
    throw badRequest('This reset link is invalid or has expired.');
  }
  const passwordHash = await bcrypt.hash(newPassword, deps.env.BCRYPT_SALT_ROUNDS);
  await withTransaction(async (connection) => {
    const marked = await markResetTokenUsed(connection, stored.id, deps.now());
    if (!marked) throw badRequest('This reset link is invalid or has expired.');
    await updatePassword(connection, stored.userId, passwordHash, deps.now());
    await revokeAllRefreshTokens(connection, stored.userId, deps.now());
    await bumpTokenVersion(connection, stored.userId);
  });
  return { message: 'Password updated. Sign in with the new password.' };
}

export async function changePassword(deps: AppDeps, userId: number, currentPassword: string, newPassword: string) {
  assertPasswordPolicy(newPassword);
  const account = await loadAuthContext(userId);
  if (!account) throw unauthorized();
  const matches = await bcrypt.compare(currentPassword, account.passwordHash);
  if (!matches) throw unauthorized('The current password is incorrect.');
  if (currentPassword === newPassword) throw badRequest('Choose a password that is different from the current one.');
  const passwordHash = await bcrypt.hash(newPassword, deps.env.BCRYPT_SALT_ROUNDS);
  await withTransaction(async (connection) => {
    await updatePassword(connection, userId, passwordHash, deps.now());
    await revokeAllRefreshTokens(connection, userId, deps.now());
    await bumpTokenVersion(connection, userId);
  });
  return { message: 'Password updated. Sign in again.' };
}

export async function currentProfile(userId: number) {
  const account = await loadAuthContext(userId);
  if (!account) throw unauthorized();
  return {
    user: {
      id: account.userId,
      email: account.email,
      role: account.role,
      mustChangePassword: account.mustChangePassword,
      isActive: account.isActive,
    },
    employee: {
      id: account.employeeId,
      firstName: account.firstName,
      lastName: account.lastName,
      employmentStatus: account.employmentStatus,
    },
    permissions: [...account.permissions].sort(),
  };
}
