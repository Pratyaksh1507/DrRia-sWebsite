import { NextResponse } from 'next/server';
import { requireAdminApi, requireRecentAuth, logAdminAudit } from '@/lib/admin-auth';
import { queryDb } from '@/lib/db';
import { updateCouponSchema, validateCouponDatesAndValue } from '@/lib/admin-part-a';

interface RouteParams {
  params: Promise<{ id: string }>;
}

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function PATCH(request: Request, { params }: RouteParams) {
  const auth = await requireAdminApi(request);
  if (!auth.authorized) {
    return NextResponse.json(
      { error: auth.errorResponse.error },
      { status: auth.errorResponse.status }
    );
  }

  const recentMfa = await requireRecentAuth(10, { userId: auth.user.id });
  if (!recentMfa) {
    return NextResponse.json(
      { error: 'Recent MFA verification required to edit coupons.', code: 'mfa_challenge_required' },
      { status: 403 }
    );
  }

  const { id } = await params;
  if (!UUID_REGEX.test(id)) {
    return NextResponse.json({ error: 'Invalid coupon ID.' }, { status: 400 });
  }
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON request payload.' }, { status: 400 });
  }

  const parsed = updateCouponSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0].message, issues: parsed.error.issues },
      { status: 400 }
    );
  }

  const updates = parsed.data;
  const ip = request.headers.get('x-forwarded-for') || null;

  try {
    const existingRes = await queryDb(`SELECT * FROM public.coupons WHERE id = $1 LIMIT 1;`, [id]);
    if (existingRes.rows.length === 0) {
      return NextResponse.json({ error: 'Coupon not found.' }, { status: 404 });
    }
    const existing = existingRes.rows[0];

    const mergedType = updates.discount_type ?? existing.discount_type;
    const mergedValue = updates.discount_value ?? existing.discount_value;
    const mergedStart = updates.starts_at
      ? new Date(updates.starts_at).toISOString()
      : new Date(existing.starts_at).toISOString();
    const mergedEnd =
      updates.expires_at === undefined
        ? existing.expires_at
          ? new Date(existing.expires_at).toISOString()
          : null
        : updates.expires_at
        ? new Date(updates.expires_at).toISOString()
        : null;

    const ruleCheck = validateCouponDatesAndValue({
      discount_type: mergedType,
      discount_value: mergedValue,
      starts_at: mergedStart,
      expires_at: mergedEnd,
    });
    if (!ruleCheck.valid) {
      return NextResponse.json({ error: ruleCheck.error }, { status: 400 });
    }

    const setClauses: string[] = [];
    const values: unknown[] = [];
    let idx = 1;

    for (const [key, value] of Object.entries(updates)) {
      if (value !== undefined) {
        if (key === 'starts_at' || key === 'expires_at') {
          setClauses.push(`"${key}" = $${idx}`);
          values.push(value ? new Date(String(value)).toISOString() : null);
        } else {
          setClauses.push(`"${key}" = $${idx}`);
          values.push(value);
        }
        idx++;
      }
    }

    if (setClauses.length === 0) {
      return NextResponse.json({ success: true, coupon: existing });
    }

    values.push(id);
    const updatedRes = await queryDb(
      `UPDATE public.coupons SET ${setClauses.join(', ')} WHERE id = $${idx} RETURNING *;`,
      values
    );
    const updated = updatedRes.rows[0];

    await logAdminAudit({
      adminId: auth.user.id,
      action:
        updates.is_active !== undefined && Object.keys(updates).length === 1
          ? updates.is_active
            ? 'coupon_activated'
            : 'coupon_deactivated'
          : 'coupon_updated',
      entityType: 'coupons',
      entityId: id,
      oldValue: existing,
      newValue: updated,
      ip,
    });

    const countRes = await queryDb<{ cnt: number }>(
      `SELECT COUNT(*)::int AS cnt FROM public.coupon_redemptions WHERE coupon_id = $1;`,
      [id]
    );

    return NextResponse.json({
      success: true,
      coupon: { ...updated, redemption_count: countRes.rows[0]?.cnt ?? 0 },
    });
  } catch (err) {
    console.error('[Admin Coupon PATCH Error]', err);
    return NextResponse.json({ error: 'Unable to update coupon.' }, { status: 500 });
  }
}

export async function DELETE(request: Request, { params }: RouteParams) {
  const auth = await requireAdminApi(request);
  if (!auth.authorized) {
    return NextResponse.json(
      { error: auth.errorResponse.error },
      { status: auth.errorResponse.status }
    );
  }

  const recentMfa = await requireRecentAuth(10, { userId: auth.user.id });
  if (!recentMfa) {
    return NextResponse.json(
      { error: 'Recent MFA verification required to delete coupons.', code: 'mfa_challenge_required' },
      { status: 403 }
    );
  }

  const { id } = await params;
  if (!UUID_REGEX.test(id)) {
    return NextResponse.json({ error: 'Invalid coupon ID.' }, { status: 400 });
  }
  const ip = request.headers.get('x-forwarded-for') || null;

  try {
    const existingRes = await queryDb(`SELECT * FROM public.coupons WHERE id = $1 LIMIT 1;`, [id]);
    if (existingRes.rows.length === 0) {
      return NextResponse.json({ error: 'Coupon not found.' }, { status: 404 });
    }
    const existing = existingRes.rows[0];

    const redemptionsRes = await queryDb<{ cnt: number }>(
      `SELECT COUNT(*)::int AS cnt FROM public.coupon_redemptions WHERE coupon_id = $1;`,
      [id]
    );
    const usedCount = Math.max(Number(existing.times_used || 0), redemptionsRes.rows[0]?.cnt || 0);
    if (usedCount > 0) {
      return NextResponse.json(
        { error: 'Only unused coupons can be deleted. Deactivate this coupon instead.' },
        { status: 409 }
      );
    }

    await queryDb(`DELETE FROM public.coupons WHERE id = $1;`, [id]);
    await logAdminAudit({
      adminId: auth.user.id,
      action: 'coupon_deleted',
      entityType: 'coupons',
      entityId: id,
      oldValue: existing,
      newValue: null,
      ip,
    });

    return NextResponse.json({ success: true });
  } catch (err) {
    console.error('[Admin Coupon DELETE Error]', err);
    return NextResponse.json({ error: 'Unable to delete coupon.' }, { status: 500 });
  }
}
