import type { RowDataPacket } from 'mysql2/promise';
import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { loadEnv } from '../src/config/env.js';
import { getPool } from '../src/db/pool.js';
import { queryOne } from '../src/db/sql.js';
import { inclusiveCalendarDays } from '../src/utils/time.js';
import { authHeader, loginReady, resetDatabase, testApp } from './helpers.js';
import { tokenFrom } from './recordingMailer.js';

async function orgIds(token: string, app: ReturnType<typeof testApp>['app']) {
  const departments = await request(app).get('/api/v1/departments').set(authHeader(token));
  const positions = await request(app).get('/api/v1/positions').set(authHeader(token));
  return {
    departmentId: departments.body.data[0].id as number,
    positionId: positions.body.data[0].id as number,
  };
}

describe('employees, leave, and attendance', () => {
  beforeEach(async () => {
    await resetDatabase();
  });

  it('counts leave in inclusive calendar days, including weekends', () => {
    expect(inclusiveCalendarDays('2026-05-01', '2026-05-03')).toBe(3);
    expect(inclusiveCalendarDays('2026-05-02', '2026-05-03')).toBe(2);
  });

  it('lets HR create employees but not privileged accounts, and preserves a failed invitation', async () => {
    const { app, mailer, env } = testApp();
    const admin = await loginReady(app, env.SEED_ADMIN_EMAIL!, env.SEED_ADMIN_PASSWORD!);
    const org = await orgIds(admin.token, app);
    const hr = await request(app)
      .post('/api/v1/employees')
      .set(authHeader(admin.token))
      .send({
        firstName: 'Helen',
        lastName: 'Reed',
        hireDate: '2026-01-15',
        departmentId: org.departmentId,
        positionId: org.positionId,
        salary: 4000,
        account: { email: 'hr@example.com', role: 'hr_manager' },
      });
    expect(hr.status).toBe(201);
    expect(JSON.stringify(hr.body)).not.toContain('token=');
    const hrToken = tokenFrom(mailer.messages.at(-1)!);
    expect((await request(app).post('/api/v1/auth/reset-password').send({ token: hrToken, newPassword: 'HrPass1234' })).status).toBe(200);
    const hrLogin = await request(app).post('/api/v1/auth/login').send({ email: 'hr@example.com', password: 'HrPass1234' });
    expect(hrLogin.status).toBe(200);

    const privileged = await request(app)
      .post('/api/v1/employees')
      .set(authHeader(hrLogin.body.data.accessToken))
      .send({
        firstName: 'Pat',
        lastName: 'Admin',
        hireDate: '2026-02-01',
        departmentId: org.departmentId,
        positionId: org.positionId,
        account: { email: 'pat@example.com', role: 'administrator' },
      });
    expect(privileged.status).toBe(403);

    mailer.failuresLeft = 1;
    const created = await request(app)
      .post('/api/v1/employees')
      .set(authHeader(hrLogin.body.data.accessToken))
      .send({
        firstName: 'Eve',
        lastName: 'Stone',
        hireDate: '2026-02-02',
        departmentId: org.departmentId,
        positionId: org.positionId,
        salary: 2500,
        account: { email: 'eve@example.com', role: 'employee' },
      });
    expect(created.status).toBe(201);
    expect(created.body.data.emailSent).toBe(false);
    expect(created.body.data.invitationPending).toBe(true);
    const pending = await queryOne<RowDataPacket>(
      getPool(),
      `SELECT t.used_at AS usedAt
       FROM password_reset_tokens t
       JOIN users u ON u.id = t.user_id
       WHERE u.email = 'eve@example.com' AND t.purpose = 'account_invite'`,
    );
    expect(pending?.usedAt).toBeNull();
    const resent = await request(app)
      .post(`/api/v1/users/${created.body.data.employee.account.id}/invite`)
      .set(authHeader(admin.token));
    expect(resent.status).toBe(200);
    expect(resent.body.data.emailSent).toBe(true);
    const invite = tokenFrom(mailer.messages.at(-1)!);
    expect((await request(app).post('/api/v1/auth/reset-password').send({ token: invite, newPassword: 'EvePass123' })).status).toBe(200);

    const eve = await request(app).post('/api/v1/auth/login').send({ email: 'eve@example.com', password: 'EvePass123' });
    const eveId = created.body.data.employee.id as number;
    const directory = await request(app).get('/api/v1/employees').set(authHeader(eve.body.data.accessToken));
    expect(directory.status).toBe(200);
    const others = (directory.body.data.items as { id: number; salary?: number }[]).filter((item) => item.id !== eveId);
    expect(others.every((item) => item.salary === undefined)).toBe(true);
    const own = await request(app).get('/api/v1/employees/me').set(authHeader(eve.body.data.accessToken));
    expect(own.body.data.salary).toBe(2500);
    const hrView = await request(app).get(`/api/v1/employees/${created.body.data.employee.id}`).set(authHeader(hrLogin.body.data.accessToken));
    expect(hrView.body.data.salary).toBe(2500);
    const injected = await request(app)
      .get('/api/v1/employees')
      .query({ search: `%' OR 1=1 --` })
      .set(authHeader(eve.body.data.accessToken));
    expect(injected.status).toBe(200);
    expect(injected.body.data.total).toBe(0);
    expect((await request(app).patch(`/api/v1/employees/${hr.body.data.employee.id}`).set(authHeader(eve.body.data.accessToken)).send({ salary: 1 })).status).toBe(403);
    expect((await request(app).get('/api/v1/reports/headcount').set(authHeader(eve.body.data.accessToken))).status).toBe(403);
    expect((await request(app).get('/api/v1/reports/headcount').set(authHeader(hrLogin.body.data.accessToken))).status).toBe(200);
    const ownDashboard = await request(app).get('/api/v1/dashboard/summary').set(authHeader(eve.body.data.accessToken));
    expect(ownDashboard.status).toBe(200);
    expect(ownDashboard.body.data.organization).toBeUndefined();
    expect(ownDashboard.body.data.own.leaveBalances.length).toBeGreaterThan(0);
    const hrDashboard = await request(app).get('/api/v1/dashboard/summary').set(authHeader(hrLogin.body.data.accessToken));
    expect(hrDashboard.body.data.organization.activeEmployees).toBeGreaterThan(0);
  });

  it('refuses to remove or demote the last active administrator', async () => {
    const { app, env } = testApp();
    const admin = await loginReady(app, env.SEED_ADMIN_EMAIL!, env.SEED_ADMIN_PASSWORD!);
    const org = await orgIds(admin.token, app);
    const me = await request(app).get('/api/v1/auth/me').set(authHeader(admin.token));
    const adminUserId = me.body.data.user.id as number;
    const adminEmployeeId = me.body.data.employee.id as number;
    const demote = await request(app).patch(`/api/v1/users/${adminUserId}`).set(authHeader(admin.token)).send({ role: 'employee' });
    const disable = await request(app).patch(`/api/v1/users/${adminUserId}`).set(authHeader(admin.token)).send({ isActive: false });
    const terminate = await request(app)
      .patch(`/api/v1/employees/${adminEmployeeId}`)
      .set(authHeader(admin.token))
      .send({ employmentStatus: 'terminated' });
    expect(demote.status).toBe(409);
    expect(disable.status).toBe(409);
    expect(terminate.status).toBe(409);

    const second = await request(app)
      .post('/api/v1/employees')
      .set(authHeader(admin.token))
      .send({
        firstName: 'Alex',
        lastName: 'Backup',
        hireDate: '2026-03-01',
        departmentId: org.departmentId,
        positionId: org.positionId,
        account: { email: 'backup@example.com', role: 'administrator' },
      });
    expect(second.status).toBe(201);
    const removed = await request(app).patch(`/api/v1/users/${second.body.data.employee.account.id}`).set(authHeader(admin.token)).send({ isActive: false });
    expect(removed.status).toBe(200);
    const stillLast = await request(app).patch(`/api/v1/users/${adminUserId}`).set(authHeader(admin.token)).send({ isActive: false });
    expect(stillLast.status).toBe(409);
  });

  it('records attendance once per day and applies the late rule from server time', async () => {
    const early = testApp({ now: () => new Date('2026-05-04T09:00:00.000Z') });
    const admin = await loginReady(early.app, early.env.SEED_ADMIN_EMAIL!, early.env.SEED_ADMIN_PASSWORD!);
    const first = await request(early.app).post('/api/v1/attendance/check-in').set(authHeader(admin.token));
    expect(first.status).toBe(201);
    expect(first.body.data.status).toBe('present');
    expect((await request(early.app).post('/api/v1/attendance/check-in').set(authHeader(admin.token))).status).toBe(409);
    expect((await request(early.app).post('/api/v1/attendance/check-out').set(authHeader(admin.token))).status).toBe(200);
    expect((await request(early.app).post('/api/v1/attendance/check-out').set(authHeader(admin.token))).status).toBe(409);

    const lateApp = testApp({ now: () => new Date('2026-05-05T09:16:00.000Z') });
    const lateLogin = await request(lateApp.app).post('/api/v1/auth/login').send({
      email: early.env.SEED_ADMIN_EMAIL,
      password: 'ChangedPass123',
    });
    const late = await request(lateApp.app).post('/api/v1/attendance/check-in').set(authHeader(lateLogin.body.data.accessToken));
    expect(late.status).toBe(201);
    expect(late.body.data.status).toBe('late');
  });

  it('enforces leave balance, overlap, and review rules', async () => {
    const { app, mailer, env } = testApp();
    const admin = await loginReady(app, env.SEED_ADMIN_EMAIL!, env.SEED_ADMIN_PASSWORD!);
    const org = await orgIds(admin.token, app);
    const staff = await request(app)
      .post('/api/v1/employees')
      .set(authHeader(admin.token))
      .send({
        firstName: 'Sam',
        lastName: 'Cole',
        hireDate: '2026-01-01',
        departmentId: org.departmentId,
        positionId: org.positionId,
        account: { email: 'sam@example.com', role: 'employee' },
      });
    const hr = await request(app)
      .post('/api/v1/employees')
      .set(authHeader(admin.token))
      .send({
        firstName: 'Helen',
        lastName: 'Reed',
        hireDate: '2026-01-01',
        departmentId: org.departmentId,
        positionId: org.positionId,
        account: { email: 'hr2@example.com', role: 'hr_manager' },
      });
    await request(app).post('/api/v1/auth/reset-password').send({ token: tokenFrom(mailer.messages[0]!), newPassword: 'SamPass123' });
    await request(app).post('/api/v1/auth/reset-password').send({ token: tokenFrom(mailer.messages[1]!), newPassword: 'HrPass1234' });
    const sam = await request(app).post('/api/v1/auth/login').send({ email: 'sam@example.com', password: 'SamPass123' });
    const hrLogin = await request(app).post('/api/v1/auth/login').send({ email: 'hr2@example.com', password: 'HrPass1234' });
    const types = await request(app).get('/api/v1/leave-types').set(authHeader(sam.body.data.accessToken));
    const annual = types.body.data.find((type: { code: string }) => type.code === 'ANNUAL');

    const weekend = await request(app).post('/api/v1/leave-requests').set(authHeader(sam.body.data.accessToken)).send({
      leaveTypeId: annual.id,
      startDate: '2026-05-02',
      endDate: '2026-05-03',
      reason: 'Weekend counted',
    });
    expect(weekend.status).toBe(201);
    expect(Number(weekend.body.data.daysCount)).toBe(2);
    const overlap = await request(app).post('/api/v1/leave-requests').set(authHeader(sam.body.data.accessToken)).send({
      leaveTypeId: annual.id,
      startDate: '2026-05-03',
      endDate: '2026-05-04',
      reason: 'Overlap',
    });
    expect(overlap.status).toBe(409);
    expect((await request(app).post(`/api/v1/leave-requests/${weekend.body.data.id}/cancel`).set(authHeader(sam.body.data.accessToken))).status).toBe(200);

    const longRequest = await request(app).post('/api/v1/leave-requests').set(authHeader(sam.body.data.accessToken)).send({
      leaveTypeId: annual.id,
      startDate: '2026-06-01',
      endDate: '2026-06-20',
      reason: 'Long trip',
    });
    expect(longRequest.status).toBe(201);
    const covered = await request(app).post('/api/v1/leave-requests').set(authHeader(sam.body.data.accessToken)).send({
      leaveTypeId: annual.id,
      startDate: '2026-05-04',
      endDate: '2026-05-04',
      reason: 'One day',
    });
    expect(covered.status).toBe(201);
    const tooMuch = await request(app).post('/api/v1/leave-requests').set(authHeader(sam.body.data.accessToken)).send({
      leaveTypeId: annual.id,
      startDate: '2026-07-01',
      endDate: '2026-07-02',
      reason: 'Too much',
    });
    expect(tooMuch.status).toBe(409);

    const ownLeave = await request(app).post('/api/v1/leave-requests').set(authHeader(admin.token)).send({
      leaveTypeId: annual.id,
      startDate: '2026-08-01',
      endDate: '2026-08-02',
      reason: 'Admin leave',
    });
    const selfReview = await request(app)
      .post(`/api/v1/leave-requests/${ownLeave.body.data.id}/approve`)
      .set(authHeader(admin.token))
      .send({});
    expect(selfReview.status).toBe(403);
    const approved = await request(app)
      .post(`/api/v1/leave-requests/${covered.body.data.id}/approve`)
      .set(authHeader(hrLogin.body.data.accessToken))
      .send({ comment: 'Approved' });
    expect(approved.status).toBe(200);
    const balances = await request(app).get('/api/v1/leave-balances/me').set(authHeader(sam.body.data.accessToken));
    const annualBalance = balances.body.data.find((row: { code: string }) => row.code === 'ANNUAL');
    expect(Number(annualBalance.usedDays)).toBe(1);
    expect((await request(app).post('/api/v1/attendance/check-in').set(authHeader(sam.body.data.accessToken))).status).toBe(409);
    expect(staff.status).toBe(201);
    expect(hr.status).toBe(201);
  });
});
