'use client';

import React, { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import type { QuickSearchResultItem } from '@/lib/admin-quick-search';

const GROUP_LABELS: Record<QuickSearchResultItem['group'], string> = {
  products: 'Products',
  orders: 'Orders',
  customers: 'Customers',
  coupons: 'Coupons',
};

export default function AdminQuickSearch() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<QuickSearchResultItem[]>([]);
  const [loading, setLoading] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setOpen((prev) => !prev);
      } else if (e.key === 'Escape' && open) {
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open]);

  useEffect(() => {
    if (open) {
      setTimeout(() => inputRef.current?.focus(), 20);
    }
  }, [open]);

  useEffect(() => {
    const trimmed = query.trim();
    if (!open || trimmed.length < 2) {
      return;
    }

    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setLoading(true);
      try {
        const res = await fetch(`/api/admin/search?q=${encodeURIComponent(trimmed)}`, {
          signal: controller.signal,
        });
        if (!res.ok) return;
        const data = await res.json();
        setResults(Array.isArray(data.items) ? data.items : []);
      } catch {
        // Ignored on abort/network error
      } finally {
        setLoading(false);
      }
    }, 180);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query, open]);

  const handleQueryChange = (value: string) => {
    setQuery(value);
    if (value.trim().length < 2) {
      setResults([]);
      setLoading(false);
    }
  };

  const closeAndReturnFocus = () => {
    setOpen(false);
    setQuery('');
    setResults([]);
    triggerRef.current?.focus();
  };

  const navigate = (href: string) => {
    closeAndReturnFocus();
    router.push(href);
  };

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpen(true)}
        aria-label="Quick search admin portal"
        className="inline-flex items-center gap-2 px-2.5 sm:px-3 py-1.5 rounded-md text-xs font-medium text-[#FBF6EE] bg-[#3E2914] hover:bg-[#2A1B0D] border border-[#7A532B] transition-colors focus:outline-none focus:ring-2 focus:ring-[#C9952A]"
      >
        <svg className="w-3.5 h-3.5 text-[#C9952A]" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} aria-hidden="true">
          <path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-4.35-4.35M10.5 18a7.5 7.5 0 100-15 7.5 7.5 0 000 15z" />
        </svg>
        <span className="hidden sm:inline">Search</span>
        <kbd className="hidden lg:inline-block px-1.5 py-0.5 text-[10px] rounded bg-[#5C3D1E] text-[#E8E0D5] border border-[#7A532B]">
          ⌘K
        </kbd>
      </button>

      {open && (
        <div
          className="fixed inset-0 z-50 flex items-start justify-center bg-black/50 p-3 pt-16 sm:pt-24"
          role="dialog"
          aria-modal="true"
          aria-label="Quick jump search"
          onClick={(e) => {
            if (e.target === e.currentTarget) closeAndReturnFocus();
          }}
        >
          <div className="w-full max-w-lg bg-[#FBF6EE] border border-[#E8E0D5] rounded-2xl shadow-2xl overflow-hidden text-[#1A1A1A]">
            <div className="p-3 border-b border-[#E8E0D5] bg-white flex items-center gap-2">
              <svg className="w-4 h-4 text-[#5C3D1E] shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} aria-hidden="true">
                <path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-4.35-4.35M10.5 18a7.5 7.5 0 100-15 7.5 7.5 0 000 15z" />
              </svg>
              <input
                ref={inputRef}
                type="search"
                value={query}
                onChange={(e) => handleQueryChange(e.target.value)}
                placeholder="Search products, order IDs, customers, or coupons..."
                className="flex-1 bg-transparent text-sm text-[#1A1A1A] placeholder-[#6B6B6B] focus:outline-none min-w-0"
              />
              <button
                type="button"
                onClick={closeAndReturnFocus}
                className="px-2 py-1 rounded text-xs font-semibold text-[#5C3D1E] hover:bg-[#FAF4EA]"
              >
                Esc
              </button>
            </div>

            <div className="max-h-80 overflow-y-auto p-2 space-y-1" aria-live="polite">
              {query.trim().length < 2 ? (
                <p className="p-4 text-xs text-[#6B6B6B] text-center">
                  Type at least 2 characters to jump to a product, order, customer, or coupon.
                </p>
              ) : loading ? (
                <p className="p-4 text-xs text-[#6B6B6B] text-center">Searching...</p>
              ) : results.length === 0 ? (
                <p className="p-4 text-xs text-[#6B6B6B] text-center">
                  No matches found for &ldquo;{query.trim()}&rdquo;.
                </p>
              ) : (
                results.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => navigate(item.href)}
                    className="w-full text-left px-3 py-2.5 rounded-xl hover:bg-[#FAF4EA] focus:bg-[#FAF4EA] focus:outline-none flex items-center justify-between gap-3 transition-colors"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-[#1A1A1A] truncate">{item.title}</div>
                      <div className="text-[11px] text-[#6B6B6B] truncate">{item.subtitle}</div>
                    </div>
                    <span className="shrink-0 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-[#F3EBDD] text-[#5C3D1E]">
                      {GROUP_LABELS[item.group]}
                    </span>
                  </button>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
