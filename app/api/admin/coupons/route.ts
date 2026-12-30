import { NextResponse } from 'next/server';
import { requireAdminApi, requireRecentAuth, logAdminAudit } from '@/lib/admin-auth';
import { queryDb } from '@/lib/db';
import { createCouponSchema } from '@/lib/admin-part-a';

export async function GET(request: Request) {
  const auth = await requireAdminApi(request);
  if (!auth.authorized) {
    return NextResponse.json(
      { error: auth.errorResponse.error },
      { status: auth.errorResponse.status }
    );
  }

  try {
    const res = await queryDb(
      `SELECT c.*,
              COALESCE((SELECT COUNT(*)::int FROM public.coupon_redemptions cr WHERE cr.coupon_id = c.id), 0) AS redemption_count
       FROM public.coupons c
       ORDER BY c.created_at DESC;`
    );
    return NextResponse.json({ coupons: res.rows });
  } catch (err) {
    console.error('[Admin Coupons GET Error]', err);
    return NextResponse.json({ error: 'Unable to fetch coupons.' }, { status: 500 });
  }
}

export async function POST(request: Request) {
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
      { error: 'Recent MFA verification required to create coupons.', code: 'mfa_challenge_required' },
      { status: 403 }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON request payload.' }, { status: 400 });
  }

  const parsed = createCouponSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0].message, issues: parsed.error.issues },
      { status: 400 }
    );
  }

  const data = parsed.data;
  const ip = request.headers.get('x-forwarded-for') || null;

  try {
    const dup = await queryDb(`SELECT id FROM public.coupons WHERE upper(code) = $1 LIMIT 1;`, [
      data.code,
    ]);
    if (dup.rows.length > 0) {
      return NextResponse.json(
        { error: `Coupon "${data.code}" already exists.` },
        { status: 409 }
      );
    }

    const insertRes = await queryDb(
      `INSERT INTO public.coupons (
        code,
        discount_type,
        discount_value,
        min_order_value,
        max_discount,
        usage_limit,
        per_customer_limit,
        applicable_product_ids,
        first_order_only,
        is_active,
        starts_at,
        expires_at
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
      RETURNING *;`,
      [
        data.code,
        data.discount_type,
        data.discount_value,
        data.min_order_value ?? 0,
        data.max_discount ?? null,
        data.usage_limit ?? null,
        data.per_customer_limit ?? null,
        data.applicable_product_ids ?? null,
        data.first_order_only ?? false,
        data.is_active ?? true,
        new Date(data.starts_at).toISOString(),
        data.expires_at ? new Date(data.expires_at).toISOString() : null,
      ]
    );

    const coupon = insertRes.rows[0];
    await logAdminAudit({
      adminId: auth.user.id,
      action: 'coupon_created',
      entityType: 'coupons',
      entityId: coupon.id,
      newValue: coupon,
      ip,
    });

    return NextResponse.json({ success: true, coupon: { ...coupon, redemption_count: 0 } }, { status: 201 });
  } catch (err) {
    console.error('[Admin Coupons POST Error]', err);
    return NextResponse.json(
      { error: 'Unable to create coupon. Confirm pending admin migration has been applied.' },
      { status: 500 }
    );
  }
}
