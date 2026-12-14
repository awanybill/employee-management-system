import type { RowDataPacket } from 'mysql2/promise';
import type { RoleName } from '../constants/access.js';
import { getPool, withTransaction } from '../db/pool.js';
import { asBoolean, asNumber, exec, mysqlUtcToDate, queryOne, queryRows, toMysqlUtc, type Executor } from '../db/sql.js';

export type UserAuthRow = {
  userId: number;
  employeeId: number;
  email: string;
  passwordHash: string;
  isActive: boolean;
  mustChangePassword: boolean;
  tokenVersion: number;
  failedLoginAttempts: number;
  lockedUntil: string | null;
  role: RoleName;
  employmentStatus: string;
  firstName: string;
  lastName: string;
  permissions: Set<string>;
};

type UserSqlRow = RowDataPacket & {
  userId: number;
  employeeId: number;
  email: string;
  passwordHash: string;
  isActive: number;
  mustChangePassword: number;
  tokenVersion: number;
  failedLoginAttempts: number;
  lockedUntil: string | null;
  roleName: RoleName;
  employmentStatus: string;
  firstName: string;
  lastName: string;
};

const userSelect = `
  SELECT
    u.id AS userId,
    u.employee_id AS employeeId,
    u.email,
    u.password_hash AS passwordHash,
    u.is_active AS isActive,
    u.must_change_password AS mustChangePassword,
    u.token_version AS tokenVersion,
    u.failed_login_attempts AS failedLoginAttempts,
    u.locked_until AS lockedUntil,
    r.name AS roleName,
    e.employment_status AS employmentStatus,
    e.first_name AS firstName,
    e.last_name AS lastName
  FROM users u
  JOIN roles r ON r.id = u.role_id
  JOIN employees e ON e.id = u.employee_id
`;

async function permissionsForRole(role: string, executor: Executor = getPool()): Promise<Set<string>> {
  const rows = await queryRows<RowDataPacket>(
    executor,
    `SELECT p.code
     FROM permissions p
     JOIN role_permissions rp ON rp.permission_id = p.id
     JOIN roles r ON r.id = rp.role_id
     WHERE r.name = ?`,
    [role],
  );
  return new Set(rows.map((row) => String(row.code)));
}

function mapUser(row: UserSqlRow, permissions: Set<string>): UserAuthRow {
  return {
    userId: asNumber(row.userId),
    employeeId: asNumber(row.employeeId),
    email: row.email,
    passwordHash: row.passwordHash,
    isActive: asBoolean(row.isActive),
    mustChangePassword: asBoolean(row.mustChangePassword),
    tokenVersion: asNumber(row.tokenVersion),
    failedLoginAttempts: asNumber(row.failedLoginAttempts),
    lockedUntil: row.lockedUntil,
    role: row.roleName,
    employmentStatus: row.employmentStatus,
    firstName: row.firstName,
    lastName: row.lastName,
    permissions,
  };
}

export async function findUserByEmail(email: string): Promise<UserAuthRow | null> {
  const row = await queryOne<UserSqlRow>(getPool(), `${userSelect} WHERE u.email = ?`, [email]);
  if (!row) return null;
  return mapUser(row, await permissionsForRole(row.roleName));
}

export async function loadAuthContext(userId: number): Promise<UserAuthRow | null> {
  const row = await queryOne<UserSqlRow>(getPool(), `${userSelect} WHERE u.id = ?`, [userId]);
  if (!row) return null;
  return mapUser(row, await permissionsForRole(row.roleName));
}

export function isAccountLocked(lockedUntil: string | null, now: Date): boolean {
  if (!lockedUntil) return false;
  return mysqlUtcToDate(lockedUntil).getTime() > now.getTime();
}

export async function recordFailedLogin(userId: number, attempts: number, now: Date): Promise<void> {
  const next = attempts + 1;
  if (next >= 5) {
    const lockedUntil = new Date(now.getTime() + 15 * 60 * 1000);
    await exec(
      getPool(),
      'UPDATE users SET failed_login_attempts = ?, locked_until = ? WHERE id = ?',
      [next, toMysqlUtc(lockedUntil), userId],
    );
    return;
  }
  await exec(getPool(), 'UPDATE users SET failed_login_attempts = ? WHERE id = ?', [next, userId]);
}

export async function recordSuccessfulLogin(userId: number, now: Date): Promise<void> {
  await exec(
    getPool(),
    'UPDATE users SET failed_login_attempts = 0, locked_until = NULL, last_login_at = ? WHERE id = ?',
    [toMysqlUtc(now), userId],
  );
}

export async function insertRefreshToken(
  executor: Executor,
  input: { userId: number; tokenHash: string; expiresAt: Date; userAgent: string | null; ipAddress: string | null },
): Promise<void> {
  await exec(
    executor,
    `INSERT INTO refresh_tokens (user_id, token_hash, expires_at, user_agent, ip_address)
     VALUES (?, ?, ?, ?, ?)`,
    [input.userId, input.tokenHash, toMysqlUtc(input.expiresAt), input.userAgent, input.ipAddress],
  );
}

export type RefreshRow = {
  id: number;
  userId: number;
  expiresAt: string;
  revokedAt: string | null;
};

export async function findRefreshToken(executor: Executor, tokenHash: string, lock: boolean): Promise<RefreshRow | null> {
  const row = await queryOne<RowDataPacket>(
    executor,
    `SELECT id, user_id AS userId, expires_at AS expiresAt, revoked_at AS revokedAt
     FROM refresh_tokens WHERE token_hash = ?${lock ? ' FOR UPDATE' : ''}`,
    [tokenHash],
  );
  if (!row) return null;
  return {
    id: asNumber(row.id),
    userId: asNumber(row.userId),
    expiresAt: String(row.expiresAt),
    revokedAt: row.revokedAt ? String(row.revokedAt) : null,
  };
}

export async function revokeRefreshToken(executor: Executor, id: number, now: Date): Promise<void> {
  await exec(executor, 'UPDATE refresh_tokens SET revoked_at = ? WHERE id = ? AND revoked_at IS NULL', [toMysqlUtc(now), id]);
}

export async function revokeAllRefreshTokens(executor: Executor, userId: number, now: Date): Promise<void> {
  await exec(
    executor,
    'UPDATE refresh_tokens SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL',
    [toMysqlUtc(now), userId],
  );
}

export async function bumpTokenVersion(executor: Executor, userId: number): Promise<void> {
  await exec(executor, 'UPDATE users SET token_version = token_version + 1 WHERE id = ?', [userId]);
}

export async function invalidateSessions(userId: number, now: Date): Promise<void> {
  await withTransaction(async (connection) => {
    await revokeAllRefreshTokens(connection, userId, now);
    await bumpTokenVersion(connection, userId);
  });
}

export async function countOtherActiveAdmins(userId: number): Promise<number> {
  const row = await queryOne<RowDataPacket>(
    getPool(),
    `SELECT COUNT(*) AS total
     FROM users u
     JOIN roles r ON r.id = u.role_id
     WHERE r.name = 'administrator' AND u.is_active = 1 AND u.id <> ?`,
    [userId],
  );
  return asNumber(row?.total ?? 0);
}

export async function roleIdByName(name: string, executor: Executor = getPool()): Promise<number | null> {
  const row = await queryOne<RowDataPacket>(executor, 'SELECT id FROM roles WHERE name = ?', [name]);
  return row ? asNumber(row.id) : null;
}

export async function invalidateUnusedTokens(executor: Executor, userId: number, purpose: string, now: Date): Promise<void> {
  await exec(
    executor,
    `UPDATE password_reset_tokens
     SET used_at = ?
     WHERE user_id = ? AND purpose = ? AND used_at IS NULL`,
    [toMysqlUtc(now), userId, purpose],
  );
}

export async function insertResetToken(
  executor: Executor,
  input: { userId: number; tokenHash: string; purpose: 'password_reset' | 'account_invite'; expiresAt: Date; ip: string | null },
): Promise<void> {
  await exec(
    executor,
    `INSERT INTO password_reset_tokens (user_id, token_hash, purpose, expires_at, request_ip)
     VALUES (?, ?, ?, ?, ?)`,
    [input.userId, input.tokenHash, input.purpose, toMysqlUtc(input.expiresAt), input.ip],
  );
}

export async function findResetToken(tokenHash: string): Promise<{
  id: number;
  userId: number;
  purpose: string;
  expiresAt: string;
  usedAt: string | null;
} | null> {
  const row = await queryOne<RowDataPacket>(
    getPool(),
    `SELECT id, user_id AS userId, purpose, expires_at AS expiresAt, used_at AS usedAt
     FROM password_reset_tokens WHERE token_hash = ?`,
    [tokenHash],
  );
  if (!row) return null;
  return {
    id: asNumber(row.id),
    userId: asNumber(row.userId),
    purpose: String(row.purpose),
    expiresAt: String(row.expiresAt),
    usedAt: row.usedAt ? String(row.usedAt) : null,
  };
}

export async function markResetTokenUsed(executor: Executor, id: number, now: Date): Promise<boolean> {
  const result = await exec(
    executor,
    'UPDATE password_reset_tokens SET used_at = ? WHERE id = ? AND used_at IS NULL',
    [toMysqlUtc(now), id],
  );
  return result.affectedRows === 1;
}

export async function updatePassword(executor: Executor, userId: number, passwordHash: string, now: Date): Promise<void> {
  await exec(
    executor,
    `UPDATE users
     SET password_hash = ?, password_changed_at = ?, must_change_password = 0,
         failed_login_attempts = 0, locked_until = NULL
     WHERE id = ?`,
    [passwordHash, toMysqlUtc(now), userId],
  );
}

export async function listUsers(limitSql: string, search: string | undefined): Promise<{ rows: RowDataPacket[]; total: number }> {
  const where = search ? 'WHERE u.email LIKE ? OR e.first_name LIKE ? OR e.last_name LIKE ? OR e.employee_number LIKE ?' : '';
  const pattern = search ? [`%${search.replace(/[\\%_]/g, (char) => `\\${char}`)}%`] : [];
  const params = search ? [...pattern, ...pattern, ...pattern, ...pattern] : [];
  const totalRow = await queryOne<RowDataPacket>(
    getPool(),
    `SELECT COUNT(*) AS total FROM users u JOIN employees e ON e.id = u.employee_id ${where}`,
    params,
  );
  const rows = await queryRows<RowDataPacket>(
    getPool(),
    `SELECT u.id, u.email, u.is_active AS isActive, u.must_change_password AS mustChangePassword,
            r.name AS role, e.id AS employeeId, e.employee_number AS employeeNumber,
            e.first_name AS firstName, e.last_name AS lastName
     FROM users u
     JOIN employees e ON e.id = u.employee_id
     JOIN roles r ON r.id = u.role_id
     ${where}
     ORDER BY e.last_name, e.first_name
     ${limitSql}`,
    params,
  );
  return { rows, total: asNumber(totalRow?.total ?? 0) };
}

export async function findUserSummary(userId: number): Promise<RowDataPacket | null> {
  return queryOne<RowDataPacket>(
    getPool(),
    `SELECT u.id, u.email, u.is_active AS isActive, u.must_change_password AS mustChangePassword,
            r.name AS role, e.id AS employeeId, e.employee_number AS employeeNumber,
            e.first_name AS firstName, e.last_name AS lastName, e.employment_status AS employmentStatus
     FROM users u
     JOIN employees e ON e.id = u.employee_id
     JOIN roles r ON r.id = u.role_id
     WHERE u.id = ?`,
    [userId],
  );
}

export async function updateUserAccount(
  userId: number,
  input: { roleId?: number; isActive?: boolean },
): Promise<void> {
  const sets: string[] = [];
  const params: Array<string | number | null> = [];
  if (input.roleId !== undefined) {
    sets.push('role_id = ?');
    params.push(input.roleId);
  }
  if (input.isActive !== undefined) {
    sets.push('is_active = ?');
    params.push(input.isActive ? 1 : 0);
  }
  if (sets.length === 0) return;
  params.push(userId);
  await exec(getPool(), `UPDATE users SET ${sets.join(', ')} WHERE id = ?`, params);
}

export async function insertUser(
  executor: Executor,
  input: { employeeId: number; email: string; passwordHash: string; roleId: number; createdBy: number | null },
): Promise<number> {
  const result = await exec(
    executor,
    `INSERT INTO users (employee_id, email, password_hash, role_id, is_active, must_change_password, created_by)
     VALUES (?, ?, ?, ?, 1, 1, ?)`,
    [input.employeeId, input.email, input.passwordHash, input.roleId, input.createdBy],
  );
  return asNumber(result.insertId);
}

export async function listRoles(): Promise<Array<{ id: number; name: string; description: string; permissions: string[] }>> {
  const rows = await queryRows<RowDataPacket>(
    getPool(),
    `SELECT r.id, r.name, r.description, p.code
     FROM roles r
     LEFT JOIN role_permissions rp ON rp.role_id = r.id
     LEFT JOIN permissions p ON p.id = rp.permission_id
     ORDER BY r.id, p.code`,
  );
  const roles = new Map<number, { id: number; name: string; description: string; permissions: string[] }>();
  for (const row of rows) {
    const id = asNumber(row.id);
    const existing = roles.get(id) ?? {
      id,
      name: String(row.name),
      description: String(row.description),
      permissions: [],
    };
    if (row.code) existing.permissions.push(String(row.code));
    roles.set(id, existing);
  }
  return [...roles.values()];
}
