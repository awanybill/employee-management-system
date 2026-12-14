import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { loadEnv, type Env } from './config/env.js';
import { getPool } from './db/pool.js';
import { errorHandler } from './middleware/errorHandler.js';

export function createApp(options?: { env?: Env }) {
  const env = options?.env ?? loadEnv();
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
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/v1/health', async (_req, res, next) => {
    try {
      const pool = getPool(env);
      await pool.query('SELECT 1 AS ok');
      res.json({ success: true, data: { status: 'ok', database: 'up' } });
    } catch (error) {
      next(error);
    }
  });

  app.use('/api', (_req, res) => {
    res.status(404).json({
      success: false,
      error: { code: 'NOT_FOUND', message: 'Route not found.' },
    });
  });

  app.use(errorHandler);
  return app;
}
