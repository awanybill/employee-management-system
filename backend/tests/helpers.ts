import request, { type Response } from 'supertest';
import { expect } from 'vitest';
import { createApp } from '../src/app.js';
import { loadEnv, type Env } from '../src/config/env.js';
import { migrate } from '../src/db/migrate.js';
import { getPool, closePool } from '../src/db/pool.js';
import { seedAll } from '../src/db/seed.js';
import type { Mailer } from '../src/types/deps.js';
import { RecordingMailer, tokenFrom } from './recordingMailer.js';

const businessTables = [
  'audit_logs',
  'refresh_tokens',
  'password_reset_tokens',
  'leave_requests',
  'leave_balances',
  'attendance',
  'users',
  'departments',
  'employees',
  'positions',
  'leave_types',
  'role_permissions',
  'permissions',
  'roles',
];

export async function emptyBusinessTables(): Promise<void> {
  await closePool();
  const pool = getPool();
  const connection = await pool.getConnection();
  try {
    await connection.query('SET FOREIGN_KEY_CHECKS = 0');
    for (const table of businessTables) {
      await connection.query(`TRUNCATE TABLE \`${table}\``);
    }
    await connection.query('SET FOREIGN_KEY_CHECKS = 1');
  } finally {
    connection.release();
  }
}

export async function resetDatabase(): Promise<void> {
  const env = loadEnv();
  await closePool();
  await migrate(env);
  await emptyBusinessTables();
  await seedAll(env);
}

export function testApp(options?: { now?: () => Date; mailer?: Mailer; env?: Env }) {
  const env = options?.env ?? loadEnv();
  const mailer = options?.mailer ?? new RecordingMailer();
  const app = createApp({ env, mailer, now: options?.now ?? (() => new Date('2026-05-04T09:00:00.000Z')) });
  return { app, mailer: mailer as RecordingMailer, env };
}

export function authHeader(token: string): { Authorization: string } {
  return { Authorization: `Bearer ${token}` };
}

export function cookieHeader(res: Response): string {
  const raw = res.headers['set-cookie'];
  const list = Array.isArray(raw) ? raw : raw ? [raw] : [];
  const line = list.find((item) => item.startsWith('ems_refresh='));
  if (!line) throw new Error('Refresh cookie was not set.');
  return line.split(';')[0] ?? '';
}

export async function loginReady(app: ReturnType<typeof createApp>, email: string, password: string, newPassword = 'ChangedPass123') {
  const first = await request(app).post('/api/v1/auth/login').send({ email, password });
  expect(first.status).toBe(200);
  const changed = await request(app)
    .post('/api/v1/auth/change-password')
    .set(authHeader(first.body.data.accessToken))
    .send({ currentPassword: password, newPassword });
  expect(changed.status).toBe(200);
  const second = await request(app).post('/api/v1/auth/login').send({ email, password: newPassword });
  expect(second.status).toBe(200);
  return { token: second.body.data.accessToken as string, user: second.body.data.user };
}

export function buildApp(now?: () => Date) {
  return testApp(now ? { now } : undefined);
}

export const tokenFromMail = tokenFrom;

export function loginMobile(app: ReturnType<typeof createApp>, email: string, password: string) {
  return request(app).post('/api/v1/auth/login').set('X-Client', 'mobile').send({ email, password });
}

export async function activateAdmin(app: ReturnType<typeof createApp>) {
  const env = loadEnv();
  const session = await loginReady(app, env.SEED_ADMIN_EMAIL!, env.SEED_ADMIN_PASSWORD!);
  return { token: session.token, email: env.SEED_ADMIN_EMAIL! };
}
