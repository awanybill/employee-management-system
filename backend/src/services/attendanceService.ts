import type { Env } from '../config/env.js';
import { getPool, withTransaction } from '../db/pool.js';
import { safeLimit, toMysqlUtc } from '../db/sql.js';
import { writeAudit } from '../repositories/auditRepository.js';
import {
  approvedLeaveCovers,
  findAttendance,
  findAttendanceByDay,
  insertAttendance,
  listAttendance,
  updateAttendance,
} from '../repositories/attendanceRepository.js';
import type { AuthContext, RequestMeta } from '../types/deps.js';
import { badRequest, conflict, conflictFromDuplicate, notFound } from '../utils/httpError.js';
import { parseMinutes, zonedClock } from '../utils/time.js';

function attendanceStatus(now: Date, env: Env): 'present' | 'late' {
  const clock = zonedClock(now, env.APP_TIMEZONE);
  const limit = parseMinutes(env.WORK_START_TIME) + env.LATE_GRACE_MINUTES;
  return clock.minutes > limit ? 'late' : 'present';
}

function asMysqlDateTime(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) throw badRequest('Invalid date and time.');
  return toMysqlUtc(date);
}

export async function checkIn(actor: AuthContext, env: Env, now: Date) {
  const clock = zonedClock(now, env.APP_TIMEZONE);
  if (await approvedLeaveCovers(actor.employeeId, clock.date)) {
    throw conflict('You cannot check in on a day covered by approved leave.');
  }
  if (await findAttendanceByDay(actor.employeeId, clock.date)) {
    throw conflict('Attendance for today has already been recorded.');
  }
  try {
    const id = await insertAttendance(getPool(), {
      employeeId: actor.employeeId,
      attendanceDate: clock.date,
      checkInAt: toMysqlUtc(now),
      checkOutAt: null,
      status: attendanceStatus(now, env),
      notes: null,
      recordedBy: null,
    });
    const row = await findAttendance(id);
    if (!row) throw notFound('Attendance record not found.');
    return row;
  } catch (error) {
    conflictFromDuplicate(error, 'Attendance for today has already been recorded.');
  }
}

export async function checkOut(actor: AuthContext, env: Env, now: Date) {
  const clock = zonedClock(now, env.APP_TIMEZONE);
  const existing = await findAttendanceByDay(actor.employeeId, clock.date);
  if (!existing || !existing.checkInAt) throw badRequest('Check in before checking out.');
  if (existing.checkOutAt) throw conflict('You have already checked out today.');
  if (toMysqlUtc(now) < existing.checkInAt) throw badRequest('Check-out cannot be earlier than check-in.');
  await updateAttendance(getPool(), existing.id, { checkOutAt: toMysqlUtc(now) });
  const row = await findAttendance(existing.id);
  if (!row) throw notFound('Attendance record not found.');
  return row;
}

export async function getMyAttendance(actor: AuthContext, query: { page: number; limit: number; from?: string; to?: string }) {
  const page = safeLimit(query.page, query.limit);
  const result = await listAttendance({ employeeId: actor.employeeId, from: query.from, to: query.to, limitSql: page.sql });
  return { items: result.rows, page: page.page, limit: page.limit, total: result.total };
}

export async function getAttendance(query: {
  page: number;
  limit: number;
  employeeId?: number;
  departmentId?: number;
  from?: string;
  to?: string;
}) {
  const page = safeLimit(query.page, query.limit);
  const result = await listAttendance({ ...query, limitSql: page.sql });
  return { items: result.rows, page: page.page, limit: page.limit, total: result.total };
}

export async function correctAttendance(
  actor: AuthContext,
  id: number,
  input: { checkInAt?: string | null; checkOutAt?: string | null; status?: string; notes?: string | null },
  meta: RequestMeta,
) {
  const current = await findAttendance(id);
  if (!current) throw notFound('Attendance record not found.');
  const checkInAt = input.checkInAt === undefined ? current.checkInAt : input.checkInAt ? asMysqlDateTime(input.checkInAt) : null;
  const checkOutAt = input.checkOutAt === undefined ? current.checkOutAt : input.checkOutAt ? asMysqlDateTime(input.checkOutAt) : null;
  if (checkInAt && checkOutAt && checkOutAt < checkInAt) throw badRequest('Check-out cannot be earlier than check-in.');
  await withTransaction(async (connection) => {
    await updateAttendance(connection, id, {
      checkInAt: input.checkInAt === undefined ? undefined : checkInAt,
      checkOutAt: input.checkOutAt === undefined ? undefined : checkOutAt,
      status: input.status,
      notes: input.notes,
      recordedBy: actor.userId,
    });
    await writeAudit(connection, {
      userId: actor.userId,
      action: 'attendance.corrected',
      entityType: 'attendance',
      entityId: id,
      oldValues: { status: current.status, checkInAt: current.checkInAt, checkOutAt: current.checkOutAt },
      newValues: input,
      ipAddress: meta.ip,
    });
  });
  const updated = await findAttendance(id);
  if (!updated) throw notFound('Attendance record not found.');
  return updated;
}
