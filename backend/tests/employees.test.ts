import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { getPool } from '../src/db/pool.js';
import { queryOne } from '../src/db/sql.js';
import { activateAdmin, buildApp, loginMobile, resetDatabase, tokenFromMail } from './helpers.js';
import type { RowDataPacket } from 'mysql2/promise';

async function createOrg(app: ReturnType<typeof buildApp>['app'], token: string) {
  const department = await request(app)
    .post('/api/v1/departments')
    .set('Authorization', `Bearer ${token}`)
    .send({ name: 'Finance', code: 'fin', description: 'Finance team' });
  const position = await request(app)
    .post('/api/v1/positions')
    .set('Authorization', `Bearer ${token}`)
    .send({ title: 'Accountant', description: 'Keeps the books' });
  return { departmentId: department.body.data.id as number, positionId: position.body.data.id as number, department, position };
}

describe('employees, roles, and invitations', () => {
  beforeEach(async () => {
    await resetDatabase();
  });

  it('lets HR create an employee login but not an administrator, and preserves a failed invitation', async () => {
    const { app, mailer } = buildApp();
    const admin = await activateAdmin(app);
    const org = await createOrg(app, admin.token);
    expect(org.department.status).toBe(201);
    expect(org.position.status).toBe(201);

    const hr = await request(app)
      .post('/api/v1/employees')
      .set('Authorization', `Bearer ${admin.token}`)
      .send({
        firstName: 'Hannah',
        lastName: 'Manager',
        hireDate: '2024-01-15',
        departmentId: org.departmentId,
        positionId: org.positionId,
        salary: 80000,
        account: { email: 'hr@example.com', role: 'hr_manager' },
      });
    expect(hr.status).toBe(201);
    expect(hr.body.data.emailSent).toBe(true);
    expect(hr.body.data.invitationPending).toBe(true);
    const hrToken = tokenFromMail(mailer.messages.at(-1)!);
    expect(
      (await request(app).post('/api/v1/auth/reset-password').send({ token: hrToken, newPassword: 'HrPassword123' })).status,
    ).toBe(200);
    const hrLogin = await loginMobile(app, 'hr@example.com', 'HrPassword123');
    expect(hrLogin.status).toBe(200);

    const denied = await request(app)
      .post('/api/v1/employees')
      .set('Authorization', `Bearer ${hrLogin.body.data.accessToken}`)
      .send({
        firstName: 'Pat',
        lastName: 'Boss',
        hireDate: '2024-02-01',
        departmentId: org.departmentId,
        positionId: org.positionId,
        account: { email: 'pat@example.com', role: 'administrator' },
      });
    expect(denied.status).toBe(403);

    const adminProfile = await request(app).get('/api/v1/auth/me').set('Authorization', `Bearer ${admin.token}`);
    const editedAdmin = await request(app)
      .patch(`/api/v1/employees/${adminProfile.body.data.employee.id}`)
      .set('Authorization', `Bearer ${hrLogin.body.data.accessToken}`)
      .send({ salary: 1 });
    expect(editedAdmin.status).toBe(403);

    mailer.failuresLeft = 1;
    const created = await request(app)
      .post('/api/v1/employees')
      .set('Authorization', `Bearer ${hrLogin.body.data.accessToken}`)
      .send({
        firstName: 'Eve',
        lastName: 'Employee',
        hireDate: '2024-03-01',
        departmentId: org.departmentId,
        positionId: org.positionId,
        salary: 45000,
        account: { email: 'eve@example.com', role: 'employee' },
      });
    expect(created.status).toBe(201);
    expect(created.body.data.emailSent).toBe(false);
    expect(created.body.data.invitationPending).toBe(true);
    expect(created.body.data.employee.salary).toBe(45000);
    const pending = await queryOne<RowDataPacket>(
      getPool(),
      `SELECT purpose, used_at AS usedAt FROM password_reset_tokens t
       JOIN users u ON u.id = t.user_id
       WHERE u.email = 'eve@example.com' AND t.purpose = 'account_invite'`,
    );
    expect(pending?.purpose).toBe('account_invite');
    expect(pending?.usedAt).toBeNull();

    const userId = created.body.data.employee.account.id as number;
    const resent = await request(app)
      .post(`/api/v1/users/${userId}/invite`)
      .set('Authorization', `Bearer ${admin.token}`);
    expect(resent.status).toBe(200);
    expect(resent.body.data.emailSent).toBe(true);
    const invite = tokenFromMail(mailer.messages.at(-1)!);
    expect(
      (await request(app).post('/api/v1/auth/reset-password').send({ token: invite, newPassword: 'EvePassword123' })).status,
    ).toBe(200);

    const eve = await loginMobile(app, 'eve@example.com', 'EvePassword123');
    const eveToken = eve.body.data.accessToken as string;
    const own = await request(app).get('/api/v1/employees/me').set('Authorization', `Bearer ${eveToken}`);
    expect(own.body.data.salary).toBe(45000);
    const peer = await request(app)
      .get(`/api/v1/employees/${hr.body.data.employee.id}`)
      .set('Authorization', `Bearer ${eveToken}`);
    expect(peer.status).toBe(200);
    expect(peer.body.data.salary).toBeUndefined();
    expect(peer.body.data.firstName).toBe('Hannah');
    const users = await request(app).get('/api/v1/users').set('Authorization', `Bearer ${eveToken}`);
    expect(users.status).toBe(403);
    const adminView = await request(app)
      .get(`/api/v1/employees/${created.body.data.employee.id}`)
      .set('Authorization', `Bearer ${admin.token}`);
    expect(adminView.body.data.salary).toBe(45000);
  });

  it('refuses to deactivate or demote the last active administrator', async () => {
    const { app } = buildApp();
    const admin = await activateAdmin(app);
    const org = await createOrg(app, admin.token);
    const second = await request(app)
      .post('/api/v1/employees')
      .set('Authorization', `Bearer ${admin.token}`)
      .send({
        firstName: 'Adam',
        lastName: 'Two',
        hireDate: '2024-04-01',
        departmentId: org.departmentId,
        positionId: org.positionId,
        account: { email: 'admin2@example.com', role: 'administrator' },
      });
    expect(second.status).toBe(201);
    const me = await request(app).get('/api/v1/auth/me').set('Authorization', `Bearer ${admin.token}`);
    const adminUserId = me.body.data.user.id as number;
    const secondUserId = second.body.data.employee.account.id as number;

    const demoteSecond = await request(app)
      .patch(`/api/v1/users/${secondUserId}`)
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ role: 'employee' });
    expect(demoteSecond.status).toBe(200);

    const demoteLast = await request(app)
      .patch(`/api/v1/users/${adminUserId}`)
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ role: 'employee' });
    expect(demoteLast.status).toBe(409);
    const deactivateLast = await request(app)
      .patch(`/api/v1/users/${adminUserId}`)
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ isActive: false });
    expect(deactivateLast.status).toBe(409);
  });

  it('does not treat search text as SQL', async () => {
    const { app } = buildApp();
    const admin = await activateAdmin(app);
    const org = await createOrg(app, admin.token);
    await request(app).post('/api/v1/employees').set('Authorization', `Bearer ${admin.token}`).send({
      firstName: 'Ann',
      lastName: 'Safe',
      hireDate: '2024-05-01',
      departmentId: org.departmentId,
      positionId: org.positionId,
    });
    const injected = await request(app)
      .get('/api/v1/employees')
      .query({ search: "%' OR '1'='1" })
      .set('Authorization', `Bearer ${admin.token}`);
    expect(injected.status).toBe(200);
    expect(injected.body.data.items).toEqual([]);
    const quoted = await request(app)
      .get('/api/v1/employees')
      .query({ search: "Ann' OR 1=1 --" })
      .set('Authorization', `Bearer ${admin.token}`);
    expect(quoted.status).toBe(200);
    expect(quoted.body.data.total).toBe(0);
  });
});
