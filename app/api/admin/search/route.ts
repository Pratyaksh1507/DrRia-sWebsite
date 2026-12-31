import { NextResponse } from 'next/server';
import { requireAdminApi } from '@/lib/admin-auth';
import { queryDb } from '@/lib/db';
import { searchAdminEntities } from '@/lib/admin-quick-search';
import { checkRateLimit } from '@/lib/rate-limit';

export async function GET(request: Request) {
  const auth = await requireAdminApi(request);
  if (!auth.authorized) {
    return NextResponse.json(
      { error: auth.errorResponse.error },
      { status: auth.errorResponse.status, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  if (!checkRateLimit(`admin_search_${auth.user.id}`, 30, 60000)) {
    return NextResponse.json(
      { error: 'Too many search requests. Please wait a moment.' },
      { status: 429, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  const { searchParams } = new URL(request.url);
  const q = searchParams.get('q') || '';
  const data = await searchAdminEntities(q, queryDb);
  return NextResponse.json(data, { headers: { 'Cache-Control': 'no-store' } });
}
