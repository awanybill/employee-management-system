import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';

const backendRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(3000),
  DB_HOST: z.string().min(1),
  DB_PORT: z.coerce.number().int().positive().default(3306),
  DB_USER: z.string().min(1),
  DB_PASSWORD: z.string().default(''),
  DB_NAME: z.string().min(1),
  JWT_ACCESS_SECRET: z.string().min(32),
  JWT_ACCESS_EXPIRES_IN: z.string().min(1).default('15m'),
  REFRESH_TOKEN_DAYS: z.coerce.number().int().positive().max(30).default(7),
  BCRYPT_SALT_ROUNDS: z.coerce.number().int().min(4).max(15).default(12),
  WEB_ORIGIN: z.string().min(1).default('http://localhost:5173'),
  WEB_APP_URL: z.string().min(1).default('http://localhost:5173'),
  SMTP_HOST: z.string().default(''),
  SMTP_PORT: z.coerce.number().int().positive().default(587),
  SMTP_USER: z.string().default(''),
  SMTP_PASS: z.string().default(''),
  SMTP_FROM: z.string().min(1).default('EMS <no-reply@localhost>'),
  SMTP_SECURE: z.enum(['true', 'false']).default('false'),
  SEED_ADMIN_EMAIL: z.string().email().optional(),
  SEED_ADMIN_PASSWORD: z.string().optional(),
  SEED_ADMIN_FIRST_NAME: z.string().min(1).default('System'),
  SEED_ADMIN_LAST_NAME: z.string().min(1).default('Administrator'),
  WORK_START_TIME: z.string().regex(/^\d{2}:\d{2}$/).default('09:00'),
  LATE_GRACE_MINUTES: z.coerce.number().int().min(0).max(180).default(15),
  APP_TIMEZONE: z.string().min(1).default('UTC'),
  COOKIE_SECURE: z.enum(['true', 'false']).default('false'),
  RATE_LIMIT_LOGIN_MAX: z.coerce.number().int().positive().default(5),
  RATE_LIMIT_LOGIN_WINDOW_MS: z.coerce.number().int().positive().default(15 * 60 * 1000),
  RATE_LIMIT_FORGOT_MAX: z.coerce.number().int().positive().default(3),
  RATE_LIMIT_FORGOT_WINDOW_MS: z.coerce.number().int().positive().default(60 * 60 * 1000),
  RATE_LIMIT_API_MAX: z.coerce.number().int().positive().default(300),
  RATE_LIMIT_API_WINDOW_MS: z.coerce.number().int().positive().default(60 * 1000),
});

export type Env = z.infer<typeof schema>;

let dotenvLoaded = false;

export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  if (!dotenvLoaded && (source.NODE_ENV ?? 'development') !== 'test') {
    dotenv.config({ path: path.join(backendRoot, '.env') });
    dotenvLoaded = true;
  }

  const parsed = schema.safeParse(source);
  if (!parsed.success) {
    const details = parsed.error.issues
      .map((issue) => `${issue.path.join('.')}: ${issue.message}`)
      .join('\n');
    throw new Error(`Invalid environment configuration:\n${details}`);
  }

  if (parsed.data.NODE_ENV === 'production' && parsed.data.BCRYPT_SALT_ROUNDS < 12) {
    throw new Error('BCRYPT_SALT_ROUNDS must be at least 12 when NODE_ENV is production.');
  }

  return parsed.data;
}

export function backendDir(): string {
  return backendRoot;
}
