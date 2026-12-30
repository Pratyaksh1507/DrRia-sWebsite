'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { formatPaiseINR } from '@/lib/money';

export interface CustomerSummaryRow {
  id: string;
  name: string;
  email: string;
  phoneMasked: string;
  paidOrdersCount: number;
  totalSpentPaise: number;
  joinedAt: string;
  lastSignInAt: string | null;
}

interface CustomerRecentOrder {
  id: string;
  orderNumber: string | null;
  status: string;
  totalPaise: number;
  createdAt: string;
}

interface CustomerAddressRow {
  id: string;
  name: string;
  phone: string;
  line1: string;
  line2: string | null;
  city: string;
  state: string;
  pincode: string;
  is_default: boolean;
}

interface CustomerDetail extends CustomerSummaryRow {
  addresses: CustomerAddressRow[];
  recentOrders?: CustomerRecentOrder[];
}

interface AdminCustomersManagerProps {
  initialCustomers: CustomerSummaryRow[];
  initialTotal: number;
  pageSize: number;
  initialError?: string | null;
}

export default function AdminCustomersManager({
  initialCustomers,
  initialTotal,
  pageSize,
  initialError = null,
}: AdminCustomersManagerProps) {
  const [customers, setCustomers] = useState<CustomerSummaryRow[]>(initialCustomers);
  const [total, setTotal] = useState(initialTotal);
  const [page, setPage] = useState(1);
  const [isLoadingPage, setIsLoadingPage] = useState(false);
  const [error, setError] = useState<string | null>(initialError);

  const [selectedDetail, setSelectedDetail] = useState<CustomerDetail | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);

  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  const fetchPage = async (nextPage: number) => {
    setIsLoadingPage(true);
    setError(null);
    try {
      const res = await fetch(`/api/admin/customers?page=${nextPage}&limit=${pageSize}`);
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Unable to load customers.');
        return;
      }
      setCustomers(data.customers);
      setTotal(data.total);
      setPage(data.page);
    } catch {
      setError('Network error while loading customers.');
    } finally {
      setIsLoadingPage(false);
    }
  };

  const openDetail = async (id: string) => {
    setLoadingDetail(true);
    setError(null);
    try {
      const res = await fetch(`/api/admin/customers?id=${encodeURIComponent(id)}`);
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Unable to load customer details.');
        return;
      }
      setSelectedDetail(data.customer);
    } catch {
      setError('Network error while loading customer details.');
    } finally {
      setLoadingDetail(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="border-b border-[#E8E0D5] pb-3">
        <h1 className="text-2xl font-serif font-bold text-[#5C3D1E]">Customers</h1>
        <p className="text-sm text-[#5C3D1E]/70 mt-1">
          Read-only customer directory ({total} total). Phone numbers are masked and bulk export is
          disabled to protect customer privacy.
        </p>
      </div>

      {error && (
        <div role="alert" className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-xs text-red-900">
          {error}
        </div>
      )}

      <section className="bg-white border border-[#E8E0D5] rounded-xl overflow-hidden shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs min-w-[740px]">
            <thead className="bg-[#FAF4EA] border-b border-[#E8E0D5] text-[#5C3D1E] uppercase tracking-wider text-[10px]">
              <tr>
                <th className="py-3 px-4">Name</th>
                <th className="py-3 px-4">Email</th>
                <th className="py-3 px-4">Phone</th>
                <th className="py-3 px-4">Paid Orders</th>
                <th className="py-3 px-4">Total Spent</th>
                <th className="py-3 px-4">Joined</th>
                <th className="py-3 px-4">Last Sign-in</th>
                <th className="py-3 px-4 text-right">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E8E0D5]/60">
              {isLoadingPage ? (
                <tr>
                  <td colSpan={8} className="py-8 px-4 text-center text-[#6B6B6B]">
                    Loading page {page}...
                  </td>
                </tr>
              ) : customers.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-10 px-4 text-center text-[#6B6B6B]">
                    No customer accounts found yet.
                  </td>
                </tr>
              ) : (
                customers.map((c) => (
                  <tr key={c.id} className="hover:bg-[#FAF4EA]/40">
                    <td className="py-3 px-4">
                      <div className="font-semibold text-[#1A1A1A]">{c.name}</div>
                      {c.paidOrdersCount >= 2 && (
                        <span className="mt-0.5 inline-flex px-2 py-0.5 rounded-full text-[10px] font-semibold bg-[#C9952A]/20 text-[#5C3D1E]">
                          Repeat buyer
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-[#5C3D1E] break-all">{c.email}</td>
                    <td className="py-3 px-4 font-mono text-[#6B6B6B]">{c.phoneMasked}</td>
                    <td className="py-3 px-4 font-semibold text-[#5C3D1E] tabular-nums">
                      {c.paidOrdersCount}
                    </td>
                    <td className="py-3 px-4 font-semibold text-[#5C3D1E] tabular-nums whitespace-nowrap">
                      {c.paidOrdersCount > 0 ? formatPaiseINR(c.totalSpentPaise) : '—'}
                    </td>
                    <td className="py-3 px-4 text-[#6B6B6B] tabular-nums whitespace-nowrap">
                      {new Date(c.joinedAt).toLocaleDateString('en-IN')}
                    </td>
                    <td className="py-3 px-4 text-[#6B6B6B] tabular-nums whitespace-nowrap">
                      {c.lastSignInAt
                        ? new Date(c.lastSignInAt).toLocaleString('en-IN')
                        : 'Never'}
                    </td>
                    <td className="py-3 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => openDetail(c.id)}
                        disabled={loadingDetail}
                        className="px-2.5 py-1 rounded border border-[#E8E0D5] text-[#5C3D1E] font-semibold hover:bg-[#FAF4EA] min-h-[36px]"
                      >
                        View
                      </button>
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
              disabled={page <= 1 || isLoadingPage}
              onClick={() => fetchPage(page - 1)}
              className="px-3 py-1 rounded border border-[#E8E0D5] bg-white font-semibold disabled:opacity-50"
            >
              Previous
            </button>
            <button
              type="button"
              disabled={page >= totalPages || isLoadingPage}
              onClick={() => fetchPage(page + 1)}
              className="px-3 py-1 rounded border border-[#E8E0D5] bg-white font-semibold disabled:opacity-50"
            >
              Next
            </button>
          </div>
        </div>
      </section>

      {/* Customer Detail Modal (Read-only addresses) */}
      {selectedDetail && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3 sm:p-6 overflow-y-auto"
          role="dialog"
          aria-modal="true"
          aria-label="Customer details"
        >
          <div className="bg-[#FBF6EE] border border-[#E8E0D5] rounded-2xl max-w-lg w-full max-h-[90vh] overflow-y-auto p-5 sm:p-6 shadow-xl space-y-5">
            <div className="flex items-start justify-between border-b border-[#E8E0D5] pb-3 gap-2">
              <div className="min-w-0">
                <h2 className="font-serif text-xl font-bold text-[#5C3D1E] truncate">
                  {selectedDetail.name}
                </h2>
                <p className="text-xs text-[#6B6B6B] break-all">{selectedDetail.email}</p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedDetail(null)}
                className="text-xs font-semibold text-[#5C3D1E] px-2 py-1 hover:underline shrink-0"
              >
                Close
              </button>
            </div>

            <dl className="grid grid-cols-2 gap-3 text-xs">
              <div>
                <dt className="text-[#6B6B6B] uppercase tracking-wider text-[10px]">Phone</dt>
                <dd className="font-mono font-semibold text-[#1A1A1A] mt-0.5">
                  {selectedDetail.phoneMasked}
                </dd>
              </div>
              <div>
                <dt className="text-[#6B6B6B] uppercase tracking-wider text-[10px]">Joined</dt>
                <dd className="text-[#1A1A1A] mt-0.5">
                  {new Date(selectedDetail.joinedAt).toLocaleDateString('en-IN')}
                </dd>
              </div>
              <div className="col-span-2">
                <dt className="text-[#6B6B6B] uppercase tracking-wider text-[10px]">
                  Last Sign-in
                </dt>
                <dd className="text-[#1A1A1A] mt-0.5">
                  {selectedDetail.lastSignInAt
                    ? new Date(selectedDetail.lastSignInAt).toLocaleString('en-IN')
                    : 'Never'}
                </dd>
              </div>
              <div>
                <dt className="text-[#6B6B6B] uppercase tracking-wider text-[10px]">Paid Orders</dt>
                <dd className="font-semibold text-[#5C3D1E] mt-0.5 tabular-nums">
                  {selectedDetail.paidOrdersCount}
                </dd>
              </div>
              <div>
                <dt className="text-[#6B6B6B] uppercase tracking-wider text-[10px]">Total Spent</dt>
                <dd className="font-semibold text-[#5C3D1E] mt-0.5 tabular-nums">
                  {selectedDetail.paidOrdersCount > 0
                    ? formatPaiseINR(selectedDetail.totalSpentPaise)
                    : 'No paid orders'}
                </dd>
              </div>
            </dl>

            <div className="space-y-2.5">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-[#5C3D1E]">
                Recent Orders
              </h3>
              {!selectedDetail.recentOrders || selectedDetail.recentOrders.length === 0 ? (
                <p className="text-xs text-[#6B6B6B] p-4 rounded-xl bg-white border border-[#E8E0D5]">
                  No orders placed yet.
                </p>
              ) : (
                <div className="rounded-xl bg-white border border-[#E8E0D5] divide-y divide-[#E8E0D5]/60">
                  {selectedDetail.recentOrders.map((ord) => (
                    <Link
                      key={ord.id}
                      href={`/admin/orders?q=${encodeURIComponent(ord.orderNumber || ord.id)}`}
                      className="flex items-center justify-between gap-2 p-3 text-xs hover:bg-[#FAF4EA]/60 transition-colors"
                    >
                      <div className="min-w-0">
                        <div className="font-mono font-bold text-[#5C3D1E] truncate">
                          {ord.orderNumber || ord.id}
                        </div>
                        <div className="text-[11px] text-[#6B6B6B]">
                          {new Date(ord.createdAt).toLocaleDateString('en-IN')} &middot; {ord.status}
                        </div>
                      </div>
                      <span className="font-semibold text-[#5C3D1E] tabular-nums shrink-0">
                        {formatPaiseINR(ord.totalPaise)}
                      </span>
                    </Link>
                  ))}
                </div>
              )}
            </div>

            <div className="space-y-2.5">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-[#5C3D1E]">
                Saved Addresses (Read-only)
              </h3>
              {selectedDetail.addresses.length === 0 ? (
                <p className="text-xs text-[#6B6B6B] p-4 rounded-xl bg-white border border-[#E8E0D5]">
                  No saved addresses on file.
                </p>
              ) : (
                selectedDetail.addresses.map((addr) => (
                  <div
                    key={addr.id}
                    className="p-3.5 rounded-xl bg-white border border-[#E8E0D5] text-xs space-y-0.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-[#1A1A1A]">{addr.name}</span>
                      {addr.is_default && (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-[#C9952A]/20 text-[#5C3D1E]">
                          Default
                        </span>
                      )}
                    </div>
                    <p className="text-[#6B6B6B]">{addr.line1}</p>
                    {addr.line2 && <p className="text-[#6B6B6B]">{addr.line2}</p>}
                    <p className="text-[#6B6B6B]">
                      {addr.city}, {addr.state} - {addr.pincode}
                    </p>
                    <p className="font-mono text-[11px] text-[#5C3D1E]">Phone: {addr.phone}</p>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
