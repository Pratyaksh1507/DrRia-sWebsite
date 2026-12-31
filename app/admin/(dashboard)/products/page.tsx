import React from 'react';
import { requireAdmin } from '@/lib/admin-auth';
import { queryDb } from '@/lib/db';
import AdminProductsManager, { AdminProduct } from '@/components/admin/AdminProductsManager';

export const instant = false;

export default async function AdminProductsPage() {
  await requireAdmin();

  let initialProducts: AdminProduct[] = [];
  let loadError: string | null = null;

  try {
    const res = await queryDb<AdminProduct>(
      `SELECT * FROM public.products WHERE deleted_at IS NULL ORDER BY created_at DESC;`
    );
    initialProducts = res.rows;
  } catch (err) {
    console.error('[AdminProductsPage] Failed to query products:', err);
    loadError = 'Unable to load products from the database right now. Please try again shortly.';
  }

  return (
    <AdminProductsManager
      initialProducts={initialProducts}
      initialError={loadError}
    />
  );
}
