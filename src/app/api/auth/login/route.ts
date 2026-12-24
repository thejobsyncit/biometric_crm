import { NextResponse } from 'next/server';
import { getPostLoginRoute, SESSION_COOKIE_NAME } from '@/lib/auth/navigation';
import { encodeSession } from '@/lib/auth/session';
import { verifyStoreCredentials } from '@/lib/auth/server-auth';

export async function POST(request: Request) {
  let body: {
    employeeId?: string;
    employeeCode?: string;
    password?: string;
    expectedRole?: string;
  };

  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON request body.' }, { status: 400 });
  }

  const identifier = (body.employeeId ?? body.employeeCode ?? '').trim();
  const password = body.password ?? '';
  const expectedRole = body.expectedRole?.trim();

  if (!identifier || !password) {
    return NextResponse.json(
      { error: 'Employee ID / email and password are required.' },
      { status: 400 }
    );
  }

  const user = verifyStoreCredentials(identifier, password);
  if (!user) {
    return NextResponse.json(
      { error: 'Invalid Employee ID / email or password.' },
      { status: 401 }
    );
  }

  if (expectedRole && user.role !== expectedRole) {
    return NextResponse.json(
      {
        error: `This account is registered as "${user.role.replace('_', ' ')}". Please switch to that role tab to sign in.`,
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
    maxAge: 60 * 60 * 12, // 12 hours
  });

  return response;
}
