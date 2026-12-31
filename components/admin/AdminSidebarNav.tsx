'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { AdminNavBadges } from '@/lib/admin-nav-badges';

interface AdminSidebarNavProps {
  badges?: AdminNavBadges;
}

export default function AdminSidebarNav({ badges }: AdminSidebarNavProps) {
  const pathname = usePathname();

  const navigationItems = [
    { name: 'Dashboard', href: '/admin', active: pathname === '/admin', comingSoon: false, count: 0 },
    {
      name: 'Orders',
      href: '/admin/orders',
      active: pathname.startsWith('/admin/orders'),
      comingSoon: false,
      count: badges?.ordersPendingApproval ?? 0,
    },
    {
      name: 'Products',
      href: '/admin/products',
      active: pathname.startsWith('/admin/products'),
      comingSoon: false,
      count: 0,
    },
    {
      name: 'Inventory',
      href: '/admin/inventory',
      active: pathname.startsWith('/admin/inventory'),
      comingSoon: false,
      count: badges?.lowOrOutStock ?? 0,
    },
    {
      name: 'Coupons',
      href: '/admin/coupons',
      active: pathname.startsWith('/admin/coupons'),
      comingSoon: false,
      count: 0,
    },
    {
      name: 'Reviews',
      href: '/admin/reviews',
      active: pathname.startsWith('/admin/reviews'),
      comingSoon: false,
      count: badges?.pendingReviews ?? 0,
    },
    {
      name: 'Customers',
      href: '/admin/customers',
      active: pathname.startsWith('/admin/customers'),
      comingSoon: false,
      count: 0,
    },
    {
      name: 'Analytics',
      href: '/admin/analytics',
      active: pathname.startsWith('/admin/analytics'),
      comingSoon: false,
      count: 0,
    },
    {
      name: 'Settings',
      href: '/admin/settings',
      active: pathname.startsWith('/admin/settings'),
      comingSoon: false,
      count: 0,
    },
    {
      name: 'Audit log',
      href: '/admin/audit',
      active: pathname.startsWith('/admin/audit'),
      comingSoon: false,
      count: 0,
    },
    {
      name: 'Security',
      href: '/admin/security',
      active: pathname.startsWith('/admin/security'),
      comingSoon: false,
      count: 0,
    },
    { name: 'Refunds', href: '#', active: false, comingSoon: true, count: 0 },
  ];

  return (
    <>
      {/* Mobile Horizontal Nav (works cleanly at 360px) */}
      <nav
        aria-label="Admin Navigation"
        className="flex md:hidden items-center gap-1.5 overflow-x-auto pb-3 mb-4 border-b border-[#E8E0D5] -mx-1 px-1"
      >
        {navigationItems
          .filter((item) => !item.comingSoon)
          .map((item) => (
            <Link
              key={`mobile-${item.name}`}
              href={item.href}
              className={`shrink-0 inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap min-h-[38px] ${
                item.active
                  ? 'bg-[#5C3D1E] text-[#FBF6EE]'
                  : 'bg-[#FAF4EA] text-[#5C3D1E] border border-[#E8E0D5] hover:bg-[#F3EBDD]'
              }`}
            >
              <span>{item.name}</span>
              {item.count > 0 && (
                <span
                  className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold tabular-nums ${
                    item.active ? 'bg-[#C9952A] text-[#3E2914]' : 'bg-[#5C3D1E] text-[#FBF6EE]'
                  }`}
                >
                  {item.count}
                </span>
              )}
            </Link>
          ))}
      </nav>

      {/* Desktop Sidebar */}
      <nav
        aria-label="Admin Navigation"
        className="hidden md:block sticky top-24 space-y-1 bg-[#FAF4EA] border border-[#E8E0D5] rounded-xl p-3 shadow-xs"
      >
        {navigationItems.map((item) => (
          <div key={item.name}>
            {!item.comingSoon ? (
              <Link
                href={item.href}
                className={`flex items-center justify-between px-3.5 py-2.5 rounded-lg text-sm font-semibold transition-colors ${
                  item.active
                    ? 'bg-[#5C3D1E] text-[#FBF6EE] shadow-xs'
                    : 'text-[#5C3D1E] hover:bg-[#F3EBDD]'
                }`}
              >
                <span className="flex items-center gap-2.5">
                  <span
                    className={`w-1.5 h-1.5 rounded-full ${
                      item.active ? 'bg-[#C9952A]' : 'bg-[#C9952A]/60'
                    }`}
                    aria-hidden="true"
                  />
                  <span>{item.name}</span>
                </span>
                {item.count > 0 && (
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-bold tabular-nums ${
                      item.active ? 'bg-[#C9952A] text-[#3E2914]' : 'bg-[#5C3D1E] text-[#FBF6EE]'
                    }`}
                  >
                    {item.count}
                  </span>
                )}
              </Link>
            ) : (
              <div
                className="flex items-center justify-between px-3.5 py-2.5 rounded-lg text-sm font-medium text-[#5C3D1E]/50 cursor-not-allowed select-none"
                aria-disabled="true"
              >
                <span className="flex items-center gap-2.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-[#5C3D1E]/25" aria-hidden="true" />
                  <span>{item.name}</span>
                </span>
                <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-[#E8E0D5]/70 text-[#5C3D1E]/70 uppercase tracking-wider">
                  Phase 3B
                </span>
              </div>
            )}
          </div>
        ))}
      </nav>
    </>
  );
}
