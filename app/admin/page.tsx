import React from 'react';
import Link from 'next/link';
import { requireAdmin } from '@/lib/admin-auth';
import { queryDb } from '@/lib/db';
import { getAllSettingsForAdmin } from '@/lib/settings';
import { loadAdminDashboard, parseRangeDays } from '@/lib/admin-dashboard';
import { getAdminNavBadges } from '@/lib/admin-nav-badges';
import { formatPaiseINR } from '@/lib/money';
import AdminDashboardShell from '@/components/admin/AdminDashboardShell';
import AdminDashboardCharts from '@/components/admin/AdminDashboardCharts';

export const instant = false;

interface AdminHomePageProps {
  searchParams: Promise<{ range?: string }>;
}

export default async function AdminHomePage({ searchParams }: AdminHomePageProps) {
  const user = await requireAdmin();
  const sp = await searchParams;
  const rangeDays = parseRangeDays(sp?.range);
  const { settings } = await getAllSettingsForAdmin();
  const [data, badges] = await Promise.all([
    loadAdminDashboard(rangeDays, settings.low_stock_threshold, queryDb),
    getAdminNavBadges(),
  ]);

  const severityStyles = {
    urgent: 'border-red-200 bg-red-50/70 text-red-900',
    warning: 'border-amber-200 bg-amber-50/80 text-amber-950',
    info: 'border-[#E8E0D5] bg-[#FAF4EA] text-[#5C3D1E]',
  } as const;

  const severityBadge = {
    urgent: 'bg-red-700 text-white',
    warning: 'bg-[#C9952A] text-[#3E2914]',
    info: 'bg-[#5C3D1E] text-[#FBF6EE]',
  } as const;

  return (
    <AdminDashboardShell userEmail={user.email} badges={badges}>
      <div className="space-y-6">
        <div className="border-b border-[#E8E0D5] pb-3 flex flex-col sm:flex-row sm:items-end justify-between gap-2">
          <div>
            <h1 className="text-2xl font-serif font-bold text-[#5C3D1E]">
              Admin Dashboard
            </h1>
            <p className="text-sm text-[#5C3D1E]/70 mt-1">
              Action queue, growth trends, stock health, and plain-English activity history.
            </p>
          </div>
          <span className="text-[11px] font-medium text-[#6B6B6B] tabular-nums">
            Showing last {rangeDays} days (IST)
          </span>
        </div>

        {data.dbError && (
          <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900">
            {data.dbError}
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
              {data.totalUsers}
            </p>
            <p className="text-[11px] text-[#6B6B6B] mt-1 tabular-nums">
              {data.usersComparison.label}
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
              {data.activeProducts}
            </p>
            <p className="text-[11px] text-[#6B6B6B] mt-1">
              {data.inactiveProducts} draft / inactive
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
              {data.lowStockCount}
            </p>
            <p className="text-[11px] text-[#6B6B6B] mt-1">
              Threshold: &le; {settings.low_stock_threshold} units
            </p>
          </Link>

          <Link
            href="/admin/orders"
            className="bg-white border border-[#E8E0D5] rounded-xl p-5 shadow-2xs hover:border-[#C9952A] transition-colors"
          >
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[#6B6B6B]">
              Orders
            </p>
            {data.ordersCount === 0 ? (
              <p className="text-lg font-serif font-bold text-[#5C3D1E] mt-2">
                No orders yet
              </p>
            ) : (
              <>
                <p className="text-3xl font-serif font-bold text-[#5C3D1E] mt-1 tabular-nums">
                  {data.ordersCount}
                </p>
                <p className="text-[11px] text-[#6B6B6B] mt-1 tabular-nums">
                  {data.ordersComparison.label}
                </p>
              </>
            )}
          </Link>

          <div className="bg-white border border-[#E8E0D5] rounded-xl p-5 shadow-2xs">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[#6B6B6B]">
              Paid Revenue
            </p>
            {data.ordersCount === 0 ? (
              <p className="text-lg font-serif font-bold text-[#5C3D1E] mt-2">
                No orders yet
              </p>
            ) : (
              <>
                <p className="text-3xl font-serif font-bold text-[#5C3D1E] mt-1 tabular-nums">
                  {formatPaiseINR(data.revenuePaise)}
                </p>
                <p className="text-[11px] text-[#6B6B6B] mt-1 tabular-nums">
                  {data.revenueComparison.label}
                </p>
              </>
            )}
          </div>
        </div>

        {/* Needs Attention Action Queue */}
        <section className="bg-white border border-[#E8E0D5] rounded-xl overflow-hidden shadow-xs">
          <div className="px-4 sm:px-5 py-3.5 border-b border-[#E8E0D5] bg-[#FAF4EA] flex items-center justify-between gap-2">
            <h2 className="font-serif text-lg font-bold text-[#5C3D1E]">
              Needs Attention
            </h2>
            <span className="text-[11px] font-semibold text-[#5C3D1E]/80 tabular-nums">
              {data.actionQueue.length === 0
                ? 'All caught up'
                : `${data.actionQueue.length} open item${data.actionQueue.length === 1 ? '' : 's'}`}
            </span>
          </div>

          {data.actionQueue.length === 0 ? (
            <p className="p-5 text-xs text-[#6B6B6B]">
              No urgent alerts, low-stock warnings, or pending tasks right now.
            </p>
          ) : (
            <div className="p-4 grid grid-cols-1 md:grid-cols-2 gap-3">
              {data.actionQueue.map((item) => (
                <div
                  key={item.id}
                  className={`rounded-xl border p-3.5 flex items-start justify-between gap-3 ${severityStyles[item.severity]}`}
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span
                        className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold tabular-nums ${severityBadge[item.severity]}`}
                      >
                        {item.count}
                      </span>
                      <span className="text-xs font-bold">{item.title}</span>
                    </div>
                    <p className="text-[11px] opacity-85 break-words">{item.detail}</p>
                  </div>
                  <Link
                    href={item.href}
                    className="shrink-0 inline-flex items-center px-3 py-1.5 rounded-lg bg-white border border-[#E8E0D5] text-[11px] font-semibold text-[#5C3D1E] hover:border-[#C9952A] min-h-[34px]"
                  >
                    {item.ctaLabel}
                  </Link>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Live Trend Graph & Store Essentials */}
        <AdminDashboardCharts
          rangeDays={data.rangeDays}
          dailySeries={data.dailySeries}
          health={data.health}
          aovPaise={data.aovPaise}
          usersComparison={data.usersComparison}
          revenueComparison={data.revenueComparison}
          ordersComparison={data.ordersComparison}
        />

        {/* Plain-English Recent Activity */}
        <section className="bg-white border border-[#E8E0D5] rounded-xl overflow-hidden shadow-xs">
          <div className="px-4 sm:px-5 py-3.5 border-b border-[#E8E0D5] bg-[#FAF4EA] flex items-center justify-between gap-2">
            <h2 className="font-serif text-lg font-bold text-[#5C3D1E]">
              Recent Activity
            </h2>
            <Link
              href="/admin/audit"
              className="text-xs font-semibold text-[#5C3D1E] hover:text-[#C9952A] hover:underline"
            >
              View full audit log
            </Link>
          </div>

          {data.recentAudits.length === 0 ? (
            <p className="p-6 text-sm text-[#6B6B6B] text-center">
              No audit events recorded yet.
            </p>
          ) : (
            <div className="divide-y divide-[#E8E0D5]/70">
              {data.recentAudits.map((row) => {
                const when = new Date(row.created_at).toLocaleString('en-IN', {
                  day: 'numeric',
                  month: 'short',
                  hour: '2-digit',
                  minute: '2-digit',
                  timeZone: 'Asia/Kolkata',
                });
                const dotColor =
                  row.severity === 'urgent'
                    ? 'bg-red-600'
                    : row.severity === 'warning'
                    ? 'bg-[#C9952A]'
                    : 'bg-[#3A7D44]';
                return (
                  <div
                    key={row.id}
                    className="px-4 sm:px-5 py-3.5 flex flex-col sm:flex-row sm:items-start justify-between gap-2 hover:bg-[#FAF4EA]/35"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex items-center gap-2">
                        <span className={`w-2 h-2 rounded-full shrink-0 ${dotColor}`} aria-hidden="true" />
                        <span className="text-xs font-bold text-[#1A1A1A]">{row.title}</span>
                      </div>
                      <p className="text-xs text-[#5C3D1E]/85 pl-4 break-words">{row.summary}</p>
                    </div>
                    <span className="text-[11px] text-[#6B6B6B] tabular-nums whitespace-nowrap pl-4 sm:pl-0 shrink-0">
                      {when}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </AdminDashboardShell>
  );
}
