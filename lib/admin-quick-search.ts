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
 * Escapes SQL LIKE/ILIKE metacharacters (\, %, _) so user input is matched literally.
 */
export function escapeLikePattern(value: string): string {
  return value.replace(/[\\%_]/g, '\\$&');
}

/**
 * Masks the local part of an email for compact dropdown previews (e.g. "p***@example.com").
 */
export function maskEmail(raw: string | null | undefined): string {
  if (!raw) return '—';
  const trimmed = raw.trim();
  const at = trimmed.indexOf('@');
  if (at <= 0 || at === trimmed.length - 1) return '***';
  const local = trimmed.slice(0, at);
  const domain = trimmed.slice(at + 1);
  const visible = local.length <= 2 ? local.slice(0, 1) : local.slice(0, 2);
  return `${visible}***@${domain}`;
}

/**
 * Bounded, parameterized search across Products, Orders, Customers (masked phone & email only), and Coupons.
 * Never returns passwords, tokens, addresses, or unmasked phone numbers/emails.
 */
export async function searchAdminEntities(
  rawQuery: string | null | undefined,
  queryFn: QuickSearchQueryFn
): Promise<QuickSearchResponse> {
  const query = sanitizeQuickSearchTerm(rawQuery);
  if (query.length < 2) {
    return { query, items: [] };
  }

  const like = `%${escapeLikePattern(query)}%`;
  const items: QuickSearchResultItem[] = [];

  const [prodRes, orderRes, custRes, couponRes] = await Promise.all([
    queryFn<{ id: string; name: string; slug: string; is_active: boolean; stock_quantity: number }>(
      `SELECT id, name, slug, is_active, stock_quantity
       FROM public.products
       WHERE deleted_at IS NULL AND (name ILIKE $1 ESCAPE '\\' OR slug ILIKE $1 ESCAPE '\\' OR hsn_code ILIKE $1 ESCAPE '\\')
       ORDER BY name ASC
       LIMIT 5;`,
      [like]
    ).catch(() => ({ rows: [] })),
    queryFn<{ id: string; status: string; total: number; created_at: Date | string }>(
      `SELECT id, status, total, created_at
       FROM public.orders
       WHERE id ILIKE $1 ESCAPE '\\' OR COALESCE(awb_number, '') ILIKE $1 ESCAPE '\\' OR COALESCE(razorpay_payment_id, '') ILIKE $1 ESCAPE '\\'
       ORDER BY created_at DESC
       LIMIT 5;`,
      [like]
    ).catch(() => ({ rows: [] })),
    queryFn<{ id: string; email: string | null; full_name: string | null; phone: string | null }>(
      `SELECT u.id, u.email, COALESCE(p.full_name, u.raw_user_meta_data->>'full_name') AS full_name,
              COALESCE(p.phone, u.phone) AS phone
       FROM auth.users u
       LEFT JOIN public.profiles p ON p.id = u.id
       WHERE COALESCE(u.email, '') ILIKE $1 ESCAPE '\\' OR COALESCE(p.full_name, '') ILIKE $1 ESCAPE '\\'
       ORDER BY u.created_at DESC
       LIMIT 5;`,
      [like]
    ).catch(() => ({ rows: [] })),
    queryFn<{ id: string; code: string; discount_type: string; discount_value: number; is_active: boolean }>(
      `SELECT id, code, discount_type, discount_value, is_active
       FROM public.coupons
       WHERE code ILIKE $1 ESCAPE '\\'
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
      title: c.full_name || maskEmail(c.email) || 'Customer',
      subtitle: `${maskEmail(c.email)} · ${maskPhoneNumber(c.phone)}`,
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
