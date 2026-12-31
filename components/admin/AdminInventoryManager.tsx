'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';

export interface InventoryProductRow {
  id: string;
  slug: string;
  name: string;
  category: string;
  stock_quantity: number;
  is_active: boolean;
  units_sold_30d?: number;
  updated_at: string;
}

export interface InventoryMovementRow {
  id: string;
  product_id: string;
  product_name: string | null;
  product_slug: string | null;
  delta: number;
  previous_stock: number;
  new_stock: number;
  reason: string;
  admin_id: string | null;
  created_at: string;
}

interface AdminInventoryManagerProps {
  initialProducts: InventoryProductRow[];
  initialMovements: InventoryMovementRow[];
  initialMovementsAvailable: boolean;
  lowStockThreshold: number;
  initialError?: string | null;
}

export default function AdminInventoryManager({
  initialProducts,
  initialMovements,
  initialMovementsAvailable,
  lowStockThreshold,
  initialError = null,
}: AdminInventoryManagerProps) {
  const [products, setProducts] = useState<InventoryProductRow[]>(initialProducts);
  const [movements, setMovements] = useState<InventoryMovementRow[]>(initialMovements);
  const [movementsAvailable, setMovementsAvailable] = useState(initialMovementsAvailable);
  const [adjustingId, setAdjustingId] = useState<string | null>(null);
  const [deltaInput, setDeltaInput] = useState('');
  const [reasonInput, setReasonInput] = useState('');
  const [movProductFilter, setMovProductFilter] = useState('all');
  const [movDirFilter, setMovDirFilter] = useState<'all' | 'in' | 'out'>('all');
  const [movDateFrom, setMovDateFrom] = useState('');
  const [movDateTo, setMovDateTo] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [notice, setNotice] = useState<{
    type: 'success' | 'error';
    message: string;
    mfaRequired?: boolean;
  } | null>(initialError ? { type: 'error', message: initialError } : null);

  const lowStockCount = products.filter(
    (p) => Number(p.stock_quantity) <= lowStockThreshold
  ).length;
  const outOfStockCount = products.filter((p) => Number(p.stock_quantity) === 0).length;
  const totalUnits = products.reduce((sum, p) => sum + Number(p.stock_quantity || 0), 0);

  const filteredMovements = useMemo(() => {
    return movements.filter((m) => {
      if (movProductFilter !== 'all' && m.product_id !== movProductFilter) return false;
      if (movDirFilter === 'in' && m.delta <= 0) return false;
      if (movDirFilter === 'out' && m.delta >= 0) return false;
      if (movDateFrom) {
        const fromMs = Date.parse(`${movDateFrom}T00:00:00`);
        if (!Number.isNaN(fromMs) && Date.parse(m.created_at) < fromMs) return false;
      }
      if (movDateTo) {
        const toMs = Date.parse(`${movDateTo}T23:59:59.999`);
        if (!Number.isNaN(toMs) && Date.parse(m.created_at) > toMs) return false;
      }
      return true;
    });
  }, [movements, movProductFilter, movDirFilter, movDateFrom, movDateTo]);

  const applyQuickDelta = (increment: number) => {
    const current = Number.parseInt(deltaInput, 10);
    const base = Number.isFinite(current) ? current : 0;
    setDeltaInput(String(base + increment));
  };

  const openAdjust = (productId: string) => {
    setAdjustingId(productId);
    setDeltaInput('');
    setReasonInput('');
    setNotice(null);
  };

  const handleAdjustSubmit = async (product: InventoryProductRow) => {
    const parsedDelta = Number(deltaInput);
    if (!Number.isInteger(parsedDelta) || parsedDelta === 0) {
      setNotice({
        type: 'error',
        message: 'Enter a non-zero whole number (use negative numbers like -5 to deduct stock).',
      });
      return;
    }

    const nextStock = Number(product.stock_quantity) + parsedDelta;
    if (nextStock < 0) {
      setNotice({
        type: 'error',
        message: `Stock cannot go below 0 (current: ${product.stock_quantity}, adjustment: ${parsedDelta}).`,
      });
      return;
    }

    const reason = reasonInput.trim();
    if (reason.length < 3) {
      setNotice({
        type: 'error',
        message: 'Please enter a reason (at least 3 characters) for this stock change.',
      });
      return;
    }

    setIsSaving(true);
    setNotice(null);
    try {
      const res = await fetch('/api/admin/inventory', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          product_id: product.id,
          delta: parsedDelta,
          reason,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setNotice({
          type: 'error',
          message: data.error || 'Unable to adjust stock.',
          mfaRequired: data.code === 'mfa_challenge_required',
        });
        return;
      }

      if (data.product) {
        setProducts((prev) =>
          prev.map((p) => (p.id === product.id ? { ...p, ...data.product } : p))
        );
      }
      if (data.movement) {
        setMovements((prev) => [data.movement, ...prev].slice(0, 50));
        setMovementsAvailable(true);
      }

      setAdjustingId(null);
      setDeltaInput('');
      setReasonInput('');
      setNotice({
        type: 'success',
        message: `Updated ${product.name} stock by ${parsedDelta > 0 ? `+${parsedDelta}` : parsedDelta} units.`,
      });
    } catch {
      setNotice({ type: 'error', message: 'Network error while saving stock adjustment.' });
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 border-b border-[#E8E0D5] pb-3">
        <div>
          <h1 className="text-2xl font-serif font-bold text-[#5C3D1E]">Inventory</h1>
          <p className="text-sm text-[#5C3D1E]/70 mt-1 print:hidden">
            Adjust stock with a mandatory reason. Every change is logged and cannot go below zero.
          </p>
          <p className="hidden print:block text-xs text-[#6B6B6B] mt-1">
            Physical Stock-Count Sheet &middot; Generated {new Date().toLocaleDateString('en-IN')}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 print:hidden self-start sm:self-auto">
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center px-3 py-1.5 rounded-lg border border-[#E8E0D5] bg-white text-xs font-semibold text-[#5C3D1E] hover:bg-[#FAF4EA] min-h-[38px]"
          >
            Print Stock-Count Sheet
          </button>
          <Link
            href="/admin/settings"
            className="inline-flex items-center px-3 py-1.5 rounded-lg border border-[#E8E0D5] bg-[#FAF4EA] text-xs font-semibold text-[#5C3D1E] hover:bg-[#F3EBDD] min-h-[38px]"
          >
            Low-stock threshold: {lowStockThreshold} units
          </Link>
        </div>
      </div>

      {notice && (
        <div
          role="alert"
          className={`p-3.5 rounded-xl border text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2 ${
            notice.type === 'success'
              ? 'bg-[#3A7D44]/10 border-[#3A7D44]/30 text-[#285730]'
              : 'bg-red-50 border-red-200 text-red-900'
          }`}
        >
          <span>{notice.message}</span>
          {notice.mfaRequired && (
            <Link
              href="/admin/mfa/challenge"
              className="font-semibold underline text-[#5C3D1E] shrink-0"
            >
              Re-verify MFA
            </Link>
          )}
        </div>
      )}

      {!movementsAvailable && (
        <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900">
          The <code className="font-mono">inventory_movements</code> table is not available yet.
          Apply migration <code className="font-mono">20261230010000_admin_part_a_schema.sql</code>{' '}
          before recording stock adjustments.
        </div>
      )}

      {/* Summary KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white border border-[#E8E0D5] rounded-xl p-4 shadow-2xs">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[#6B6B6B]">
            Total Units in Stock
          </p>
          <p className="text-2xl font-serif font-bold text-[#5C3D1E] mt-1 tabular-nums">
            {totalUnits.toLocaleString('en-IN')}
          </p>
        </div>
        <div className="bg-white border border-[#E8E0D5] rounded-xl p-4 shadow-2xs">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-amber-800">
            Low Stock (&le; {lowStockThreshold})
          </p>
          <p className="text-2xl font-serif font-bold text-amber-800 mt-1 tabular-nums">
            {lowStockCount}
          </p>
        </div>
        <div className="bg-white border border-[#E8E0D5] rounded-xl p-4 shadow-2xs">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-red-700">
            Out of Stock
          </p>
          <p className="text-2xl font-serif font-bold text-red-700 mt-1 tabular-nums">
            {outOfStockCount}
          </p>
        </div>
      </div>

      {/* Stock Table */}
      <section className="bg-white border border-[#E8E0D5] rounded-xl overflow-hidden shadow-xs">
        <div className="px-5 py-3.5 border-b border-[#E8E0D5] bg-[#FAF4EA]">
          <h2 className="font-serif text-lg font-bold text-[#5C3D1E]">Current Stock Levels</h2>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs min-w-[640px]">
            <thead className="bg-[#FDFBF7] border-b border-[#E8E0D5] text-[#5C3D1E] uppercase tracking-wider text-[10px]">
              <tr>
                <th className="py-2.5 px-4">Product</th>
                <th className="py-2.5 px-4">Status</th>
                <th className="py-2.5 px-4">Stock</th>
                <th className="py-2.5 px-4">Est. Days of Stock</th>
                <th className="py-2.5 px-4">Health</th>
                <th className="py-2.5 px-4 text-right print:hidden">Adjust</th>
                <th className="py-2.5 px-4 text-right hidden print:table-cell">Counted</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E8E0D5]/60">
              {products.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-8 px-4 text-center text-[#6B6B6B]">
                    No products found.
                  </td>
                </tr>
              ) : (
                products.map((product) => {
                  const qty = Number(product.stock_quantity || 0);
                  const sold30d = Number(product.units_sold_30d || 0);
                  const estDaysLabel =
                    sold30d > 0 ? `~${Math.max(0, Math.round(qty / (sold30d / 30)))} days` : 'No sales yet';
                  const isOut = qty === 0;
                  const isLow = qty > 0 && qty <= lowStockThreshold;
                  const isEditing = adjustingId === product.id;

                  return (
                    <React.Fragment key={product.id}>
                      <tr className="hover:bg-[#FAF4EA]/40">
                        <td className="py-3 px-4">
                          <div className="font-semibold text-[#1A1A1A]">{product.name}</div>
                          <div className="text-[11px] font-mono text-[#6B6B6B]">
                            {product.slug} &middot; {product.category}
                          </div>
                        </td>
                        <td className="py-3 px-4">
                          <span
                            className={`inline-flex px-2 py-0.5 rounded-full text-[10px] font-semibold uppercase tracking-wide ${
                              product.is_active
                                ? 'bg-[#3A7D44]/10 text-[#285730]'
                                : 'bg-[#E8E0D5] text-[#5C3D1E]'
                            }`}
                          >
                            {product.is_active ? 'Active' : 'Draft'}
                          </span>
                        </td>
                        <td className="py-3 px-4 font-serif text-base font-bold text-[#5C3D1E] tabular-nums">
                          {qty}
                        </td>
                        <td className="py-3 px-4 text-xs text-[#6B6B6B] tabular-nums">
                          {estDaysLabel}
                          {sold30d > 0 && (
                            <span className="block text-[10px] text-[#6B6B6B]/80">
                              {sold30d} sold / 30d
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-4">
                          {isOut ? (
                            <span className="inline-flex px-2 py-0.5 rounded-full text-[10px] font-semibold bg-red-100 text-red-800 uppercase tracking-wide">
                              Out of stock
                            </span>
                          ) : isLow ? (
                            <span className="inline-flex px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-100 text-amber-900 uppercase tracking-wide">
                              Low stock
                            </span>
                          ) : (
                            <span className="inline-flex px-2 py-0.5 rounded-full text-[10px] font-semibold bg-[#3A7D44]/10 text-[#285730] uppercase tracking-wide">
                              Healthy
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-4 text-right print:hidden">
                          {isEditing ? (
                            <button
                              type="button"
                              onClick={() => setAdjustingId(null)}
                              className="px-2.5 py-1 rounded-md border border-[#E8E0D5] text-xs font-semibold text-[#5C3D1E] hover:bg-[#FAF4EA] min-h-[36px]"
                            >
                              Cancel
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => openAdjust(product.id)}
                              className="px-3 py-1.5 rounded-md bg-[#5C3D1E] text-[#FBF6EE] text-xs font-semibold hover:bg-[#3E2914] transition-colors min-h-[36px]"
                            >
                              Adjust Stock
                            </button>
                          )}
                        </td>
                        <td className="py-3 px-4 text-right hidden print:table-cell">
                          <span className="inline-block w-16 border-b border-[#5C3D1E]">&nbsp;</span>
                        </td>
                      </tr>

                      {isEditing && (
                        <tr className="bg-[#FAF4EA]/70 print:hidden">
                          <td colSpan={7} className="p-4 space-y-3">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-[11px] font-semibold text-[#5C3D1E]">Quick add:</span>
                              {[10, 25, 50].map((inc) => (
                                <button
                                  key={inc}
                                  type="button"
                                  onClick={() => applyQuickDelta(inc)}
                                  className="px-2.5 py-1 rounded-md border border-[#D4C5B3] bg-white text-xs font-semibold text-[#5C3D1E] hover:bg-[#F3EBDD] min-h-[36px]"
                                >
                                  +{inc}
                                </button>
                              ))}
                            </div>
                            <div className="flex flex-col sm:flex-row sm:items-end gap-3">
                              <div className="sm:w-36">
                                <label
                                  htmlFor={`delta-${product.id}`}
                                  className="block text-[11px] font-semibold text-[#5C3D1E] mb-1"
                                >
                                  Change (+/- units)
                                </label>
                                <input
                                  id={`delta-${product.id}`}
                                  type="number"
                                  step={1}
                                  value={deltaInput}
                                  onChange={(e) => setDeltaInput(e.target.value)}
                                  placeholder="e.g. +20 or -5"
                                  className="w-full px-3 py-2 rounded-lg border border-[#D4C5B3] bg-white text-sm text-[#1A1A1A] focus:outline-none focus:ring-2 focus:ring-[#C9952A]"
                                />
                              </div>

                              <div className="flex-1 min-w-0">
                                <label
                                  htmlFor={`reason-${product.id}`}
                                  className="block text-[11px] font-semibold text-[#5C3D1E] mb-1"
                                >
                                  Mandatory Reason
                                </label>
                                <input
                                  id={`reason-${product.id}`}
                                  type="text"
                                  maxLength={300}
                                  value={reasonInput}
                                  onChange={(e) => setReasonInput(e.target.value)}
                                  placeholder="e.g. New batch #2026-12 received, or damaged bottles"
                                  className="w-full px-3 py-2 rounded-lg border border-[#D4C5B3] bg-white text-sm text-[#1A1A1A] focus:outline-none focus:ring-2 focus:ring-[#C9952A]"
                                />
                              </div>

                              <button
                                type="button"
                                disabled={isSaving}
                                onClick={() => handleAdjustSubmit(product)}
                                className="px-4 py-2 rounded-lg bg-[#C9952A] text-[#3E2914] text-xs font-bold hover:bg-[#B88622] disabled:opacity-60 transition-colors shrink-0"
                              >
                                {isSaving ? 'Saving...' : 'Save Adjustment'}
                              </button>
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Inventory Movement Log */}
      <section className="bg-white border border-[#E8E0D5] rounded-xl overflow-hidden shadow-xs print:hidden">
        <div className="px-5 py-3.5 border-b border-[#E8E0D5] bg-[#FAF4EA] flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <h2 className="font-serif text-lg font-bold text-[#5C3D1E]">Recent Stock Movements</h2>
            <p className="text-[11px] text-[#6B6B6B] tabular-nums">
              Showing {filteredMovements.length} of {movements.length} movements
            </p>
          </div>
          <div className="flex flex-wrap gap-2 items-center text-xs">
            <select
              aria-label="Filter movements by product"
              value={movProductFilter}
              onChange={(e) => setMovProductFilter(e.target.value)}
              className="px-2.5 py-1.5 rounded-lg border border-[#D4C5B3] bg-white"
            >
              <option value="all">All products</option>
              {products.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
            <select
              aria-label="Filter movements by direction"
              value={movDirFilter}
              onChange={(e) => setMovDirFilter(e.target.value as 'all' | 'in' | 'out')}
              className="px-2.5 py-1.5 rounded-lg border border-[#D4C5B3] bg-white"
            >
              <option value="all">In &amp; Out</option>
              <option value="in">Stock in (+)</option>
              <option value="out">Stock out (-)</option>
            </select>
            <input
              type="date"
              aria-label="Movement from date"
              value={movDateFrom}
              onChange={(e) => setMovDateFrom(e.target.value)}
              className="px-2.5 py-1.5 rounded-lg border border-[#D4C5B3] bg-white"
            />
            <input
              type="date"
              aria-label="Movement to date"
              value={movDateTo}
              onChange={(e) => setMovDateTo(e.target.value)}
              className="px-2.5 py-1.5 rounded-lg border border-[#D4C5B3] bg-white"
            />
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs min-w-[600px]">
            <thead className="bg-[#FDFBF7] border-b border-[#E8E0D5] text-[#5C3D1E] uppercase tracking-wider text-[10px]">
              <tr>
                <th className="py-2.5 px-4">When</th>
                <th className="py-2.5 px-4">Product</th>
                <th className="py-2.5 px-4">Delta</th>
                <th className="py-2.5 px-4">Stock Change</th>
                <th className="py-2.5 px-4">Reason</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E8E0D5]/60">
              {filteredMovements.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-8 px-4 text-center text-[#6B6B6B]">
                    {movementsAvailable
                      ? movements.length === 0
                        ? 'No stock adjustments recorded yet.'
                        : 'No stock movements match the selected filters.'
                      : 'Movement log will appear after applying the Part A schema migration.'}
                  </td>
                </tr>
              ) : (
                filteredMovements.map((mov) => (
                  <tr key={mov.id} className="hover:bg-[#FAF4EA]/40">
                    <td className="py-2.5 px-4 whitespace-nowrap text-[#6B6B6B] tabular-nums">
                      {new Date(mov.created_at).toLocaleString('en-IN')}
                    </td>
                    <td className="py-2.5 px-4 font-semibold text-[#1A1A1A]">
                      {mov.product_name || mov.product_slug || mov.product_id.slice(0, 8)}
                    </td>
                    <td
                      className={`py-2.5 px-4 font-mono font-bold tabular-nums ${
                        mov.delta > 0 ? 'text-[#285730]' : 'text-red-700'
                      }`}
                    >
                      {mov.delta > 0 ? `+${mov.delta}` : mov.delta}
                    </td>
                    <td className="py-2.5 px-4 font-mono text-[#6B6B6B] tabular-nums">
                      {mov.previous_stock} &rarr; {mov.new_stock}
                    </td>
                    <td className="py-2.5 px-4 text-[#1A1A1A]">{mov.reason}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
