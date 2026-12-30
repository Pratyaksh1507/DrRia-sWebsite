import { NextResponse } from 'next/server';
import { requireAdminApi } from '@/lib/admin-auth';
import { queryDb } from '@/lib/db';
import { maskSensitiveAuditValue } from '@/lib/admin-part-a';

export async function GET(request: Request) {
  const auth = await requireAdminApi(request);
  if (!auth.authorized) {
    return NextResponse.json(
      { error: auth.errorResponse.error },
      { status: auth.errorResponse.status }
    );
  }

  const { searchParams } = new URL(request.url);
  const action = searchParams.get('action')?.trim() || '';
  const entityType = searchParams.get('entity_type')?.trim() || '';
  const from = searchParams.get('from')?.trim() || '';
  const to = searchParams.get('to')?.trim() || '';
  const page = Math.max(1, parseInt(searchParams.get('page') || '1', 10) || 1);
  const pageSize = Math.min(50, Math.max(10, parseInt(searchParams.get('limit') || '20', 10) || 20));
  const offset = (page - 1) * pageSize;

  const conditions: string[] = [];
  const params: unknown[] = [];
  let idx = 1;

  if (action) {
    conditions.push(`action ILIKE $${idx}`);
    params.push(`%${action.slice(0, 80)}%`);
    idx++;
  }
  if (entityType) {
    conditions.push(`entity_type = $${idx}`);
    params.push(entityType.slice(0, 80));
    idx++;
  }
  if (from && !Number.isNaN(Date.parse(from))) {
    conditions.push(`created_at >= $${idx}`);
    params.push(new Date(from).toISOString());
    idx++;
  }
  if (to && !Number.isNaN(Date.parse(to))) {
    const end = new Date(to);
    if (to.length <= 10) {
      end.setUTCHours(23, 59, 59, 999);
    }
    conditions.push(`created_at <= $${idx}`);
    params.push(end.toISOString());
    idx++;
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

  try {
    const countRes = await queryDb<{ total: number }>(
      `SELECT COUNT(*)::int AS total FROM public.audit_logs ${whereClause};`,
      params
    );

    const listRes = await queryDb(
      `SELECT id, admin_id, action, entity_type, entity_id, old_value, new_value, ip, created_at
       FROM public.audit_logs
       ${whereClause}
       ORDER BY created_at DESC
       LIMIT $${idx} OFFSET $${idx + 1};`,
      [...params, pageSize, offset]
    );

    return NextResponse.json({
      logs: listRes.rows.map((row) => ({
        ...row,
        old_value: maskSensitiveAuditValue(row.old_value),
        new_value: maskSensitiveAuditValue(row.new_value),
      })),
      total: countRes.rows[0]?.total ?? 0,
      page,
      pageSize,
    });
  } catch (err) {
    console.error('[Admin Audit GET Error]', err);
    return NextResponse.json({ error: 'Unable to load audit logs.' }, { status: 500 });
  }
}
