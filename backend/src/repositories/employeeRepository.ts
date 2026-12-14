import type { ResultSetHeader, RowDataPacket } from 'mysql2/promise';
import { getPool } from '../db/pool.js';
import { asNumber, asNumberOrNull, exec, queryOne, queryRows, type Executor } from '../db/sql.js';

export type EmployeeRow = {
  id: number;
  employeeNumber: string;
  firstName: string;
  lastName: string;
  gender: string | null;
  dateOfBirth: string | null;
  phone: string | null;
  personalEmail: string | null;
  address: string | null;
  hireDate: string;
  employmentStatus: string;
  salary: number | null;
  departmentId: number;
  departmentName: string;
  positionId: number;
  positionTitle: string;
  reportsTo: number | null;
  userId: number | null;
  loginEmail: string | null;
  roleName: string | null;
};

const employeeSelect = `
  SELECT
    e.id,
    e.employee_number AS employeeNumber,
    e.first_name AS firstName,
    e.last_name AS lastName,
    e.gender,
    e.date_of_birth AS dateOfBirth,
    e.phone,
    e.personal_email AS personalEmail,
    e.address,
    e.hire_date AS hireDate,
    e.employment_status AS employmentStatus,
    e.salary,
    e.department_id AS departmentId,
    d.name AS departmentName,
    e.position_id AS positionId,
    p.title AS positionTitle,
    e.reports_to AS reportsTo,
    u.id AS userId,
    u.email AS loginEmail,
    r.name AS roleName
  FROM employees e
  JOIN departments d ON d.id = e.department_id
  JOIN positions p ON p.id = e.position_id
  LEFT JOIN users u ON u.employee_id = e.id
  LEFT JOIN roles r ON r.id = u.role_id
`;

function mapEmployee(row: RowDataPacket): EmployeeRow {
  return {
    id: asNumber(row.id),
    employeeNumber: String(row.employeeNumber),
    firstName: String(row.firstName),
    lastName: String(row.lastName),
    gender: row.gender ? String(row.gender) : null,
    dateOfBirth: row.dateOfBirth ? String(row.dateOfBirth) : null,
    phone: row.phone ? String(row.phone) : null,
    personalEmail: row.personalEmail ? String(row.personalEmail) : null,
    address: row.address ? String(row.address) : null,
    hireDate: String(row.hireDate),
    employmentStatus: String(row.employmentStatus),
    salary: row.salary === null || row.salary === undefined ? null : Number(row.salary),
    departmentId: asNumber(row.departmentId),
    departmentName: String(row.departmentName),
    positionId: asNumber(row.positionId),
    positionTitle: String(row.positionTitle),
    reportsTo: asNumberOrNull(row.reportsTo),
    userId: asNumberOrNull(row.userId),
    loginEmail: row.loginEmail ? String(row.loginEmail) : null,
    roleName: row.roleName ? String(row.roleName) : null,
  };
}

export function shapeEmployee(row: EmployeeRow, viewer: { employeeId: number; canSensitive: boolean }) {
  const base = {
    id: row.id,
    employeeNumber: row.employeeNumber,
    firstName: row.firstName,
    lastName: row.lastName,
    hireDate: row.hireDate,
    employmentStatus: row.employmentStatus,
    department: { id: row.departmentId, name: row.departmentName },
    position: { id: row.positionId, title: row.positionTitle },
  };
  if (row.id !== viewer.employeeId && !viewer.canSensitive) return base;
  return {
    ...base,
    gender: row.gender,
    dateOfBirth: row.dateOfBirth,
    phone: row.phone,
    personalEmail: row.personalEmail,
    address: row.address,
    salary: row.salary,
    reportsTo: row.reportsTo,
    account: row.userId ? { id: row.userId, email: row.loginEmail, role: row.roleName } : null,
  };
}

export async function findEmployee(id: number, executor: Executor = getPool()): Promise<EmployeeRow | null> {
  const row = await queryOne<RowDataPacket>(executor, `${employeeSelect} WHERE e.id = ?`, [id]);
  return row ? mapEmployee(row) : null;
}

export async function listEmployees(input: {
  search?: string;
  departmentId?: number;
  status?: string;
  limitSql: string;
}): Promise<{ rows: EmployeeRow[]; total: number }> {
  const where: string[] = [];
  const params: Array<string | number> = [];
  if (input.search) {
    where.push('(e.first_name LIKE ? OR e.last_name LIKE ? OR e.employee_number LIKE ?)');
    const pattern = `%${input.search.replace(/[\\%_]/g, (char) => `\\${char}`)}%`;
    params.push(pattern, pattern, pattern);
  }
  if (input.departmentId) {
    where.push('e.department_id = ?');
    params.push(input.departmentId);
  }
  if (input.status) {
    where.push('e.employment_status = ?');
    params.push(input.status);
  }
  const clause = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const totalRow = await queryOne<RowDataPacket>(getPool(), `SELECT COUNT(*) AS total FROM employees e ${clause}`, params);
  const rows = await queryRows<RowDataPacket>(
    getPool(),
    `${employeeSelect} ${clause} ORDER BY e.last_name, e.first_name ${input.limitSql}`,
    params,
  );
  return { rows: rows.map(mapEmployee), total: asNumber(totalRow?.total ?? 0) };
}

export type NewEmployee = {
  employeeNumber: string;
  firstName: string;
  lastName: string;
  gender: string | null;
  dateOfBirth: string | null;
  phone: string | null;
  personalEmail: string | null;
  address: string | null;
  hireDate: string;
  salary: number | null;
  departmentId: number;
  positionId: number;
  reportsTo: number | null;
};

export async function insertEmployee(executor: Executor, input: NewEmployee): Promise<number> {
  const result: ResultSetHeader = await exec(
    executor,
    `INSERT INTO employees (
       employee_number, first_name, last_name, gender, date_of_birth, phone, personal_email,
       address, hire_date, salary, department_id, position_id, reports_to
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      input.employeeNumber,
      input.firstName,
      input.lastName,
      input.gender,
      input.dateOfBirth,
      input.phone,
      input.personalEmail,
      input.address,
      input.hireDate,
      input.salary,
      input.departmentId,
      input.positionId,
      input.reportsTo,
    ],
  );
  return asNumber(result.insertId);
}

export async function updateEmployeeNumber(executor: Executor, id: number, employeeNumber: string): Promise<void> {
  await exec(executor, 'UPDATE employees SET employee_number = ? WHERE id = ?', [employeeNumber, id]);
}

export async function updateEmployeeFields(
  executor: Executor,
  id: number,
  fields: Record<string, string | number | null>,
): Promise<void> {
  const entries = Object.entries(fields);
  if (entries.length === 0) return;
  const sets = entries.map(([column]) => `${column} = ?`);
  const params = entries.map(([, value]) => value);
  params.push(id);
  await exec(executor, `UPDATE employees SET ${sets.join(', ')} WHERE id = ?`, params);
}

export async function reportsToChain(startId: number, executor: Executor = getPool()): Promise<number[]> {
  const chain: number[] = [];
  let current: number | null = startId;
  const seen = new Set<number>();
  while (current !== null) {
    if (seen.has(current)) break;
    seen.add(current);
    chain.push(current);
    const found: RowDataPacket | null = await queryOne<RowDataPacket>(
      executor,
      'SELECT reports_to AS reportsTo FROM employees WHERE id = ?',
      [current],
    );
    current = found ? asNumberOrNull(found.reportsTo as number | string | bigint | null) : null;
  }
  return chain;
}

export async function deactivateUserForEmployee(executor: Executor, employeeId: number): Promise<number | null> {
  const row = await queryOne<RowDataPacket>(executor, 'SELECT id FROM users WHERE employee_id = ?', [employeeId]);
  if (!row) return null;
  const userId = asNumber(row.id);
  await exec(executor, 'UPDATE users SET is_active = 0 WHERE id = ?', [userId]);
  return userId;
}
