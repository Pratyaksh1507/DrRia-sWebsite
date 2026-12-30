import 'server-only';
import { queryDb } from './db';
import { writeAuditLog, type AuditLogParams } from './audit-insert';

export type { AuditLogParams };

/**
 * Inserts an immutable audit log entry into public.audit_logs.
 * Direct SQL insertion triggers table constraints and immutability rules.
 */
export async function logAuditEvent(params: AuditLogParams): Promise<void> {
  try {
    await writeAuditLog(params, queryDb);
  } catch (err) {
    console.error('[Audit Log Error]', err);
    throw err;
  }
}
