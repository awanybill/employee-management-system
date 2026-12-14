import mysql from 'mysql2/promise';
import { describe, expect, it } from 'vitest';
import { loadEnv } from '../src/config/env.js';
import { migrate } from '../src/db/migrate.js';
import { closePool, mysqlConnectionOptions } from '../src/db/pool.js';

const expectedTables = [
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
  'schema_migrations',
];

describe('database migrations', () => {
  it('creates the schema and can be run twice', async () => {
    const env = loadEnv();
    await closePool();
    const setup = await mysql.createConnection(mysqlConnectionOptions(env));
    await setup.query('SET FOREIGN_KEY_CHECKS = 0');
    const [existing] = await setup.query<mysql.RowDataPacket[]>(
      `SELECT table_name AS tableName FROM information_schema.tables WHERE table_schema = ?`,
      [env.DB_NAME],
    );
    for (const row of existing) {
      const tableName = String(row.tableName ?? row.TABLE_NAME ?? row.table_name);
      await setup.query(`DROP TABLE IF EXISTS \`${tableName}\``);
    }
    await setup.query('SET FOREIGN_KEY_CHECKS = 1');
    await setup.end();

    const first = await migrate(env);
    const second = await migrate(env);
    expect(first.length).toBeGreaterThan(0);
    expect(second).toEqual([]);

    const connection = await mysql.createConnection(mysqlConnectionOptions(env));
    const [tables] = await connection.query<mysql.RowDataPacket[]>(
      `SELECT table_name AS tableName
       FROM information_schema.tables
       WHERE table_schema = ?`,
      [env.DB_NAME],
    );
    const names = tables.map((row) => String(row.tableName ?? row.TABLE_NAME ?? row.table_name));
    for (const table of expectedTables) {
      expect(names).toContain(table);
    }

    const [foreignKeys] = await connection.query<mysql.RowDataPacket[]>(
      `SELECT table_name AS tableName, column_name AS columnName, referenced_table_name AS referencedTable
       FROM information_schema.key_column_usage
       WHERE table_schema = ? AND referenced_table_name IS NOT NULL`,
      [env.DB_NAME],
    );
    const pairs = foreignKeys.map((row) => {
      const tableName = String(row.tableName ?? row.TABLE_NAME);
      const columnName = String(row.columnName ?? row.COLUMN_NAME);
      const referencedTable = String(row.referencedTable ?? row.REFERENCED_TABLE_NAME);
      return `${tableName}.${columnName}->${referencedTable}`;
    });
    expect(pairs).toContain('users.employee_id->employees');
    expect(pairs).toContain('employees.department_id->departments');
    expect(pairs).toContain('employees.position_id->positions');
    expect(pairs).toContain('departments.manager_employee_id->employees');
    expect(pairs).toContain('leave_requests.employee_id->employees');
    expect(pairs).toContain('attendance.employee_id->employees');
    expect(pairs).toContain('password_reset_tokens.user_id->users');
    expect(pairs).toContain('refresh_tokens.user_id->users');

    const [engines] = await connection.query<mysql.RowDataPacket[]>(
      `SELECT engine FROM information_schema.tables WHERE table_schema = ? AND table_name = 'users'`,
      [env.DB_NAME],
    );
    expect(String(engines[0]?.engine ?? engines[0]?.ENGINE)).toBe('InnoDB');
    await connection.end();
  });
});
