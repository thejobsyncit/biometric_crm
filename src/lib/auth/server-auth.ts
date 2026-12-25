import { cookies } from 'next/headers';
import { SESSION_COOKIE_NAME, SessionUser } from '@/lib/auth/navigation';
import { decodeSession } from '@/lib/auth/session';
import { readCrmStore, updateCrmStore } from '@/lib/db/crm-store';

export function findStoreUser(identifier: string): SessionUser | null {
  const normalized = identifier.trim().toLowerCase();
  if (!normalized) return null;

  const store = readCrmStore();
  const match = store.employees.find(
    (emp) =>
      emp.isActive &&
      (emp.employeeCode.toLowerCase() === normalized || emp.email.toLowerCase() === normalized)
  );

  if (!match) return null;

  return {
    id: match.id,
    employeeCode: match.employeeCode,
    fullName: match.fullName,
    email: match.email,
    department: match.department,
    role: match.role,
    mustChangePassword: match.mustChangePassword,
  };
}

export function verifyStoreCredentials(identifier: string, password: string): SessionUser | null {
  const user = findStoreUser(identifier);
  if (!user) return null;

  const store = readCrmStore();
  const expected = store.passwords[user.employeeCode];
  if (!expected || password !== expected) {
    return null;
  }

  return user;
}

export function updateStorePassword(employeeCode: string, newPassword: string): SessionUser | null {
  return updateCrmStore((store) => {
    const emp = store.employees.find((e) => e.employeeCode === employeeCode);
    if (!emp) return null;

    emp.mustChangePassword = false;
    store.passwords[employeeCode] = newPassword;

    return {
      id: emp.id,
      employeeCode: emp.employeeCode,
      fullName: emp.fullName,
      email: emp.email,
      department: emp.department,
      role: emp.role,
      mustChangePassword: false,
    };
  });
}

export async function getCurrentSessionUser(): Promise<SessionUser | null> {
  try {
    const cookieStore = await cookies();
    return decodeSession(cookieStore.get(SESSION_COOKIE_NAME)?.value);
  } catch {
    return null;
  }
}
