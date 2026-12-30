import { formatAuditEntry, type FormattedAuditEntry, type RawAuditEntry } from './audit-format.ts';

export type DashboardRangeDays = 7 | 30 | 90;

export function parseRangeDays(raw?: string | null): DashboardRangeDays {
  if (raw === '7') return 7;
  if (raw === '90') return 90;
  return 30;
}

export interface DailyMetricPoint {
  date: string; // YYYY-MM-DD (IST)
  label: string; // e.g. "30 Dec"
  users: number;
  usersCumulative: number;
  revenuePaise: number;
  revenue: number; // whole/display rupees
  orders: number;
}

export interface PeriodComparison {
  current: number;
  previous: number;
  delta: number;
  label: string;
}

export interface ActionQueueItem {
  id: string;
  severity: 'urgent' | 'warning' | 'info';
  title: string;
  detail: string;
  count: number;
  href: string;
  ctaLabel: string;
}

export interface CatalogueHealthBreakdown {
  activeHealthy: number;
  lowStock: number;
  outOfStock: number;
  inactiveDraft: number;
  totalProducts: number;
  activeCoupons: number;
  totalUsers: number;
  lowStockThreshold: number;
}

export interface DashboardAuditItem extends FormattedAuditEntry {
  id: string;
  action: string;
  entity_type: string;
  entity_id: string;
  created_at: string;
}

export interface AdminDashboardData {
  rangeDays: DashboardRangeDays;
  activeProducts: number;
  inactiveProducts: number;
  lowStockCount: number;
  outOfStockCount: number;
  taxUnverifiedCount: number;
  pendingApprovalOrders: number;
  pendingReviewsCount: number;
  cancelledPaidAlerts: number;
  shortageAlerts: number;
  totalUsers: number;
  ordersCount: number;
  paidOrdersCount: number;
  revenuePaise: number;
  revenueRupees: number;
  aovPaise: number;
  usersComparison: PeriodComparison;
  revenueComparison: PeriodComparison;
  ordersComparison: PeriodComparison;
  dailySeries: DailyMetricPoint[];
  health: CatalogueHealthBreakdown;
  actionQueue: ActionQueueItem[];
  recentAudits: DashboardAuditItem[];
  pendingMigrations: string[];
  dbError: string | null;
}

export function computePeriodComparison(
  current: number,
  previous: number,
  rangeDays: DashboardRangeDays,
  format: 'count' | 'currency' = 'count'
): PeriodComparison {
  const delta = current - previous;
  let label = `No change vs prior ${rangeDays}d`;
  if (delta > 0) {
    label =
      format === 'currency'
        ? `+₹${Math.round(delta / 100).toLocaleString('en-IN')} vs prior ${rangeDays}d`
        : `+${delta.toLocaleString('en-IN')} vs prior ${rangeDays}d`;
  } else if (delta < 0) {
    const abs = Math.abs(delta);
    label =
      format === 'currency'
        ? `-₹${Math.round(abs / 100).toLocaleString('en-IN')} vs prior ${rangeDays}d`
        : `-${abs.toLocaleString('en-IN')} vs prior ${rangeDays}d`;
  }
  return { current, previous, delta, label };
}

export function computeAovPaise(revenuePaise: number, paidOrdersCount: number): number {
  if (!Number.isFinite(revenuePaise) || revenuePaise <= 0 || paidOrdersCount <= 0) {
    return 0;
  }
  return Math.floor(revenuePaise / paidOrdersCount + 0.5);
}

export function buildActionQueue(counts: {
  cancelledPaidAlerts: number;
  shortageAlerts: number;
  pendingApprovalOrders: number;
  outOfStockCount: number;
  lowStockCount: number;
  lowStockThreshold: number;
  taxUnverifiedCount: number;
  pendingReviewsCount: number;
  inactiveProducts: number;
  pendingMigrations: string[];
}): ActionQueueItem[] {
  const items: ActionQueueItem[] = [];

  if (counts.cancelledPaidAlerts > 0) {
    items.push({
      id: 'cancelled-paid',
      severity: 'urgent',
      title: 'Late payment on cancelled order',
      detail: 'Verify refund review immediately; order stayed cancelled.',
      count: counts.cancelledPaidAlerts,
      href: '/admin/audit?action=payment_on_cancelled_order',
      ctaLabel: 'Review alert',
    });
  }

  if (counts.shortageAlerts > 0) {
    items.push({
      id: 'stock-shortage',
      severity: 'urgent',
      title: 'Stock shortage after payment',
      detail: 'Customer paid while stock hit 0. Confirm restock or refund.',
      count: counts.shortageAlerts,
      href: '/admin/audit?action=stock_shortage_after_payment',
      ctaLabel: 'Review alert',
    });
  }

  if (counts.pendingApprovalOrders > 0) {
    items.push({
      id: 'pending-approval',
      severity: 'urgent',
      title: 'Paid orders awaiting confirmation',
      detail: 'Review and approve paid orders before packing.',
      count: counts.pendingApprovalOrders,
      href: '/admin/orders',
      ctaLabel: 'Open orders',
    });
  }

  if (counts.outOfStockCount > 0) {
    items.push({
      id: 'out-of-stock',
      severity: 'warning',
      title: 'Out-of-stock products',
      detail: 'These products cannot be ordered until restocked.',
      count: counts.outOfStockCount,
      href: '/admin/inventory',
      ctaLabel: 'Adjust stock',
    });
  }

  if (counts.lowStockCount > 0) {
    items.push({
      id: 'low-stock',
      severity: 'warning',
      title: `Low-stock products (≤ ${counts.lowStockThreshold} units)`,
      detail: 'Consider replenishing soon to avoid stockouts.',
      count: counts.lowStockCount,
      href: '/admin/inventory',
      ctaLabel: 'View stock',
    });
  }

  if (counts.taxUnverifiedCount > 0) {
    items.push({
      id: 'tax-unverified',
      severity: 'warning',
      title: 'Products missing verified GST / HSN',
      detail: 'Confirm tax rates with the accountant before Phase 3B launch.',
      count: counts.taxUnverifiedCount,
      href: '/admin/products',
      ctaLabel: 'Check products',
    });
  }

  if (counts.pendingReviewsCount > 0) {
    items.push({
      id: 'pending-reviews',
      severity: 'warning',
      title: 'Customer reviews pending moderation',
      detail: 'Approve or reject submitted reviews before they appear publicly.',
      count: counts.pendingReviewsCount,
      href: '/admin/reviews',
      ctaLabel: 'Moderate',
    });
  }

  if (counts.inactiveProducts > 0) {
    items.push({
      id: 'draft-products',
      severity: 'info',
      title: 'Draft / unpublished products',
      detail: 'Complete real images, ingredients, and pricing before publishing.',
      count: counts.inactiveProducts,
      href: '/admin/products',
      ctaLabel: 'Edit drafts',
    });
  }

  if (counts.pendingMigrations.length > 0) {
    items.push({
      id: 'pending-migrations',
      severity: 'info',
      title: 'Pending database migrations',
      detail: counts.pendingMigrations.join(', '),
      count: counts.pendingMigrations.length,
      href: '/admin/security',
      ctaLabel: 'View status',
    });
  }

  return items;
}

export type QueryFn = <T extends Record<string, unknown> = Record<string, unknown>>(
  sql: string,
  params?: unknown[]
) => Promise<{ rows: T[] }>;

/**
 * Deep loader module for /admin home.
 * Parallelizes independent SQL queries into 2 batches so pool contention stays low
 * on serverless Postgres (max: 2 connections).
 */
export async function loadAdminDashboard(
  rangeDays: DashboardRangeDays,
  lowStockThreshold: number,
  queryFn: QueryFn
): Promise<AdminDashboardData> {
  const result: AdminDashboardData = {
    rangeDays,
    activeProducts: 0,
    inactiveProducts: 0,
    lowStockCount: 0,
    outOfStockCount: 0,
    taxUnverifiedCount: 0,
    pendingApprovalOrders: 0,
    pendingReviewsCount: 0,
    cancelledPaidAlerts: 0,
    shortageAlerts: 0,
    totalUsers: 0,
    ordersCount: 0,
    paidOrdersCount: 0,
    revenuePaise: 0,
    revenueRupees: 0,
    aovPaise: 0,
    usersComparison: computePeriodComparison(0, 0, rangeDays, 'count'),
    revenueComparison: computePeriodComparison(0, 0, rangeDays, 'currency'),
    ordersComparison: computePeriodComparison(0, 0, rangeDays, 'count'),
    dailySeries: [],
    health: {
      activeHealthy: 0,
      lowStock: 0,
      outOfStock: 0,
      inactiveDraft: 0,
      totalProducts: 0,
      activeCoupons: 0,
      totalUsers: 0,
      lowStockThreshold,
    },
    actionQueue: [],
    recentAudits: [],
    pendingMigrations: [],
    dbError: null,
  };

  try {
    // Batch 1 (parallel): schema probes + aggregate counts + product/order/user/audit snapshot
    const [probeRes, summaryRes] = await Promise.all([
      queryFn<{
        has_app_settings: boolean;
        has_inventory_movements: boolean;
        has_tax_verified: boolean;
        has_total_paise: boolean;
        has_approval_status: boolean;
        has_product_reviews: boolean;
      }>(`
        SELECT
          to_regclass('public.app_settings') IS NOT NULL AS has_app_settings,
          to_regclass('public.inventory_movements') IS NOT NULL AS has_inventory_movements,
          EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='products' AND column_name='tax_verified') AS has_tax_verified,
          EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='orders' AND column_name='total_paise') AS has_total_paise,
          EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='orders' AND column_name='approval_status') AS has_approval_status,
          to_regclass('public.product_reviews') IS NOT NULL AS has_product_reviews;
      `),
      queryFn<{
        total_products: number;
        active_products: number;
        inactive_products: number;
        low_stock_count: number;
        out_of_stock_count: number;
        active_healthy_count: number;
        total_users: number;
        active_coupons: number;
        cancelled_paid_alerts: number;
        shortage_alerts: number;
      }>(
        `SELECT
           (SELECT COUNT(*)::int FROM public.products WHERE deleted_at IS NULL) AS total_products,
           (SELECT COUNT(*)::int FROM public.products WHERE deleted_at IS NULL AND is_active = true) AS active_products,
           (SELECT COUNT(*)::int FROM public.products WHERE deleted_at IS NULL AND is_active = false) AS inactive_products,
           (SELECT COUNT(*)::int FROM public.products WHERE deleted_at IS NULL AND stock_quantity > 0 AND stock_quantity <= $1) AS low_stock_count,
           (SELECT COUNT(*)::int FROM public.products WHERE deleted_at IS NULL AND stock_quantity = 0) AS out_of_stock_count,
           (SELECT COUNT(*)::int FROM public.products WHERE deleted_at IS NULL AND is_active = true AND stock_quantity > $1) AS active_healthy_count,
           (SELECT COUNT(*)::int FROM auth.users) AS total_users,
           COALESCE((SELECT COUNT(*)::int FROM public.coupons WHERE is_active = true), 0) AS active_coupons,
           COALESCE((SELECT COUNT(*)::int FROM public.audit_logs WHERE action = 'payment_on_cancelled_order'), 0) AS cancelled_paid_alerts,
           COALESCE((SELECT COUNT(*)::int FROM public.audit_logs WHERE action = 'stock_shortage_after_payment'), 0) AS shortage_alerts;`,
        [lowStockThreshold]
      ),
    ]);

    const probes = probeRes.rows[0];
    const summary = summaryRes.rows[0];

    if (probes) {
      if (!probes.has_app_settings || !probes.has_inventory_movements) {
        result.pendingMigrations.push('20261230010000_admin_part_a_schema.sql');
      }
      if (!probes.has_tax_verified) {
        result.pendingMigrations.push('20261230020000_phase2_6_product_defaults_and_tax_verified.sql');
      }
      if (!probes.has_total_paise || !probes.has_approval_status) {
        result.pendingMigrations.push('20261230040000_phase3a_order_model_foundation.sql');
      }
    }

    if (summary) {
      result.activeProducts = summary.active_products;
      result.inactiveProducts = summary.inactive_products;
      result.lowStockCount = summary.low_stock_count;
      result.outOfStockCount = summary.out_of_stock_count;
      result.totalUsers = summary.total_users;
      result.cancelledPaidAlerts = summary.cancelled_paid_alerts;
      result.shortageAlerts = summary.shortage_alerts;
      result.health = {
        activeHealthy: summary.active_healthy_count,
        lowStock: summary.low_stock_count,
        outOfStock: summary.out_of_stock_count,
        inactiveDraft: summary.inactive_products,
        totalProducts: summary.total_products,
        activeCoupons: summary.active_coupons,
        totalUsers: summary.total_users,
        lowStockThreshold,
      };
    }

    const revExpr = probes?.has_total_paise
      ? `CASE WHEN total_paise > 0 THEN total_paise ELSE total::bigint * 100 END`
      : `(total::bigint * 100)`;
    const paidFilter = probes?.has_approval_status
      ? `(payment_status = 'paid' OR status IN ('paid','processing','shipped','delivered'))`
      : `status IN ('paid','processing','shipped','delivered')`;
    const pendingApprovalExpr = probes?.has_approval_status
      ? `COUNT(*) FILTER (WHERE payment_status = 'paid' AND approval_status = 'pending' AND fulfilment_status <> 'cancelled')::int`
      : `COUNT(*) FILTER (WHERE status = 'paid')::int`;

    const offsetDays = rangeDays - 1;
    const prevStartDays = rangeDays * 2 - 1;

    // Batch 2 (parallel): order totals + time series (with cumulative users) + audits
    const [orderAndDeltaRes, seriesRes, auditRes] = await Promise.all([
      queryFn<{
        total_orders: number;
        paid_orders: number;
        paid_revenue_paise: string;
        pending_approval: number;
        users_curr: number;
        users_prev: number;
        users_before_range: number;
        orders_curr: number;
        orders_prev: number;
        rev_curr_paise: string;
        rev_prev_paise: string;
      }>(
        `SELECT
           COUNT(*)::int AS total_orders,
           COUNT(*) FILTER (WHERE ${paidFilter})::int AS paid_orders,
           COALESCE(SUM(${revExpr}) FILTER (WHERE ${paidFilter}), 0)::text AS paid_revenue_paise,
           ${pendingApprovalExpr} AS pending_approval,
           (SELECT COUNT(*)::int FROM auth.users WHERE (created_at AT TIME ZONE 'Asia/Kolkata')::date >= (now() AT TIME ZONE 'Asia/Kolkata')::date - $1::int) AS users_curr,
           (SELECT COUNT(*)::int FROM auth.users WHERE (created_at AT TIME ZONE 'Asia/Kolkata')::date BETWEEN (now() AT TIME ZONE 'Asia/Kolkata')::date - $2::int AND (now() AT TIME ZONE 'Asia/Kolkata')::date - ($1::int + 1)) AS users_prev,
           (SELECT COUNT(*)::int FROM auth.users WHERE (created_at AT TIME ZONE 'Asia/Kolkata')::date < (now() AT TIME ZONE 'Asia/Kolkata')::date - $1::int) AS users_before_range,
           COUNT(*) FILTER (WHERE (created_at AT TIME ZONE 'Asia/Kolkata')::date >= (now() AT TIME ZONE 'Asia/Kolkata')::date - $1::int)::int AS orders_curr,
           COUNT(*) FILTER (WHERE (created_at AT TIME ZONE 'Asia/Kolkata')::date BETWEEN (now() AT TIME ZONE 'Asia/Kolkata')::date - $2::int AND (now() AT TIME ZONE 'Asia/Kolkata')::date - ($1::int + 1))::int AS orders_prev,
           COALESCE(SUM(${revExpr}) FILTER (WHERE ${paidFilter} AND (created_at AT TIME ZONE 'Asia/Kolkata')::date >= (now() AT TIME ZONE 'Asia/Kolkata')::date - $1::int), 0)::text AS rev_curr_paise,
           COALESCE(SUM(${revExpr}) FILTER (WHERE ${paidFilter} AND (created_at AT TIME ZONE 'Asia/Kolkata')::date BETWEEN (now() AT TIME ZONE 'Asia/Kolkata')::date - $2::int AND (now() AT TIME ZONE 'Asia/Kolkata')::date - ($1::int + 1)), 0)::text AS rev_prev_paise
         FROM public.orders;`,
        [offsetDays, prevStartDays]
      ),
      queryFn<{
        day: string;
        users_count: number;
        orders_count: number;
        revenue_paise: string;
      }>(
        `WITH days AS (
           SELECT generate_series(
             (now() AT TIME ZONE 'Asia/Kolkata')::date - $1::int,
             (now() AT TIME ZONE 'Asia/Kolkata')::date,
             interval '1 day'
           )::date AS day
         ),
         user_daily AS (
           SELECT (created_at AT TIME ZONE 'Asia/Kolkata')::date AS day, COUNT(*)::int AS cnt
           FROM auth.users
           WHERE (created_at AT TIME ZONE 'Asia/Kolkata')::date >= (now() AT TIME ZONE 'Asia/Kolkata')::date - $1::int
           GROUP BY 1
         ),
         order_daily AS (
           SELECT (created_at AT TIME ZONE 'Asia/Kolkata')::date AS day,
                  COUNT(*)::int AS orders_cnt,
                  COALESCE(SUM(${revExpr}) FILTER (WHERE ${paidFilter}), 0)::bigint AS rev_paise
           FROM public.orders
           WHERE (created_at AT TIME ZONE 'Asia/Kolkata')::date >= (now() AT TIME ZONE 'Asia/Kolkata')::date - $1::int
           GROUP BY 1
         )
         SELECT
           to_char(d.day, 'YYYY-MM-DD') AS day,
           COALESCE(u.cnt, 0)::int AS users_count,
           COALESCE(o.orders_cnt, 0)::int AS orders_count,
           COALESCE(o.rev_paise, 0)::text AS revenue_paise
         FROM days d
         LEFT JOIN user_daily u ON u.day = d.day
         LEFT JOIN order_daily o ON o.day = d.day
         ORDER BY d.day ASC;`,
        [offsetDays]
      ),
      queryFn<RawAuditEntry>(
        `SELECT id, action, entity_type, entity_id, old_value, new_value, created_at
         FROM public.audit_logs
         ORDER BY created_at DESC
         LIMIT 8;`
      ),
    ]);

    // Optional column checks (non-fatal if migration hasn't run yet)
    if (probes?.has_tax_verified) {
      const tvRes = await queryFn<{ cnt: number }>(
        `SELECT COUNT(*)::int AS cnt FROM public.products WHERE deleted_at IS NULL AND tax_verified = false;`
      );
      result.taxUnverifiedCount = tvRes.rows[0]?.cnt ?? 0;
    } else {
      result.taxUnverifiedCount = result.health.totalProducts;
    }

    if (probes?.has_product_reviews) {
      try {
        const revRes = await queryFn<{ cnt: number }>(
          `SELECT COUNT(*)::int AS cnt FROM public.product_reviews WHERE status = 'pending';`
        );
        result.pendingReviewsCount = revRes.rows[0]?.cnt ?? 0;
      } catch {}
    }

    const od = orderAndDeltaRes.rows[0];
    if (od) {
      const paidRevPaise = Number(od.paid_revenue_paise || '0');
      const revCurrPaise = Number(od.rev_curr_paise || '0');
      const revPrevPaise = Number(od.rev_prev_paise || '0');

      result.ordersCount = od.total_orders;
      result.paidOrdersCount = od.paid_orders;
      result.revenuePaise = paidRevPaise;
      result.revenueRupees = Math.round(paidRevPaise / 100);
      result.aovPaise = computeAovPaise(paidRevPaise, od.paid_orders);
      result.pendingApprovalOrders = od.pending_approval;
      result.usersComparison = computePeriodComparison(od.users_curr, od.users_prev, rangeDays, 'count');
      result.revenueComparison = computePeriodComparison(revCurrPaise, revPrevPaise, rangeDays, 'currency');
      result.ordersComparison = computePeriodComparison(od.orders_curr, od.orders_prev, rangeDays, 'count');

      let runningUsers = od.users_before_range;
      result.dailySeries = seriesRes.rows.map((row) => {
        runningUsers += row.users_count;
        const revPaise = Number(row.revenue_paise || '0');
        const parsed = new Date(`${row.day}T00:00:00+05:30`);
        const label = parsed.toLocaleDateString('en-IN', {
          day: 'numeric',
          month: 'short',
          timeZone: 'Asia/Kolkata',
        });
        return {
          date: row.day,
          label,
          users: row.users_count,
          usersCumulative: runningUsers,
          revenuePaise: revPaise,
          revenue: Math.round(revPaise / 100),
          orders: row.orders_count,
        };
      });
    }

    result.recentAudits = auditRes.rows.map((row) => {
      const formatted = formatAuditEntry(row);
      return {
        ...formatted,
        id: row.id,
        action: row.action,
        entity_type: row.entity_type,
        entity_id: row.entity_id,
        created_at:
          row.created_at instanceof Date ? row.created_at.toISOString() : String(row.created_at),
      };
    });

    result.actionQueue = buildActionQueue({
      cancelledPaidAlerts: result.cancelledPaidAlerts,
      shortageAlerts: result.shortageAlerts,
      pendingApprovalOrders: result.pendingApprovalOrders,
      outOfStockCount: result.outOfStockCount,
      lowStockCount: result.lowStockCount,
      lowStockThreshold,
      taxUnverifiedCount: result.taxUnverifiedCount,
      pendingReviewsCount: result.pendingReviewsCount,
      inactiveProducts: result.inactiveProducts,
      pendingMigrations: result.pendingMigrations,
    });
  } catch (err) {
    console.error('[AdminDashboard] Failed to load live dashboard metrics:', err);
    result.dbError = 'Live database metrics could not be loaded right now.';
  }

  return result;
}
