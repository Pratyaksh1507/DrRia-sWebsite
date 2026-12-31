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
    const colProbe = await queryDb<{ has_phase3a: boolean }>(
      `SELECT EXISTS(
         SELECT 1 FROM information_schema.columns
         WHERE table_schema = 'public' AND table_name = 'orders' AND column_name = 'total_paise'
       ) AS has_phase3a;`
    );
    const hasPhase3a = Boolean(colProbe.rows[0]?.has_phase3a);

    const countRes = await queryDb<{ total: number }>(
      `SELECT COUNT(*)::int AS total FROM auth.users;`
    );
    total = countRes.rows[0]?.total ?? 0;

    const paidFilter = hasPhase3a
      ? `o.payment_status = 'paid'`
      : `o.status IN ('paid', 'processing', 'shipped', 'delivered')`;
    const spentExpr = hasPhase3a ? `COALESCE(o.total_paise, 0)` : `(COALESCE(o.total, 0)::bigint * 100)`;

    const listRes = await queryDb<{
      id: string;
      email: string | null;
      full_name: string | null;
      phone: string | null;
      created_at: Date | string;
      last_sign_in_at: Date | string | null;
      paid_orders_count: number;
      total_spent_paise: string | number;
    }>(
      `SELECT u.id,
              u.email,
              COALESCE(p.full_name, u.raw_user_meta_data->>'full_name') AS full_name,
              COALESCE(p.phone, u.phone) AS phone,
              u.created_at,
              u.last_sign_in_at,
              COALESCE(ord.paid_orders_count, 0)::int AS paid_orders_count,
              COALESCE(ord.total_spent_paise, 0)::bigint AS total_spent_paise
       FROM auth.users u
       LEFT JOIN public.profiles p ON p.id = u.id
       LEFT JOIN (
         SELECT o.user_id,
                COUNT(*)::int AS paid_orders_count,
                SUM(${spentExpr})::bigint AS total_spent_paise
         FROM public.orders o
         WHERE ${paidFilter}
         GROUP BY o.user_id
       ) ord ON ord.user_id = u.id
       ORDER BY u.created_at DESC
       LIMIT $1 OFFSET 0;`,
      [PAGE_SIZE]
    );

    customers = listRes.rows.map((u) => ({
      id: u.id,
      name: u.full_name || '—',
      email: u.email || '—',
      phoneMasked: maskPhoneNumber(u.phone),
      paidOrdersCount: Number(u.paid_orders_count || 0),
      totalSpentPaise: Number(u.total_spent_paise || 0),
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
