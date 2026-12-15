import type { SessionUser } from '@/lib/auth/navigation';
import { INITIAL_EMPLOYEES } from '@/lib/crm-types';

/**
 * Encodes a SessionUser into a base64url JSON string for the gjs_session cookie.
 * Uses only standard Web APIs so it works in both Route Handlers and Next.js proxy.
 */
export function encodeSession(user: SessionUser): string {
  const json = JSON.stringify(user);
  const bytes = new TextEncoder().encode(json);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/**
 * Decodes a gjs_session cookie value back into a SessionUser, or returns null if invalid.
 */
export function decodeSession(cookieValue: string | undefined): SessionUser | null {
  if (!cookieValue) return null;
  try {
    const padded = cookieValue.replace(/-/g, '+').replace(/_/g, '/');
    const padLen = (4 - (padded.length % 4)) % 4;
    const binary = atob(padded + '='.repeat(padLen));
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    const parsed = JSON.parse(new TextDecoder().decode(bytes)) as Partial<SessionUser>;
    if (!parsed.id || !parsed.employeeCode || !parsed.role) {
      return null;
    }
    return {
      id: parsed.id,
      employeeCode: parsed.employeeCode,
      fullName: parsed.fullName ?? parsed.employeeCode,
      email: parsed.email ?? '',
      department: parsed.department ?? '',
      role: parsed.role,
      mustChangePassword: Boolean(parsed.mustChangePassword),
    };
  } catch {
    return null;
  }
}

const DEMO_PASSWORDS: Record<string, string> = {
  'EMP-0001': 'testhr@123',
  'EMP-0014': 'emp@123',
  'EMP-0019': 'temp@123',
  'EMP-0020': 'manager@123',
  'EMP-0021': 'admin@123',
};
/**
 * Finds an active employee by Employee ID (case-insensitive) or Work Email.
 * Replace with a database lookup when backend persistence is connected.
 */
export function findSessionUser(identifier: string): SessionUser | null {
  const normalized = identifier.trim().toLowerCase();
  if (!normalized) return null;

  const match = INITIAL_EMPLOYEES.find(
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

/**
 * Verifies demo credentials against the configured password map.
 * Replace with hashed password verification once backend auth is connected.
 */
export function verifyCredentials(identifier: string, password: string): SessionUser | null {
  const user = findSessionUser(identifier);
  if (!user) return null;

  const expected = DEMO_PASSWORDS[user.employeeCode];
  if (!expected || password !== expected) {
    return null;
  }

  return user;
}
