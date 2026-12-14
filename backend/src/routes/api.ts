import { Router } from 'express';
import { REFRESH_COOKIE, clearRefreshCookieOptions, refreshCookieOptions } from '../constants/cookies.js';
import { authenticate } from '../middleware/authenticate.js';
import { forgotRateLimit, loginRateLimit } from '../middleware/rateLimits.js';
import { requirePermission } from '../middleware/requirePermission.js';
import { validateBody, validateParams, validateQuery } from '../middleware/validate.js';
import { changePassword, currentProfile, forgotPassword, login, logout, refreshSession, resetPassword } from '../services/authService.js';
import { checkIn, checkOut, correctAttendance, getAttendance, getMyAttendance } from '../services/attendanceService.js';
import { createEmployee, getEmployee, getEmployees, updateEmployee, updateOwnEmployee } from '../services/employeeService.js';
import { cancelLeave, createLeave, getBalances, getLeave, getLeaveTypes, getMyBalances, getMyLeave, reviewLeave } from '../services/leaveService.js';
import { createDepartment, createPosition, getDepartments, getPositions, patchDepartment, patchPosition, setDepartmentManager } from '../services/orgService.js';
import { attendanceReport, dashboard, headcountReport, leaveReport } from '../services/reportService.js';
import { getRoles, getUser, getUsers, patchUser, resendInvite } from '../services/userService.js';
import type { AppDeps } from '../types/deps.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { badRequest, unauthorized } from '../utils/httpError.js';
import { refreshCookie, requestMeta } from '../utils/request.js';
import { zonedClock } from '../utils/time.js';
import {
  attendancePatchBody,
  attendanceQuery,
  balanceQuery,
  changePasswordBody,
  departmentBody,
  departmentPatchBody,
  employeeCreateBody,
  employeePatchBody,
  employeeQuery,
  forgotBody,
  idParams,
  includeInactiveQuery,
  leaveCreateBody,
  leaveQuery,
  loginBody,
  managerBody,
  ownEmployeePatchBody,
  pageQuery,
  positionBody,
  positionPatchBody,
  rangeQuery,
  refreshBody,
  resetBody,
  reviewBody,
  userPatchBody,
} from '../validators/schemas.js';

function ok<T>(data: T) {
  return { success: true as const, data };
}

export function createApiRouter(deps: AppDeps): Router {
  const router = Router();
  const auth = authenticate(deps);
  const yearNow = () => Number(zonedClock(deps.now(), deps.env.APP_TIMEZONE).date.slice(0, 4));

  router.post('/auth/login', loginRateLimit(deps.env), validateBody(loginBody), asyncHandler(async (req, res) => {
    const meta = requestMeta(req);
    const result = await login(deps, req.body.email, req.body.password, meta);
    if (meta.client === 'web') res.cookie(REFRESH_COOKIE, result.refreshToken, refreshCookieOptions(deps.env));
    res.json(ok({
      accessToken: result.accessToken,
      expiresIn: result.expiresIn,
      mustChangePassword: result.mustChangePassword,
      user: result.user,
      ...(meta.client === 'mobile' ? { refreshToken: result.refreshToken } : {}),
    }));
  }));

  router.post('/auth/refresh', validateBody(refreshBody), asyncHandler(async (req, res) => {
    const meta = requestMeta(req);
    const bodyToken = req.body.refreshToken as string | undefined;
    const cookieToken = refreshCookie(req);
    if (bodyToken && cookieToken) throw badRequest('Send the refresh token in the cookie or in JSON, not both.');
    const raw = bodyToken ?? cookieToken;
    if (!raw) throw unauthorized('Authentication is required.');
    const result = await refreshSession(deps, raw, meta);
    if (cookieToken) res.cookie(REFRESH_COOKIE, result.refreshToken, refreshCookieOptions(deps.env));
    res.json(ok({
      accessToken: result.accessToken,
      expiresIn: result.expiresIn,
      ...(bodyToken ? { refreshToken: result.refreshToken } : {}),
    }));
  }));

  router.post('/auth/logout', validateBody(refreshBody), asyncHandler(async (req, res) => {
    const raw = (req.body.refreshToken as string | undefined) ?? refreshCookie(req);
    if (raw) await logout(deps, raw);
    res.clearCookie(REFRESH_COOKIE, clearRefreshCookieOptions(deps.env));
    res.json(ok({ loggedOut: true }));
  }));

  router.post('/auth/forgot-password', forgotRateLimit(deps.env), validateBody(forgotBody), asyncHandler(async (req, res) => {
    res.json(ok(await forgotPassword(deps, req.body.email, requestMeta(req))));
  }));

  router.post('/auth/reset-password', forgotRateLimit(deps.env), validateBody(resetBody), asyncHandler(async (req, res) => {
    res.json(ok(await resetPassword(deps, req.body.token, req.body.newPassword)));
  }));

  router.post('/auth/change-password', auth, validateBody(changePasswordBody), asyncHandler(async (req, res) => {
    const result = await changePassword(deps, req.auth!.userId, req.body.currentPassword, req.body.newPassword);
    res.clearCookie(REFRESH_COOKIE, clearRefreshCookieOptions(deps.env));
    res.json(ok(result));
  }));

  router.get('/auth/me', auth, asyncHandler(async (req, res) => {
    res.json(ok(await currentProfile(req.auth!.userId)));
  }));

  router.get('/users', auth, requirePermission('users.read'), validateQuery(pageQuery), asyncHandler(async (req, res) => {
    res.json(ok(await getUsers(req.query as unknown as { page: number; limit: number; search?: string })));
  }));
  router.get('/users/:id', auth, requirePermission('users.read'), validateParams(idParams), asyncHandler(async (req, res) => {
    res.json(ok(await getUser(Number(req.params.id))));
  }));
  router.patch('/users/:id', auth, requirePermission('users.update_role'), validateParams(idParams), validateBody(userPatchBody), asyncHandler(async (req, res) => {
    res.json(ok(await patchUser(req.auth!, Number(req.params.id), req.body, requestMeta(req))));
  }));
  router.post('/users/:id/invite', auth, requirePermission('users.invite'), validateParams(idParams), asyncHandler(async (req, res) => {
    res.json(ok(await resendInvite(deps, req.auth!, Number(req.params.id), requestMeta(req))));
  }));
  router.get('/roles', auth, requirePermission('roles.read'), asyncHandler(async (_req, res) => {
    res.json(ok(await getRoles()));
  }));

  router.get('/employees/me', auth, asyncHandler(async (req, res) => {
    res.json(ok(await getEmployee(req.auth!, req.auth!.employeeId)));
  }));
  router.patch('/employees/me', auth, requirePermission('employees.update_own'), validateBody(ownEmployeePatchBody), asyncHandler(async (req, res) => {
    res.json(ok(await updateOwnEmployee(req.auth!, req.body, requestMeta(req))));
  }));
  router.get('/employees', auth, requirePermission('employees.read'), validateQuery(employeeQuery), asyncHandler(async (req, res) => {
    res.json(ok(await getEmployees(req.auth!, req.query as never)));
  }));
  router.post('/employees', auth, requirePermission('employees.create'), validateBody(employeeCreateBody), asyncHandler(async (req, res) => {
    res.status(201).json(ok(await createEmployee(deps, req.auth!, req.body, requestMeta(req))));
  }));
  router.get('/employees/:id', auth, requirePermission('employees.read'), validateParams(idParams), asyncHandler(async (req, res) => {
    res.json(ok(await getEmployee(req.auth!, Number(req.params.id))));
  }));
  router.patch('/employees/:id', auth, requirePermission('employees.update'), validateParams(idParams), validateBody(employeePatchBody), asyncHandler(async (req, res) => {
    res.json(ok(await updateEmployee(req.auth!, Number(req.params.id), req.body, requestMeta(req), deps.now())));
  }));

  router.get('/departments', auth, requirePermission('departments.read'), validateQuery(includeInactiveQuery), asyncHandler(async (req, res) => {
    const include = req.query.includeInactive === 'true' && req.auth!.permissions.has('departments.manage');
    res.json(ok(await getDepartments(include)));
  }));
  router.post('/departments', auth, requirePermission('departments.manage'), validateBody(departmentBody), asyncHandler(async (req, res) => {
    res.status(201).json(ok(await createDepartment(req.auth!, req.body, requestMeta(req))));
  }));
  router.patch('/departments/:id', auth, requirePermission('departments.manage'), validateParams(idParams), validateBody(departmentPatchBody), asyncHandler(async (req, res) => {
    res.json(ok(await patchDepartment(req.auth!, Number(req.params.id), req.body, requestMeta(req))));
  }));
  router.patch('/departments/:id/manager', auth, requirePermission('departments.manage'), validateParams(idParams), validateBody(managerBody), asyncHandler(async (req, res) => {
    res.json(ok(await setDepartmentManager(req.auth!, Number(req.params.id), req.body.employeeId, requestMeta(req))));
  }));

  router.get('/positions', auth, requirePermission('positions.read'), validateQuery(includeInactiveQuery), asyncHandler(async (req, res) => {
    const include = req.query.includeInactive === 'true' && req.auth!.permissions.has('positions.manage');
    res.json(ok(await getPositions(include)));
  }));
  router.post('/positions', auth, requirePermission('positions.manage'), validateBody(positionBody), asyncHandler(async (req, res) => {
    res.status(201).json(ok(await createPosition(req.auth!, req.body, requestMeta(req))));
  }));
  router.patch('/positions/:id', auth, requirePermission('positions.manage'), validateParams(idParams), validateBody(positionPatchBody), asyncHandler(async (req, res) => {
    res.json(ok(await patchPosition(req.auth!, Number(req.params.id), req.body, requestMeta(req))));
  }));

  router.post('/attendance/check-in', auth, requirePermission('attendance.check_in_own'), asyncHandler(async (req, res) => {
    res.status(201).json(ok(await checkIn(req.auth!, deps.env, deps.now())));
  }));
  router.post('/attendance/check-out', auth, requirePermission('attendance.check_in_own'), asyncHandler(async (req, res) => {
    res.json(ok(await checkOut(req.auth!, deps.env, deps.now())));
  }));
  router.get('/attendance/me', auth, requirePermission('attendance.read_own'), validateQuery(attendanceQuery), asyncHandler(async (req, res) => {
    res.json(ok(await getMyAttendance(req.auth!, req.query as never)));
  }));
  router.get('/attendance', auth, requirePermission('attendance.read_all'), validateQuery(attendanceQuery), asyncHandler(async (req, res) => {
    res.json(ok(await getAttendance(req.query as never)));
  }));
  router.patch('/attendance/:id', auth, requirePermission('attendance.correct'), validateParams(idParams), validateBody(attendancePatchBody), asyncHandler(async (req, res) => {
    res.json(ok(await correctAttendance(req.auth!, Number(req.params.id), req.body, requestMeta(req))));
  }));

  router.get('/leave-types', auth, asyncHandler(async (_req, res) => {
    res.json(ok(await getLeaveTypes()));
  }));
  router.get('/leave-balances/me', auth, requirePermission('leave.read_own'), asyncHandler(async (req, res) => {
    res.json(ok(await getMyBalances(req.auth!, yearNow())));
  }));
  router.get('/leave-balances', auth, requirePermission('leave.read_all'), validateQuery(balanceQuery), asyncHandler(async (req, res) => {
    const query = req.query as unknown as { employeeId: number; year?: number };
    res.json(ok(await getBalances(query.employeeId, query.year ?? yearNow())));
  }));
  router.post('/leave-requests', auth, requirePermission('leave.create_own'), validateBody(leaveCreateBody), asyncHandler(async (req, res) => {
    res.status(201).json(ok(await createLeave(deps, req.auth!, req.body, requestMeta(req))));
  }));
  router.get('/leave-requests/me', auth, requirePermission('leave.read_own'), validateQuery(leaveQuery), asyncHandler(async (req, res) => {
    res.json(ok(await getMyLeave(req.auth!, req.query as never)));
  }));
  router.get('/leave-requests', auth, requirePermission('leave.read_all'), validateQuery(leaveQuery), asyncHandler(async (req, res) => {
    res.json(ok(await getLeave(req.query as never)));
  }));
  router.post('/leave-requests/:id/cancel', auth, validateParams(idParams), asyncHandler(async (req, res) => {
    res.json(ok(await cancelLeave(deps, req.auth!, Number(req.params.id), requestMeta(req))));
  }));
  router.post('/leave-requests/:id/approve', auth, requirePermission('leave.review'), validateParams(idParams), validateBody(reviewBody), asyncHandler(async (req, res) => {
    res.json(ok(await reviewLeave(deps, req.auth!, Number(req.params.id), 'approved', req.body.comment, requestMeta(req))));
  }));
  router.post('/leave-requests/:id/reject', auth, requirePermission('leave.review'), validateParams(idParams), validateBody(reviewBody), asyncHandler(async (req, res) => {
    res.json(ok(await reviewLeave(deps, req.auth!, Number(req.params.id), 'rejected', req.body.comment, requestMeta(req))));
  }));

  router.get('/dashboard/summary', auth, asyncHandler(async (req, res) => {
    res.json(ok(await dashboard(deps, req.auth!)));
  }));
  router.get('/reports/headcount', auth, requirePermission('reports.view'), asyncHandler(async (_req, res) => {
    res.json(ok(await headcountReport()));
  }));
  router.get('/reports/attendance', auth, requirePermission('reports.view'), validateQuery(rangeQuery), asyncHandler(async (req, res) => {
    const query = req.query as unknown as { from: string; to: string };
    res.json(ok(await attendanceReport(query.from, query.to)));
  }));
  router.get('/reports/leave', auth, requirePermission('reports.view'), validateQuery(rangeQuery), asyncHandler(async (req, res) => {
    const query = req.query as unknown as { from: string; to: string };
    res.json(ok(await leaveReport(query.from, query.to)));
  }));

  return router;
}
