import { exec, type Executor } from '../db/sql.js';

export async function writeAudit(
  executor: Executor,
  entry: {
    userId: number | null;
    action: string;
    entityType: string;
    entityId: number;
    oldValues?: unknown;
    newValues?: unknown;
    ipAddress?: string | null;
  },
): Promise<void> {
  await exec(
    executor,
    `INSERT INTO audit_logs (user_id, action, entity_type, entity_id, old_values, new_values, ip_address)
     VALUES (?, ?, ?, ?, CAST(? AS JSON), CAST(? AS JSON), ?)`,
    [
      entry.userId,
      entry.action,
      entry.entityType,
      entry.entityId,
      entry.oldValues === undefined ? null : JSON.stringify(entry.oldValues),
      entry.newValues === undefined ? null : JSON.stringify(entry.newValues),
      entry.ipAddress ?? null,
    ],
  );
}
