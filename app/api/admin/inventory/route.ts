import { NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { requireAdminApi, requireRecentAuth, logAdminAudit } from '@/lib/admin-auth';
import { getDbPool, queryDb } from '@/lib/db';
import { getAllSettingsForAdmin } from '@/lib/settings';
import { stockAdjustmentSchema, computeNextStock } from '@/lib/admin-part-a';

export async function GET(request: Request) {
  const auth = await requireAdminApi(request);
  if (!auth.authorized) {
    return NextResponse.json(
      { error: auth.errorResponse.error },
      { status: auth.errorResponse.status }
    );
  }

  try {
    const { settings } = await getAllSettingsForAdmin();
    const productsRes = await queryDb(
      `SELECT id, slug, name, category, stock_quantity, is_active, updated_at
       FROM public.products
       WHERE deleted_at IS NULL
       ORDER BY stock_quantity ASC, name ASC;`
    );

    let movements: unknown[] = [];
    let movementsAvailable = true;
    try {
      const movRes = await queryDb(
        `SELECT m.id, m.product_id, p.name AS product_name, p.slug AS product_slug,
                m.delta, m.previous_stock, m.new_stock, m.reason, m.admin_id, m.created_at
         FROM public.inventory_movements m
         LEFT JOIN public.products p ON p.id = m.product_id
         ORDER BY m.created_at DESC
         LIMIT 50;`
      );
      movements = movRes.rows;
    } catch {
      movementsAvailable = false;
    }

    return NextResponse.json({
      products: productsRes.rows,
      movements,
      movementsAvailable,
      lowStockThreshold: settings.low_stock_threshold,
    });
  } catch (err) {
    console.error('[Admin Inventory GET Error]', err);
    return NextResponse.json({ error: 'Unable to load inventory.' }, { status: 500 });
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
      { error: 'Recent MFA verification required to adjust stock.', code: 'mfa_challenge_required' },
      { status: 403 }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON request payload.' }, { status: 400 });
  }

  const parsed = stockAdjustmentSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0].message, issues: parsed.error.issues },
      { status: 400 }
    );
  }

  const { product_id, delta, reason } = parsed.data;
  const ip = request.headers.get('x-forwarded-for') || null;
  const pool = getDbPool();
  const client = await pool.connect();

  try {
    await client.query('BEGIN');

    const lockRes = await client.query<{
      id: string;
      slug: string;
      name: string;
      stock_quantity: number;
    }>(
      `SELECT id, slug, name, stock_quantity
       FROM public.products
       WHERE id = $1 AND deleted_at IS NULL
       FOR UPDATE;`,
      [product_id]
    );

    if (lockRes.rows.length === 0) {
      await client.query('ROLLBACK');
      return NextResponse.json({ error: 'Product not found.' }, { status: 404 });
    }

    const current = lockRes.rows[0];
    const nextCheck = computeNextStock(current.stock_quantity, delta);
    if (!nextCheck.valid) {
      await client.query('ROLLBACK');
      return NextResponse.json({ error: nextCheck.error }, { status: 400 });
    }

    const updateRes = await client.query(
      `UPDATE public.products
       SET stock_quantity = $1, updated_at = now()
       WHERE id = $2
       RETURNING id, slug, name, category, stock_quantity, is_active, updated_at;`,
      [nextCheck.nextStock, product_id]
    );

    const movRes = await client.query(
      `INSERT INTO public.inventory_movements
         (product_id, delta, previous_stock, new_stock, reason, admin_id)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING id, product_id, delta, previous_stock, new_stock, reason, admin_id, created_at;`,
      [product_id, delta, current.stock_quantity, nextCheck.nextStock, reason, auth.user.id]
    );

    await client.query('COMMIT');

    await logAdminAudit({
      adminId: auth.user.id,
      action: 'inventory_stock_adjusted',
      entityType: 'products',
      entityId: product_id,
      oldValue: { stock_quantity: current.stock_quantity },
      newValue: { stock_quantity: nextCheck.nextStock, delta, reason },
      ip,
    });

    try {
      revalidatePath('/', 'layout');
      revalidatePath('/shop');
      revalidatePath(`/products/${current.slug}`);
      revalidatePath('/admin');
      revalidatePath('/admin/inventory');
      revalidatePath('/admin/products');
    } catch {}

    return NextResponse.json({
      success: true,
      product: updateRes.rows[0],
      movement: {
        ...movRes.rows[0],
        product_name: current.name,
        product_slug: current.slug,
      },
    });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    console.error('[Admin Inventory POST Error]', err);
    return NextResponse.json(
      {
        error:
          'Unable to adjust stock. Make sure migration 20261230010000_admin_part_a_schema.sql has been applied.',
      },
      { status: 500 }
    );
  } finally {
    client.release();
  }
}
