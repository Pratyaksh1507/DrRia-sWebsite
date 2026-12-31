import { NextResponse } from 'next/server';
import { requireAdminApi } from '@/lib/admin-auth';
import { queryDb } from '@/lib/db';
import { maskPhoneNumber } from '@/lib/admin-part-a';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(request: Request) {
  const auth = await requireAdminApi(request);
  if (!auth.authorized) {
    return NextResponse.json(
      { error: auth.errorResponse.error },
      { status: auth.errorResponse.status }
    );
  }

  const { searchParams } = new URL(request.url);
  const customerId = searchParams.get('id');

  try {
    const colProbe = await queryDb<{ has_phase3a: boolean }>(
      `SELECT EXISTS(
         SELECT 1 FROM information_schema.columns
         WHERE table_schema = 'public' AND table_name = 'orders' AND column_name = 'total_paise'
       ) AS has_phase3a;`
    );
    const hasPhase3a = Boolean(colProbe.rows[0]?.has_phase3a);
    const paidFilter = hasPhase3a
      ? `o.payment_status = 'paid'`
      : `o.status IN ('paid', 'processing', 'shipped', 'delivered')`;
    const spentExpr = hasPhase3a ? `COALESCE(o.total_paise, 0)` : `(COALESCE(o.total, 0)::bigint * 100)`;

    // Detail view for one customer (read-only addresses + recent orders, no passwords/tokens)
    if (customerId) {
      if (!UUID_REGEX.test(customerId)) {
        return NextResponse.json({ error: 'Invalid customer ID.' }, { status: 400 });
      }

      const [userRes, addrRes, ordersRes] = await Promise.all([
        queryDb<{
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
           WHERE u.id = $1
           LIMIT 1;`,
          [customerId]
        ),
        queryDb<{
          id: string;
          name: string;
          phone: string;
          line1: string;
          line2: string | null;
          city: string;
          state: string;
          pincode: string;
          is_default: boolean;
        }>(
          `SELECT id, name, phone, line1, line2, city, state, pincode, is_default, created_at
           FROM public.addresses
           WHERE user_id = $1
           ORDER BY is_default DESC, created_at DESC;`,
          [customerId]
        ),
        queryDb<{
          id: string;
          order_number: string | null;
          status: string;
          total_paise: string | number;
          created_at: Date | string;
        }>(
          hasPhase3a
            ? `SELECT id, order_number, status, COALESCE(total_paise, 0)::bigint AS total_paise, created_at
               FROM public.orders
               WHERE user_id = $1
               ORDER BY created_at DESC
               LIMIT 10;`
            : `SELECT id, NULL::text AS order_number, status, (COALESCE(total, 0)::bigint * 100) AS total_paise, created_at
               FROM public.orders
               WHERE user_id = $1
               ORDER BY created_at DESC
               LIMIT 10;`,
          [customerId]
        ).catch(() => ({ rows: [] })),
      ]);

      if (userRes.rows.length === 0) {
        return NextResponse.json({ error: 'Customer not found.' }, { status: 404 });
      }

      const u = userRes.rows[0];
      return NextResponse.json({
        customer: {
          id: u.id,
          name: u.full_name || '—',
          email: u.email || '—',
          phoneMasked: maskPhoneNumber(u.phone),
          paidOrdersCount: Number(u.paid_orders_count || 0),
          totalSpentPaise: Number(u.total_spent_paise || 0),
          joinedAt: u.created_at,
          lastSignInAt: u.last_sign_in_at,
          addresses: addrRes.rows.map((a) => ({
            ...a,
            phone: maskPhoneNumber(a.phone),
          })),
          recentOrders: ordersRes.rows.map((o) => ({
            id: o.id,
            orderNumber: o.order_number,
            status: o.status,
            totalPaise: Number(o.total_paise || 0),
            createdAt:
              o.created_at instanceof Date ? o.created_at.toISOString() : String(o.created_at),
          })),
        },
      });
    }

    // Paginated read-only list view (never supports bulk export)
    const page = Math.max(1, parseInt(searchParams.get('page') || '1', 10) || 1);
    const pageSize = Math.min(25, Math.max(5, parseInt(searchParams.get('limit') || '15', 10) || 15));
    const offset = (page - 1) * pageSize;

    const countRes = await queryDb<{ total: number }>(
      `SELECT COUNT(*)::int AS total FROM auth.users;`
    );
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
       LIMIT $1 OFFSET $2;`,
      [pageSize, offset]
    );

    return NextResponse.json({
      customers: listRes.rows.map((u) => ({
        id: u.id,
        name: u.full_name || '—',
        email: u.email || '—',
        phoneMasked: maskPhoneNumber(u.phone),
        paidOrdersCount: Number(u.paid_orders_count || 0),
        totalSpentPaise: Number(u.total_spent_paise || 0),
        joinedAt: u.created_at,
        lastSignInAt: u.last_sign_in_at,
      })),
      total: countRes.rows[0]?.total ?? 0,
      page,
      pageSize,
    });
  } catch (err) {
    console.error('[Admin Customers GET Error]', err);
    return NextResponse.json({ error: 'Unable to load customers.' }, { status: 500 });
  }
}
