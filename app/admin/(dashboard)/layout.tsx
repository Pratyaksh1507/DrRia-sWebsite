import React from 'react';
import { requireAdmin } from '@/lib/admin-auth';
import AdminDashboardShell from '@/components/admin/AdminDashboardShell';

export const instant = false;

export default async function AdminDashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const user = await requireAdmin();

  return <AdminDashboardShell userEmail={user.email}>{children}</AdminDashboardShell>;
}
