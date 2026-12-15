import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import {
  getPostLoginRoute,
  getRoleHomeRoute,
  isPathAllowedForRole,
  SESSION_COOKIE_NAME,
} from '@/lib/auth/navigation';
import { decodeSession } from '@/lib/auth/session';

const PROTECTED_PREFIXES = ['/employee', '/hr', '/team', '/admin', '/reset-password'];

export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  const isProtected = PROTECTED_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)
  );
  const isLoginPage = pathname === '/login';

  if (!isProtected && !isLoginPage) {
    return NextResponse.next();
  }

  const session = decodeSession(request.cookies.get(SESSION_COOKIE_NAME)?.value);

  if (isLoginPage) {
    if (session) {
      return NextResponse.redirect(new URL(getPostLoginRoute(session), request.url));
    }
    return NextResponse.next();
  }

  if (!session) {
    const loginUrl = new URL('/login', request.url);
    loginUrl.searchParams.set('next', pathname);
    return NextResponse.redirect(loginUrl);
  }

  if (session.mustChangePassword) {
    if (pathname !== '/reset-password') {
      return NextResponse.redirect(new URL('/reset-password', request.url));
    }
    return NextResponse.next();
  }

  if (pathname === '/reset-password') {
    return NextResponse.redirect(new URL(getRoleHomeRoute(session.role), request.url));
  }

  if (!isPathAllowedForRole(session.role, pathname)) {
    return NextResponse.redirect(new URL(getRoleHomeRoute(session.role), request.url));
  }

  return NextResponse.next();
}

export const config = {
  matcher: ['/login', '/reset-password', '/employee/:path*', '/hr/:path*', '/team/:path*', '/admin/:path*'],
};
