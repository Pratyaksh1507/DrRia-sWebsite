import React from 'react';
import Link from 'next/link';
import { requireAdmin } from '@/lib/admin-auth';
import { queryDb } from '@/lib/db';
import { getAllSettingsForAdmin } from '@/lib/settings';
import { maskSensitiveAuditValue } from '@/lib/admin-part-a';
import AdminDashboardShell from '@/components/admin/AdminDashboardShell';
import AdminDashboardCharts, {
  type DailyMetricPoint,
  type CatalogueHealthBreakdown,
} from '@/components/admin/AdminDashboardCharts';

export const instant = false;

interface RecentAuditRow {
  id: string;
  action: string;
  entity_type: string;
  entity_id: string;
  new_value: unknown;
  created_at: Date | string;
}

export default async function AdminHomePage() {
  const user = await requireAdmin();

  let activeProducts = 0;
  let inactiveProducts = 0;
  let lowStockCount = 0;
  let outOfStockCount = 0;
  let activeHealthyCount = 0;
  let totalProducts = 0;
  let totalUsers = 0;
  let activeCoupons = 0;
  let ordersCount = 0;
  let revenueTotal = 0;
  let dailySeries: DailyMetricPoint[] = [];
  let recentAudits: RecentAuditRow[] = [];
  let dbError: string | null = null;

  const { settings } = await getAllSettingsForAdmin();
  const lowStockThreshold = settings.low_stock_threshold;

  try {
    const productStats = await queryDb<{
      total_count: number;
      active_count: number;
      inactive_count: number;
      low_stock_count: number;
      out_of_stock_count: number;
      active_healthy_count: number;
    }>(
      `SELECT
         COUNT(*)::int AS total_count,
         COUNT(*) FILTER (WHERE is_active = true)::int AS active_count,
         COUNT(*) FILTER (WHERE is_active = false)::int AS inactive_count,
         COUNT(*) FILTER (WHERE stock_quantity > 0 AND stock_quantity <= $1)::int AS low_stock_count,
         COUNT(*) FILTER (WHERE stock_quantity = 0)::int AS out_of_stock_count,
         COUNT(*) FILTER (WHERE is_active = true AND stock_quantity > $1)::int AS active_healthy_count
       FROM public.products
       WHERE deleted_at IS NULL;`,
      [lowStockThreshold]
    );

    if (productStats.rows[0]) {
      totalProducts = productStats.rows[0].total_count;
      activeProducts = productStats.rows[0].active_count;
      inactiveProducts = productStats.rows[0].inactive_count;
      lowStockCount = productStats.rows[0].low_stock_count;
      outOfStockCount = productStats.rows[0].out_of_stock_count;
      activeHealthyCount = productStats.rows[0].active_healthy_count;
    }

    const usersCountRes = await queryDb<{ total_users: number }>(
      `SELECT COUNT(*)::int AS total_users FROM auth.users;`
    );
    totalUsers = usersCountRes.rows[0]?.total_users ?? 0;

    try {
      const couponsRes = await queryDb<{ active_coupons: number }>(
        `SELECT COUNT(*) FILTER (WHERE is_active = true)::int AS active_coupons FROM public.coupons;`
      );
      activeCoupons = couponsRes.rows[0]?.active_coupons ?? 0;
    } catch {}

    const orderStats = await queryDb<{ total_orders: number; total_revenue: number }>(
      `SELECT
         COUNT(*)::int AS total_orders,
         COALESCE(SUM(total) FILTER (WHERE status IN ('paid','processing','shipped','delivered')), 0)::int AS total_revenue
       FROM public.orders;`
    );

    if (orderStats.rows[0]) {
      ordersCount = orderStats.rows[0].total_orders;
      revenueTotal = orderStats.rows[0].total_revenue;
    }

    const seriesRes = await queryDb<{
      day: string;
      users_count: number;
      orders_count: number;
      revenue_total: number;
    }>(
      `WITH days AS (
         SELECT generate_series(
           (now() AT TIME ZONE 'Asia/Kolkata')::date - interval '29 days',
           (now() AT TIME ZONE 'Asia/Kolkata')::date,
           interval '1 day'
         )::date AS day
       ),
       user_daily AS (
         SELECT (created_at AT TIME ZONE 'Asia/Kolkata')::date AS day,
                COUNT(*)::int AS cnt
         FROM auth.users
         WHERE created_at >= now() - interval '31 days'
         GROUP BY 1
       ),
       order_daily AS (
         SELECT (created_at AT TIME ZONE 'Asia/Kolkata')::date AS day,
                COUNT(*)::int AS orders_cnt,
                COALESCE(SUM(total) FILTER (WHERE status IN ('paid','processing','shipped','delivered')), 0)::int AS rev
         FROM public.orders
         WHERE created_at >= now() - interval '31 days'
         GROUP BY 1
       )
       SELECT
         to_char(d.day, 'YYYY-MM-DD') AS day,
         COALESCE(u.cnt, 0)::int AS users_count,
         COALESCE(o.orders_cnt, 0)::int AS orders_count,
         COALESCE(o.rev, 0)::int AS revenue_total
       FROM days d
       LEFT JOIN user_daily u ON u.day = d.day
       LEFT JOIN order_daily o ON o.day = d.day
       ORDER BY d.day ASC;`
    );

    dailySeries = seriesRes.rows.map((row) => {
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
        orders: row.orders_count,
        revenue: row.revenue_total,
      };
    });

    const auditRes = await queryDb<RecentAuditRow>(
      `SELECT id, action, entity_type, entity_id, new_value, created_at
       FROM public.audit_logs
       ORDER BY created_at DESC
       LIMIT 8;`
    );
    recentAudits = auditRes.rows;
  } catch (err) {
    console.error('[AdminHomePage] Failed to query dashboard stats:', err);
    dbError = 'Some live metrics could not be loaded right now.';
  }

  const catalogueHealth: CatalogueHealthBreakdown = {
    activeHealthy: activeHealthyCount,
    lowStock: lowStockCount,
    outOfStock: outOfStockCount,
    inactiveDraft: inactiveProducts,
    totalProducts,
    activeCoupons,
    totalUsers,
    lowStockThreshold,
  };

  return (
    <AdminDashboardShell userEmail={user.email}>
      <div className="space-y-6">
        <div className="border-b border-[#E8E0D5] pb-3">
          <h1 className="text-2xl font-serif font-bold text-[#5C3D1E]">
            Admin Dashboard
          </h1>
          <p className="text-sm text-[#5C3D1E]/70 mt-1">
            Live overview of formulations, inventory thresholds, and recent admin activity.
          </p>
        </div>

        {dbError && (
          <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900">
            {dbError}
          </div>
        )}

        {/* Real Database KPI Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-4">
          <Link
            href="/admin/customers"
            className="bg-white border border-[#E8E0D5] rounded-xl p-5 shadow-2xs hover:border-[#C9952A] transition-colors"
          >
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[#5C3D1E]">
              Users
            </p>
            <p className="text-3xl font-serif font-bold text-[#5C3D1E] mt-1 tabular-nums">
              {totalUsers}
            </p>
            <p className="text-xs text-[#6B6B6B] mt-1">
              Registered accounts
            </p>
          </Link>

          <Link
            href="/admin/products"
            className="bg-white border border-[#E8E0D5] rounded-xl p-5 shadow-2xs hover:border-[#C9952A] transition-colors"
          >
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[#3A7D44]">
              Active Products
            </p>
            <p className="text-3xl font-serif font-bold text-[#3A7D44] mt-1 tabular-nums">
              {activeProducts}
            </p>
            <p className="text-xs text-[#6B6B6B] mt-1">
              {inactiveProducts} draft / inactive
            </p>
          </Link>

          <Link
            href="/admin/inventory"
            className="bg-white border border-[#E8E0D5] rounded-xl p-5 shadow-2xs hover:border-[#C9952A] transition-colors"
          >
            <p className="text-[11px] font-semibold uppercase tracking-wider text-amber-800">
              Low-Stock Products
            </p>
            <p className="text-3xl font-serif font-bold text-amber-800 mt-1 tabular-nums">
              {lowStockCount}
            </p>
            <p className="text-xs text-[#6B6B6B] mt-1">
              Threshold: &le; {lowStockThreshold} units
            </p>
          </Link>

          <div className="bg-white border border-[#E8E0D5] rounded-xl p-5 shadow-2xs">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[#6B6B6B]">
              Orders
            </p>
            {ordersCount === 0 ? (
              <p className="text-lg font-serif font-bold text-[#5C3D1E] mt-2">
                No orders yet
              </p>
            ) : (
              <>
                <p className="text-3xl font-serif font-bold text-[#5C3D1E] mt-1 tabular-nums">
                  {ordersCount}
                </p>
                <p className="text-xs text-[#6B6B6B] mt-1">Total recorded orders</p>
              </>
            )}
          </div>

          <div className="bg-white border border-[#E8E0D5] rounded-xl p-5 shadow-2xs">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[#6B6B6B]">
              Paid Revenue
            </p>
            {ordersCount === 0 ? (
              <p className="text-lg font-serif font-bold text-[#5C3D1E] mt-2">
                No orders yet
              </p>
            ) : (
              <>
                <p className="text-3xl font-serif font-bold text-[#5C3D1E] mt-1 tabular-nums">
                  ₹{revenueTotal.toLocaleString('en-IN')}
                </p>
                <p className="text-xs text-[#6B6B6B] mt-1">Confirmed paid orders</p>
              </>
            )}
          </div>
        </div>

        {/* Live 30-Day Users, Revenue & Orders Graph + Store Essentials */}
        <AdminDashboardCharts dailySeries={dailySeries} health={catalogueHealth} />

        {/* Recent Audit Events */}
        <section className="bg-white border border-[#E8E0D5] rounded-xl overflow-hidden shadow-xs">
          <div className="px-5 py-4 border-b border-[#E8E0D5] bg-[#FAF4EA] flex items-center justify-between gap-2">
            <h2 className="font-serif text-lg font-bold text-[#5C3D1E]">
              Recent Audit Events
            </h2>
            <Link
              href="/admin/audit"
              className="text-xs font-semibold text-[#5C3D1E] hover:text-[#C9952A] hover:underline"
            >
              View full log
            </Link>
          </div>

          {recentAudits.length === 0 ? (
            <p className="p-6 text-sm text-[#6B6B6B] text-center">
              No audit events recorded yet.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#FDFBF7] border-b border-[#E8E0D5] text-[#5C3D1E] uppercase tracking-wider text-[10px]">
                  <tr>
                    <th className="py-2.5 px-4">When</th>
                    <th className="py-2.5 px-4">Action</th>
                    <th className="py-2.5 px-4">Entity</th>
                    <th className="py-2.5 px-4">Summary</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E8E0D5]/60">
                  {recentAudits.map((row) => {
                    const when =
                      row.created_at instanceof Date
                        ? row.created_at.toLocaleString('en-IN')
                        : new Date(row.created_at).toLocaleString('en-IN');
                    const masked = row.new_value
                      ? JSON.stringify(maskSensitiveAuditValue(row.new_value)).slice(0, 100)
                      : '—';
                    return (
                      <tr key={row.id} className="hover:bg-[#FAF4EA]/40">
                        <td className="py-3 px-4 whitespace-nowrap text-[#6B6B6B] tabular-nums">
                          {when}
                        </td>
                        <td className="py-3 px-4 font-mono font-semibold text-[#5C3D1E]">
                          {row.action}
                        </td>
                        <td className="py-3 px-4 text-[#1A1A1A]">
                          {row.entity_type} <span className="text-[#6B6B6B] font-mono">({row.entity_id.slice(0, 12)})</span>
                        </td>
                        <td className="py-3 px-4 text-[#6B6B6B] font-mono truncate max-w-[260px]">
                          {masked}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </AdminDashboardShell>
  );
}
