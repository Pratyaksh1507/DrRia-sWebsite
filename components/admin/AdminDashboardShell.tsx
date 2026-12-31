import React from 'react';
import Link from 'next/link';
import AdminSidebarNav from './AdminSidebarNav';
import AdminQuickSearch from './AdminQuickSearch';
import type { AdminNavBadges } from '@/lib/admin-nav-badges';

interface AdminDashboardShellProps {
  userEmail?: string | null;
  badges?: AdminNavBadges;
  children: React.ReactNode;
}

export default function AdminDashboardShell({
  userEmail,
  badges,
  children,
}: AdminDashboardShellProps) {
  return (
    <div className="min-h-screen flex flex-col bg-[#FBF6EE]">
      {/* Top Bar */}
      <header className="sticky top-0 z-30 bg-[#5C3D1E] text-[#FBF6EE] border-b border-[#7A532B] px-3 sm:px-6 lg:px-8 h-16 flex items-center justify-between shadow-xs gap-2 print:hidden">
        <div className="flex items-center gap-2 sm:gap-3 min-w-0">
          <Link href="/admin" className="flex items-center gap-2 shrink-0">
            <span className="font-serif text-lg sm:text-xl font-bold tracking-tight text-[#FBF6EE]">
              Dr Ria&apos;s
            </span>
          </Link>
          <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] sm:text-[11px] font-semibold bg-[#C9952A] text-[#3E2914] uppercase tracking-wider shrink-0">
            Admin
          </span>
        </div>

        <div className="flex items-center gap-2 sm:gap-3 shrink-0">
          <AdminQuickSearch />

          <div className="hidden md:flex flex-col text-right">
            <span className="text-[11px] text-[#E8E0D5]/70">Signed in as</span>
            <span className="text-xs font-medium text-[#FBF6EE] truncate max-w-[200px]">
              {userEmail || 'Administrator'}
            </span>
          </div>

          <form action="/api/admin/signout" method="POST">
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-md text-xs font-medium text-[#FBF6EE] bg-[#3E2914] hover:bg-[#2A1B0D] border border-[#7A532B] transition-colors focus:outline-none focus:ring-2 focus:ring-[#C9952A]"
            >
              <svg
                className="w-4 h-4 text-[#C9952A]"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
                strokeWidth={2}
                aria-hidden="true"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1"
                />
              </svg>
              <span>Sign Out</span>
            </button>
          </form>
        </div>
      </header>

      {/* Main Shell: Sidebar + Content */}
      <div className="flex-1 flex flex-col md:flex-row max-w-7xl w-full mx-auto px-3 sm:px-6 lg:px-8 py-5 sm:py-8 md:gap-8">
        <aside className="md:w-60 shrink-0 min-w-0 print:hidden">
          <AdminSidebarNav badges={badges} />
        </aside>

        <main className="flex-1 min-w-0">{children}</main>
      </div>
    </div>
  );
}
