import { NextResponse } from 'next/server';
import { getPostLoginRoute, SESSION_COOKIE_NAME } from '@/lib/auth/navigation';
import { encodeSession } from '@/lib/auth/session';
import { findStoreUser } from '@/lib/auth/server-auth';

export async function POST(request: Request) {
  let body: { employeeCode?: string; credentialId?: string; expectedRole?: string };

  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON request body.' }, { status: 400 });
  }

  const employeeCode = (body.employeeCode ?? '').trim();
  const credentialId = (body.credentialId ?? '').trim();
  const expectedRole = body.expectedRole?.trim();

  if (!employeeCode || !credentialId) {
    return NextResponse.json(
      { error: 'Employee code and biometric credential ID are required.' },
      { status: 400 }
    );
  }

  const user = findStoreUser(employeeCode);
  if (!user) {
    return NextResponse.json(
      { error: 'Enrolled employee account is not active.' },
      { status: 401 }
    );
  }

  if (expectedRole && user.role !== expectedRole) {
    return NextResponse.json(
      {
        error: `This biometric credential belongs to "${user.role.replace('_', ' ')}". Please switch to that role tab to sign in.`,
      },
      { status: 403 }
    );
  }

  const redirectTo = getPostLoginRoute(user);
  const response = NextResponse.json({ user, redirectTo });

  response.cookies.set(SESSION_COOKIE_NAME, encodeSession(user), {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: 60 * 60 * 12,
  });

  return response;
}
