import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { RowDataPacket } from 'mysql2/promise';
import { loadEnv } from '../config/env.js';
import { closePool, getPool } from './pool.js';
import { queryOne, queryRows } from './sql.js';

const requiredTables = [
  'roles',
  'permissions',
  'role_permissions',
  'departments',
  'positions',
  'employees',
  'users',
  'leave_types',
  'leave_balances',
  'leave_requests',
  'attendance',
  'password_reset_tokens',
  'refresh_tokens',
  'audit_logs',
];

export type VerificationReport = {
  ok: boolean;
  database: string;
  mysqlVersion: string;
  tables: string[];
  missingTables: string[];
  roleCount: number;
  permissionCount: number;
  admin: { email: string; mustChangePassword: boolean; employeeNumber: string } | null;
  problems: string[];
};

export async function verifyDatabase(): Promise<VerificationReport> {
  const env = loadEnv();
  const pool = getPool(env);
  const versionRow = await queryOne<RowDataPacket>(pool, 'SELECT VERSION() AS version');
  const tables = await queryRows<RowDataPacket>(
    pool,
    `SELECT table_name AS tableName FROM information_schema.tables WHERE table_schema = ?`,
    [env.DB_NAME],
  );
  const tableNames = tables.map((row) => String(row.tableName ?? row.TABLE_NAME ?? row.table_name));
  const missingTables = requiredTables.filter((name) => !tableNames.includes(name));
  const roleCountRow = await queryOne<RowDataPacket>(pool, 'SELECT COUNT(*) AS total FROM roles');
  const permissionCountRow = await queryOne<RowDataPacket>(pool, 'SELECT COUNT(*) AS total FROM permissions');
  const admin = await queryOne<RowDataPacket>(
    pool,
    `SELECT u.email, u.must_change_password AS mustChangePassword, e.employee_number AS employeeNumber, r.name AS roleName
     FROM users u
     JOIN employees e ON e.id = u.employee_id
     JOIN roles r ON r.id = u.role_id
     WHERE r.name = 'administrator' AND u.is_active = 1
     ORDER BY u.id
     LIMIT 1`,
  );

  const problems: string[] = [];
  if (missingTables.length > 0) problems.push(`Missing tables: ${missingTables.join(', ')}`);
  if (Number(roleCountRow?.total ?? 0) < 3) problems.push('Expected at least the three seeded roles.');
  if (!admin) problems.push('No active administrator account was found.');

  return {
    ok: problems.length === 0,
    database: env.DB_NAME,
    mysqlVersion: String(versionRow?.version ?? 'unknown'),
    tables: tableNames,
    missingTables,
    roleCount: Number(roleCountRow?.total ?? 0),
    permissionCount: Number(permissionCountRow?.total ?? 0),
    admin: admin
      ? {
          email: String(admin.email),
          mustChangePassword: Boolean(admin.mustChangePassword),
          employeeNumber: String(admin.employeeNumber),
        }
      : null,
    problems,
  };
}

const isDirectRun = process.argv[1] !== undefined && fileURLToPath(import.meta.url) === path.resolve(process.argv[1]);

if (isDirectRun) {
  verifyDatabase()
    .then((report) => {
      console.log(JSON.stringify(report, null, 2));
      if (!report.ok) process.exitCode = 1;
    })
    .catch((error: unknown) => {
      console.error(error instanceof Error ? error.message : error);
      process.exitCode = 1;
    })
    .finally(async () => {
      await closePool();
    });
}
