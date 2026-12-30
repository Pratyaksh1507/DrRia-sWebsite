'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';

export interface DailyMetricPoint {
  date: string; // YYYY-MM-DD
  label: string; // e.g. "30 Dec"
  users: number;
  revenue: number;
  orders: number;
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

interface AdminDashboardChartsProps {
  dailySeries: DailyMetricPoint[];
  health: CatalogueHealthBreakdown;
}

type MetricKey = 'users' | 'revenue' | 'orders';

const METRIC_META: Record<
  MetricKey,
  {
    label: string;
    color: string;
    fill: string;
    emptyText: string;
    formatValue: (v: number) => string;
  }
> = {
  users: {
    label: 'Users',
    color: '#5C3D1E',
    fill: 'rgba(92, 61, 30, 0.14)',
    emptyText: 'No new user signups in the last 30 days.',
    formatValue: (v) => `${v} ${v === 1 ? 'user' : 'users'}`,
  },
  revenue: {
    label: 'Revenue',
    color: '#C9952A',
    fill: 'rgba(201, 149, 42, 0.18)',
    emptyText: 'No paid revenue yet in the last 30 days.',
    formatValue: (v) => `₹${v.toLocaleString('en-IN')}`,
  },
  orders: {
    label: 'Orders',
    color: '#3A7D44',
    fill: 'rgba(58, 125, 68, 0.16)',
    emptyText: 'No orders yet in the last 30 days.',
    formatValue: (v) => `${v} ${v === 1 ? 'order' : 'orders'}`,
  },
};

export default function AdminDashboardCharts({
  dailySeries,
  health,
}: AdminDashboardChartsProps) {
  const [activeMetric, setActiveMetric] = useState<MetricKey>('users');
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  const meta = METRIC_META[activeMetric];

  const { values, maxValue, periodTotal, hasAnyData, linePath, areaPath, coords } = useMemo(() => {
    const vals = dailySeries.map((pt) => pt[activeMetric]);
    const total = vals.reduce((sum, v) => sum + v, 0);
    const maxRaw = Math.max(...vals, 0);
    const yMax = maxRaw === 0 ? 4 : Math.ceil(maxRaw * 1.15);

    const width = 640;
    const height = 220;
    const padLeft = 46;
    const padRight = 14;
    const padTop = 18;
    const padBottom = 30;
    const innerW = width - padLeft - padRight;
    const innerH = height - padTop - padBottom;

    const stepX = vals.length > 1 ? innerW / (vals.length - 1) : 0;
    const points = vals.map((v, i) => ({
      x: padLeft + i * stepX,
      y: padTop + innerH - (v / yMax) * innerH,
      value: v,
    }));

    const line = points
      .map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
      .join(' ');

    const area =
      points.length > 0
        ? `${line} L ${points[points.length - 1].x.toFixed(1)} ${(padTop + innerH).toFixed(1)} L ${points[0].x.toFixed(1)} ${(padTop + innerH).toFixed(1)} Z`
        : '';

    return {
      values: vals,
      maxValue: yMax,
      periodTotal: total,
      hasAnyData: maxRaw > 0,
      linePath: line,
      areaPath: area,
      coords: points,
    };
  }, [dailySeries, activeMetric]);

  const activePoint =
    hoveredIdx !== null && dailySeries[hoveredIdx] ? dailySeries[hoveredIdx] : null;

  const yTicks = [0, 0.5, 1].map((ratio) => Math.round(maxValue * ratio));
  const xTickIndices =
    dailySeries.length >= 4
      ? [0, Math.floor((dailySeries.length - 1) / 2), dailySeries.length - 1]
      : dailySeries.map((_, i) => i);

  const totalCatalog = Math.max(health.totalProducts, 1);
  const healthRows = [
    {
      label: 'Active & healthy stock',
      count: health.activeHealthy,
      barClass: 'bg-[#3A7D44]',
      href: '/admin/inventory',
    },
    {
      label: `Low stock (≤ ${health.lowStockThreshold})`,
      count: health.lowStock,
      barClass: 'bg-[#C9952A]',
      href: '/admin/inventory',
    },
    {
      label: 'Out of stock',
      count: health.outOfStock,
      barClass: 'bg-red-600',
      href: '/admin/inventory',
    },
    {
      label: 'Draft / inactive',
      count: health.inactiveDraft,
      barClass: 'bg-[#5C3D1E]/55',
      href: '/admin/products',
    },
  ];

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
      {/* 30-Day Interactive Trend Graph */}
      <section className="lg:col-span-2 bg-white border border-[#E8E0D5] rounded-xl shadow-xs overflow-hidden min-w-0">
        <div className="px-4 sm:px-5 py-3.5 border-b border-[#E8E0D5] bg-[#FAF4EA] flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div>
            <h2 className="font-serif text-lg font-bold text-[#5C3D1E]">
              30-Day Growth &amp; Revenue
            </h2>
            <p className="text-[11px] text-[#6B6B6B]">
              {activeMetric === 'revenue'
                ? `Last 30 days total: ₹${periodTotal.toLocaleString('en-IN')}`
                : activeMetric === 'users'
                ? `New signups (30d): ${periodTotal} · Total registered: ${health.totalUsers}`
                : `Orders placed (30d): ${periodTotal}`}
            </p>
          </div>

          <div
            role="tablist"
            aria-label="Chart metric"
            className="inline-flex items-center gap-1 p-1 rounded-lg bg-[#FBF6EE] border border-[#E8E0D5] self-start sm:self-auto"
          >
            {(['users', 'revenue', 'orders'] as MetricKey[]).map((key) => {
              const selected = activeMetric === key;
              return (
                <button
                  key={key}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  onClick={() => {
                    setActiveMetric(key);
                    setHoveredIdx(null);
                  }}
                  className={`px-3 py-1 rounded-md text-xs font-semibold transition-colors ${
                    selected
                      ? 'bg-[#5C3D1E] text-[#FBF6EE] shadow-2xs'
                      : 'text-[#5C3D1E] hover:bg-[#F3EBDD]'
                  }`}
                >
                  {METRIC_META[key].label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="p-4 sm:p-5">
          {/* Active Point Readout */}
          <div className="min-h-[24px] flex items-center justify-between text-xs mb-2">
            {activePoint ? (
              <span className="font-medium text-[#5C3D1E] tabular-nums">
                {activePoint.label}:{' '}
                <strong className="font-bold">
                  {meta.formatValue(activePoint[activeMetric])}
                </strong>
              </span>
            ) : (
              <span className="text-[#6B6B6B]">
                {hasAnyData
                  ? 'Hover or tap any point to inspect daily totals.'
                  : meta.emptyText}
              </span>
            )}
            <span className="text-[10px] uppercase tracking-wider text-[#6B6B6B]">IST daily</span>
          </div>

          {dailySeries.length === 0 ? (
            <div className="h-[190px] flex items-center justify-center rounded-lg border border-dashed border-[#E8E0D5] bg-[#FDFBF7] text-xs text-[#6B6B6B]">
              Chart data will appear once the database connection is available.
            </div>
          ) : (
            <div className="w-full overflow-hidden">
              <svg
                viewBox="0 0 640 220"
                className="w-full h-auto block select-none"
                role="img"
                aria-label={`${meta.label} over the last 30 days`}
              >
                {/* Horizontal grid lines & Y-axis labels */}
                {yTicks.map((tick) => {
                  const ratio = maxValue > 0 ? tick / maxValue : 0;
                  const y = 18 + 172 - ratio * 172;
                  return (
                    <g key={tick}>
                      <line
                        x1={46}
                        y1={y}
                        x2={626}
                        y2={y}
                        stroke="#E8E0D5"
                        strokeDasharray={tick === 0 ? undefined : '4 4'}
                        strokeWidth={1}
                      />
                      <text
                        x={40}
                        y={y + 4}
                        textAnchor="end"
                        fill="#6B6B6B"
                        fontSize={10}
                      >
                        {activeMetric === 'revenue' && tick >= 1000
                          ? `₹${(tick / 1000).toFixed(tick % 1000 === 0 ? 0 : 1)}k`
                          : activeMetric === 'revenue'
                          ? `₹${tick}`
                          : tick}
                      </text>
                    </g>
                  );
                })}

                {/* Area & Line */}
                {areaPath && <path d={areaPath} fill={meta.fill} />}
                {linePath && (
                  <path
                    d={linePath}
                    fill="none"
                    stroke={meta.color}
                    strokeWidth={2.5}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                )}

                {/* Vertical hover crosshair */}
                {hoveredIdx !== null && coords[hoveredIdx] && (
                  <line
                    x1={coords[hoveredIdx].x}
                    y1={18}
                    x2={coords[hoveredIdx].x}
                    y2={190}
                    stroke={meta.color}
                    strokeOpacity={0.35}
                    strokeDasharray="3 3"
                  />
                )}

                {/* Data points & generous hit areas */}
                {coords.map((pt, idx) => {
                  const isHovered = hoveredIdx === idx;
                  const showDot = isHovered || pt.value > 0 || idx === coords.length - 1;
                  return (
                    <g key={dailySeries[idx].date}>
                      {showDot && (
                        <circle
                          cx={pt.x}
                          cy={pt.y}
                          r={isHovered ? 5 : 3}
                          fill={meta.color}
                          stroke="#FFFFFF"
                          strokeWidth={1.5}
                        />
                      )}
                      <rect
                        x={Math.max(46, pt.x - 10)}
                        y={10}
                        width={20}
                        height={186}
                        fill="transparent"
                        className="cursor-pointer"
                        onMouseEnter={() => setHoveredIdx(idx)}
                        onMouseLeave={() => setHoveredIdx(null)}
                        onClick={() => setHoveredIdx(isHovered ? null : idx)}
                      />
                    </g>
                  );
                })}

                {/* X-axis labels */}
                {xTickIndices.map((idx) => {
                  const pt = coords[idx];
                  const item = dailySeries[idx];
                  if (!pt || !item) return null;
                  const anchor =
                    idx === 0 ? 'start' : idx === dailySeries.length - 1 ? 'end' : 'middle';
                  return (
                    <text
                      key={`x-${item.date}`}
                      x={pt.x}
                      y={210}
                      textAnchor={anchor}
                      fill="#6B6B6B"
                      fontSize={10}
                    >
                      {item.label}
                    </text>
                  );
                })}
              </svg>
            </div>
          )}

          {/* Screen-reader / accessible summary */}
          <p className="sr-only">
            {dailySeries.length > 0
              ? `${meta.label} total over ${dailySeries.length} days is ${meta.formatValue(
                  periodTotal
                )}. Peak day value is ${meta.formatValue(Math.max(...values, 0))}.`
              : 'No chart data available.'}
          </p>
        </div>
      </section>

      {/* Catalogue & Necessary Items Breakdown */}
      <section className="bg-white border border-[#E8E0D5] rounded-xl shadow-xs overflow-hidden flex flex-col min-w-0">
        <div className="px-4 sm:px-5 py-3.5 border-b border-[#E8E0D5] bg-[#FAF4EA]">
          <h2 className="font-serif text-lg font-bold text-[#5C3D1E]">Store Essentials</h2>
          <p className="text-[11px] text-[#6B6B6B]">
            Live product stock health and key store totals.
          </p>
        </div>

        <div className="p-4 sm:p-5 flex-1 flex flex-col justify-between gap-5">
          <div className="space-y-3.5">
            {healthRows.map((row) => {
              const pct = Math.round((row.count / totalCatalog) * 100);
              return (
                <Link
                  key={row.label}
                  href={row.href}
                  className="block group focus:outline-none focus:ring-2 focus:ring-[#C9952A] rounded"
                >
                  <div className="flex items-center justify-between text-xs mb-1">
                    <span className="font-medium text-[#1A1A1A] group-hover:text-[#5C3D1E]">
                      {row.label}
                    </span>
                    <span className="font-semibold text-[#5C3D1E] tabular-nums">
                      {row.count}
                    </span>
                  </div>
                  <div className="h-2.5 w-full rounded-full bg-[#F3EBDD] overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all duration-300 ${row.barClass}`}
                      style={{ width: `${row.count > 0 ? Math.max(pct, 6) : 0}%` }}
                    />
                  </div>
                </Link>
              );
            })}
          </div>

          <div className="grid grid-cols-2 gap-2.5 pt-3 border-t border-[#E8E0D5]/80">
            <Link
              href="/admin/customers"
              className="rounded-lg bg-[#FAF4EA] border border-[#E8E0D5] p-3 hover:border-[#C9952A] transition-colors"
            >
              <span className="block text-[10px] font-semibold uppercase tracking-wider text-[#6B6B6B]">
                Total Users
              </span>
              <span className="block font-serif text-xl font-bold text-[#5C3D1E] tabular-nums mt-0.5">
                {health.totalUsers}
              </span>
            </Link>

            <Link
              href="/admin/coupons"
              className="rounded-lg bg-[#FAF4EA] border border-[#E8E0D5] p-3 hover:border-[#C9952A] transition-colors"
            >
              <span className="block text-[10px] font-semibold uppercase tracking-wider text-[#6B6B6B]">
                Active Coupons
              </span>
              <span className="block font-serif text-xl font-bold text-[#5C3D1E] tabular-nums mt-0.5">
                {health.activeCoupons}
              </span>
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}
