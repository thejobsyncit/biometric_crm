import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { getPostLoginRoute, SESSION_COOKIE_NAME } from '@/lib/auth/navigation';
import { decodeSession } from '@/lib/auth/session';

export const instant = false;

export default async function HomePage() {
  const cookieStore = await cookies();
  const session = decodeSession(cookieStore.get(SESSION_COOKIE_NAME)?.value);

  if (session) {
    redirect(getPostLoginRoute(session));
  }

  redirect('/login');
}

