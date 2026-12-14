import cookieParser from 'cookie-parser';
import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { loadEnv, type Env } from './config/env.js';
import { getPool } from './db/pool.js';
import { createSmtpMailer } from './mail/smtpMailer.js';
import { errorHandler } from './middleware/errorHandler.js';
import { apiRateLimit } from './middleware/rateLimits.js';
import { createApiRouter } from './routes/api.js';
import type { AppDeps, Mailer } from './types/deps.js';

export function createApp(options?: { env?: Env; mailer?: Mailer; now?: () => Date }) {
  const env = options?.env ?? loadEnv();
  const deps: AppDeps = {
    env,
    mailer: options?.mailer ?? createSmtpMailer(env),
    now: options?.now ?? (() => new Date()),
  };
  const app = express();
  app.disable('x-powered-by');
  app.use(helmet());
  app.use(
    cors({
      origin: env.WEB_ORIGIN,
      credentials: true,
      methods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization', 'X-Client', 'X-Requested-With'],
    }),
  );
  app.use(cookieParser());
  app.use(express.json({ limit: '1mb' }));
  app.use('/api/v1', apiRateLimit(env));

  app.get('/api/v1/health', async (_req, res, next) => {
    try {
      await getPool(env).query('SELECT 1 AS ok');
      res.json({ success: true, data: { status: 'ok', database: 'up' } });
    } catch (error) {
      next(error);
    }
  });

  app.use('/api/v1', createApiRouter(deps));

  app.use('/api', (_req, res) => {
    res.status(404).json({
      success: false,
      error: { code: 'NOT_FOUND', message: 'Route not found.' },
    });
  });

  app.use(errorHandler);
  return app;
}
