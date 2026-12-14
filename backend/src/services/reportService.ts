import { findAttendanceByDay } from '../repositories/attendanceRepository.js';
import { listLeaveRequests } from '../repositories/leaveRepository.js';
import { attendanceSummary, headcount, leaveSummary, organisationSnapshot } from '../repositories/reportRepository.js';
import type { AppDeps, AuthContext } from '../types/deps.js';
import { safeLimit } from '../db/sql.js';
import { zonedClock } from '../utils/time.js';
import { getMyBalances } from './leaveService.js';

export async function dashboard(deps: AppDeps, actor: AuthContext) {
  const today = zonedClock(deps.now(), deps.env.APP_TIMEZONE).date;
  const year = Number(today.slice(0, 4));
  const ownAttendance = await findAttendanceByDay(actor.employeeId, today);
  const balances = actor.permissions.has('dashboard.own') ? await getMyBalances(actor, year) : [];
  const pending = await listLeaveRequests({
    employeeId: actor.employeeId,
    status: 'pending',
    limitSql: safeLimit(1, 1).sql,
  });
  const own = {
    date: today,
    checkedIn: Boolean(ownAttendance?.checkInAt),
    checkedOut: Boolean(ownAttendance?.checkOutAt),
    attendanceStatus: ownAttendance?.status ?? null,
    pendingLeaveRequests: pending.total,
    leaveBalances: balances,
  };
  if (!actor.permissions.has('dashboard.organization')) return { own };
  return { own, organization: await organisationSnapshot(today) };
}

export async function headcountReport() {
  return headcount();
}

export async function attendanceReport(from: string, to: string) {
  return attendanceSummary(from, to);
}

export async function leaveReport(from: string, to: string) {
  return leaveSummary(from, to);
}
