import type { RowDataPacket } from 'mysql2/promise';
import { getPool } from '../db/pool.js';
import { asBoolean, asNumber, asNumberOrNull, exec, queryOne, queryRows } from '../db/sql.js';

export async function listDepartments(includeInactive: boolean) {
  const rows = await queryRows<RowDataPacket>(
    getPool(),
    `SELECT d.id, d.name, d.code, d.description, d.is_active AS isActive,
            d.manager_employee_id AS managerEmployeeId,
            e.first_name AS managerFirstName, e.last_name AS managerLastName
     FROM departments d
     LEFT JOIN employees e ON e.id = d.manager_employee_id
     ${includeInactive ? '' : 'WHERE d.is_active = 1'}
     ORDER BY d.name`,
  );
  return rows.map((row) => ({
    id: asNumber(row.id),
    name: String(row.name),
    code: String(row.code),
    description: row.description ? String(row.description) : null,
    isActive: asBoolean(row.isActive),
    manager: row.managerEmployeeId
      ? {
          id: asNumber(row.managerEmployeeId),
          firstName: String(row.managerFirstName),
          lastName: String(row.managerLastName),
        }
      : null,
  }));
}

export async function findDepartment(id: number) {
  const rows = await listDepartments(true);
  return rows.find((row) => row.id === id) ?? null;
}

export async function departmentIsActive(id: number): Promise<boolean> {
  const row = await queryOne<RowDataPacket>(getPool(), 'SELECT is_active AS isActive FROM departments WHERE id = ?', [id]);
  return Boolean(row && asBoolean(row.isActive));
}

export async function insertDepartment(input: { name: string; code: string; description: string | null }) {
  const result = await exec(
    getPool(),
    'INSERT INTO departments (name, code, description) VALUES (?, ?, ?)',
    [input.name, input.code, input.description],
  );
  return asNumber(result.insertId);
}

export async function updateDepartment(
  id: number,
  fields: { name?: string; code?: string; description?: string | null; isActive?: boolean; managerEmployeeId?: number | null },
) {
  const sets: string[] = [];
  const params: Array<string | number | null> = [];
  if (fields.name !== undefined) {
    sets.push('name = ?');
    params.push(fields.name);
  }
  if (fields.code !== undefined) {
    sets.push('code = ?');
    params.push(fields.code);
  }
  if (fields.description !== undefined) {
    sets.push('description = ?');
    params.push(fields.description);
  }
  if (fields.isActive !== undefined) {
    sets.push('is_active = ?');
    params.push(fields.isActive ? 1 : 0);
  }
  if (fields.managerEmployeeId !== undefined) {
    sets.push('manager_employee_id = ?');
    params.push(fields.managerEmployeeId);
  }
  if (sets.length === 0) return;
  params.push(id);
  await exec(getPool(), `UPDATE departments SET ${sets.join(', ')} WHERE id = ?`, params);
}

export async function listPositions(includeInactive: boolean) {
  const rows = await queryRows<RowDataPacket>(
    getPool(),
    `SELECT id, title, description, is_active AS isActive FROM positions
     ${includeInactive ? '' : 'WHERE is_active = 1'}
     ORDER BY title`,
  );
  return rows.map((row) => ({
    id: asNumber(row.id),
    title: String(row.title),
    description: row.description ? String(row.description) : null,
    isActive: asBoolean(row.isActive),
  }));
}

export async function positionIsActive(id: number): Promise<boolean> {
  const row = await queryOne<RowDataPacket>(getPool(), 'SELECT is_active AS isActive FROM positions WHERE id = ?', [id]);
  return Boolean(row && asBoolean(row.isActive));
}

export async function insertPosition(input: { title: string; description: string | null }) {
  const result = await exec(getPool(), 'INSERT INTO positions (title, description) VALUES (?, ?)', [input.title, input.description]);
  return asNumber(result.insertId);
}

export async function updatePosition(id: number, fields: { title?: string; description?: string | null; isActive?: boolean }) {
  const sets: string[] = [];
  const params: Array<string | number | null> = [];
  if (fields.title !== undefined) {
    sets.push('title = ?');
    params.push(fields.title);
  }
  if (fields.description !== undefined) {
    sets.push('description = ?');
    params.push(fields.description);
  }
  if (fields.isActive !== undefined) {
    sets.push('is_active = ?');
    params.push(fields.isActive ? 1 : 0);
  }
  if (sets.length === 0) return;
  params.push(id);
  await exec(getPool(), `UPDATE positions SET ${sets.join(', ')} WHERE id = ?`, params);
}

export async function employeeCountForDepartment(id: number): Promise<number> {
  const row = await queryOne<RowDataPacket>(getPool(), 'SELECT COUNT(*) AS total FROM employees WHERE department_id = ?', [id]);
  return asNumber(row?.total ?? 0);
}

export async function findPosition(id: number) {
  const row = await queryOne<RowDataPacket>(
    getPool(),
    'SELECT id, title, description, is_active AS isActive FROM positions WHERE id = ?',
    [id],
  );
  if (!row) return null;
  return {
    id: asNumber(row.id),
    title: String(row.title),
    description: row.description ? String(row.description) : null,
    isActive: asBoolean(row.isActive),
  };
}

export async function managerExists(id: number): Promise<boolean> {
  const row = await queryOne<RowDataPacket>(getPool(), 'SELECT id FROM employees WHERE id = ?', [id]);
  return Boolean(row && asNumberOrNull(row.id));
}
