import type { RowDataPacket } from 'mysql2/promise';
import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { loadEnv } from '../src/config/env.js';
import { getPool } from '../src/db/pool.js';
import { queryOne } from '../src/db/sql.js';
import { hashToken } from '../src/utils/tokens.js';
import { authHeader, cookieHeader, loginReady, resetDatabase, testApp } from './helpers.js';
import { tokenFrom } from './recordingMailer.js';

describe('authentication', () => {
  beforeEach(async () => {
    await resetDatabase();
  });

  it('rejects unknown emails and wrong passwords with the same message', async () => {
    const { app } = testApp();
    const env = loadEnv();
    const unknown = await request(app).post('/api/v1/auth/login').send({ email: 'missing@example.com', password: 'Whatever123' });
    const wrong = await request(app).post('/api/v1/auth/login').send({ email: env.SEED_ADMIN_EMAIL, password: 'WrongPassword123' });
    expect(unknown.status).toBe(401);
    expect(wrong.status).toBe(401);
    expect(unknown.body.error.message).toBe(wrong.body.error.message);
    expect(unknown.body.error.message).toBe('Invalid email or password.');
  });

  it('locks an account after five failed passwords and keeps the stored hash hashed', async () => {
    const { app, env } = testApp();
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const response = await request(app).post('/api/v1/auth/login').send({
        email: env.SEED_ADMIN_EMAIL,
        password: 'WrongPassword123',
      });
      expect(response.status).toBe(401);
    }
    const locked = await request(app).post('/api/v1/auth/login').send({
      email: env.SEED_ADMIN_EMAIL,
      password: env.SEED_ADMIN_PASSWORD,
    });
    expect(locked.status).toBe(401);
    expect(locked.body.error.message).toBe('Invalid email or password.');
    const row = await queryOne<RowDataPacket>(getPool(), 'SELECT locked_until AS lockedUntil, password_hash AS passwordHash FROM users WHERE email = ?', [
      env.SEED_ADMIN_EMAIL,
    ]);
    expect(row?.lockedUntil).toBeTruthy();
    expect(String(row?.passwordHash)).not.toBe(env.SEED_ADMIN_PASSWORD);
    expect(String(row?.passwordHash).startsWith('$2')).toBe(true);
  });

  it('rotates refresh tokens, detects reuse, and logs out', async () => {
    const { app, env } = testApp();
    const login = await request(app)
      .post('/api/v1/auth/login')
      .set('X-Client', 'mobile')
      .send({ email: env.SEED_ADMIN_EMAIL, password: env.SEED_ADMIN_PASSWORD });
    expect(login.status).toBe(200);
    expect(login.body.data.refreshToken).toEqual(expect.any(String));
    expect(JSON.stringify(login.headers['set-cookie'] ?? '')).not.toContain('ems_refresh=');
    const refresh1 = login.body.data.refreshToken as string;
    const stored = await queryOne<RowDataPacket>(getPool(), 'SELECT token_hash AS tokenHash FROM refresh_tokens');
    expect(stored?.tokenHash).toBe(hashToken(refresh1));
    expect(stored?.tokenHash).not.toBe(refresh1);

    const rotated = await request(app).post('/api/v1/auth/refresh').set('X-Client', 'mobile').send({ refreshToken: refresh1 });
    expect(rotated.status).toBe(200);
    const refresh2 = rotated.body.data.refreshToken as string;
    expect(refresh2).not.toBe(refresh1);

    const reuse = await request(app).post('/api/v1/auth/refresh').set('X-Client', 'mobile').send({ refreshToken: refresh1 });
    expect(reuse.status).toBe(401);
    const killed = await request(app).post('/api/v1/auth/refresh').set('X-Client', 'mobile').send({ refreshToken: refresh2 });
    expect(killed.status).toBe(401);
    const me = await request(app).get('/api/v1/auth/me').set(authHeader(login.body.data.accessToken));
    expect(me.status).toBe(401);

    const again = await request(app)
      .post('/api/v1/auth/login')
      .set('X-Client', 'mobile')
      .send({ email: env.SEED_ADMIN_EMAIL, password: env.SEED_ADMIN_PASSWORD });
    const loggedOut = await request(app).post('/api/v1/auth/logout').send({ refreshToken: again.body.data.refreshToken });
    expect(loggedOut.status).toBe(200);
    const afterLogout = await request(app).post('/api/v1/auth/refresh').send({ refreshToken: again.body.data.refreshToken });
    expect(afterLogout.status).toBe(401);
  });

  it('keeps the web refresh token in an httpOnly cookie and rejects cookie plus body', async () => {
    const { app, env } = testApp();
    const login = await request(app).post('/api/v1/auth/login').send({ email: env.SEED_ADMIN_EMAIL, password: env.SEED_ADMIN_PASSWORD });
    expect(login.body.data.refreshToken).toBeUndefined();
    const cookie = cookieHeader(login);
    expect(cookie.startsWith('ems_refresh=')).toBe(true);
    expect(String(login.headers['set-cookie'])).toContain('HttpOnly');
    const refreshed = await request(app).post('/api/v1/auth/refresh').set('Cookie', cookie).send({});
    expect(refreshed.status).toBe(200);
    expect(refreshed.body.data.refreshToken).toBeUndefined();
    expect(cookieHeader(refreshed)).toContain('ems_refresh=');
    const both = await request(app).post('/api/v1/auth/refresh').set('Cookie', cookieHeader(refreshed)).send({ refreshToken: 'x'.repeat(30) });
    expect(both.status).toBe(400);
  });

  it('invalidates every session when the password changes or is reset', async () => {
    const { app, mailer, env } = testApp();
    const mobile = await request(app)
      .post('/api/v1/auth/login')
      .set('X-Client', 'mobile')
      .send({ email: env.SEED_ADMIN_EMAIL, password: env.SEED_ADMIN_PASSWORD });
    const changed = await request(app)
      .post('/api/v1/auth/change-password')
      .set(authHeader(mobile.body.data.accessToken))
      .send({ currentPassword: env.SEED_ADMIN_PASSWORD, newPassword: 'ChangedPass123' });
    expect(changed.status).toBe(200);
    expect((await request(app).get('/api/v1/auth/me').set(authHeader(mobile.body.data.accessToken))).status).toBe(401);
    expect((await request(app).post('/api/v1/auth/refresh').send({ refreshToken: mobile.body.data.refreshToken })).status).toBe(401);

    const session = await loginReady(app, env.SEED_ADMIN_EMAIL!, 'ChangedPass123', 'AnotherPass123');
    const forgotKnown = await request(app).post('/api/v1/auth/forgot-password').send({ email: env.SEED_ADMIN_EMAIL });
    const forgotUnknown = await request(app).post('/api/v1/auth/forgot-password').send({ email: 'nobody@example.com' });
    expect(forgotKnown.status).toBe(200);
    expect(forgotUnknown.body).toEqual(forgotKnown.body);
    const token = tokenFrom(mailer.messages.at(-1)!);
    const reset = await request(app).post('/api/v1/auth/reset-password').send({ token, newPassword: 'ResetPass123' });
    expect(reset.status).toBe(200);
    const reused = await request(app).post('/api/v1/auth/reset-password').send({ token, newPassword: 'ResetPass123' });
    expect(reused.status).toBe(400);
    expect((await request(app).get('/api/v1/auth/me').set(authHeader(session.token))).status).toBe(401);
    const oldPassword = await request(app).post('/api/v1/auth/login').send({ email: env.SEED_ADMIN_EMAIL, password: 'AnotherPass123' });
    const newPassword = await request(app).post('/api/v1/auth/login').send({ email: env.SEED_ADMIN_EMAIL, password: 'ResetPass123' });
    expect(oldPassword.status).toBe(401);
    expect(newPassword.status).toBe(200);
  });

  it('blocks normal API use until the initial password is changed and rate limits login', async () => {
    const { app, env } = testApp();
    const login = await request(app).post('/api/v1/auth/login').send({ email: env.SEED_ADMIN_EMAIL, password: env.SEED_ADMIN_PASSWORD });
    const blocked = await request(app).get('/api/v1/users').set(authHeader(login.body.data.accessToken));
    expect(blocked.status).toBe(403);
    expect(blocked.body.error.code).toBe('PASSWORD_CHANGE_REQUIRED');
    const allowed = await request(app).get('/api/v1/auth/me').set(authHeader(login.body.data.accessToken));
    expect(allowed.status).toBe(200);

    const limited = testApp({
      env: { ...loadEnv(), RATE_LIMIT_LOGIN_MAX: 2 },
    });
    const first = await request(limited.app).post('/api/v1/auth/login').send({ email: 'missing@example.com', password: 'Whatever123' });
    const second = await request(limited.app).post('/api/v1/auth/login').send({ email: 'missing@example.com', password: 'Whatever123' });
    const third = await request(limited.app).post('/api/v1/auth/login').send({ email: 'missing@example.com', password: 'Whatever123' });
    expect(first.status).toBe(401);
    expect(second.status).toBe(401);
    expect(third.status).toBe(429);
  });
});
