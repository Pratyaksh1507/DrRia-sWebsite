import React from 'react';
import { requireAdmin } from '@/lib/admin-auth';
import { queryDb } from '@/lib/db';
import { getAllSettingsForAdmin } from '@/lib/settings';
import AdminInventoryManager, {
  type InventoryProductRow,
  type InventoryMovementRow,
} from '@/components/admin/AdminInventoryManager';

export const instant = false;

export default async function AdminInventoryPage() {
  await requireAdmin();

  const { settings } = await getAllSettingsForAdmin();
  let products: InventoryProductRow[] = [];
  let movements: InventoryMovementRow[] = [];
  let movementsAvailable = true;
  let loadError: string | null = null;

  try {
    const colProbe = await queryDb<{ has_payment_status: boolean }>(
      `SELECT EXISTS(
         SELECT 1 FROM information_schema.columns
         WHERE table_schema = 'public' AND table_name = 'orders' AND column_name = 'payment_status'
       ) AS has_payment_status;`
    );
    const hasPaymentStatus = Boolean(colProbe.rows[0]?.has_payment_status);

    const [prodRes, salesRes] = await Promise.all([
      queryDb<{
        id: string;
        slug: string;
        name: string;
        category: string;
        stock_quantity: number;
        is_active: boolean;
        updated_at: Date | string;
      }>(
        `SELECT id, slug, name, category, stock_quantity, is_active, updated_at
         FROM public.products
         WHERE deleted_at IS NULL
         ORDER BY stock_quantity ASC, name ASC;`
      ),
      queryDb<{ product_slug: string; units_sold_30d: number }>(
        hasPaymentStatus
          ? `SELECT oi.product_slug, COALESCE(SUM(oi.quantity), 0)::int AS units_sold_30d
             FROM public.order_items oi
             INNER JOIN public.orders o ON o.id = oi.order_id
             WHERE o.payment_status = 'paid'
               AND o.fulfilment_status <> 'cancelled'
               AND o.created_at >= NOW() - INTERVAL '30 days'
             GROUP BY oi.product_slug;`
          : `SELECT oi.product_slug, COALESCE(SUM(oi.quantity), 0)::int AS units_sold_30d
             FROM public.order_items oi
             INNER JOIN public.orders o ON o.id = oi.order_id
             WHERE o.status IN ('paid', 'processing', 'shipped', 'delivered')
               AND o.created_at >= NOW() - INTERVAL '30 days'
             GROUP BY oi.product_slug;`
      ).catch(() => ({ rows: [] as { product_slug: string; units_sold_30d: number }[] })),
    ]);

    const soldBySlug = new Map<string, number>();
    for (const s of salesRes.rows) {
      soldBySlug.set(s.product_slug, Number(s.units_sold_30d || 0));
    }

    products = prodRes.rows.map((r) => ({
      ...r,
      units_sold_30d: soldBySlug.get(r.slug) ?? 0,
      updated_at:
        r.updated_at instanceof Date ? r.updated_at.toISOString() : String(r.updated_at),
    }));
  } catch (err) {
    console.error('[AdminInventoryPage] Failed to load products:', err);
    loadError = 'Unable to load inventory products right now.';
  }

  try {
    const movRes = await queryDb<{
      id: string;
      product_id: string;
      product_name: string | null;
      product_slug: string | null;
      delta: number;
      previous_stock: number;
      new_stock: number;
      reason: string;
      admin_id: string | null;
      created_at: Date | string;
    }>(
      `SELECT m.id, m.product_id, p.name AS product_name, p.slug AS product_slug,
              m.delta, m.previous_stock, m.new_stock, m.reason, m.admin_id, m.created_at
       FROM public.inventory_movements m
       LEFT JOIN public.products p ON p.id = m.product_id
       ORDER BY m.created_at DESC
       LIMIT 50;`
    );
    movements = movRes.rows.map((m) => ({
      ...m,
      created_at:
        m.created_at instanceof Date ? m.created_at.toISOString() : String(m.created_at),
    }));
  } catch {
    movementsAvailable = false;
  }

  return (
    <AdminInventoryManager
      initialProducts={products}
      initialMovements={movements}
      initialMovementsAvailable={movementsAvailable}
      lowStockThreshold={settings.low_stock_threshold}
      initialError={loadError}
    />
  );
}
