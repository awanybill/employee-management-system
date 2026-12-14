import { withTransaction } from '../db/pool.js';
import { safeLimit, toMysqlUtc } from '../db/sql.js';
import { isDuplicateError } from '../utils/httpError.js';
import { writeAudit } from '../repositories/auditRepository.js';
import {
  addUsedDays,
  findLeaveRequest,
  findLeaveType,
  insertBalance,
  insertLeaveRequest,
  listBalances,
  listLeaveRequests,
  listLeaveTypes,
  lockBalance,
  overlappingLeave,
  pendingDays,
  setLeaveStatus,
} from '../repositories/leaveRepository.js';
import type { AppDeps, AuthContext, RequestMeta } from '../types/deps.js';
import { badRequest, conflict, forbidden, notFound } from '../utils/httpError.js';
import { inclusiveCalendarDays, zonedClock } from '../utils/time.js';

async function ensureBalance(employeeId: number, leaveTypeId: number, year: number, allocatedDays: number) {
  return withTransaction(async (connection) => {
    let balance = await lockBalance(connection, employeeId, leaveTypeId, year);
    if (!balance) {
      try {
        await insertBalance(connection, { employeeId, leaveTypeId, year, allocatedDays });
      } catch (error) {
        if (!isDuplicateError(error)) throw error;
      }
      balance = await lockBalance(connection, employeeId, leaveTypeId, year);
    }
    if (!balance) throw new Error('Leave balance could not be created.');
    return balance;
  });
}

export async function getLeaveTypes() {
  return listLeaveTypes();
}

export async function getMyBalances(actor: AuthContext, year: number) {
  const types = await listLeaveTypes();
  for (const type of types) {
    await ensureBalance(actor.employeeId, type.id, year, type.defaultDaysPerYear);
  }
  return listBalances(actor.employeeId, year);
}

export async function getBalances(employeeId: number, year: number) {
  return listBalances(employeeId, year);
}

export async function createLeave(
  deps: AppDeps,
  actor: AuthContext,
  input: { leaveTypeId: number; startDate: string; endDate: string; reason: string },
  meta: RequestMeta,
) {
  const type = await findLeaveType(input.leaveTypeId);
  if (!type || !type.isActive) throw badRequest('Choose an active leave type.');
  const days = inclusiveCalendarDays(input.startDate, input.endDate);
  const year = Number(input.startDate.slice(0, 4));
  const id = await withTransaction(async (connection) => {
    let balance = await lockBalance(connection, actor.employeeId, type.id, year);
    if (!balance) {
      try {
        await insertBalance(connection, {
          employeeId: actor.employeeId,
          leaveTypeId: type.id,
          year,
          allocatedDays: type.defaultDaysPerYear,
        });
      } catch (error) {
        if (!isDuplicateError(error)) throw error;
      }
      balance = await lockBalance(connection, actor.employeeId, type.id, year);
    }
    if (!balance) throw new Error('Leave balance could not be created.');
    if (await overlappingLeave(connection, actor.employeeId, input.startDate, input.endDate)) {
      throw conflict('Those dates overlap leave that is pending or already approved.');
    }
    const alreadyPending = await pendingDays(connection, actor.employeeId, type.id, year);
    const remaining = balance.allocatedDays - balance.usedDays - alreadyPending;
    if (days > remaining + 1e-6) throw conflict('This request is longer than the remaining leave balance.');
    const requestId = await insertLeaveRequest(connection, {
      employeeId: actor.employeeId,
      leaveTypeId: type.id,
      startDate: input.startDate,
      endDate: input.endDate,
      daysCount: days,
      reason: input.reason,
    });
    await writeAudit(connection, {
      userId: actor.userId,
      action: 'leave.requested',
      entityType: 'leave_request',
      entityId: requestId,
      newValues: { days, startDate: input.startDate, endDate: input.endDate },
      ipAddress: meta.ip,
    });
    return requestId;
  });
  const request = await findLeaveRequest(id);
  if (!request) throw notFound('Leave request not found.');
  return request;
}

export async function getMyLeave(actor: AuthContext, query: { page: number; limit: number; status?: string }) {
  const page = safeLimit(query.page, query.limit);
  const result = await listLeaveRequests({ employeeId: actor.employeeId, status: query.status, limitSql: page.sql });
  return { items: result.rows, page: page.page, limit: page.limit, total: result.total };
}

export async function getLeave(query: { page: number; limit: number; status?: string; employeeId?: number }) {
  const page = safeLimit(query.page, query.limit);
  const result = await listLeaveRequests({ ...query, limitSql: page.sql });
  return { items: result.rows, page: page.page, limit: page.limit, total: result.total };
}

export async function reviewLeave(
  deps: AppDeps,
  actor: AuthContext,
  id: number,
  decision: 'approved' | 'rejected',
  comment: string | undefined,
  meta: RequestMeta,
) {
  return withTransaction(async (connection) => {
    const request = await findLeaveRequest(id, connection, true);
    if (!request) throw notFound('Leave request not found.');
    if (request.employeeId === actor.employeeId) throw forbidden('You cannot review your own leave request.');
    if (request.status !== 'pending') throw conflict('Only a pending request can be reviewed.');
    if (decision === 'approved') {
      const year = Number(request.startDate.slice(0, 4));
      const balance = await lockBalance(connection, request.employeeId, request.leaveTypeId, year);
      if (!balance) throw conflict('This employee has no leave balance for that year.');
      if (request.daysCount > balance.allocatedDays - balance.usedDays + 1e-6) {
        throw conflict('Approving this request would exceed the leave balance.');
      }
      await addUsedDays(connection, balance.id, request.daysCount);
    }
    await setLeaveStatus(connection, id, {
      status: decision,
      reviewerComment: comment ?? null,
      reviewedBy: actor.userId,
      reviewedAt: toMysqlUtc(deps.now()),
    });
    await writeAudit(connection, {
      userId: actor.userId,
      action: decision === 'approved' ? 'leave.approved' : 'leave.rejected',
      entityType: 'leave_request',
      entityId: id,
      newValues: { status: decision },
      ipAddress: meta.ip,
    });
    const updated = await findLeaveRequest(id, connection);
    if (!updated) throw notFound('Leave request not found.');
    return updated;
  });
}

export async function cancelLeave(deps: AppDeps, actor: AuthContext, id: number, meta: RequestMeta) {
  const today = zonedClock(deps.now(), deps.env.APP_TIMEZONE).date;
  return withTransaction(async (connection) => {
    const request = await findLeaveRequest(id, connection, true);
    if (!request) throw notFound('Leave request not found.');
    const isOwner = request.employeeId === actor.employeeId;
    if (request.status === 'pending' && isOwner) {
      await setLeaveStatus(connection, id, { status: 'cancelled', reviewerComment: null, reviewedBy: null, reviewedAt: null });
    } else if (request.status === 'approved' && actor.permissions.has('leave.review')) {
      if (request.startDate <= today) throw conflict('Leave that has already started cannot be cancelled.');
      const year = Number(request.startDate.slice(0, 4));
      const balance = await lockBalance(connection, request.employeeId, request.leaveTypeId, year);
      if (!balance || balance.usedDays + 1e-6 < request.daysCount) throw conflict('The leave balance cannot be restored.');
      await addUsedDays(connection, balance.id, -request.daysCount);
      await setLeaveStatus(connection, id, {
        status: 'cancelled',
        reviewerComment: request.reviewerComment,
        reviewedBy: actor.userId,
        reviewedAt: toMysqlUtc(deps.now()),
      });
    } else {
      throw forbidden('You cannot cancel this leave request.');
    }
    await writeAudit(connection, {
      userId: actor.userId,
      action: 'leave.cancelled',
      entityType: 'leave_request',
      entityId: id,
      ipAddress: meta.ip,
    });
    const updated = await findLeaveRequest(id, connection);
    if (!updated) throw notFound('Leave request not found.');
    return updated;
  });
}
