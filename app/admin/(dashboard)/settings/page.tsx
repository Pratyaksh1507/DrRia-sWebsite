import React from 'react';
import { requireAdmin } from '@/lib/admin-auth';
import { getAllSettingsForAdmin } from '@/lib/settings';
import AdminSettingsManager from '@/components/admin/AdminSettingsManager';

export const instant = false;

export default async function AdminSettingsPage() {
  await requireAdmin();

  const { settings, tableAvailable } = await getAllSettingsForAdmin();

  return (
    <AdminSettingsManager initialSettings={settings} tableAvailable={tableAvailable} />
  );
}
