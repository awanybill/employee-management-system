import path from 'node:path';
import { fileURLToPath } from 'node:url';
import bcrypt from 'bcrypt';
import { loadEnv, type Env } from '../config/env.js';
import { LEAVE_TYPES, PERMISSIONS, ROLE_PERMISSIONS, ROLES, type RoleName } from '../constants/access.js';
import { getPool } from './pool.js';
import { exec, queryOne, queryRows } from './sql.js';
import type { RowDataPacket } from 'mysql2/promise';

export function assertSeedAdminPassword(password: string): void {
  if (password.length < 12) {
    throw new Error('SEED_ADMIN_PASSWORD must be at least 12 characters.');
  }
  if (!/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) {
    throw new Error('SEED_ADMIN_PASSWORD must contain at least one letter and one number.');
  }
}

export async function seedReferenceData(): Promise<void> {
  const pool = getPool();
  for (const role of ROLES) {
    await exec(
      pool,
      `INSERT INTO roles (name, description) VALUES (?, ?)
       ON DUPLICATE KEY UPDATE description = VALUES(description)`,
      [role.name, role.description],
    );
  }

  for (const permission of PERMISSIONS) {
    await exec(
      pool,
      `INSERT INTO permissions (code, description) VALUES (?, ?)
       ON DUPLICATE KEY UPDATE description = VALUES(description)`,
      [permission.code, permission.description],
    );
  }

  const roleRows = await queryRows<RowDataPacket>(pool, 'SELECT id, name FROM roles');
  const permissionRows = await queryRows<RowDataPacket>(pool, 'SELECT id, code FROM permissions');
  const roleIds = new Map(roleRows.map((row) => [String(row.name), Number(row.id)]));
  const permissionIds = new Map(permissionRows.map((row) => [String(row.code), Number(row.id)]));

  for (const roleName of Object.keys(ROLE_PERMISSIONS) as RoleName[]) {
    const roleId = roleIds.get(roleName);
    if (!roleId) throw new Error(`Missing seeded role ${roleName}`);
    await exec(pool, 'DELETE FROM role_permissions WHERE role_id = ?', [roleId]);
    for (const code of ROLE_PERMISSIONS[roleName]) {
      const permissionId = permissionIds.get(code);
      if (!permissionId) throw new Error(`Missing seeded permission ${code}`);
      await exec(pool, 'INSERT INTO role_permissions (role_id, permission_id) VALUES (?, ?)', [roleId, permissionId]);
    }
  }

  await exec(
    pool,
    `INSERT INTO departments (name, code, description, is_active)
     VALUES ('Administration', 'ADM', 'System administration', 1)
     ON DUPLICATE KEY UPDATE description = VALUES(description)`,
  );
  await exec(
    pool,
    `INSERT INTO positions (title, description, is_active)
     VALUES ('System Administrator', 'Initial privileged account holder', 1)
     ON DUPLICATE KEY UPDATE description = VALUES(description)`,
  );

  for (const leaveType of LEAVE_TYPES) {
    await exec(
      pool,
      `INSERT INTO leave_types (name, code, default_days_per_year, is_paid, is_active)
       VALUES (?, ?, ?, ?, 1)
       ON DUPLICATE KEY UPDATE
         name = VALUES(name),
         default_days_per_year = VALUES(default_days_per_year),
         is_paid = VALUES(is_paid)`,
      [leaveType.name, leaveType.code, leaveType.defaultDays, leaveType.isPaid ? 1 : 0],
    );
  }
}

export async function seedAdmin(env: Env = loadEnv()): Promise<{ created: boolean; email: string }> {
  if (!env.SEED_ADMIN_EMAIL || !env.SEED_ADMIN_PASSWORD) {
    throw new Error('SEED_ADMIN_EMAIL and SEED_ADMIN_PASSWORD are required to seed the first administrator.');
  }
  assertSeedAdminPassword(env.SEED_ADMIN_PASSWORD);
  const email = env.SEED_ADMIN_EMAIL.toLowerCase();
  const pool = getPool();
  const existing = await queryOne<RowDataPacket>(pool, 'SELECT id FROM users WHERE email = ?', [email]);
  if (existing) return { created: false, email };

  const department = await queryOne<RowDataPacket>(pool, `SELECT id FROM departments WHERE code = 'ADM'`);
  const position = await queryOne<RowDataPacket>(pool, `SELECT id FROM positions WHERE title = 'System Administrator'`);
  const role = await queryOne<RowDataPacket>(pool, `SELECT id FROM roles WHERE name = 'administrator'`);
  if (!department || !position || !role) {
    throw new Error('Seed reference data before creating the administrator.');
  }

  const passwordHash = await bcrypt.hash(env.SEED_ADMIN_PASSWORD, env.BCRYPT_SALT_ROUNDS);
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const tempNumber = `TMP-${Date.now().toString(36)}`;
    const inserted = await exec(
      connection,
      `INSERT INTO employees (
         employee_number, first_name, last_name, hire_date, employment_status,
         department_id, position_id
       ) VALUES (?, ?, ?, UTC_DATE(), 'active', ?, ?)`,
      [tempNumber, env.SEED_ADMIN_FIRST_NAME, env.SEED_ADMIN_LAST_NAME, department.id, position.id],
    );
    const employeeId = Number(inserted.insertId);
    const employeeNumber = `EMP-${String(employeeId).padStart(4, '0')}`;
    await exec(connection, 'UPDATE employees SET employee_number = ? WHERE id = ?', [employeeNumber, employeeId]);
    await exec(
      connection,
      `INSERT INTO users (
         employee_id, email, password_hash, role_id, is_active, must_change_password
       ) VALUES (?, ?, ?, ?, 1, 1)`,
      [employeeId, email, passwordHash, role.id],
    );
    await exec(
      connection,
      `UPDATE departments SET manager_employee_id = ? WHERE code = 'ADM' AND manager_employee_id IS NULL`,
      [employeeId],
    );
    await connection.commit();
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }

  return { created: true, email };
}

export async function seedAll(env: Env = loadEnv()): Promise<{ created: boolean; email: string }> {
  await seedReferenceData();
  return seedAdmin(env);
}

const isDirectRun = process.argv[1] !== undefined && fileURLToPath(import.meta.url) === path.resolve(process.argv[1]);

if (isDirectRun) {
  seedAll()
    .then((result) => {
      if (result.created) {
        console.log(`Created administrator ${result.email}. The password must be changed at first login.`);
      } else {
        console.log(`Administrator ${result.email} already exists. Password was left unchanged.`);
      }
    })
    .catch((error: unknown) => {
      console.error(error instanceof Error ? error.message : error);
      process.exitCode = 1;
    })
    .finally(async () => {
      const { closePool } = await import('./pool.js');
      await closePool();
    });
}
