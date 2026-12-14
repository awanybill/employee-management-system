import type { RowDataPacket } from 'mysql2/promise';
import { getPool } from '../db/pool.js';
import { asBoolean, asNumber, asNumberOrNull, exec, queryOne, queryRows, type Executor } from '../db/sql.js';

export async function listLeaveTypes() {
  const rows = await queryRows<RowDataPacket>(
    getPool(),
    `SELECT id, name, code, default_days_per_year AS defaultDaysPerYear, is_paid AS isPaid, is_active AS isActive
     FROM leave_types WHERE is_active = 1 ORDER BY name`,
  );
  return rows.map((row) => ({
    id: asNumber(row.id),
    name: String(row.name),
    code: String(row.code),
    defaultDaysPerYear: Number(row.defaultDaysPerYear),
    isPaid: asBoolean(row.isPaid),
  }));
}

export async function findLeaveType(id: number, executor: Executor = getPool()) {
  const row = await queryOne<RowDataPacket>(
    executor,
    `SELECT id, name, code, default_days_per_year AS defaultDaysPerYear, is_paid AS isPaid, is_active AS isActive
     FROM leave_types WHERE id = ?`,
    [id],
  );
  if (!row) return null;
  return {
    id: asNumber(row.id),
    name: String(row.name),
    code: String(row.code),
    defaultDaysPerYear: Number(row.defaultDaysPerYear),
    isPaid: asBoolean(row.isPaid),
    isActive: asBoolean(row.isActive),
  };
}

export type LeaveRequestRow = {
  id: number;
  employeeId: number;
  employeeNumber: string;
  firstName: string;
  lastName: string;
  leaveTypeId: number;
  leaveTypeName: string;
  startDate: string;
  endDate: string;
  daysCount: number;
  reason: string;
  status: string;
  reviewerComment: string | null;
  reviewedBy: number | null;
  reviewedAt: string | null;
};

function mapRequest(row: RowDataPacket): LeaveRequestRow {
  return {
    id: asNumber(row.id),
    employeeId: asNumber(row.employeeId),
    employeeNumber: String(row.employeeNumber),
    firstName: String(row.firstName),
    lastName: String(row.lastName),
    leaveTypeId: asNumber(row.leaveTypeId),
    leaveTypeName: String(row.leaveTypeName),
    startDate: String(row.startDate),
    endDate: String(row.endDate),
    daysCount: Number(row.daysCount),
    reason: String(row.reason),
    status: String(row.status),
    reviewerComment: row.reviewerComment ? String(row.reviewerComment) : null,
    reviewedBy: asNumberOrNull(row.reviewedBy),
    reviewedAt: row.reviewedAt ? String(row.reviewedAt) : null,
  };
}

const requestSelect = `
  SELECT lr.id, lr.employee_id AS employeeId, e.employee_number AS employeeNumber,
         e.first_name AS firstName, e.last_name AS lastName,
         lr.leave_type_id AS leaveTypeId, lt.name AS leaveTypeName,
         lr.start_date AS startDate, lr.end_date AS endDate, lr.days_count AS daysCount,
         lr.reason, lr.status, lr.reviewer_comment AS reviewerComment,
         lr.reviewed_by AS reviewedBy, lr.reviewed_at AS reviewedAt
  FROM leave_requests lr
  JOIN employees e ON e.id = lr.employee_id
  JOIN leave_types lt ON lt.id = lr.leave_type_id
`;

export async function insertLeaveRequest(
  executor: Executor,
  input: { employeeId: number; leaveTypeId: number; startDate: string; endDate: string; daysCount: number; reason: string },
) {
  const result = await exec(
    executor,
    `INSERT INTO leave_requests (employee_id, leave_type_id, start_date, end_date, days_count, reason)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [input.employeeId, input.leaveTypeId, input.startDate, input.endDate, input.daysCount, input.reason],
  );
  return asNumber(result.insertId);
}

export async function findLeaveRequest(id: number, executor: Executor = getPool(), lock = false) {
  const row = await queryOne<RowDataPacket>(executor, `${requestSelect} WHERE lr.id = ?${lock ? ' FOR UPDATE' : ''}`, [id]);
  return row ? mapRequest(row) : null;
}

export async function listLeaveRequests(input: { employeeId?: number; status?: string; limitSql: string }) {
  const where: string[] = [];
  const params: Array<string | number> = [];
  if (input.employeeId) {
    where.push('lr.employee_id = ?');
    params.push(input.employeeId);
  }
  if (input.status) {
    where.push('lr.status = ?');
    params.push(input.status);
  }
  const clause = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const totalRow = await queryOne<RowDataPacket>(
    getPool(),
    `SELECT COUNT(*) AS total FROM leave_requests lr ${clause}`,
    params,
  );
  const rows = await queryRows<RowDataPacket>(
    getPool(),
    `${requestSelect} ${clause} ORDER BY lr.created_at DESC ${input.limitSql}`,
    params,
  );
  return { rows: rows.map(mapRequest), total: asNumber(totalRow?.total ?? 0) };
}

export async function overlappingLeave(
  executor: Executor,
  employeeId: number,
  startDate: string,
  endDate: string,
  exceptId?: number,
) {
  const params: Array<string | number> = [employeeId, endDate, startDate];
  let extra = '';
  if (exceptId) {
    extra = ' AND id <> ?';
    params.push(exceptId);
  }
  const row = await queryOne<RowDataPacket>(
    executor,
    `SELECT id FROM leave_requests
     WHERE employee_id = ? AND status IN ('pending', 'approved')
       AND start_date <= ? AND end_date >= ?${extra}
     LIMIT 1`,
    params,
  );
  return Boolean(row);
}

export async function pendingDays(executor: Executor, employeeId: number, leaveTypeId: number, year: number, exceptId?: number) {
  const params: Array<string | number> = [employeeId, leaveTypeId, `${year}-01-01`, `${year}-12-31`];
  let extra = '';
  if (exceptId) {
    extra = ' AND id <> ?';
    params.push(exceptId);
  }
  const row = await queryOne<RowDataPacket>(
    executor,
    `SELECT COALESCE(SUM(days_count), 0) AS total
     FROM leave_requests
     WHERE employee_id = ? AND leave_type_id = ? AND status = 'pending'
       AND start_date >= ? AND start_date <= ?${extra}`,
    params,
  );
  return Number(row?.total ?? 0);
}

export type BalanceRow = { id: number; allocatedDays: number; usedDays: number };

export async function lockBalance(executor: Executor, employeeId: number, leaveTypeId: number, year: number) {
  const row = await queryOne<RowDataPacket>(
    executor,
    `SELECT id, allocated_days AS allocatedDays, used_days AS usedDays
     FROM leave_balances
     WHERE employee_id = ? AND leave_type_id = ? AND year = ?
     FOR UPDATE`,
    [employeeId, leaveTypeId, year],
  );
  if (!row) return null;
  return { id: asNumber(row.id), allocatedDays: Number(row.allocatedDays), usedDays: Number(row.usedDays) };
}

export async function insertBalance(
  executor: Executor,
  input: { employeeId: number; leaveTypeId: number; year: number; allocatedDays: number },
) {
  await exec(
    executor,
    `INSERT INTO leave_balances (employee_id, leave_type_id, year, allocated_days, used_days)
     VALUES (?, ?, ?, ?, 0)`,
    [input.employeeId, input.leaveTypeId, input.year, input.allocatedDays],
  );
}

export async function addUsedDays(executor: Executor, balanceId: number, delta: number) {
  await exec(executor, 'UPDATE leave_balances SET used_days = used_days + ? WHERE id = ?', [delta, balanceId]);
}

export async function setLeaveStatus(
  executor: Executor,
  id: number,
  input: { status: string; reviewerComment: string | null; reviewedBy: number | null; reviewedAt: string | null },
) {
  await exec(
    executor,
    `UPDATE leave_requests
     SET status = ?, reviewer_comment = ?, reviewed_by = ?, reviewed_at = ?
     WHERE id = ?`,
    [input.status, input.reviewerComment, input.reviewedBy, input.reviewedAt, id],
  );
}

export async function listBalances(employeeId: number, year: number) {
  const rows = await queryRows<RowDataPacket>(
    getPool(),
    `SELECT lb.leave_type_id AS leaveTypeId, lt.name AS leaveTypeName, lt.code,
            lb.year, lb.allocated_days AS allocatedDays, lb.used_days AS usedDays
     FROM leave_balances lb
     JOIN leave_types lt ON lt.id = lb.leave_type_id
     WHERE lb.employee_id = ? AND lb.year = ?
     ORDER BY lt.name`,
    [employeeId, year],
  );
  return rows.map((row) => ({
    leaveTypeId: asNumber(row.leaveTypeId),
    leaveTypeName: String(row.leaveTypeName),
    code: String(row.code),
    year: asNumber(row.year),
    allocatedDays: Number(row.allocatedDays),
    usedDays: Number(row.usedDays),
    remainingDays: Number(row.allocatedDays) - Number(row.usedDays),
  }));
}
