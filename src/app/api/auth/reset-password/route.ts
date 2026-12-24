import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { getRoleHomeRoute, SESSION_COOKIE_NAME } from '@/lib/auth/navigation';
import { decodeSession, encodeSession } from '@/lib/auth/session';
import { updateStorePassword } from '@/lib/auth/server-auth';

export async function POST(request: Request) {
  const cookieStore = await cookies();
  const currentUser = decodeSession(cookieStore.get(SESSION_COOKIE_NAME)?.value);

  if (!currentUser) {
    return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
  }

  let body: { newPassword?: string; confirmPassword?: string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON request body.' }, { status: 400 });
  }

  const newPassword = body.newPassword ?? '';
  const confirmPassword = body.confirmPassword ?? newPassword;

  if (newPassword.length < 8) {
    return NextResponse.json(
      { error: 'New password must be at least 8 characters long.' },
      { status: 400 }
    );
  }

  if (newPassword !== confirmPassword) {
    return NextResponse.json({ error: 'Passwords do not match.' }, { status: 400 });
  }

  const updatedUser =
    updateStorePassword(currentUser.employeeCode, newPassword) ?? {
      ...currentUser,
      mustChangePassword: false,
    };
  const redirectTo = getRoleHomeRoute(updatedUser.role);
  const response = NextResponse.json({ user: updatedUser, redirectTo });

  response.cookies.set(SESSION_COOKIE_NAME, encodeSession(updatedUser), {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: 60 * 60 * 12,
  });

  return response;
}
