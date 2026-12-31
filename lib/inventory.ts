import 'server-only';
import { queryDb } from '@/lib/db';

export interface StockAdjustmentItem {
  slug: string;
  quantity: number;
}

export interface StockDecrementResult {
  success: boolean;
  updated: number;
  shortages: StockAdjustmentItem[];
}

/**
 * Single conditional stock decrement after payment confirmation.
 * Runs `stock_quantity = stock_quantity - $1 WHERE stock_quantity >= $1` so stock
 * can NEVER go negative under concurrency.
 * Items that affect 0 rows are reported in `shortages` for durable audit logging
 * (`stock_shortage_after_payment`) and manual admin review.
 *
 * TODO (Phase 3B): Wire short-lived `public.inventory_reservations` holds at checkout
 * so stock is reserved before payment capture.
 */
export async function decrementProductStock(
  items: StockAdjustmentItem[]
): Promise<StockDecrementResult> {
  if (!items || items.length === 0) {
    return { success: true, updated: 0, shortages: [] };
  }

  let updatedCount = 0;
  const shortages: StockAdjustmentItem[] = [];

  for (const item of items) {
    if (!Number.isInteger(item.quantity) || item.quantity <= 0) continue;
    try {
      const res = await queryDb(
        `UPDATE public.products
         SET stock_quantity = stock_quantity - $1,
             updated_at = NOW()
         WHERE slug = $2
           AND stock_quantity >= $1
         RETURNING id, stock_quantity;`,
        [item.quantity, item.slug]
      );
      if (res.rowCount && res.rowCount > 0) {
        updatedCount += res.rowCount;
      } else {
        shortages.push({ slug: item.slug, quantity: item.quantity });
      }
    } catch (dbErr) {
      console.error('[Inventory] Conditional stock decrement failed:', dbErr);
      shortages.push({ slug: item.slug, quantity: item.quantity });
    }
  }

  return {
    success: shortages.length === 0,
    updated: updatedCount,
    shortages,
  };
}
