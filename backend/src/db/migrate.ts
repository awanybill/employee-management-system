import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import mysql from 'mysql2/promise';
import { loadEnv, type Env } from '../config/env.js';
import { mysqlConnectionOptions } from './pool.js';
import { splitSql } from './splitSql.js';

export function migrationsDirectory(): string {
  return path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../migrations');
}

export async function migrate(env: Env = loadEnv()): Promise<string[]> {
  const pool = mysql.createPool({
    ...mysqlConnectionOptions(env),
    waitForConnections: true,
    connectionLimit: 2,
    multipleStatements: false,
  });

  const appliedNow: string[] = [];

  try {
    await pool.query(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        id INT UNSIGNED NOT NULL AUTO_INCREMENT,
        filename VARCHAR(255) NOT NULL,
        applied_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (id),
        UNIQUE KEY uq_schema_migrations_filename (filename)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);

    const [rows] = await pool.query<mysql.RowDataPacket[]>('SELECT filename FROM schema_migrations');
    const done = new Set(rows.map((row) => String(row.filename)));
    const files = fs
      .readdirSync(migrationsDirectory())
      .filter((name) => name.endsWith('.sql'))
      .sort();

    for (const filename of files) {
      if (done.has(filename)) continue;
      const sql = fs.readFileSync(path.join(migrationsDirectory(), filename), 'utf8');
      const statements = splitSql(sql);
      const connection = await pool.getConnection();
      try {
        await connection.beginTransaction();
        for (const statement of statements) {
          await connection.query(statement);
        }
        await connection.query('INSERT INTO schema_migrations (filename) VALUES (?)', [filename]);
        await connection.commit();
        appliedNow.push(filename);
      } catch (error) {
        await connection.rollback();
        throw new Error(`Migration ${filename} failed: ${error instanceof Error ? error.message : String(error)}`);
      } finally {
        connection.release();
      }
    }
  } finally {
    await pool.end();
  }

  return appliedNow;
}

const isDirectRun = process.argv[1] !== undefined && fileURLToPath(import.meta.url) === path.resolve(process.argv[1]);

if (isDirectRun) {
  migrate()
    .then((applied) => {
      if (applied.length === 0) {
        console.log('Migrations already up to date.');
      } else {
        console.log(`Applied ${applied.length} migration(s):\n- ${applied.join('\n- ')}`);
      }
    })
    .catch((error: unknown) => {
      console.error(error instanceof Error ? error.message : error);
      process.exitCode = 1;
    });
}
