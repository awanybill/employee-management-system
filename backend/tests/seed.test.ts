import bcrypt from 'bcrypt';
import type { RowDataPacket } from 'mysql2/promise';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { loadEnv } from '../src/config/env.js';
import { migrate } from '../src/db/migrate.js';
import { getPool } from '../src/db/pool.js';
import { seedAll } from '../src/db/seed.js';
import { queryOne, queryRows } from '../src/db/sql.js';
import { verifyDatabase } from '../src/db/verify.js';

const businessTables = [
  'audit_logs',
  'refresh_tokens',
  'password_reset_tokens',
  'leave_requests',
  'leave_balances',
  'attendance',
  'users',
  'departments',
  'employees',
  'positions',
  'leave_types',
  'role_permissions',
  'permissions',
  'roles',
];

async function emptyBusinessTables(): Promise<void> {
  const pool = getPool();
  await pool.query('SET FOREIGN_KEY_CHECKS = 0');
  for (const table of businessTables) {
    await pool.query(`TRUNCATE TABLE \`${table}\``);
  }
  await pool.query('SET FOREIGN_KEY_CHECKS = 1');
}

describe('seed data', () => {
  beforeAll(async () => {
    await migrate(loadEnv());
  });

  beforeEach(async () => {
    await emptyBusinessTables();
  });

  it('creates reference data and one administrator, and a second run does not duplicate or reset the password', async () => {
    const env = loadEnv();
    const first = await seedAll(env);
    expect(first.created).toBe(true);

    const pool = getPool();
    const users = await queryRows<RowDataPacket>(pool, 'SELECT email, password_hash, must_change_password FROM users');
    expect(users).toHaveLength(1);
    expect(users[0]?.email).toBe(env.SEED_ADMIN_EMAIL);
    expect(String(users[0]?.password_hash)).not.toBe(env.SEED_ADMIN_PASSWORD);
    expect(String(users[0]?.password_hash).startsWith('$2')).toBe(true);
    expect(await bcrypt.compare(env.SEED_ADMIN_PASSWORD!, String(users[0]?.password_hash))).toBe(true);
    expect(Number(users[0]?.must_change_password)).toBe(1);

    const originalHash = String(users[0]?.password_hash);
    const second = await seedAll(env);
    expect(second.created).toBe(false);
    const after = await queryOne<RowDataPacket>(pool, 'SELECT COUNT(*) AS total, MIN(password_hash) AS passwordHash FROM users');
    expect(Number(after?.total)).toBe(1);
    expect(String(after?.passwordHash)).toBe(originalHash);

    const roles = await queryOne<RowDataPacket>(pool, 'SELECT COUNT(*) AS total FROM roles');
    const links = await queryOne<RowDataPacket>(pool, 'SELECT COUNT(*) AS total FROM role_permissions');
    expect(Number(roles?.total)).toBe(3);
    expect(Number(links?.total)).toBeGreaterThan(0);

    const adminEmployee = await queryOne<RowDataPacket>(
      pool,
      `SELECT e.employee_number AS employeeNumber, d.manager_employee_id AS managerId, e.id
       FROM users u
       JOIN employees e ON e.id = u.employee_id
       JOIN departments d ON d.id = e.department_id
       WHERE u.email = ?`,
      [env.SEED_ADMIN_EMAIL],
    );
    expect(String(adminEmployee?.employeeNumber)).toBe(`EMP-${String(adminEmployee?.id).padStart(4, '0')}`);
    expect(Number(adminEmployee?.managerId)).toBe(Number(adminEmployee?.id));

    const report = await verifyDatabase();
    expect(report.ok).toBe(true);
    expect(report.mysqlVersion.startsWith('8.')).toBe(true);
    expect(report.admin?.email).toBe(env.SEED_ADMIN_EMAIL);
  });
});
