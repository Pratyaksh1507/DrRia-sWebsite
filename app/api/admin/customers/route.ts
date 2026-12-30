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
    // Detail view for one customer (read-only addresses, no passwords/tokens)
    if (customerId) {
      if (!UUID_REGEX.test(customerId)) {
        return NextResponse.json({ error: 'Invalid customer ID.' }, { status: 400 });
      }

      const userRes = await queryDb<{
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
         WHERE u.id = $1
         LIMIT 1;`,
        [customerId]
      );

      if (userRes.rows.length === 0) {
        return NextResponse.json({ error: 'Customer not found.' }, { status: 404 });
      }

      const addrRes = await queryDb(
        `SELECT id, name, phone, line1, line2, city, state, pincode, is_default, created_at
         FROM public.addresses
         WHERE user_id = $1
         ORDER BY is_default DESC, created_at DESC;`,
        [customerId]
      );

      const u = userRes.rows[0];
      return NextResponse.json({
        customer: {
          id: u.id,
          name: u.full_name || '—',
          email: u.email || '—',
          phoneMasked: maskPhoneNumber(u.phone),
          joinedAt: u.created_at,
          lastSignInAt: u.last_sign_in_at,
          addresses: addrRes.rows.map((a) => ({
            ...a,
            phone: maskPhoneNumber(a.phone),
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
       LIMIT $1 OFFSET $2;`,
      [pageSize, offset]
    );

    return NextResponse.json({
      customers: listRes.rows.map((u) => ({
        id: u.id,
        name: u.full_name || '—',
        email: u.email || '—',
        phoneMasked: maskPhoneNumber(u.phone),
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
