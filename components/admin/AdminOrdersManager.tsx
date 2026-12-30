'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { formatPaiseINR } from '@/lib/money';
import { maskPhoneNumber } from '@/lib/admin-part-a';
import { describeOrderStatusesForCustomer, type ApprovalStatus, type FulfilmentStatus, type LegacyOrderStatus, type PaymentStatus } from '@/lib/order-status';

export interface OrderItem {
  id?: string;
  product_slug: string;
  product_name: string;
  unit_price: number;
  quantity: number;
  hsn_code?: string | null;
}

export interface AdminOrder {
  id: string;
  order_number?: string | null;
  user_id: string | null;
  status: LegacyOrderStatus;
  payment_status: PaymentStatus;
  approval_status: ApprovalStatus;
  fulfilment_status: FulfilmentStatus;
  rejection_reason?: string | null;
  subtotal: number;
  shipping: number;
  total: number;
  subtotal_paise: number;
  shipping_paise: number;
  total_paise: number;
  address_snapshot: {
    name?: string;
    phone?: string;
    line1?: string;
    line2?: string;
    city?: string;
    state?: string;
    pincode?: string;
  } | null;
  razorpay_order_id?: string | null;
  razorpay_payment_id?: string | null;
  courier_name?: string | null;
  awb_number?: string | null;
  tracking_url?: string | null;
  shipped_at?: string | null;
  delivered_at?: string | null;
  cancellation_reason?: string | null;
  created_at: string;
  updated_at: string;
  items?: OrderItem[];
}

export interface OrderMetrics {
  totalOrders: number;
  totalRevenuePaise: number;
  awaitingApproval: number;
  pendingFulfillment: number;
  pendingPayment: number;
  inTransit: number;
  delivered: number;
}

interface AdminOrdersManagerProps {
  initialOrders: AdminOrder[];
  initialMetrics: OrderMetrics;
  initialSearch?: string;
  initialError?: string | null;
}

const COURIER_PRESETS = ['Delhivery', 'Blue Dart', 'Shiprocket', 'DTDC', 'India Post', 'Shadowfax', 'Ecom Express'];

export default function AdminOrdersManager({
  initialOrders,
  initialMetrics,
  initialSearch = '',
  initialError = null,
}: AdminOrdersManagerProps) {
  const router = useRouter();
  const [orders, setOrders] = useState<AdminOrder[]>(initialOrders);
  const [metrics] = useState<OrderMetrics>(initialMetrics);
  const [search, setSearch] = useState(initialSearch);
  const [statusFilter, setStatusFilter] = useState('all');

  const [activeOrder, setActiveOrder] = useState<AdminOrder | null>(null);
  const [fulfilmentEdit, setFulfilmentEdit] = useState<FulfilmentStatus>('not_started');
  const [courierName, setCourierName] = useState('');
  const [awbNumber, setAwbNumber] = useState('');
  const [trackingUrl, setTrackingUrl] = useState('');
  const [reasonInput, setReasonInput] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [notice, setNotice] = useState<{
    type: 'success' | 'error';
    message: string;
    mfaRequired?: boolean;
  } | null>(initialError ? { type: 'error', message: initialError } : null);

  const openOrderModal = (order: AdminOrder) => {
    setActiveOrder(order);
    setFulfilmentEdit(order.fulfilment_status);
    setCourierName(order.courier_name || '');
    setAwbNumber(order.awb_number || '');
    setTrackingUrl(order.tracking_url || '');
    setReasonInput(order.rejection_reason || order.cancellation_reason || '');
    setNotice(null);
  };

  const applyOrderPatch = async (payload: Record<string, unknown>, successMsg: string) => {
    if (!activeOrder) return;
    setIsSubmitting(true);
    setNotice(null);
    try {
      const res = await fetch(`/api/admin/orders/${activeOrder.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        setNotice({
          type: 'error',
          message: data.error || 'Unable to update order.',
          mfaRequired: data.code === 'mfa_step_up_required',
        });
        return;
      }

      const updated = data.order;
      const merged: AdminOrder = { ...activeOrder, ...updated };
      setOrders((prev) => prev.map((o) => (o.id === merged.id ? merged : o)));
      setActiveOrder(merged);
      setFulfilmentEdit(merged.fulfilment_status);
      setNotice({ type: 'success', message: successMsg });
      router.refresh();
    } catch {
      setNotice({ type: 'error', message: 'Network error while updating order.' });
    } finally {
      setIsSubmitting(false);
    }
  };

  const filteredOrders = useMemo(() => {
    const term = search.toLowerCase().trim();
    return orders.filter((order) => {
      const matchesFilter =
        statusFilter === 'all'
          ? true
          : statusFilter === 'awaiting_approval'
          ? order.payment_status === 'paid' && order.approval_status === 'pending' && order.fulfilment_status !== 'cancelled'
          : statusFilter === 'to_ship'
          ? ['processing', 'packed'].includes(order.fulfilment_status)
          : statusFilter === 'pending_payment'
          ? order.payment_status === 'pending' && order.fulfilment_status !== 'cancelled'
          : order.fulfilment_status === statusFilter;

      if (!matchesFilter) return false;
      if (!term) return true;

      const addr = order.address_snapshot || {};
      return (
        order.id.toLowerCase().includes(term) ||
        (order.order_number?.toLowerCase().includes(term) ?? false) ||
        (addr.name?.toLowerCase().includes(term) ?? false) ||
        (addr.city?.toLowerCase().includes(term) ?? false) ||
        (order.awb_number?.toLowerCase().includes(term) ?? false)
      );
    });
  }, [orders, search, statusFilter]);

  const filteredTotalPaise = filteredOrders.reduce((s, o) => s + (o.total_paise || 0), 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 border-b border-[#E8E0D5] pb-3 print:hidden">
        <div>
          <h1 className="font-serif text-2xl font-bold text-[#5C3D1E]">Orders</h1>
          <p className="text-sm text-[#5C3D1E]/70 mt-1">
            Review paid orders, approve or reject, update shipping, and print packing slips.
          </p>
        </div>
        <button
          type="button"
          onClick={() => router.refresh()}
          className="inline-flex items-center px-3.5 py-2 rounded-lg text-xs font-semibold bg-white border border-[#E8E0D5] text-[#5C3D1E] hover:bg-[#FAF4EA] self-start sm:self-auto"
        >
          Refresh
        </button>
      </div>

      {notice && (
        <div
          role="alert"
          className={`p-3.5 rounded-xl border text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2 print:hidden ${
            notice.type === 'success'
              ? 'bg-[#3A7D44]/10 border-[#3A7D44]/30 text-[#285730]'
              : 'bg-red-50 border-red-200 text-red-900'
          }`}
        >
          <span>{notice.message}</span>
          {notice.mfaRequired && (
            <Link href="/admin/mfa/challenge?next=/admin/orders" className="font-semibold underline text-[#5C3D1E] shrink-0">
              Re-verify MFA
            </Link>
          )}
        </div>
      )}

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3 print:hidden">
        <div className="bg-white border border-[#E8E0D5] rounded-xl p-4 shadow-2xs">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-[#6B6B6B]">Total Orders</p>
          <p className="text-2xl font-serif font-bold text-[#5C3D1E] mt-1 tabular-nums">{metrics.totalOrders}</p>
        </div>
        <div className="bg-white border border-[#E8E0D5] rounded-xl p-4 shadow-2xs">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-[#C9952A]">Awaiting Confirmation</p>
          <p className="text-2xl font-serif font-bold text-[#5C3D1E] mt-1 tabular-nums">{metrics.awaitingApproval}</p>
        </div>
        <div className="bg-white border border-[#E8E0D5] rounded-xl p-4 shadow-2xs">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-[#6B6B6B]">To Pack / Ship</p>
          <p className="text-2xl font-serif font-bold text-[#5C3D1E] mt-1 tabular-nums">{metrics.pendingFulfillment}</p>
        </div>
        <div className="bg-white border border-[#E8E0D5] rounded-xl p-4 shadow-2xs">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-[#3A7D44]">Delivered</p>
          <p className="text-2xl font-serif font-bold text-[#3A7D44] mt-1 tabular-nums">{metrics.delivered}</p>
        </div>
        <div className="col-span-2 lg:col-span-1 bg-white border border-[#E8E0D5] rounded-xl p-4 shadow-2xs">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-[#6B6B6B]">Paid Revenue</p>
          <p className="text-xl font-serif font-bold text-[#5C3D1E] mt-1 tabular-nums">
            {metrics.totalOrders === 0 ? 'No orders yet' : formatPaiseINR(metrics.totalRevenuePaise)}
          </p>
        </div>
      </div>

      {/* Filters + Reconciled Summary */}
      <div className="bg-[#FAF4EA] border border-[#E8E0D5] rounded-xl p-4 flex flex-col sm:flex-row gap-3 sm:items-center justify-between print:hidden">
        <div className="flex flex-col sm:flex-row gap-2.5 flex-1 min-w-0">
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search order ID, name, city, or AWB..."
            className="flex-1 min-w-0 px-3 py-2 rounded-lg border border-[#D4C5B3] bg-white text-xs focus:outline-none focus:ring-2 focus:ring-[#C9952A]"
          />
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            aria-label="Filter orders by status"
            className="px-3 py-2 rounded-lg border border-[#D4C5B3] bg-white text-xs focus:outline-none focus:ring-2 focus:ring-[#C9952A]"
          >
            <option value="all">All orders</option>
            <option value="awaiting_approval">Awaiting confirmation</option>
            <option value="pending_payment">Awaiting payment</option>
            <option value="to_ship">To pack / ship</option>
            <option value="shipped">Shipped</option>
            <option value="delivered">Delivered</option>
            <option value="cancelled">Cancelled</option>
          </select>
        </div>
        <span className="text-xs text-[#5C3D1E] font-medium tabular-nums shrink-0">
          Showing {filteredOrders.length} of {orders.length} · {formatPaiseINR(filteredTotalPaise)}
        </span>
      </div>

      {/* Orders Table */}
      <section className="bg-white border border-[#E8E0D5] rounded-xl overflow-hidden shadow-xs print:hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs min-w-[780px]">
            <thead className="bg-[#FDFBF7] border-b border-[#E8E0D5] text-[#5C3D1E] uppercase tracking-wider text-[10px]">
              <tr>
                <th className="py-3 px-4">Order</th>
                <th className="py-3 px-4">Customer</th>
                <th className="py-3 px-4">Payment / Confirm / Fulfil</th>
                <th className="py-3 px-4">Total</th>
                <th className="py-3 px-4">Date</th>
                <th className="py-3 px-4 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E8E0D5]/60">
              {filteredOrders.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-10 px-4 text-center text-[#6B6B6B]">
                    No orders match your current filter.
                  </td>
                </tr>
              ) : (
                filteredOrders.map((order) => {
                  const addr = order.address_snapshot || {};
                  const summary = describeOrderStatusesForCustomer(order);
                  return (
                    <tr key={order.id} className="hover:bg-[#FAF4EA]/40">
                      <td className="py-3 px-4">
                        <div className="font-mono font-bold text-[#5C3D1E]">
                          {order.order_number || order.id}
                        </div>
                        {order.order_number && (
                          <div className="text-[10px] font-mono text-[#6B6B6B]">{order.id}</div>
                        )}
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-semibold text-[#1A1A1A]">{addr.name || 'Customer'}</div>
                        <div className="text-[11px] text-[#6B6B6B]">
                          {addr.city || '—'} · <span className="font-mono">{maskPhoneNumber(addr.phone)}</span>
                        </div>
                      </td>
                      <td className="py-3 px-4 space-y-1">
                        <div className="font-semibold text-[#1A1A1A]">{summary.headline}</div>
                        <div className="flex flex-wrap gap-1 text-[10px]">
                          <span className="px-2 py-0.5 rounded-full bg-[#FAF4EA] border border-[#E8E0D5] text-[#5C3D1E]">
                            Pay: {order.payment_status}
                          </span>
                          <span className="px-2 py-0.5 rounded-full bg-[#FAF4EA] border border-[#E8E0D5] text-[#5C3D1E]">
                            Confirm: {order.approval_status}
                          </span>
                          <span className="px-2 py-0.5 rounded-full bg-[#FAF4EA] border border-[#E8E0D5] text-[#5C3D1E]">
                            Ship: {order.fulfilment_status}
                          </span>
                        </div>
                      </td>
                      <td className="py-3 px-4 font-serif font-bold text-[#5C3D1E] text-sm tabular-nums">
                        {formatPaiseINR(order.total_paise)}
                      </td>
                      <td className="py-3 px-4 text-[#6B6B6B] whitespace-nowrap tabular-nums">
                        {new Date(order.created_at).toLocaleDateString('en-IN', {
                          day: 'numeric',
                          month: 'short',
                          year: 'numeric',
                        })}
                      </td>
                      <td className="py-3 px-4 text-right">
                        <button
                          type="button"
                          onClick={() => openOrderModal(order)}
                          className="px-3 py-1.5 rounded-lg bg-[#5C3D1E] text-[#FBF6EE] text-xs font-semibold hover:bg-[#3E2914] min-h-[36px]"
                        >
                          Manage
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Order Detail & Approval Modal + Print Packing Slip */}
      {activeOrder && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3 sm:p-6 overflow-y-auto print:static print:bg-white print:p-0"
          role="dialog"
          aria-modal="true"
          aria-label={`Manage order ${activeOrder.id}`}
        >
          <div className="bg-[#FBF6EE] border border-[#E8E0D5] rounded-2xl w-full max-w-2xl max-h-[92vh] overflow-y-auto p-5 sm:p-6 shadow-xl space-y-5 print:border-0 print:shadow-none print:max-h-none print:bg-white">
            <div className="flex items-start justify-between border-b border-[#E8E0D5] pb-3 gap-2">
              <div className="min-w-0">
                <h2 className="font-serif text-xl font-bold text-[#5C3D1E]">
                  {activeOrder.order_number || activeOrder.id}
                </h2>
                <p className="text-xs text-[#6B6B6B]">
                  {describeOrderStatusesForCustomer(activeOrder).headline}
                </p>
                <p className="hidden print:block text-[11px] font-semibold text-amber-800 mt-1">
                  Packing Slip — Not a GST Tax Invoice
                </p>
              </div>
              <div className="flex items-center gap-2 print:hidden shrink-0">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="px-3 py-1.5 rounded-lg border border-[#E8E0D5] bg-white text-xs font-semibold text-[#5C3D1E] hover:bg-[#FAF4EA]"
                >
                  Print Packing Slip
                </button>
                <button
                  type="button"
                  onClick={() => setActiveOrder(null)}
                  className="px-2.5 py-1.5 text-xs font-semibold text-[#5C3D1E] hover:underline"
                >
                  Close
                </button>
              </div>
            </div>

            {/* Shipping & Contact (Full phone shown only in single-order view) */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
              <div className="p-4 rounded-xl bg-white border border-[#E8E0D5] space-y-1">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-[#6B6B6B]">
                  Delivery Address
                </div>
                <p className="font-bold text-[#1A1A1A]">{activeOrder.address_snapshot?.name || 'Customer'}</p>
                <p>{activeOrder.address_snapshot?.line1}</p>
                {activeOrder.address_snapshot?.line2 && <p>{activeOrder.address_snapshot.line2}</p>}
                <p>
                  {activeOrder.address_snapshot?.city}, {activeOrder.address_snapshot?.state} -{' '}
                  {activeOrder.address_snapshot?.pincode}
                </p>
                {activeOrder.address_snapshot?.phone && (
                  <p className="font-mono text-[#5C3D1E]">Phone: {activeOrder.address_snapshot.phone}</p>
                )}
              </div>

              <div className="p-4 rounded-xl bg-white border border-[#E8E0D5] space-y-1.5">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-[#6B6B6B]">
                  Order Summary
                </div>
                <div className="flex justify-between"><span>Subtotal</span><span className="tabular-nums">{formatPaiseINR(activeOrder.subtotal_paise)}</span></div>
                <div className="flex justify-between"><span>Shipping</span><span className="tabular-nums">{formatPaiseINR(activeOrder.shipping_paise)}</span></div>
                <div className="flex justify-between font-bold text-[#5C3D1E] pt-1 border-t border-[#E8E0D5]">
                  <span>Total</span><span className="tabular-nums">{formatPaiseINR(activeOrder.total_paise)}</span>
                </div>
                {activeOrder.razorpay_payment_id && (
                  <p className="text-[10px] font-mono text-[#6B6B6B] pt-1 break-all">
                    Payment ID: {activeOrder.razorpay_payment_id}
                  </p>
                )}
              </div>
            </div>

            {/* Line Items */}
            <div className="rounded-xl bg-white border border-[#E8E0D5] divide-y divide-[#E8E0D5]/60 text-xs">
              {(activeOrder.items || []).map((item) => (
                <div key={item.id || item.product_slug} className="p-3.5 flex items-center justify-between gap-2">
                  <div>
                    <div className="font-semibold text-[#1A1A1A]">{item.product_name}</div>
                    <div className="text-[11px] text-[#6B6B6B]">
                      Qty: {item.quantity} · Unit: ₹{item.unit_price}
                      {item.hsn_code ? ` · HSN ${item.hsn_code}` : ''}
                    </div>
                  </div>
                  <div className="font-bold text-[#5C3D1E] tabular-nums">
                    ₹{(item.unit_price * item.quantity).toLocaleString('en-IN')}
                  </div>
                </div>
              ))}
            </div>

            {/* Approval & Fulfilment Controls (hidden when printing) */}
            <div className="space-y-4 print:hidden">
              {activeOrder.payment_status === 'paid' &&
                activeOrder.approval_status === 'pending' &&
                activeOrder.fulfilment_status !== 'cancelled' && (
                  <div className="p-4 rounded-xl bg-[#FAF4EA] border border-[#C9952A]/40 space-y-3">
                    <div className="text-xs font-bold text-[#5C3D1E]">
                      Approval Decision (Paid Order)
                    </div>
                    <input
                      type="text"
                      value={reasonInput}
                      onChange={(e) => setReasonInput(e.target.value)}
                      placeholder="Rejection / cancellation reason (required to reject)"
                      className="w-full px-3 py-2 rounded-lg border border-[#D4C5B3] bg-white text-xs"
                    />
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        disabled={isSubmitting}
                        onClick={() =>
                          applyOrderPatch(
                            { approval_status: 'approved', fulfilment_status: 'processing' },
                            `Order ${activeOrder.id} approved and moved to processing.`
                          )
                        }
                        className="px-4 py-2 rounded-lg bg-[#3A7D44] text-white text-xs font-semibold hover:bg-[#2F6837] disabled:opacity-60"
                      >
                        Approve &amp; Process
                      </button>
                      <button
                        type="button"
                        disabled={isSubmitting || reasonInput.trim().length < 3}
                        onClick={() =>
                          applyOrderPatch(
                            {
                              approval_status: 'rejected',
                              fulfilment_status: 'cancelled',
                              rejection_reason: reasonInput.trim(),
                              cancellation_reason: reasonInput.trim(),
                            },
                            `Order ${activeOrder.id} rejected and cancelled.`
                          )
                        }
                        className="px-4 py-2 rounded-lg bg-red-700 text-white text-xs font-semibold hover:bg-red-800 disabled:opacity-50"
                      >
                        Reject &amp; Cancel
                      </button>
                    </div>
                    <p className="text-[11px] text-[#6B6B6B]">
                      Automated Razorpay refunds are coming in Phase 3B.
                    </p>
                  </div>
                )}

              <div className="p-4 rounded-xl bg-white border border-[#E8E0D5] space-y-3">
                <div className="text-xs font-bold text-[#5C3D1E]">Fulfilment &amp; Tracking</div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-semibold text-[#5C3D1E] mb-1">
                      Fulfilment Status
                    </label>
                    <select
                      value={fulfilmentEdit}
                      onChange={(e) => setFulfilmentEdit(e.target.value as FulfilmentStatus)}
                      className="w-full px-3 py-2 rounded-lg border border-[#D4C5B3] bg-white text-xs"
                    >
                      <option value="not_started">Not started</option>
                      <option value="processing">Processing</option>
                      <option value="packed">Packed</option>
                      <option value="shipped">Shipped</option>
                      <option value="delivered">Delivered</option>
                      <option value="cancelled">Cancelled</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-[#5C3D1E] mb-1">
                      Courier
                    </label>
                    <input
                      list="courier-presets"
                      value={courierName}
                      onChange={(e) => setCourierName(e.target.value)}
                      placeholder="Delhivery / Blue Dart..."
                      className="w-full px-3 py-2 rounded-lg border border-[#D4C5B3] bg-white text-xs"
                    />
                    <datalist id="courier-presets">
                      {COURIER_PRESETS.map((c) => (
                        <option key={c} value={c} />
                      ))}
                    </datalist>
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-[#5C3D1E] mb-1">
                      AWB / Tracking Number
                    </label>
                    <input
                      value={awbNumber}
                      onChange={(e) => setAwbNumber(e.target.value)}
                      placeholder="AWB number"
                      className="w-full px-3 py-2 rounded-lg border border-[#D4C5B3] bg-white text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-[#5C3D1E] mb-1">
                      Tracking URL (https://)
                    </label>
                    <input
                      value={trackingUrl}
                      onChange={(e) => setTrackingUrl(e.target.value)}
                      placeholder="https://..."
                      className="w-full px-3 py-2 rounded-lg border border-[#D4C5B3] bg-white text-xs"
                    />
                  </div>
                </div>
                <div className="flex justify-end">
                  <button
                    type="button"
                    disabled={isSubmitting}
                    onClick={() =>
                      applyOrderPatch(
                        {
                          fulfilment_status: fulfilmentEdit,
                          courier_name: courierName.trim() || null,
                          awb_number: awbNumber.trim() || null,
                          tracking_url: trackingUrl.trim() || null,
                          ...(fulfilmentEdit === 'cancelled' && reasonInput.trim()
                            ? { cancellation_reason: reasonInput.trim() }
                            : {}),
                        },
                        `Updated fulfilment for ${activeOrder.id}.`
                      )
                    }
                    className="px-4 py-2 rounded-lg bg-[#5C3D1E] text-[#FBF6EE] text-xs font-semibold hover:bg-[#3E2914] disabled:opacity-60"
                  >
                    {isSubmitting ? 'Saving...' : 'Save Fulfilment Update'}
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
