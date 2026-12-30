import React from 'react';
import { requireAdmin } from '@/lib/admin-auth';
import { queryDb } from '@/lib/db';
import { maskSensitiveAuditValue } from '@/lib/admin-part-a';
import AdminAuditViewer, { type AuditLogRow } from '@/components/admin/AdminAuditViewer';

const PAGE_SIZE = 20;

export const instant = false;

export default async function AdminAuditPage() {
  await requireAdmin();

  let logs: AuditLogRow[] = [];
  let total = 0;
  let loadError: string | null = null;

  try {
    const countRes = await queryDb<{ total: number }>(
      `SELECT COUNT(*)::int AS total FROM public.audit_logs;`
    );
    total = countRes.rows[0]?.total ?? 0;

    const listRes = await queryDb<{
      id: string;
      admin_id: string | null;
      action: string;
      entity_type: string;
      entity_id: string;
      old_value: unknown;
      new_value: unknown;
      ip: string | null;
      created_at: Date | string;
    }>(
      `SELECT id, admin_id, action, entity_type, entity_id, old_value, new_value, ip, created_at
       FROM public.audit_logs
       ORDER BY created_at DESC
       LIMIT $1 OFFSET 0;`,
      [PAGE_SIZE]
    );

    logs = listRes.rows.map((row) => ({
      id: row.id,
      admin_id: row.admin_id,
      action: row.action,
      entity_type: row.entity_type,
      entity_id: row.entity_id,
      old_value: maskSensitiveAuditValue(row.old_value),
      new_value: maskSensitiveAuditValue(row.new_value),
      ip: row.ip,
      created_at:
        row.created_at instanceof Date ? row.created_at.toISOString() : String(row.created_at),
    }));
  } catch (err) {
    console.error('[AdminAuditPage] Failed to load audit logs:', err);
    loadError = 'Unable to load audit logs right now.';
  }

  return (
    <AdminAuditViewer
      initialLogs={logs}
      initialTotal={total}
      pageSize={PAGE_SIZE}
      initialError={loadError}
    />
  );
}
