import type { Pool, PoolConnection, ResultSetHeader, RowDataPacket } from 'mysql2/promise';

export type Executor = Pool | PoolConnection;

type SqlParams = Array<string | number | bigint | Date | null>;

export async function queryRows<T extends RowDataPacket>(
  executor: Executor,
  statement: string,
  params: unknown[] = [],
): Promise<T[]> {
  const [rows] = await executor.execute<T[]>(statement, params as SqlParams);
  return rows;
}

export async function queryOne<T extends RowDataPacket>(
  executor: Executor,
  statement: string,
  params: unknown[] = [],
): Promise<T | null> {
  const rows = await queryRows<T>(executor, statement, params);
  return rows[0] ?? null;
}

export async function exec(
  executor: Executor,
  statement: string,
  params: unknown[] = [],
): Promise<ResultSetHeader> {
  const [result] = await executor.execute<ResultSetHeader>(statement, params as SqlParams);
  return result;
}

export function asNumber(value: number | string | bigint | null | undefined): number {
  if (typeof value === 'number') return value;
  if (typeof value === 'bigint') return Number(value);
  if (typeof value === 'string' && value.trim() !== '') return Number(value);
  throw new Error('Expected a numeric database value.');
}

export function asNumberOrNull(value: number | string | bigint | null | undefined): number | null {
  if (value === null || value === undefined) return null;
  return asNumber(value);
}

export function asBoolean(value: number | boolean | string | null | undefined): boolean {
  return value === true || value === 1 || value === '1';
}

export function toMysqlUtc(date: Date): string {
  return date.toISOString().slice(0, 19).replace('T', ' ');
}

export function fromMysqlDateTime(value: string | Date | null): string | null {
  if (value === null) return null;
  if (value instanceof Date) return value.toISOString();
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(value)) {
    return `${value.replace(' ', 'T')}Z`;
  }
  return value;
}

export function mysqlUtcToDate(value: string | Date): Date {
  if (value instanceof Date) return value;
  return new Date(`${value.replace(' ', 'T')}Z`);
}

/** Integers only. Used for LIMIT/OFFSET, which prepared statements handle poorly. */
export function safeLimit(page: number, limit: number): { page: number; limit: number; offset: number; sql: string } {
  const safePage = Number.isInteger(page) && page > 0 ? page : 1;
  const safeSize = Number.isInteger(limit) && limit > 0 ? Math.min(limit, 100) : 20;
  const offset = (safePage - 1) * safeSize;
  return { page: safePage, limit: safeSize, offset, sql: `LIMIT ${safeSize} OFFSET ${offset}` };
}

export function likePattern(raw: string): string {
  const escaped = raw.replace(/[\\%_]/g, (char) => `\\${char}`);
  return `%${escaped}%`;
}
