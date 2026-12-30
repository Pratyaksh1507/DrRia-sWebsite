'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';

type CouponStatusChip = 'all' | 'active' | 'scheduled' | 'expired' | 'inactive';

function getCouponLifecycleStatus(c: AdminCouponRow, nowMs: number): Exclude<CouponStatusChip, 'all'> {
  if (!c.is_active) return 'inactive';
  const startMs = Date.parse(c.starts_at);
  const expMs = c.expires_at ? Date.parse(c.expires_at) : null;
  if (expMs !== null && !Number.isNaN(expMs) && expMs < nowMs) return 'expired';
  if (!Number.isNaN(startMs) && startMs > nowMs) return 'scheduled';
  return 'active';
}

export interface AdminCouponRow {
  id: string;
  code: string;
  discount_type: 'percentage' | 'flat';
  discount_value: number;
  min_order_value: number;
  max_discount: number | null;
  usage_limit: number | null;
  per_customer_limit: number | null;
  applicable_product_ids: string[] | null;
  first_order_only: boolean;
  times_used: number;
  redemption_count: number;
  is_active: boolean;
  starts_at: string;
  expires_at: string | null;
  created_at: string;
}

export interface CouponProductOption {
  id: string;
  name: string;
  slug: string;
}

interface AdminCouponsManagerProps {
  initialCoupons: AdminCouponRow[];
  productOptions: CouponProductOption[];
  initialError?: string | null;
}

function toDatetimeLocalValue(iso: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(
    d.getHours()
  )}:${pad(d.getMinutes())}`;
}

function emptyForm() {
  const now = new Date();
  now.setMinutes(0, 0, 0);
  return {
    code: '',
    discount_type: 'percentage' as 'percentage' | 'flat',
    discount_value: '10',
    min_order_value: '0',
    max_discount: '',
    usage_limit: '',
    per_customer_limit: '',
    applicable_product_ids: [] as string[],
    first_order_only: false,
    is_active: true,
    starts_at: toDatetimeLocalValue(now.toISOString()),
    expires_at: '',
  };
}

export default function AdminCouponsManager({
  initialCoupons,
  productOptions,
  initialError = null,
}: AdminCouponsManagerProps) {
  const [coupons, setCoupons] = useState<AdminCouponRow[]>(initialCoupons);
  const [statusChip, setStatusChip] = useState<CouponStatusChip>('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingCoupon, setEditingCoupon] = useState<AdminCouponRow | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<AdminCouponRow | null>(null);
  const [form, setForm] = useState(emptyForm);
  const [isSaving, setIsSaving] = useState(false);
  const [notice, setNotice] = useState<{
    type: 'success' | 'error';
    message: string;
    mfaRequired?: boolean;
  } | null>(initialError ? { type: 'error', message: initialError } : null);

  const [nowMs] = useState(() => Date.now());

  const chipCounts = useMemo(() => {
    const counts = { all: coupons.length, active: 0, scheduled: 0, expired: 0, inactive: 0 };
    for (const c of coupons) {
      counts[getCouponLifecycleStatus(c, nowMs)] += 1;
    }
    return counts;
  }, [coupons, nowMs]);

  const filteredCoupons = useMemo(() => {
    if (statusChip === 'all') return coupons;
    return coupons.filter((c) => getCouponLifecycleStatus(c, nowMs) === statusChip);
  }, [coupons, statusChip, nowMs]);

  const openCreate = () => {
    setEditingCoupon(null);
    setForm(emptyForm());
    setNotice(null);
    setModalOpen(true);
  };

  const openEdit = (c: AdminCouponRow) => {
    setEditingCoupon(c);
    setForm({
      code: c.code,
      discount_type: c.discount_type,
      discount_value: String(c.discount_value),
      min_order_value: String(c.min_order_value ?? 0),
      max_discount: c.max_discount !== null && c.max_discount !== undefined ? String(c.max_discount) : '',
      usage_limit: c.usage_limit !== null && c.usage_limit !== undefined ? String(c.usage_limit) : '',
      per_customer_limit:
        c.per_customer_limit !== null && c.per_customer_limit !== undefined
          ? String(c.per_customer_limit)
          : '',
      applicable_product_ids: Array.isArray(c.applicable_product_ids) ? c.applicable_product_ids : [],
      first_order_only: Boolean(c.first_order_only),
      is_active: Boolean(c.is_active),
      starts_at: toDatetimeLocalValue(c.starts_at),
      expires_at: toDatetimeLocalValue(c.expires_at),
    });
    setNotice(null);
    setModalOpen(true);
  };

  const toggleProductSelection = (id: string) => {
    setForm((prev) => ({
      ...prev,
      applicable_product_ids: prev.applicable_product_ids.includes(id)
        ? prev.applicable_product_ids.filter((item) => item !== id)
        : [...prev.applicable_product_ids, id],
    }));
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSaving(true);
    setNotice(null);

    const payload = {
      code: form.code.trim().toUpperCase(),
      discount_type: form.discount_type,
      discount_value: Number(form.discount_value),
      min_order_value: Number(form.min_order_value || 0),
      max_discount: form.max_discount.trim() ? Number(form.max_discount) : null,
      usage_limit: form.usage_limit.trim() ? Number(form.usage_limit) : null,
      per_customer_limit: form.per_customer_limit.trim() ? Number(form.per_customer_limit) : null,
      applicable_product_ids:
        form.applicable_product_ids.length > 0 ? form.applicable_product_ids : null,
      first_order_only: form.first_order_only,
      is_active: form.is_active,
      starts_at: form.starts_at ? new Date(form.starts_at).toISOString() : '',
      expires_at: form.expires_at ? new Date(form.expires_at).toISOString() : null,
    };

    try {
      const url = editingCoupon ? `/api/admin/coupons/${editingCoupon.id}` : '/api/admin/coupons';
      const method = editingCoupon ? 'PATCH' : 'POST';
      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        setNotice({
          type: 'error',
          message: data.error || 'Unable to save coupon.',
          mfaRequired: data.code === 'mfa_challenge_required',
        });
        return;
      }

      if (editingCoupon) {
        setCoupons((prev) =>
          prev.map((item) => (item.id === editingCoupon.id ? data.coupon : item))
        );
        setNotice({ type: 'success', message: `Coupon ${data.coupon.code} updated.` });
      } else {
        setCoupons((prev) => [data.coupon, ...prev]);
        setNotice({ type: 'success', message: `Coupon ${data.coupon.code} created.` });
      }
      setModalOpen(false);
    } catch {
      setNotice({ type: 'error', message: 'Network error while saving coupon.' });
    } finally {
      setIsSaving(false);
    }
  };

  const handleToggleActive = async (coupon: AdminCouponRow) => {
    setNotice(null);
    try {
      const res = await fetch(`/api/admin/coupons/${coupon.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ is_active: !coupon.is_active }),
      });
      const data = await res.json();
      if (!res.ok) {
        setNotice({
          type: 'error',
          message: data.error || 'Unable to change coupon status.',
          mfaRequired: data.code === 'mfa_challenge_required',
        });
        return;
      }
      setCoupons((prev) => prev.map((c) => (c.id === coupon.id ? data.coupon : c)));
      setNotice({
        type: 'success',
        message: `Coupon ${coupon.code} ${data.coupon.is_active ? 'activated' : 'deactivated'}.`,
      });
    } catch {
      setNotice({ type: 'error', message: 'Network error while toggling coupon.' });
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setIsSaving(true);
    setNotice(null);
    try {
      const res = await fetch(`/api/admin/coupons/${deleteTarget.id}`, {
        method: 'DELETE',
      });
      const data = await res.json();
      if (!res.ok) {
        setNotice({
          type: 'error',
          message: data.error || 'Unable to delete coupon.',
          mfaRequired: data.code === 'mfa_challenge_required',
        });
        setDeleteTarget(null);
        return;
      }
      setCoupons((prev) => prev.filter((c) => c.id !== deleteTarget.id));
      setNotice({ type: 'success', message: `Deleted unused coupon ${deleteTarget.code}.` });
      setDeleteTarget(null);
    } catch {
      setNotice({ type: 'error', message: 'Network error while deleting coupon.' });
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 border-b border-[#E8E0D5] pb-3">
        <div>
          <h1 className="text-2xl font-serif font-bold text-[#5C3D1E]">Coupons</h1>
          <p className="text-sm text-[#5C3D1E]/70 mt-1">
            Create and manage discount codes. Coupons are stored here and not yet connected to
            storefront checkout.
          </p>
        </div>
        <button
          type="button"
          onClick={openCreate}
          className="inline-flex items-center justify-center px-4 py-2 rounded-lg bg-[#5C3D1E] text-[#FBF6EE] text-xs font-semibold hover:bg-[#3E2914] transition-colors self-start sm:self-auto"
        >
          Create Coupon
        </button>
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

      {/* Status Filter Chips & Reconciled Summary */}
      <div className="bg-[#FAF4EA] border border-[#E8E0D5] rounded-xl p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter coupons by status">
          {(
            [
              { key: 'all', label: 'All' },
              { key: 'active', label: 'Active' },
              { key: 'scheduled', label: 'Scheduled' },
              { key: 'expired', label: 'Expired' },
              { key: 'inactive', label: 'Inactive' },
            ] as const
          ).map((chip) => {
            const active = statusChip === chip.key;
            return (
              <button
                key={chip.key}
                type="button"
                aria-pressed={active}
                onClick={() => setStatusChip(chip.key)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold transition-colors min-h-[34px] ${
                  active
                    ? 'bg-[#5C3D1E] text-[#FBF6EE]'
                    : 'bg-white text-[#5C3D1E] border border-[#E8E0D5] hover:bg-[#F3EBDD]'
                }`}
              >
                <span>{chip.label}</span>
                <span className="tabular-nums opacity-80">{chipCounts[chip.key]}</span>
              </button>
            );
          })}
        </div>
        <span className="text-xs font-medium text-[#5C3D1E] tabular-nums shrink-0">
          Showing {filteredCoupons.length} of {coupons.length} coupons
        </span>
      </div>

      <section className="bg-white border border-[#E8E0D5] rounded-xl overflow-hidden shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs min-w-[740px]">
            <thead className="bg-[#FAF4EA] border-b border-[#E8E0D5] text-[#5C3D1E] uppercase tracking-wider text-[10px]">
              <tr>
                <th className="py-3 px-4">Code</th>
                <th className="py-3 px-4">Discount</th>
                <th className="py-3 px-4">Limits &amp; Rules</th>
                <th className="py-3 px-4">Validity</th>
                <th className="py-3 px-4">Used</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E8E0D5]/60">
              {filteredCoupons.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-10 px-4 text-center text-[#6B6B6B]">
                    {coupons.length === 0
                      ? 'No coupons created yet. Click "Create Coupon" to add your first code.'
                      : 'No coupons match the selected status filter.'}
                  </td>
                </tr>
              ) : (
                filteredCoupons.map((c) => {
                  const usedTotal = Math.max(
                    Number(c.times_used || 0),
                    Number(c.redemption_count || 0)
                  );
                  const canDelete = usedTotal === 0;
                  const lifecycle = getCouponLifecycleStatus(c, nowMs);
                  const usagePct =
                    c.usage_limit && c.usage_limit > 0
                      ? Math.min(100, Math.round((usedTotal / c.usage_limit) * 100))
                      : null;
                  const badgeStyle =
                    lifecycle === 'active'
                      ? 'bg-[#3A7D44]/10 text-[#285730]'
                      : lifecycle === 'scheduled'
                      ? 'bg-[#C9952A]/20 text-[#5C3D1E]'
                      : lifecycle === 'expired'
                      ? 'bg-red-100 text-red-800'
                      : 'bg-[#E8E0D5] text-[#5C3D1E]';
                  const badgeLabel =
                    lifecycle === 'active'
                      ? 'Active'
                      : lifecycle === 'scheduled'
                      ? 'Scheduled'
                      : lifecycle === 'expired'
                      ? 'Expired'
                      : 'Inactive';
                  return (
                    <tr key={c.id} className="hover:bg-[#FAF4EA]/40">
                      <td className="py-3 px-4">
                        <span className="font-mono font-bold text-sm text-[#5C3D1E]">{c.code}</span>
                        {c.first_order_only && (
                          <span className="block text-[10px] text-[#C9952A] font-semibold mt-0.5">
                            First order only
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-4 font-semibold text-[#1A1A1A] tabular-nums">
                        {c.discount_type === 'percentage'
                          ? `${c.discount_value}% off`
                          : `₹${c.discount_value} off`}
                        {c.max_discount ? (
                          <span className="block text-[11px] font-normal text-[#6B6B6B]">
                            Max ₹{c.max_discount}
                          </span>
                        ) : null}
                      </td>
                      <td className="py-3 px-4 text-[#6B6B6B] space-y-0.5">
                        <div>Min order: ₹{c.min_order_value}</div>
                        <div>
                          Total cap: {c.usage_limit ?? 'Unlimited'} &middot; Per customer:{' '}
                          {c.per_customer_limit ?? 'Unlimited'}
                        </div>
                        {Array.isArray(c.applicable_product_ids) &&
                        c.applicable_product_ids.length > 0 ? (
                          <div className="text-[11px] text-[#5C3D1E]">
                            {c.applicable_product_ids.length} selected product(s)
                          </div>
                        ) : (
                          <div className="text-[11px]">All products</div>
                        )}
                      </td>
                      <td className="py-3 px-4 text-[#6B6B6B] tabular-nums whitespace-nowrap">
                        <div>Start: {new Date(c.starts_at).toLocaleDateString('en-IN')}</div>
                        <div>
                          End:{' '}
                          {c.expires_at
                            ? new Date(c.expires_at).toLocaleDateString('en-IN')
                            : 'No expiry'}
                        </div>
                      </td>
                      <td className="py-3 px-4 font-mono font-semibold text-[#5C3D1E] tabular-nums min-w-[110px]">
                        <div>
                          {usedTotal}
                          {c.usage_limit ? ` / ${c.usage_limit}` : ''}
                        </div>
                        {usagePct !== null && (
                          <div
                            className="mt-1 h-1.5 w-full rounded-full bg-[#E8E0D5] overflow-hidden"
                            aria-label={`${usagePct}% of usage limit redeemed`}
                          >
                            <div
                              className="h-full rounded-full bg-[#C9952A]"
                              style={{ width: `${usagePct}%` }}
                            />
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4">
                        <span
                          className={`inline-flex px-2 py-0.5 rounded-full text-[10px] font-semibold uppercase tracking-wide ${badgeStyle}`}
                        >
                          {badgeLabel}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap space-x-1.5">
                        <button
                          type="button"
                          onClick={() => openEdit(c)}
                          className="px-2.5 py-1 rounded border border-[#E8E0D5] text-[#5C3D1E] font-semibold hover:bg-[#FAF4EA]"
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => handleToggleActive(c)}
                          className="px-2.5 py-1 rounded border border-[#E8E0D5] text-[#5C3D1E] font-semibold hover:bg-[#FAF4EA]"
                        >
                          {c.is_active ? 'Deactivate' : 'Activate'}
                        </button>
                        {canDelete && (
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(c)}
                            className="px-2.5 py-1 rounded border border-red-200 text-red-700 font-semibold hover:bg-red-50"
                          >
                            Delete
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Create / Edit Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3 sm:p-6 overflow-y-auto"
          role="dialog"
          aria-modal="true"
          aria-label={editingCoupon ? 'Edit Coupon' : 'Create Coupon'}
        >
          <div className="bg-[#FBF6EE] border border-[#E8E0D5] rounded-2xl w-full max-w-2xl max-h-[90vh] overflow-y-auto p-5 sm:p-6 shadow-xl">
            <div className="flex items-center justify-between border-b border-[#E8E0D5] pb-3 mb-4">
              <h2 className="font-serif text-xl font-bold text-[#5C3D1E]">
                {editingCoupon ? `Edit Coupon: ${editingCoupon.code}` : 'Create New Coupon'}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="text-sm font-semibold text-[#5C3D1E]/70 hover:text-[#5C3D1E] px-2 py-1"
              >
                Close
              </button>
            </div>

            <form onSubmit={handleSave} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-[#5C3D1E] mb-1">
                    Coupon Code
                  </label>
                  <input
                    required
                    type="text"
                    value={form.code}
                    onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })}
                    placeholder="GLOW15"
                    className="w-full px-3 py-2 rounded-lg border border-[#D4C5B3] bg-white font-mono text-sm uppercase focus:outline-none focus:ring-2 focus:ring-[#C9952A]"
                  />
                  <p className="text-[11px] text-[#6B6B6B] mt-1">
                    3-32 chars, uppercase letters, numbers, hyphens or underscores.
                  </p>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#5C3D1E] mb-1">
                    Discount Type
                  </label>
                  <select
                    value={form.discount_type}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        discount_type: e.target.value as 'percentage' | 'flat',
                      })
                    }
                    className="w-full px-3 py-2 rounded-lg border border-[#D4C5B3] bg-white text-sm focus:outline-none focus:ring-2 focus:ring-[#C9952A]"
                  >
                    <option value="percentage">Percentage (1% - 90%)</option>
                    <option value="flat">Flat amount (₹)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#5C3D1E] mb-1">
                    {form.discount_type === 'percentage' ? 'Discount Percent (1-90)' : 'Discount Amount (₹)'}
                  </label>
                  <input
                    required
                    type="number"
                    min={1}
                    max={form.discount_type === 'percentage' ? 90 : 100000}
                    value={form.discount_value}
                    onChange={(e) => setForm({ ...form, discount_value: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-[#D4C5B3] bg-white text-sm focus:outline-none focus:ring-2 focus:ring-[#C9952A]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#5C3D1E] mb-1">
                    Minimum Order Value (₹)
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={form.min_order_value}
                    onChange={(e) => setForm({ ...form, min_order_value: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-[#D4C5B3] bg-white text-sm focus:outline-none focus:ring-2 focus:ring-[#C9952A]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#5C3D1E] mb-1">
                    Max Discount Cap (₹, optional)
                  </label>
                  <input
                    type="number"
                    min={1}
                    value={form.max_discount}
                    onChange={(e) => setForm({ ...form, max_discount: e.target.value })}
                    placeholder="No cap"
                    className="w-full px-3 py-2 rounded-lg border border-[#D4C5B3] bg-white text-sm focus:outline-none focus:ring-2 focus:ring-[#C9952A]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#5C3D1E] mb-1">
                    Total Usage Limit (optional)
                  </label>
                  <input
                    type="number"
                    min={1}
                    value={form.usage_limit}
                    onChange={(e) => setForm({ ...form, usage_limit: e.target.value })}
                    placeholder="Unlimited"
                    className="w-full px-3 py-2 rounded-lg border border-[#D4C5B3] bg-white text-sm focus:outline-none focus:ring-2 focus:ring-[#C9952A]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#5C3D1E] mb-1">
                    Per-Customer Limit (optional)
                  </label>
                  <input
                    type="number"
                    min={1}
                    value={form.per_customer_limit}
                    onChange={(e) => setForm({ ...form, per_customer_limit: e.target.value })}
                    placeholder="Unlimited"
                    className="w-full px-3 py-2 rounded-lg border border-[#D4C5B3] bg-white text-sm focus:outline-none focus:ring-2 focus:ring-[#C9952A]"
                  />
                </div>

                <div className="flex flex-col justify-end gap-2 pb-1">
                  <label className="inline-flex items-center gap-2 text-xs font-semibold text-[#5C3D1E]">
                    <input
                      type="checkbox"
                      checked={form.first_order_only}
                      onChange={(e) => setForm({ ...form, first_order_only: e.target.checked })}
                      className="rounded border-[#D4C5B3] accent-[#5C3D1E]"
                    />
                    First order only
                  </label>
                  <label className="inline-flex items-center gap-2 text-xs font-semibold text-[#5C3D1E]">
                    <input
                      type="checkbox"
                      checked={form.is_active}
                      onChange={(e) => setForm({ ...form, is_active: e.target.checked })}
                      className="rounded border-[#D4C5B3] accent-[#5C3D1E]"
                    />
                    Active immediately
                  </label>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#5C3D1E] mb-1">
                    Start Date &amp; Time
                  </label>
                  <input
                    required
                    type="datetime-local"
                    value={form.starts_at}
                    onChange={(e) => setForm({ ...form, starts_at: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-[#D4C5B3] bg-white text-sm focus:outline-none focus:ring-2 focus:ring-[#C9952A]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#5C3D1E] mb-1">
                    Expiry Date &amp; Time (optional)
                  </label>
                  <input
                    type="datetime-local"
                    value={form.expires_at}
                    onChange={(e) => setForm({ ...form, expires_at: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-[#D4C5B3] bg-white text-sm focus:outline-none focus:ring-2 focus:ring-[#C9952A]"
                  />
                </div>
              </div>

              {productOptions.length > 0 && (
                <div>
                  <p className="text-xs font-semibold text-[#5C3D1E] mb-1.5">
                    Applicable Products (leave unchecked for all products)
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-36 overflow-y-auto p-3 rounded-lg bg-white border border-[#E8E0D5]">
                    {productOptions.map((prod) => (
                      <label
                        key={prod.id}
                        className="inline-flex items-center gap-2 text-xs text-[#1A1A1A] cursor-pointer"
                      >
                        <input
                          type="checkbox"
                          checked={form.applicable_product_ids.includes(prod.id)}
                          onChange={() => toggleProductSelection(prod.id)}
                          className="accent-[#5C3D1E]"
                        />
                        <span className="truncate">{prod.name}</span>
                      </label>
                    ))}
                  </div>
                </div>
              )}

              <div className="flex flex-col-reverse sm:flex-row justify-end gap-2 pt-3 border-t border-[#E8E0D5]">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 rounded-lg border border-[#E8E0D5] bg-white text-xs font-semibold text-[#5C3D1E] hover:bg-[#FAF4EA]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSaving}
                  className="px-5 py-2 rounded-lg bg-[#5C3D1E] text-[#FBF6EE] text-xs font-semibold hover:bg-[#3E2914] disabled:opacity-60"
                >
                  {isSaving ? 'Saving...' : editingCoupon ? 'Save Changes' : 'Create Coupon'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirmation */}
      {deleteTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-[#FBF6EE] border border-[#E8E0D5] rounded-2xl max-w-md w-full p-6 shadow-xl space-y-4">
            <h2 className="font-serif text-lg font-bold text-[#5C3D1E]">
              Delete coupon {deleteTarget.code}?
            </h2>
            <p className="text-xs text-[#6B6B6B]">
              This coupon has never been redeemed and will be permanently removed. An audit entry
              will be recorded.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="px-4 py-2 rounded-lg border border-[#E8E0D5] bg-white text-xs font-semibold text-[#5C3D1E]"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isSaving}
                onClick={handleConfirmDelete}
                className="px-4 py-2 rounded-lg bg-red-700 text-white text-xs font-semibold hover:bg-red-800 disabled:opacity-60"
              >
                {isSaving ? 'Deleting...' : 'Delete Coupon'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
