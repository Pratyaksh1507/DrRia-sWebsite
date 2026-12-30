'use client';

import React, { useState } from 'react';

export interface AuditLogRow {
  id: string;
  admin_id: string | null;
  action: string;
  entity_type: string;
  entity_id: string;
  old_value: unknown;
  new_value: unknown;
  ip: string | null;
  created_at: string;
}

interface AdminAuditViewerProps {
  initialLogs: AuditLogRow[];
  initialTotal: number;
  pageSize: number;
  initialError?: string | null;
}

const ENTITY_OPTIONS = [
  { value: '', label: 'All entities' },
  { value: 'products', label: 'Products' },
  { value: 'coupons', label: 'Coupons' },
  { value: 'app_settings', label: 'Settings' },
  { value: 'auth_session', label: 'Auth sessions' },
  { value: 'admin_api', label: 'Admin API guards' },
  { value: 'orders', label: 'Orders' },
  { value: 'product_reviews', label: 'Reviews' },
];

export default function AdminAuditViewer({
  initialLogs,
  initialTotal,
  pageSize,
  initialError = null,
}: AdminAuditViewerProps) {
  const [logs, setLogs] = useState<AuditLogRow[]>(initialLogs);
  const [total, setTotal] = useState(initialTotal);
  const [page, setPage] = useState(1);
  const [actionFilter, setActionFilter] = useState('');
  const [entityFilter, setEntityFilter] = useState('');
  const [fromFilter, setFromFilter] = useState('');
  const [toFilter, setToFilter] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(initialError);

  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  const fetchLogs = async (nextPage: number, override?: { action?: string; entity?: string; from?: string; to?: string }) => {
    setIsLoading(true);
    setError(null);

    const params = new URLSearchParams();
    params.set('page', String(nextPage));
    params.set('limit', String(pageSize));
    const act = override?.action ?? actionFilter;
    const ent = override?.entity ?? entityFilter;
    const fr = override?.from ?? fromFilter;
    const to = override?.to ?? toFilter;
    if (act.trim()) params.set('action', act.trim());
    if (ent) params.set('entity_type', ent);
    if (fr) params.set('from', fr);
    if (to) params.set('to', to);

    try {
      const res = await fetch(`/api/admin/audit?${params.toString()}`);
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Unable to load audit logs.');
        return;
      }
      setLogs(data.logs);
      setTotal(data.total);
      setPage(data.page);
    } catch {
      setError('Network error while loading audit logs.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleApplyFilters = (e: React.FormEvent) => {
    e.preventDefault();
    fetchLogs(1);
  };

  const handleClear = () => {
    setActionFilter('');
    setEntityFilter('');
    setFromFilter('');
    setToFilter('');
    fetchLogs(1, { action: '', entity: '', from: '', to: '' });
  };

  return (
    <div className="space-y-6">
      <div className="border-b border-[#E8E0D5] pb-3">
        <h1 className="text-2xl font-serif font-bold text-[#5C3D1E]">Audit log</h1>
        <p className="text-sm text-[#5C3D1E]/70 mt-1">
          Read-only record of every admin change ({total} events). Sensitive fields such as tokens,
          passwords, and secrets are automatically redacted.
        </p>
      </div>

      {/* Filters */}
      <form
        onSubmit={handleApplyFilters}
        className="bg-[#FAF4EA] border border-[#E8E0D5] rounded-xl p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end"
      >
        <div>
          <label htmlFor="audit-action" className="block text-[11px] font-semibold text-[#5C3D1E] mb-1">
            Action
          </label>
          <input
            id="audit-action"
            type="text"
            value={actionFilter}
            onChange={(e) => setActionFilter(e.target.value)}
            placeholder="e.g. coupon_created"
            className="w-full px-3 py-1.5 rounded-lg border border-[#D4C5B3] bg-white text-xs focus:outline-none focus:ring-2 focus:ring-[#C9952A]"
          />
        </div>

        <div>
          <label htmlFor="audit-entity" className="block text-[11px] font-semibold text-[#5C3D1E] mb-1">
            Entity
          </label>
          <select
            id="audit-entity"
            value={entityFilter}
            onChange={(e) => setEntityFilter(e.target.value)}
            className="w-full px-3 py-1.5 rounded-lg border border-[#D4C5B3] bg-white text-xs focus:outline-none focus:ring-2 focus:ring-[#C9952A]"
          >
            {ENTITY_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="audit-from" className="block text-[11px] font-semibold text-[#5C3D1E] mb-1">
            From Date
          </label>
          <input
            id="audit-from"
            type="date"
            value={fromFilter}
            onChange={(e) => setFromFilter(e.target.value)}
            className="w-full px-3 py-1.5 rounded-lg border border-[#D4C5B3] bg-white text-xs focus:outline-none focus:ring-2 focus:ring-[#C9952A]"
          />
        </div>

        <div>
          <label htmlFor="audit-to" className="block text-[11px] font-semibold text-[#5C3D1E] mb-1">
            To Date
          </label>
          <input
            id="audit-to"
            type="date"
            value={toFilter}
            onChange={(e) => setToFilter(e.target.value)}
            className="w-full px-3 py-1.5 rounded-lg border border-[#D4C5B3] bg-white text-xs focus:outline-none focus:ring-2 focus:ring-[#C9952A]"
          />
        </div>

        <div className="flex items-center gap-2">
          <button
            type="submit"
            disabled={isLoading}
            className="flex-1 px-3 py-1.5 rounded-lg bg-[#5C3D1E] text-[#FBF6EE] text-xs font-semibold hover:bg-[#3E2914] disabled:opacity-60"
          >
            Filter
          </button>
          <button
            type="button"
            disabled={isLoading}
            onClick={handleClear}
            className="px-3 py-1.5 rounded-lg border border-[#E8E0D5] bg-white text-xs font-semibold text-[#5C3D1E]"
          >
            Reset
          </button>
        </div>
      </form>

      {error && (
        <div role="alert" className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-xs text-red-900">
          {error}
        </div>
      )}

      {/* Table */}
      <section className="bg-white border border-[#E8E0D5] rounded-xl overflow-hidden shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs min-w-[720px]">
            <thead className="bg-[#FAF4EA] border-b border-[#E8E0D5] text-[#5C3D1E] uppercase tracking-wider text-[10px]">
              <tr>
                <th className="py-3 px-4">When</th>
                <th className="py-3 px-4">Action</th>
                <th className="py-3 px-4">Entity</th>
                <th className="py-3 px-4">Changes (Redacted)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E8E0D5]/60">
              {isLoading ? (
                <tr>
                  <td colSpan={4} className="py-8 px-4 text-center text-[#6B6B6B]">
                    Loading audit events...
                  </td>
                </tr>
              ) : logs.length === 0 ? (
                <tr>
                  <td colSpan={4} className="py-10 px-4 text-center text-[#6B6B6B]">
                    No audit events match the selected filters.
                  </td>
                </tr>
              ) : (
                logs.map((row) => (
                  <tr key={row.id} className="align-top hover:bg-[#FAF4EA]/30">
                    <td className="py-3 px-4 whitespace-nowrap text-[#6B6B6B] tabular-nums">
                      <div>{new Date(row.created_at).toLocaleString('en-IN')}</div>
                      {row.ip && (
                        <div className="text-[10px] font-mono text-[#6B6B6B]/80 mt-0.5">
                          IP: {row.ip}
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-4 font-mono font-semibold text-[#5C3D1E]">
                      {row.action}
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-semibold text-[#1A1A1A]">{row.entity_type}</div>
                      <div className="font-mono text-[10px] text-[#6B6B6B] break-all max-w-[160px]">
                        {row.entity_id}
                      </div>
                    </td>
                    <td className="py-3 px-4 min-w-[260px]">
                      {row.old_value === null && row.new_value === null ? (
                        <span className="text-[#6B6B6B]">No payload</span>
                      ) : (
                        <details className="group">
                          <summary className="cursor-pointer font-semibold text-[#5C3D1E] hover:text-[#C9952A] select-none">
                            Inspect old / new values
                          </summary>
                          <div className="mt-2 space-y-2">
                            {row.old_value !== null && (
                              <div>
                                <div className="text-[10px] uppercase tracking-wider font-semibold text-red-700 mb-0.5">
                                  Old
                                </div>
                                <pre className="p-2 rounded bg-[#FDFBF7] border border-[#E8E0D5] text-[10px] font-mono overflow-x-auto max-h-40">
                                  {JSON.stringify(row.old_value, null, 2)}
                                </pre>
                              </div>
                            )}
                            {row.new_value !== null && (
                              <div>
                                <div className="text-[10px] uppercase tracking-wider font-semibold text-[#285730] mb-0.5">
                                  New
                                </div>
                                <pre className="p-2 rounded bg-[#FDFBF7] border border-[#E8E0D5] text-[10px] font-mono overflow-x-auto max-h-40">
                                  {JSON.stringify(row.new_value, null, 2)}
                                </pre>
                              </div>
                            )}
                          </div>
                        </details>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        <div className="px-4 py-3 border-t border-[#E8E0D5] bg-[#FDFBF7] flex items-center justify-between gap-2 text-xs text-[#5C3D1E]">
          <span className="tabular-nums">
            Page {page} of {totalPages}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={page <= 1 || isLoading}
              onClick={() => fetchLogs(page - 1)}
              className="px-3 py-1 rounded border border-[#E8E0D5] bg-white font-semibold disabled:opacity-50"
            >
              Previous
            </button>
            <button
              type="button"
              disabled={page >= totalPages || isLoading}
              onClick={() => fetchLogs(page + 1)}
              className="px-3 py-1 rounded border border-[#E8E0D5] bg-white font-semibold disabled:opacity-50"
            >
              Next
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}
