import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { queryDb } from '@/lib/db';
import { requireAdminApi, requireRecentAuth, logAdminAudit } from '@/lib/admin-auth';

export async function POST(request: Request) {
  const auth = await requireAdminApi(request);
  if (!auth.authorized) {
    return NextResponse.json(
      { error: auth.errorResponse.error },
      { status: auth.errorResponse.status }
    );
  }

  const recentMfa = await requireRecentAuth(10, { userId: auth.user.id });
  if (!recentMfa) {
    return NextResponse.json(
      {
        error: 'Recent MFA verification (within 10 minutes) required to revoke all sessions.',
        code: 'mfa_challenge_required',
      },
      { status: 403 }
    );
  }

  const ip = request.headers.get('x-forwarded-for') || null;
  const supabase = await createClient();
  const adminSupabase = createAdminClient();

  let revokedViaAdminApi = false;
  let revokedViaDb = false;

  try {
    const {
      data: { session },
    } = await supabase.auth.getSession();

    if (session?.access_token) {
      const { error: adminSignOutError } = await adminSupabase.auth.admin.signOut(
        session.access_token,
        'global'
      );
      if (!adminSignOutError) {
        revokedViaAdminApi = true;
      } else {
        console.error('[Admin Revoke All] Admin API global signOut failed:', adminSignOutError.message);
      }
    }
  } catch (err) {
    console.error('[Admin Revoke All] Failed reading session for global signOut:', err);
  }

  try {
    await queryDb(`DELETE FROM auth.refresh_tokens WHERE user_id = $1::text;`, [auth.user.id]);
    await queryDb(`DELETE FROM auth.sessions WHERE user_id = $1::uuid;`, [auth.user.id]);
    revokedViaDb = true;
  } catch (err) {
    console.error('[Admin Revoke All] DB session revocation error:', err);
  }

  try {
    await supabase.auth.signOut({ scope: 'global' });
  } catch {}

  if (!revokedViaAdminApi && !revokedViaDb) {
    return NextResponse.json(
      { error: 'Unable to revoke active sessions right now. Please try again.' },
      { status: 500 }
    );
  }

  await logAdminAudit({
    adminId: auth.user.id,
    action: 'admin_sessions_revoked_all',
    entityType: 'auth_session',
    entityId: auth.user.id,
    newValue: {
      revokedViaAdminApi,
      revokedViaDb,
    },
    ip,
  });

  const response = NextResponse.json({
    success: true,
    redirect: '/admin/login?message=sessions_revoked',
  });
  response.cookies.delete('drria_admin_last_activity');
  response.cookies.delete('drria_admin_mfa_verified_at');
  return response;
}
