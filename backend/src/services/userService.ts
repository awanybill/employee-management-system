import { getPool, withTransaction } from '../db/pool.js';
import { safeLimit } from '../db/sql.js';
import { writeAudit } from '../repositories/auditRepository.js';
import {
  countOtherActiveAdmins,
  findUserSummary,
  insertResetToken,
  invalidateSessions,
  invalidateUnusedTokens,
  listRoles,
  listUsers,
  loadAuthContext,
  roleIdByName,
  updateUserAccount,
} from '../repositories/authRepository.js';
import type { AppDeps, AuthContext, RequestMeta } from '../types/deps.js';
import { asBoolean, asNumber } from '../db/sql.js';
import { conflict, notFound } from '../utils/httpError.js';
import { hashToken, newSecretToken } from '../utils/tokens.js';
import type { RoleName } from '../constants/access.js';

async function assertCanChangeAdmin(userId: number, nextRole: RoleName, nextActive: boolean): Promise<void> {
  const current = await loadAuthContext(userId);
  if (!current) throw notFound('Account not found.');
  const staysAdmin = nextRole === 'administrator' && nextActive;
  if (current.role === 'administrator' && current.isActive && !staysAdmin) {
    const others = await countOtherActiveAdmins(userId);
    if (others === 0) {
      throw conflict('The last active administrator cannot be deactivated or demoted.');
    }
  }
}

export async function getUsers(query: { page: number; limit: number; search?: string }) {
  const page = safeLimit(query.page, query.limit);
  const result = await listUsers(page.sql, query.search);
  return {
    items: result.rows.map((row) => ({
      id: asNumber(row.id),
      email: String(row.email),
      role: String(row.role),
      isActive: asBoolean(row.isActive),
      mustChangePassword: asBoolean(row.mustChangePassword),
      employeeId: asNumber(row.employeeId),
      employeeNumber: String(row.employeeNumber),
      firstName: String(row.firstName),
      lastName: String(row.lastName),
    })),
    page: page.page,
    limit: page.limit,
    total: result.total,
  };
}

export async function getUser(id: number) {
  const row = await findUserSummary(id);
  if (!row) throw notFound('Account not found.');
  return {
    id: asNumber(row.id),
    email: String(row.email),
    role: String(row.role),
    isActive: asBoolean(row.isActive),
    mustChangePassword: asBoolean(row.mustChangePassword),
    employeeId: asNumber(row.employeeId),
    employeeNumber: String(row.employeeNumber),
    firstName: String(row.firstName),
    lastName: String(row.lastName),
  };
}

export async function patchUser(
  actor: AuthContext,
  userId: number,
  input: { role?: RoleName; isActive?: boolean },
  meta: RequestMeta,
) {
  const current = await loadAuthContext(userId);
  if (!current) throw notFound('Account not found.');
  const nextRole = input.role ?? current.role;
  const nextActive = input.isActive ?? current.isActive;
  await assertCanChangeAdmin(userId, nextRole, nextActive);
  const roleId = await roleIdByName(nextRole);
  if (!roleId) throw notFound('Role not found.');
  await updateUserAccount(userId, {
    roleId: input.role ? roleId : undefined,
    isActive: input.isActive,
  });
  if (input.isActive === false || (input.role && input.role !== current.role)) {
    await invalidateSessions(userId, new Date());
  }
  await writeAudit(getPool(), {
    userId: actor.userId,
    action: 'user.updated',
    entityType: 'user',
    entityId: userId,
    oldValues: { role: current.role, isActive: current.isActive },
    newValues: { role: nextRole, isActive: nextActive },
    ipAddress: meta.ip,
  });
  return getUser(userId);
}

export async function resendInvite(deps: AppDeps, actor: AuthContext, userId: number, meta: RequestMeta) {
  const account = await loadAuthContext(userId);
  if (!account) throw notFound('Account not found.');
  if (!account.mustChangePassword) {
    throw conflict('This account has already set a password. Use password recovery instead.');
  }
  const token = newSecretToken();
  const expiresAt = new Date(deps.now().getTime() + 24 * 60 * 60 * 1000);
  await withTransaction(async (connection) => {
    await invalidateUnusedTokens(connection, userId, 'account_invite', deps.now());
    await insertResetToken(connection, {
      userId,
      tokenHash: hashToken(token),
      purpose: 'account_invite',
      expiresAt,
      ip: meta.ip,
    });
  });
  let emailSent = false;
  try {
    await deps.mailer.send({
      to: account.email,
      subject: 'Set your EMS password',
      text: [
        `An administrator asked us to send a new invitation for ${account.email}.`,
        'This link can be used once and expires in 24 hours.',
        `${deps.env.WEB_APP_URL}/accept-invite?token=${encodeURIComponent(token)}`,
      ].join('\n'),
    });
    emailSent = true;
  } catch (error) {
    console.error(`Invitation email failed: ${error instanceof Error ? error.message : 'unknown error'}`);
  }
  await writeAudit(getPool(), {
    userId: actor.userId,
    action: 'user.invite_resent',
    entityType: 'user',
    entityId: userId,
    newValues: { emailSent },
    ipAddress: meta.ip,
  });
  return { emailSent, invitationPending: true };
}

export async function getRoles() {
  return listRoles();
}

export async function assertNotLastAdministrator(userId: number): Promise<void> {
  const current = await loadAuthContext(userId);
  if (!current) return;
  if (current.role === 'administrator' && current.isActive) {
    const others = await countOtherActiveAdmins(userId);
    if (others === 0) throw conflict('The last active administrator cannot be deactivated or demoted.');
  }
}
