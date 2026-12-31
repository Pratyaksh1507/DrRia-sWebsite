import React from 'react';
import { requireAdmin } from '@/lib/admin-auth';
import { queryDb } from '@/lib/db';
import { maskSensitiveAuditValue } from '@/lib/admin-part-a';
import AdminAuditViewer, { type AuditLogRow } from '@/components/admin/AdminAuditViewer';

const PAGE_SIZE = 20;

export const instant = false;

interface AdminAuditPageProps {
  searchParams: Promise<{ action?: string; entity_type?: string }>;
}

export default async function AdminAuditPage({ searchParams }: AdminAuditPageProps) {
  await requireAdmin();

  const sp = await searchParams;
  const initialAction = typeof sp?.action === 'string' ? sp.action.trim().slice(0, 80) : '';
  const initialEntity = typeof sp?.entity_type === 'string' ? sp.entity_type.trim().slice(0, 80) : '';

  let logs: AuditLogRow[] = [];
  let total = 0;
  let loadError: string | null = null;

  const conditions: string[] = [];
  const params: unknown[] = [];
  let idx = 1;
  if (initialAction) {
    conditions.push(`action ILIKE $${idx}`);
    params.push(`%${initialAction}%`);
    idx++;
  }
  if (initialEntity) {
    conditions.push(`entity_type = $${idx}`);
    params.push(initialEntity);
    idx++;
  }
  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

  try {
    const countRes = await queryDb<{ total: number }>(
      `SELECT COUNT(*)::int AS total FROM public.audit_logs ${whereClause};`,
      params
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
       ${whereClause}
       ORDER BY created_at DESC
       LIMIT $${idx} OFFSET 0;`,
      [...params, PAGE_SIZE]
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
      initialAction={initialAction}
      initialEntity={initialEntity}
      initialError={loadError}
    />
  );
}
