import React from 'react';
import { requireAdmin } from '@/lib/admin-auth';
import { getAdminNavBadges } from '@/lib/admin-nav-badges';
import AdminDashboardShell from '@/components/admin/AdminDashboardShell';

export const instant = false;

export default async function AdminDashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const user = await requireAdmin();
  const badges = await getAdminNavBadges();

  return (
    <AdminDashboardShell userEmail={user.email} badges={badges}>
      {children}
    </AdminDashboardShell>
  );
}
