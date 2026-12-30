import { maskPhoneNumber } from './admin-part-a.ts';

export interface QuickSearchResultItem {
  id: string;
  group: 'products' | 'orders' | 'customers' | 'coupons';
  title: string;
  subtitle: string;
  href: string;
}

export interface QuickSearchResponse {
  query: string;
  items: QuickSearchResultItem[];
}

export type QuickSearchQueryFn = <T extends Record<string, unknown> = Record<string, unknown>>(
  sql: string,
  params?: unknown[]
) => Promise<{ rows: T[] }>;

export function sanitizeQuickSearchTerm(raw: string | null | undefined): string {
  if (!raw) return '';
  return raw.trim().replace(/[\x00-\x1f\x7f]/g, '').slice(0, 64);
}

/**
 * Bounded, parameterized search across Products, Orders, Customers (masked phone only), and Coupons.
 * Never returns passwords, tokens, or unmasked phone numbers.
 */
export async function searchAdminEntities(
  rawQuery: string | null | undefined,
  queryFn: QuickSearchQueryFn
): Promise<QuickSearchResponse> {
  const query = sanitizeQuickSearchTerm(rawQuery);
  if (query.length < 2) {
    return { query, items: [] };
  }

  const like = `%${query}%`;
  const items: QuickSearchResultItem[] = [];

  const [prodRes, orderRes, custRes, couponRes] = await Promise.all([
    queryFn<{ id: string; name: string; slug: string; is_active: boolean; stock_quantity: number }>(
      `SELECT id, name, slug, is_active, stock_quantity
       FROM public.products
       WHERE deleted_at IS NULL AND (name ILIKE $1 OR slug ILIKE $1 OR hsn_code ILIKE $1)
       ORDER BY name ASC
       LIMIT 5;`,
      [like]
    ).catch(() => ({ rows: [] })),
    queryFn<{ id: string; status: string; total: number; created_at: Date | string }>(
      `SELECT id, status, total, created_at
       FROM public.orders
       WHERE id ILIKE $1 OR COALESCE(awb_number, '') ILIKE $1 OR COALESCE(razorpay_payment_id, '') ILIKE $1
       ORDER BY created_at DESC
       LIMIT 5;`,
      [like]
    ).catch(() => ({ rows: [] })),
    queryFn<{ id: string; email: string | null; full_name: string | null; phone: string | null }>(
      `SELECT u.id, u.email, COALESCE(p.full_name, u.raw_user_meta_data->>'full_name') AS full_name,
              COALESCE(p.phone, u.phone) AS phone
       FROM auth.users u
       LEFT JOIN public.profiles p ON p.id = u.id
       WHERE COALESCE(u.email, '') ILIKE $1 OR COALESCE(p.full_name, '') ILIKE $1
       ORDER BY u.created_at DESC
       LIMIT 5;`,
      [like]
    ).catch(() => ({ rows: [] })),
    queryFn<{ id: string; code: string; discount_type: string; discount_value: number; is_active: boolean }>(
      `SELECT id, code, discount_type, discount_value, is_active
       FROM public.coupons
       WHERE code ILIKE $1
       ORDER BY created_at DESC
       LIMIT 5;`,
      [like]
    ).catch(() => ({ rows: [] })),
  ]);

  for (const p of prodRes.rows) {
    items.push({
      id: `prod-${p.id}`,
      group: 'products',
      title: p.name,
      subtitle: `${p.is_active ? 'Active' : 'Draft'} · ${p.stock_quantity} units`,
      href: `/admin/products`,
    });
  }

  for (const o of orderRes.rows) {
    items.push({
      id: `ord-${o.id}`,
      group: 'orders',
      title: o.id,
      subtitle: `${o.status} · ₹${Number(o.total || 0).toLocaleString('en-IN')}`,
      href: `/admin/orders`,
    });
  }

  for (const c of custRes.rows) {
    items.push({
      id: `cust-${c.id}`,
      group: 'customers',
      title: c.full_name || c.email || 'Customer',
      subtitle: `${c.email || '—'} · ${maskPhoneNumber(c.phone)}`,
      href: `/admin/customers`,
    });
  }

  for (const cp of couponRes.rows) {
    items.push({
      id: `cpn-${cp.id}`,
      group: 'coupons',
      title: cp.code,
      subtitle: `${
        cp.discount_type === 'percentage' ? `${cp.discount_value}% off` : `₹${cp.discount_value} off`
      } · ${cp.is_active ? 'Active' : 'Inactive'}`,
      href: `/admin/coupons`,
    });
  }

  return { query, items };
}
