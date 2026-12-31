'use client';

import React from 'react';
import Link from 'next/link';
import { formatPaiseINR } from '@/lib/money';

export interface ProductSalesRow {
  product_slug: string;
  product_name: string;
  category: string;
  units_sold: number;
  revenue_paise: number;
}

export interface CategorySalesRow {
  category: string;
  units_sold: number;
  revenue_paise: number;
}

export interface StateSalesRow {
  state: string;
  orders_count: number;
  revenue_paise: number;
}

export interface OrderFunnelCounts {
  created: number;
  paid: number;
  approved: number;
  shipped: number;
  delivered: number;
  cancelled: number;
}

export interface CustomerRepeatStats {
  totalBuyers: number;
  repeatBuyers: number;
  newBuyers: number;
}

export interface AdminAnalyticsViewProps {
  topProducts: ProductSalesRow[];
  categories: CategorySalesRow[];
  states: StateSalesRow[];
  funnel: OrderFunnelCounts;
  buyers: CustomerRepeatStats;
  totalPaidRevenuePaise: number;
  totalPaidUnits: number;
  hasPhase3a: boolean;
  loadError: string | null;
}

const CATEGORY_LABELS: Record<string, string> = {
  skin: 'Facial Care (Skin)',
  hair: 'Hair Care',
  lips: 'Lip Care',
  sun: 'Sun Care',
  uncategorized: 'Uncategorized',
};

export default function AdminAnalyticsView({
  topProducts,
  categories,
  states,
  funnel,
  buyers,
  totalPaidRevenuePaise,
  totalPaidUnits,
  hasPhase3a,
  loadError,
}: AdminAnalyticsViewProps) {
  const maxProductRev = Math.max(1, ...topProducts.map((p) => p.revenue_paise));
  const maxCategoryRev = Math.max(1, ...categories.map((c) => c.revenue_paise));
  const maxStateRev = Math.max(1, ...states.map((s) => s.revenue_paise));
  const maxFunnel = Math.max(
    1,
    funnel.created,
    funnel.paid,
    funnel.approved,
    funnel.shipped,
    funnel.delivered,
    funnel.cancelled
  );

  const repeatPct =
    buyers.totalBuyers > 0 ? Math.round((buyers.repeatBuyers / buyers.totalBuyers) * 100) : 0;
  const newPct = buyers.totalBuyers > 0 ? 100 - repeatPct : 0;
  const aovPaise =
    funnel.paid > 0 ? Math.floor(totalPaidRevenuePaise / funnel.paid + 0.5) : 0;

  const funnelStages = [
    { key: 'created', label: 'Created', count: funnel.created, bar: 'bg-[#5C3D1E]' },
    { key: 'paid', label: 'Paid', count: funnel.paid, bar: 'bg-[#C9952A]' },
    { key: 'approved', label: 'Approved', count: funnel.approved, bar: 'bg-[#7A532B]' },
    { key: 'shipped', label: 'Shipped', count: funnel.shipped, bar: 'bg-[#3A7D44]/80' },
    { key: 'delivered', label: 'Delivered', count: funnel.delivered, bar: 'bg-[#3A7D44]' },
    { key: 'cancelled', label: 'Cancelled', count: funnel.cancelled, bar: 'bg-red-700' },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 border-b border-[#E8E0D5] pb-3">
        <div>
          <h1 className="text-2xl font-serif font-bold text-[#5C3D1E]">Analytics</h1>
          <p className="text-sm text-[#5C3D1E]/70 mt-1">
            Live breakdowns from real orders: top formulations, categories, regions, buyer loyalty, and fulfilment funnel.
          </p>
        </div>
        <Link
          href="/admin"
          className="inline-flex items-center px-3.5 py-2 rounded-lg border border-[#E8E0D5] bg-white text-xs font-semibold text-[#5C3D1E] hover:bg-[#FAF4EA] min-h-[40px] self-start sm:self-auto"
        >
          Back to Dashboard
        </Link>
      </div>

      {loadError && (
        <div
          role="alert"
          className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-xs text-red-900"
        >
          {loadError}
        </div>
      )}

      {!hasPhase3a && !loadError && (
        <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-950">
          Using legacy order columns until migration{' '}
          <code className="font-mono">20261230040000_phase3a_order_model_foundation.sql</code> is applied.
        </div>
      )}

      {/* Summary KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="bg-white border border-[#E8E0D5] rounded-xl p-4 shadow-2xs">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[#6B6B6B]">
            Paid Revenue
          </p>
          <p className="text-xl sm:text-2xl font-serif font-bold text-[#5C3D1E] mt-1 tabular-nums">
            {funnel.paid === 0 ? 'No paid orders' : formatPaiseINR(totalPaidRevenuePaise)}
          </p>
        </div>

        <div className="bg-white border border-[#E8E0D5] rounded-xl p-4 shadow-2xs">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[#6B6B6B]">
            Average Order Value
          </p>
          <p className="text-xl sm:text-2xl font-serif font-bold text-[#5C3D1E] mt-1 tabular-nums">
            {funnel.paid === 0 ? '—' : formatPaiseINR(aovPaise)}
          </p>
        </div>

        <div className="bg-white border border-[#E8E0D5] rounded-xl p-4 shadow-2xs">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[#6B6B6B]">
            Paid Units Sold
          </p>
          <p className="text-xl sm:text-2xl font-serif font-bold text-[#5C3D1E] mt-1 tabular-nums">
            {totalPaidUnits.toLocaleString('en-IN')}
          </p>
        </div>

        <div className="bg-white border border-[#E8E0D5] rounded-xl p-4 shadow-2xs">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[#3A7D44]">
            Repeat Buyers
          </p>
          <p className="text-xl sm:text-2xl font-serif font-bold text-[#3A7D44] mt-1 tabular-nums">
            {buyers.totalBuyers === 0 ? 'No buyers yet' : `${repeatPct}%`}
          </p>
          <p className="text-[11px] text-[#6B6B6B] mt-0.5 tabular-nums">
            {buyers.repeatBuyers} of {buyers.totalBuyers} paid customer(s)
          </p>
        </div>
      </div>

      {/* Main 2-column grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Order Funnel */}
        <section className="bg-white border border-[#E8E0D5] rounded-xl p-5 shadow-xs space-y-4">
          <div>
            <h2 className="font-serif text-lg font-bold text-[#5C3D1E]">Order Funnel</h2>
            <p className="text-xs text-[#6B6B6B]">
              Counts across all recorded orders in the database.
            </p>
          </div>
          {funnel.created === 0 ? (
            <p className="py-8 text-center text-xs text-[#6B6B6B]">
              No orders yet. Once customers check out, conversion stages appear here.
            </p>
          ) : (
            <div className="space-y-3" aria-label="Order conversion funnel">
              {funnelStages.map((stage) => {
                const widthPct = stage.count > 0 ? Math.max(4, Math.round((stage.count / maxFunnel) * 100)) : 0;
                const shareOfCreated =
                  funnel.created > 0 ? Math.round((stage.count / funnel.created) * 100) : 0;
                return (
                  <div key={stage.key} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-[#1A1A1A]">{stage.label}</span>
                      <span className="text-[#5C3D1E] font-mono tabular-nums">
                        {stage.count} <span className="text-[#6B6B6B]">({shareOfCreated}%)</span>
                      </span>
                    </div>
                    <div className="h-2.5 w-full rounded-full bg-[#FAF4EA] overflow-hidden border border-[#E8E0D5]/70">
                      <div
                        className={`h-full rounded-full transition-all duration-300 motion-reduce:transition-none ${stage.bar}`}
                        style={{ width: `${widthPct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* New vs Repeat Customers */}
        <section className="bg-white border border-[#E8E0D5] rounded-xl p-5 shadow-xs space-y-4">
          <div>
            <h2 className="font-serif text-lg font-bold text-[#5C3D1E]">New vs Repeat Buyers</h2>
            <p className="text-xs text-[#6B6B6B]">
              Paid customers split by single-order vs 2+ paid orders.
            </p>
          </div>
          {buyers.totalBuyers === 0 ? (
            <p className="py-8 text-center text-xs text-[#6B6B6B]">
              No paid buyers yet. Loyalty split populates once payments are confirmed.
            </p>
          ) : (
            <div className="space-y-5 pt-2">
              <div
                className="h-5 w-full rounded-full overflow-hidden flex border border-[#E8E0D5] bg-[#FAF4EA]"
                role="img"
                aria-label={`${newPct}% first-time buyers and ${repeatPct}% repeat buyers`}
              >
                <div
                  className="h-full bg-[#5C3D1E]"
                  style={{ width: `${newPct}%` }}
                  title={`First-time: ${buyers.newBuyers} (${newPct}%)`}
                />
                <div
                  className="h-full bg-[#C9952A]"
                  style={{ width: `${repeatPct}%` }}
                  title={`Repeat: ${buyers.repeatBuyers} (${repeatPct}%)`}
                />
              </div>

              <div className="grid grid-cols-2 gap-3 text-xs">
                <div className="p-3.5 rounded-xl bg-[#FAF4EA] border border-[#E8E0D5]">
                  <div className="flex items-center gap-2 font-semibold text-[#5C3D1E]">
                    <span className="w-2.5 h-2.5 rounded-full bg-[#5C3D1E]" aria-hidden="true" />
                    <span>First-time buyers</span>
                  </div>
                  <p className="text-xl font-serif font-bold text-[#5C3D1E] mt-1 tabular-nums">
                    {buyers.newBuyers}{' '}
                    <span className="text-xs font-sans font-semibold text-[#6B6B6B]">({newPct}%)</span>
                  </p>
                </div>
                <div className="p-3.5 rounded-xl bg-[#FAF4EA] border border-[#E8E0D5]">
                  <div className="flex items-center gap-2 font-semibold text-[#5C3D1E]">
                    <span className="w-2.5 h-2.5 rounded-full bg-[#C9952A]" aria-hidden="true" />
                    <span>Repeat buyers</span>
                  </div>
                  <p className="text-xl font-serif font-bold text-[#5C3D1E] mt-1 tabular-nums">
                    {buyers.repeatBuyers}{' '}
                    <span className="text-xs font-sans font-semibold text-[#6B6B6B]">({repeatPct}%)</span>
                  </p>
                </div>
              </div>
            </div>
          )}
        </section>
      </div>

      {/* Top Products */}
      <section className="bg-white border border-[#E8E0D5] rounded-xl overflow-hidden shadow-xs">
        <div className="px-5 py-3.5 border-b border-[#E8E0D5] bg-[#FAF4EA]">
          <h2 className="font-serif text-lg font-bold text-[#5C3D1E]">Top Products (Paid Orders)</h2>
          <p className="text-[11px] text-[#6B6B6B]">
            Ranked by net paid line revenue with units sold.
          </p>
        </div>
        {topProducts.length === 0 ? (
          <p className="py-10 px-4 text-center text-xs text-[#6B6B6B]">
            No paid product sales yet.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs min-w-[560px]">
              <thead className="bg-[#FDFBF7] border-b border-[#E8E0D5] text-[#5C3D1E] uppercase tracking-wider text-[10px]">
                <tr>
                  <th className="py-2.5 px-4">Product</th>
                  <th className="py-2.5 px-4">Category</th>
                  <th className="py-2.5 px-4">Units</th>
                  <th className="py-2.5 px-4">Revenue Share</th>
                  <th className="py-2.5 px-4 text-right">Revenue</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E8E0D5]/60">
                {topProducts.map((p) => {
                  const pct = Math.max(4, Math.round((p.revenue_paise / maxProductRev) * 100));
                  return (
                    <tr key={p.product_slug} className="hover:bg-[#FAF4EA]/40">
                      <td className="py-3 px-4">
                        <div className="font-semibold text-[#1A1A1A]">{p.product_name}</div>
                        <div className="font-mono text-[10px] text-[#6B6B6B]">{p.product_slug}</div>
                      </td>
                      <td className="py-3 px-4 capitalize text-[#5C3D1E]">
                        {CATEGORY_LABELS[p.category] || p.category}
                      </td>
                      <td className="py-3 px-4 font-mono tabular-nums">{p.units_sold}</td>
                      <td className="py-3 px-4 w-44">
                        <div className="h-2 rounded-full bg-[#FAF4EA] overflow-hidden border border-[#E8E0D5]/70">
                          <div className="h-full rounded-full bg-[#3A7D44]" style={{ width: `${pct}%` }} />
                        </div>
                      </td>
                      <td className="py-3 px-4 text-right font-serif font-bold text-[#5C3D1E] tabular-nums">
                        {formatPaiseINR(p.revenue_paise)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Categories & States */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="bg-white border border-[#E8E0D5] rounded-xl p-5 shadow-xs space-y-4">
          <h2 className="font-serif text-lg font-bold text-[#5C3D1E]">Revenue by Category</h2>
          {categories.length === 0 ? (
            <p className="py-8 text-center text-xs text-[#6B6B6B]">No category sales yet.</p>
          ) : (
            <div className="space-y-3">
              {categories.map((cat) => {
                const widthPct = Math.max(4, Math.round((cat.revenue_paise / maxCategoryRev) * 100));
                return (
                  <div key={cat.category} className="space-y-1">
                    <div className="flex items-center justify-between text-xs gap-2">
                      <span className="font-semibold text-[#1A1A1A]">
                        {CATEGORY_LABELS[cat.category] || cat.category}
                      </span>
                      <span className="tabular-nums text-[#5C3D1E] font-medium whitespace-nowrap">
                        {formatPaiseINR(cat.revenue_paise)} · {cat.units_sold} u
                      </span>
                    </div>
                    <div className="h-2.5 w-full rounded-full bg-[#FAF4EA] overflow-hidden border border-[#E8E0D5]/70">
                      <div
                        className="h-full rounded-full bg-[#C9952A]"
                        style={{ width: `${widthPct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        <section className="bg-white border border-[#E8E0D5] rounded-xl p-5 shadow-xs space-y-4">
          <h2 className="font-serif text-lg font-bold text-[#5C3D1E]">Top States (Paid Orders)</h2>
          {states.length === 0 ? (
            <p className="py-8 text-center text-xs text-[#6B6B6B]">No regional sales data yet.</p>
          ) : (
            <div className="space-y-3">
              {states.map((st) => {
                const widthPct = Math.max(4, Math.round((st.revenue_paise / maxStateRev) * 100));
                return (
                  <div key={st.state} className="space-y-1">
                    <div className="flex items-center justify-between text-xs gap-2">
                      <span className="font-semibold text-[#1A1A1A] truncate">{st.state}</span>
                      <span className="tabular-nums text-[#5C3D1E] font-medium whitespace-nowrap">
                        {formatPaiseINR(st.revenue_paise)} · {st.orders_count} ord
                      </span>
                    </div>
                    <div className="h-2.5 w-full rounded-full bg-[#FAF4EA] overflow-hidden border border-[#E8E0D5]/70">
                      <div
                        className="h-full rounded-full bg-[#5C3D1E]"
                        style={{ width: `${widthPct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
