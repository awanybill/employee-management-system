import mysql, { type Pool, type PoolOptions } from 'mysql2/promise';
import { loadEnv, type Env } from '../config/env.js';

let pool: Pool | null = null;

export function mysqlConnectionOptions(env: Env, database = env.DB_NAME): PoolOptions {
  return {
    host: env.DB_HOST,
    port: env.DB_PORT,
    user: env.DB_USER,
    password: env.DB_PASSWORD,
    database,
    timezone: 'Z',
    dateStrings: true,
    decimalNumbers: true,
    charset: 'utf8mb4',
    // MySQL 8 uses caching_sha2_password. This lets a local client fetch the
    // server public key without TLS. Use TLS when the database is not on localhost.
    allowPublicKeyRetrieval: true,
  };
}

export function createPool(env: Env = loadEnv()): Pool {
  return mysql.createPool({
    ...mysqlConnectionOptions(env),
    waitForConnections: true,
    connectionLimit: 10,
    enableKeepAlive: true,
  });
}

export function getPool(env: Env = loadEnv()): Pool {
  if (!pool) {
    pool = createPool(env);
    pool.on('connection', (connection) => {
      connection.query("SET time_zone = '+00:00'");
    });
  }
  return pool;
}

export async function closePool(): Promise<void> {
  if (!pool) return;
  const current = pool;
  pool = null;
  try {
    await current.end();
  } catch {
    // A closed connection should not block the next test from opening a new pool.
  }
}

export async function withTransaction<T>(fn: (connection: mysql.PoolConnection) => Promise<T>): Promise<T> {
  const connection = await getPool().getConnection();
  try {
    await connection.beginTransaction();
    const result = await fn(connection);
    await connection.commit();
    return result;
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}
