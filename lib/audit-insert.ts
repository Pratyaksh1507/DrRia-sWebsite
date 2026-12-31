export interface AuditLogParams {
  adminId?: string | null;
  action: string;
  entityType: string;
  entityId: string;
  oldValue?: Record<string, unknown> | null;
  newValue?: Record<string, unknown> | null;
  ip?: string | null;
}

export const INSERT_AUDIT_LOG_SQL = `INSERT INTO public.audit_logs (
  admin_id,
  action,
  entity_type,
  entity_id,
  old_value,
  new_value,
  ip
) VALUES ($1, $2, $3, $4, $5::jsonb, $6::jsonb, $7)`;

export type AuditQueryExecutor = (text: string, params: unknown[]) => Promise<unknown>;

export async function writeAuditLog(
  params: AuditLogParams,
  executeQuery: AuditQueryExecutor
): Promise<void> {
  const values = [
    params.adminId || null,
    params.action,
    params.entityType,
    params.entityId,
    params.oldValue != null ? JSON.stringify(params.oldValue) : null,
    params.newValue != null ? JSON.stringify(params.newValue) : null,
    params.ip || null,
  ];
  await executeQuery(INSERT_AUDIT_LOG_SQL, values);
}
