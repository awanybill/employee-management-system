import type { RowDataPacket } from 'mysql2/promise';
import { getPool } from '../db/pool.js';
import { asNumber, queryOne, queryRows } from '../db/sql.js';

export async function headcount() {
  const rows = await queryRows<RowDataPacket>(
    getPool(),
    `SELECT d.name AS departmentName, e.employment_status AS employmentStatus, COUNT(*) AS total
     FROM employees e
     JOIN departments d ON d.id = e.department_id
     GROUP BY d.name, e.employment_status
     ORDER BY d.name, e.employment_status`,
  );
  return rows.map((row) => ({
    departmentName: String(row.departmentName),
    employmentStatus: String(row.employmentStatus),
    total: asNumber(row.total),
  }));
}

export async function attendanceSummary(from: string, to: string) {
  const rows = await queryRows<RowDataPacket>(
    getPool(),
    `SELECT status, COUNT(*) AS total
     FROM attendance
     WHERE attendance_date BETWEEN ? AND ?
     GROUP BY status
     ORDER BY status`,
    [from, to],
  );
  return rows.map((row) => ({ status: String(row.status), total: asNumber(row.total) }));
}

export async function leaveSummary(from: string, to: string) {
  const rows = await queryRows<RowDataPacket>(
    getPool(),
    `SELECT lt.name AS leaveType, lr.status, COUNT(*) AS requests, COALESCE(SUM(lr.days_count), 0) AS days
     FROM leave_requests lr
     JOIN leave_types lt ON lt.id = lr.leave_type_id
     WHERE lr.start_date <= ? AND lr.end_date >= ?
     GROUP BY lt.name, lr.status
     ORDER BY lt.name, lr.status`,
    [to, from],
  );
  return rows.map((row) => ({
    leaveType: String(row.leaveType),
    status: String(row.status),
    requests: asNumber(row.requests),
    days: Number(row.days),
  }));
}

export async function organisationSnapshot(today: string) {
  const active = await queryOne<RowDataPacket>(
    getPool(),
    `SELECT COUNT(*) AS total FROM employees WHERE employment_status = 'active'`,
  );
  const pending = await queryOne<RowDataPacket>(
    getPool(),
    `SELECT COUNT(*) AS total FROM leave_requests WHERE status = 'pending'`,
  );
  const present = await queryOne<RowDataPacket>(
    getPool(),
    `SELECT COUNT(*) AS total FROM attendance WHERE attendance_date = ? AND status IN ('present', 'late')`,
    [today],
  );
  const onLeave = await queryOne<RowDataPacket>(
    getPool(),
    `SELECT COUNT(DISTINCT employee_id) AS total
     FROM leave_requests
     WHERE status = 'approved' AND start_date <= ? AND end_date >= ?`,
    [today, today],
  );
  return {
    activeEmployees: asNumber(active?.total ?? 0),
    pendingLeaveRequests: asNumber(pending?.total ?? 0),
    checkedInToday: asNumber(present?.total ?? 0),
    onLeaveToday: asNumber(onLeave?.total ?? 0),
  };
}
