import { cache } from 'react';
import { queryDb } from '@/lib/db';
import { getAllSettingsForAdmin } from '@/lib/settings';

export interface AdminNavBadges {
  ordersPendingApproval: number;
  lowOrOutStock: number;
  pendingReviews: number;
}

/**
 * Per-request deduplicated loader for subtle live badge counts in AdminSidebarNav.
 * Gracefully degrades to 0s if DB/migrations aren't ready yet.
 */
export const getAdminNavBadges = cache(async (): Promise<AdminNavBadges> => {
  const badges: AdminNavBadges = {
    ordersPendingApproval: 0,
    lowOrOutStock: 0,
    pendingReviews: 0,
  };

  try {
    const { settings } = await getAllSettingsForAdmin();
    const res = await queryDb<{
      has_approval_status: boolean;
      low_stock: number;
      pending_reviews: number;
    }>(
      `SELECT
         EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='orders' AND column_name='approval_status') AS has_approval_status,
         (SELECT COUNT(*)::int FROM public.products WHERE deleted_at IS NULL AND stock_quantity <= $1) AS low_stock,
         COALESCE((SELECT COUNT(*)::int FROM public.product_reviews WHERE status = 'pending'), 0) AS pending_reviews;`,
      [settings.low_stock_threshold]
    );

    const row = res.rows[0];
    if (row) {
      badges.lowOrOutStock = row.low_stock ?? 0;
      badges.pendingReviews = row.pending_reviews ?? 0;
      const ordRes = await queryDb<{ cnt: number }>(
        row.has_approval_status
          ? `SELECT COUNT(*)::int AS cnt FROM public.orders WHERE payment_status = 'paid' AND approval_status = 'pending' AND fulfilment_status <> 'cancelled';`
          : `SELECT COUNT(*)::int AS cnt FROM public.orders WHERE status = 'paid';`
      );
      badges.ordersPendingApproval = ordRes.rows[0]?.cnt ?? 0;
    }
  } catch {
    // Non-fatal: nav still renders cleanly without counts
  }

  return badges;
});
