import React from 'react';
import { requireAdmin } from '@/lib/admin-auth';
import { queryDb } from '@/lib/db';
import AdminAnalyticsView, {
  type CategorySalesRow,
  type CustomerRepeatStats,
  type OrderFunnelCounts,
  type ProductSalesRow,
  type StateSalesRow,
} from '@/components/admin/AdminAnalyticsView';

export const instant = false;

export default async function AdminAnalyticsPage() {
  await requireAdmin();

  let topProducts: ProductSalesRow[] = [];
  let categories: CategorySalesRow[] = [];
  let states: StateSalesRow[] = [];
  const funnel: OrderFunnelCounts = {
    created: 0,
    paid: 0,
    approved: 0,
    shipped: 0,
    delivered: 0,
    cancelled: 0,
  };
  const buyers: CustomerRepeatStats = {
    totalBuyers: 0,
    repeatBuyers: 0,
    newBuyers: 0,
  };
  let totalPaidRevenuePaise = 0;
  let totalPaidUnits = 0;
  let hasPhase3a = false;
  let loadError: string | null = null;

  try {
    const probe = await queryDb<{
      has_total_paise: boolean;
      has_pos_state: boolean;
    }>(`
      SELECT
        EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'orders' AND column_name = 'total_paise') AS has_total_paise,
        EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'orders' AND column_name = 'place_of_supply_state') AS has_pos_state;
    `);
    hasPhase3a = Boolean(probe.rows[0]?.has_total_paise);
    const hasPosState = Boolean(probe.rows[0]?.has_pos_state);

    const paidFilter = hasPhase3a
      ? `o.payment_status = 'paid' AND o.fulfilment_status <> 'cancelled'`
      : `o.status IN ('paid', 'processing', 'shipped', 'delivered')`;
    const orderTotalExpr = hasPhase3a ? `COALESCE(o.total_paise, 0)` : `(COALESCE(o.total, 0)::bigint * 100)`;
    const lineTotalExpr = hasPhase3a
      ? `COALESCE(NULLIF(oi.line_total_paise, 0), (COALESCE(oi.unit_price, 0)::bigint * 100) * oi.quantity)`
      : `((COALESCE(oi.unit_price, 0)::bigint * 100) * oi.quantity)`;
    const stateExpr = hasPosState
      ? `COALESCE(NULLIF(TRIM(o.place_of_supply_state), ''), NULLIF(TRIM(o.address_snapshot->>'state'), ''), 'Unspecified')`
      : `COALESCE(NULLIF(TRIM(o.address_snapshot->>'state'), ''), 'Unspecified')`;

    const [funnelRes, productRes, stateRes, buyerRes] = await Promise.all([
      queryDb<{
        created_cnt: number;
        paid_cnt: number;
        approved_cnt: number;
        shipped_cnt: number;
        delivered_cnt: number;
        cancelled_cnt: number;
        paid_revenue_paise: string | number;
      }>(
        hasPhase3a
          ? `SELECT
               COUNT(*)::int AS created_cnt,
               COUNT(*) FILTER (WHERE payment_status = 'paid')::int AS paid_cnt,
               COUNT(*) FILTER (WHERE approval_status = 'approved')::int AS approved_cnt,
               COUNT(*) FILTER (WHERE fulfilment_status IN ('shipped', 'delivered'))::int AS shipped_cnt,
               COUNT(*) FILTER (WHERE fulfilment_status = 'delivered')::int AS delivered_cnt,
               COUNT(*) FILTER (WHERE fulfilment_status = 'cancelled')::int AS cancelled_cnt,
               COALESCE(SUM(total_paise) FILTER (WHERE payment_status = 'paid' AND fulfilment_status <> 'cancelled'), 0)::bigint AS paid_revenue_paise
             FROM public.orders;`
          : `SELECT
               COUNT(*)::int AS created_cnt,
               COUNT(*) FILTER (WHERE status IN ('paid', 'processing', 'shipped', 'delivered'))::int AS paid_cnt,
               COUNT(*) FILTER (WHERE status IN ('processing', 'shipped', 'delivered'))::int AS approved_cnt,
               COUNT(*) FILTER (WHERE status IN ('shipped', 'delivered'))::int AS shipped_cnt,
               COUNT(*) FILTER (WHERE status = 'delivered')::int AS delivered_cnt,
               COUNT(*) FILTER (WHERE status = 'cancelled')::int AS cancelled_cnt,
               COALESCE(SUM(total::bigint * 100) FILTER (WHERE status IN ('paid', 'processing', 'shipped', 'delivered')), 0)::bigint AS paid_revenue_paise
             FROM public.orders;`
      ),
      queryDb<{
        product_slug: string;
        product_name: string;
        category: string;
        units_sold: number;
        revenue_paise: string | number;
      }>(
        `SELECT
           oi.product_slug,
           MAX(oi.product_name) AS product_name,
           COALESCE(MAX(p.category), 'uncategorized') AS category,
           COALESCE(SUM(oi.quantity), 0)::int AS units_sold,
           COALESCE(SUM(${lineTotalExpr}), 0)::bigint AS revenue_paise
         FROM public.order_items oi
         INNER JOIN public.orders o ON o.id = oi.order_id
         LEFT JOIN public.products p ON p.slug = oi.product_slug
         WHERE ${paidFilter}
         GROUP BY oi.product_slug
         ORDER BY revenue_paise DESC, units_sold DESC
         LIMIT 12;`
      ),
      queryDb<{
        state_name: string;
        orders_count: number;
        revenue_paise: string | number;
      }>(
        `SELECT
           ${stateExpr} AS state_name,
           COUNT(*)::int AS orders_count,
           COALESCE(SUM(${orderTotalExpr}), 0)::bigint AS revenue_paise
         FROM public.orders o
         WHERE ${paidFilter}
         GROUP BY state_name
         ORDER BY revenue_paise DESC, orders_count DESC
         LIMIT 10;`
      ),
      queryDb<{
        total_buyers: number;
        repeat_buyers: number;
      }>(
        `SELECT
           COUNT(*)::int AS total_buyers,
           COUNT(*) FILTER (WHERE ord_count >= 2)::int AS repeat_buyers
         FROM (
           SELECT o.user_id, COUNT(*)::int AS ord_count
           FROM public.orders o
           WHERE o.user_id IS NOT NULL AND ${paidFilter}
           GROUP BY o.user_id
         ) t;`
      ),
    ]);

    const f = funnelRes.rows[0];
    if (f) {
      funnel.created = Number(f.created_cnt || 0);
      funnel.paid = Number(f.paid_cnt || 0);
      funnel.approved = Number(f.approved_cnt || 0);
      funnel.shipped = Number(f.shipped_cnt || 0);
      funnel.delivered = Number(f.delivered_cnt || 0);
      funnel.cancelled = Number(f.cancelled_cnt || 0);
      totalPaidRevenuePaise = Number(f.paid_revenue_paise || 0);
    }

    topProducts = productRes.rows.map((r) => ({
      product_slug: r.product_slug,
      product_name: r.product_name,
      category: r.category || 'uncategorized',
      units_sold: Number(r.units_sold || 0),
      revenue_paise: Number(r.revenue_paise || 0),
    }));

    const catMap = new Map<string, CategorySalesRow>();
    for (const p of topProducts) {
      totalPaidUnits += p.units_sold;
      const existing = catMap.get(p.category) || {
        category: p.category,
        units_sold: 0,
        revenue_paise: 0,
      };
      existing.units_sold += p.units_sold;
      existing.revenue_paise += p.revenue_paise;
      catMap.set(p.category, existing);
    }
    categories = [...catMap.values()].sort((a, b) => b.revenue_paise - a.revenue_paise);

    states = stateRes.rows.map((s) => ({
      state: s.state_name,
      orders_count: Number(s.orders_count || 0),
      revenue_paise: Number(s.revenue_paise || 0),
    }));

    const b = buyerRes.rows[0];
    if (b) {
      buyers.totalBuyers = Number(b.total_buyers || 0);
      buyers.repeatBuyers = Number(b.repeat_buyers || 0);
      buyers.newBuyers = Math.max(0, buyers.totalBuyers - buyers.repeatBuyers);
    }
  } catch (err) {
    console.error('[AdminAnalyticsPage] Failed to load analytics:', err);
    loadError = 'Unable to load analytics from the database right now.';
  }

  return (
    <AdminAnalyticsView
      topProducts={topProducts}
      categories={categories}
      states={states}
      funnel={funnel}
      buyers={buyers}
      totalPaidRevenuePaise={totalPaidRevenuePaise}
      totalPaidUnits={totalPaidUnits}
      hasPhase3a={hasPhase3a}
      loadError={loadError}
    />
  );
}
