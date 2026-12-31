import { NextResponse, type NextRequest } from 'next/server';
import { updateSession } from '@/lib/supabase/middleware';
import { sanitizeNext } from '@/lib/auth-helpers';
import {
  ADMIN_LAST_ACTIVITY_COOKIE,
  ADMIN_SESSION_TIMEOUT_MS,
  extractSessionIdFromCookies,
  verifySignedAdminCookieValue,
  setSignedAdminActivityCookie,
} from '@/lib/admin-cookie';

export async function proxy(request: NextRequest) {
  const { pathname, search, searchParams } = request.nextUrl;

  // Safety net: if Supabase falls back to the Site URL (/) with an OAuth/email code,
  // forward it to /auth/callback so exchangeCodeForSession can complete sign-in.
  if (pathname === '/' && searchParams.has('code')) {
    const callbackUrl = new URL('/auth/callback', request.url);
    callbackUrl.searchParams.set('code', searchParams.get('code')!);
    const nextParam = searchParams.get('next');
    if (nextParam) {
      callbackUrl.searchParams.set('next', sanitizeNext(nextParam));
    }
    return NextResponse.redirect(callbackUrl);
  }

  const { response, user } = await updateSession(request);

  // Protected routes: /account/* and /checkout
  const isProtected =
    pathname.startsWith('/account') || pathname.startsWith('/checkout');

  if (isProtected && !user) {
    const supabaseConfigured =
      process.env.NEXT_PUBLIC_SUPABASE_URL &&
      !process.env.NEXT_PUBLIC_SUPABASE_URL.includes('placeholder');

    if (supabaseConfigured) {
      const redirectUrl = new URL('/login', request.url);
      redirectUrl.searchParams.set('next', `${pathname}${search}`);
      return NextResponse.redirect(redirectUrl);
    }
  }

  // Admin Area Protection
  if (pathname.startsWith('/admin') || pathname.startsWith('/api/admin')) {
    const isPublicAdminRoute =
      pathname === '/admin/login' ||
      pathname.startsWith('/admin/mfa') ||
      pathname === '/api/admin/login' ||
      pathname.startsWith('/api/admin/mfa');

    if (!isPublicAdminRoute && !user) {
      if (pathname.startsWith('/api/admin')) {
        return NextResponse.json(
          { error: 'Unauthorized: Authentication required' },
          { status: 401 }
        );
      }
      const loginUrl = new URL('/admin/login', request.url);
      return NextResponse.redirect(loginUrl);
    }

    if (user && !isPublicAdminRoute) {
      const sessionId = extractSessionIdFromCookies(request.cookies.getAll(), user.id);
      const incomingActivity = request.cookies.get(ADMIN_LAST_ACTIVITY_COOKIE)?.value;

      if (incomingActivity) {
        const verifyResult = verifySignedAdminCookieValue({
          cookieValue: incomingActivity,
          type: 'last_activity',
          userId: user.id,
          sessionId,
          maxAgeMs: ADMIN_SESSION_TIMEOUT_MS,
        });

        // Renew the signed activity timestamp ONLY after a valid authenticated admin request
        if (verifyResult.valid) {
          setSignedAdminActivityCookie(response, {
            userId: user.id,
            sessionId,
          });
        }
      }
    }
  }

  // If already authenticated and visits /login, redirect to next or /account
  if (pathname === '/login' && user) {
    const nextParam = request.nextUrl.searchParams.get('next');
    const target = sanitizeNext(nextParam);
    return NextResponse.redirect(new URL(target, request.url));
  }

  return response;
}

export const config = {
  matcher: [
    /*
     * Match all request paths except:
     * - _next/static (static files)
     * - _next/image (image optimization files)
     * - favicon.ico, apple-touch-icon, and public assets
     */
    '/((?!_next/static|_next/image|favicon.ico|apple-icon.png|icon.png|manifest.webmanifest|brand/|images/|.*\\.(?:svg|png|jpg|jpeg|gif|webp|avif|ico|webmanifest)$).*)',
  ],
};

