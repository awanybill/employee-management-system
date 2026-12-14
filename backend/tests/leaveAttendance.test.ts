import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { inclusiveCalendarDays } from '../src/utils/time.js';
import { activateAdmin, buildApp, loginMobile, resetDatabase, tokenFromMail } from './helpers.js';

describe('leave duration', () => {
  it('counts inclusive calendar days and includes weekends', () => {
    expect(inclusiveCalendarDays('2026-05-01', '2026-05-03')).toBe(3);
    expect(inclusiveCalendarDays('2026-05-01', '2026-05-01')).toBe(1);
  });
});

describe('attendance and leave', () => {
  beforeEach(async () => {
    await resetDatabase();
  });

  it('records late and on-time attendance, blocks leave days, and restores a cancelled balance', async () => {
    const now = new Date('2026-06-01T09:30:00Z');
    const { app, mailer } = buildApp(() => now);
    const admin = await activateAdmin(app);
    const department = await request(app)
      .post('/api/v1/departments')
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ name: 'Operations', code: 'OPS' });
    const position = await request(app)
      .post('/api/v1/positions')
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ title: 'Clerk' });
    const created = await request(app)
      .post('/api/v1/employees')
      .set('Authorization', `Bearer ${admin.token}`)
      .send({
        firstName: 'Sam',
        lastName: 'Worker',
        hireDate: '2024-01-01',
        salary: 30000,
        departmentId: department.body.data.id,
        positionId: position.body.data.id,
        account: { email: 'sam@example.com' },
      });
    const invite = tokenFromMail(mailer.messages.at(-1)!);
    await request(app).post('/api/v1/auth/reset-password').send({ token: invite, newPassword: 'SamPassword123' });
    const sam = await loginMobile(app, 'sam@example.com', 'SamPassword123');
    const samToken = sam.body.data.accessToken as string;

    const late = await request(app).post('/api/v1/attendance/check-in').set('Authorization', `Bearer ${samToken}`);
    expect(late.status).toBe(201);
    expect(late.body.data.status).toBe('late');
    const duplicate = await request(app).post('/api/v1/attendance/check-in').set('Authorization', `Bearer ${samToken}`);
    expect(duplicate.status).toBe(409);
    const checkedOut = await request(app).post('/api/v1/attendance/check-out').set('Authorization', `Bearer ${samToken}`);
    expect(checkedOut.status).toBe(200);
    expect(checkedOut.body.data.checkOutAt).toBeTruthy();

    const earlyApp = buildApp(() => new Date('2026-06-02T09:10:00Z'));
    const earlyLogin = await loginMobile(earlyApp.app, 'sam@example.com', 'SamPassword123');
    const early = await request(earlyApp.app)
      .post('/api/v1/attendance/check-in')
      .set('Authorization', `Bearer ${earlyLogin.body.data.accessToken}`);
    expect(early.status).toBe(201);
    expect(early.body.data.status).toBe('present');

    const types = await request(app).get('/api/v1/leave-types').set('Authorization', `Bearer ${samToken}`);
    const annual = (types.body.data as { id: number; code: string }[]).find((type) => type.code === 'ANNUAL');
    expect(annual).toBeTruthy();
    const leave = await request(app).post('/api/v1/leave-requests').set('Authorization', `Bearer ${samToken}`).send({
      leaveTypeId: annual!.id,
      startDate: '2026-06-10',
      endDate: '2026-06-12',
      reason: 'Family visit',
    });
    expect(leave.status).toBe(201);
    expect(leave.body.data.daysCount).toBe(3);

    const selfApprove = await request(app)
      .post(`/api/v1/leave-requests/${leave.body.data.id}/approve`)
      .set('Authorization', `Bearer ${samToken}`)
      .send({});
    expect(selfApprove.status).toBe(403);

    const approved = await request(app)
      .post(`/api/v1/leave-requests/${leave.body.data.id}/approve`)
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ comment: 'Approved' });
    expect(approved.status).toBe(200);
    const balances = await request(app).get('/api/v1/leave-balances/me').set('Authorization', `Bearer ${samToken}`);
    const annualBalance = (balances.body.data as { code: string; usedDays: number; remainingDays: number }[]).find(
      (row) => row.code === 'ANNUAL',
    );
    expect(annualBalance?.usedDays).toBe(3);
    expect(annualBalance?.remainingDays).toBe(18);

    const onLeaveApp = buildApp(() => new Date('2026-06-10T09:00:00Z'));
    const onLeaveLogin = await loginMobile(onLeaveApp.app, 'sam@example.com', 'SamPassword123');
    const blocked = await request(onLeaveApp.app)
      .post('/api/v1/attendance/check-in')
      .set('Authorization', `Bearer ${onLeaveLogin.body.data.accessToken}`);
    expect(blocked.status).toBe(409);

    const cancelled = await request(app)
      .post(`/api/v1/leave-requests/${leave.body.data.id}/cancel`)
      .set('Authorization', `Bearer ${admin.token}`);
    expect(cancelled.status).toBe(200);
    expect(cancelled.body.data.status).toBe('cancelled');
    const restored = await request(app).get('/api/v1/leave-balances/me').set('Authorization', `Bearer ${samToken}`);
    const restoredAnnual = (restored.body.data as { code: string; usedDays: number }[]).find((row) => row.code === 'ANNUAL');
    expect(restoredAnnual?.usedDays).toBe(0);

    const reports = await request(app)
      .get('/api/v1/reports/headcount')
      .set('Authorization', `Bearer ${samToken}`);
    expect(reports.status).toBe(403);
    const adminReport = await request(app)
      .get('/api/v1/reports/attendance')
      .query({ from: '2026-06-01', to: '2026-06-02' })
      .set('Authorization', `Bearer ${admin.token}`);
    expect(adminReport.status).toBe(200);
    expect(adminReport.body.data.length).toBeGreaterThan(0);
  });
});
