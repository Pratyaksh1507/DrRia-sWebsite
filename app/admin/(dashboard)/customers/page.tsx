import React from 'react';
import { requireAdmin } from '@/lib/admin-auth';
import { queryDb } from '@/lib/db';
import { maskPhoneNumber } from '@/lib/admin-part-a';
import AdminCustomersManager, {
  type CustomerSummaryRow,
} from '@/components/admin/AdminCustomersManager';

const PAGE_SIZE = 15;

export const instant = false;

export default async function AdminCustomersPage() {
  await requireAdmin();

  let customers: CustomerSummaryRow[] = [];
  let total = 0;
  let loadError: string | null = null;

  try {
    const countRes = await queryDb<{ total: number }>(
      `SELECT COUNT(*)::int AS total FROM auth.users;`
    );
    total = countRes.rows[0]?.total ?? 0;

    const listRes = await queryDb<{
      id: string;
      email: string | null;
      full_name: string | null;
      phone: string | null;
      created_at: Date | string;
      last_sign_in_at: Date | string | null;
    }>(
      `SELECT u.id,
              u.email,
              COALESCE(p.full_name, u.raw_user_meta_data->>'full_name') AS full_name,
              COALESCE(p.phone, u.phone) AS phone,
              u.created_at,
              u.last_sign_in_at
       FROM auth.users u
       LEFT JOIN public.profiles p ON p.id = u.id
       ORDER BY u.created_at DESC
       LIMIT $1 OFFSET 0;`,
      [PAGE_SIZE]
    );

    customers = listRes.rows.map((u) => ({
      id: u.id,
      name: u.full_name || '—',
      email: u.email || '—',
      phoneMasked: maskPhoneNumber(u.phone),
      joinedAt: u.created_at instanceof Date ? u.created_at.toISOString() : String(u.created_at),
      lastSignInAt: u.last_sign_in_at
        ? u.last_sign_in_at instanceof Date
          ? u.last_sign_in_at.toISOString()
          : String(u.last_sign_in_at)
        : null,
    }));
  } catch (err) {
    console.error('[AdminCustomersPage] Failed to load customers:', err);
    loadError = 'Unable to load customer accounts right now.';
  }

  return (
    <AdminCustomersManager
      initialCustomers={customers}
      initialTotal={total}
      pageSize={PAGE_SIZE}
      initialError={loadError}
    />
  );
}
