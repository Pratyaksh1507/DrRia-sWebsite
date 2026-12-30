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
    const prodRes = await queryDb<{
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
    );
    products = prodRes.rows.map((r) => ({
      ...r,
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
