import type { RowDataPacket } from 'mysql2/promise';
import { getPool } from '../db/pool.js';
import { asNumber, asNumberOrNull, exec, queryOne, queryRows, type Executor } from '../db/sql.js';

export type AttendanceRow = {
  id: number;
  employeeId: number;
  employeeNumber: string;
  firstName: string;
  lastName: string;
  attendanceDate: string;
  checkInAt: string | null;
  checkOutAt: string | null;
  status: string;
  notes: string | null;
  recordedBy: number | null;
};

function mapRow(row: RowDataPacket): AttendanceRow {
  return {
    id: asNumber(row.id),
    employeeId: asNumber(row.employeeId),
    employeeNumber: String(row.employeeNumber),
    firstName: String(row.firstName),
    lastName: String(row.lastName),
    attendanceDate: String(row.attendanceDate),
    checkInAt: row.checkInAt ? String(row.checkInAt) : null,
    checkOutAt: row.checkOutAt ? String(row.checkOutAt) : null,
    status: String(row.status),
    notes: row.notes ? String(row.notes) : null,
    recordedBy: asNumberOrNull(row.recordedBy),
  };
}

const selectAttendance = `
  SELECT a.id, a.employee_id AS employeeId, e.employee_number AS employeeNumber,
         e.first_name AS firstName, e.last_name AS lastName,
         a.attendance_date AS attendanceDate, a.check_in_at AS checkInAt, a.check_out_at AS checkOutAt,
         a.status, a.notes, a.recorded_by AS recordedBy
  FROM attendance a
  JOIN employees e ON e.id = a.employee_id
`;

export async function findAttendanceByDay(employeeId: number, attendanceDate: string, executor: Executor = getPool()) {
  const row = await queryOne<RowDataPacket>(
    executor,
    `${selectAttendance} WHERE a.employee_id = ? AND a.attendance_date = ?`,
    [employeeId, attendanceDate],
  );
  return row ? mapRow(row) : null;
}

export async function insertAttendance(
  executor: Executor,
  input: {
    employeeId: number;
    attendanceDate: string;
    checkInAt: string | null;
    checkOutAt: string | null;
    status: string;
    notes: string | null;
    recordedBy: number | null;
  },
) {
  const result = await exec(
    executor,
    `INSERT INTO attendance (employee_id, attendance_date, check_in_at, check_out_at, status, notes, recorded_by)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [input.employeeId, input.attendanceDate, input.checkInAt, input.checkOutAt, input.status, input.notes, input.recordedBy],
  );
  return asNumber(result.insertId);
}

export async function updateAttendance(
  executor: Executor,
  id: number,
  fields: { checkInAt?: string | null; checkOutAt?: string | null; status?: string; notes?: string | null; recordedBy?: number | null },
) {
  const sets: string[] = [];
  const params: Array<string | number | null> = [];
  if (fields.checkInAt !== undefined) {
    sets.push('check_in_at = ?');
    params.push(fields.checkInAt);
  }
  if (fields.checkOutAt !== undefined) {
    sets.push('check_out_at = ?');
    params.push(fields.checkOutAt);
  }
  if (fields.status !== undefined) {
    sets.push('status = ?');
    params.push(fields.status);
  }
  if (fields.notes !== undefined) {
    sets.push('notes = ?');
    params.push(fields.notes);
  }
  if (fields.recordedBy !== undefined) {
    sets.push('recorded_by = ?');
    params.push(fields.recordedBy);
  }
  if (sets.length === 0) return;
  params.push(id);
  await exec(executor, `UPDATE attendance SET ${sets.join(', ')} WHERE id = ?`, params);
}

export async function findAttendance(id: number) {
  const row = await queryOne<RowDataPacket>(getPool(), `${selectAttendance} WHERE a.id = ?`, [id]);
  return row ? mapRow(row) : null;
}

export async function listAttendance(input: {
  employeeId?: number;
  departmentId?: number;
  from?: string;
  to?: string;
  limitSql: string;
}) {
  const where: string[] = [];
  const params: Array<string | number> = [];
  if (input.employeeId) {
    where.push('a.employee_id = ?');
    params.push(input.employeeId);
  }
  if (input.departmentId) {
    where.push('e.department_id = ?');
    params.push(input.departmentId);
  }
  if (input.from) {
    where.push('a.attendance_date >= ?');
    params.push(input.from);
  }
  if (input.to) {
    where.push('a.attendance_date <= ?');
    params.push(input.to);
  }
  const clause = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const totalRow = await queryOne<RowDataPacket>(
    getPool(),
    `SELECT COUNT(*) AS total FROM attendance a JOIN employees e ON e.id = a.employee_id ${clause}`,
    params,
  );
  const rows = await queryRows<RowDataPacket>(
    getPool(),
    `${selectAttendance} ${clause} ORDER BY a.attendance_date DESC, e.last_name ${input.limitSql}`,
    params,
  );
  return { rows: rows.map(mapRow), total: asNumber(totalRow?.total ?? 0) };
}

export async function approvedLeaveCovers(employeeId: number, date: string, executor: Executor = getPool()): Promise<boolean> {
  const row = await queryOne<RowDataPacket>(
    executor,
    `SELECT id FROM leave_requests
     WHERE employee_id = ? AND status = 'approved' AND start_date <= ? AND end_date >= ?
     LIMIT 1`,
    [employeeId, date, date],
  );
  return Boolean(row);
}
