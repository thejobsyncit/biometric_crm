import { cookies } from 'next/headers';
import { SESSION_COOKIE_NAME, SessionUser } from '@/lib/auth/navigation';
import { hashPassword, verifyPassword } from '@/lib/auth/password';
import { decodeSession } from '@/lib/auth/session';
import type { UserRole } from '@/lib/crm-types';
import { readCrmStore, updateCrmStore } from '@/lib/db/crm-store';
import { d1First, d1Run, isD1Configured } from '@/lib/db/d1';

interface D1EmployeeAuthRow {
  id: string;
  employee_code: string;
  full_name: string;
  email: string;
  department: string | null;
  role: UserRole;
  password_hash: string;
  must_change_password: number;
  is_active: number;
}

function mapD1RowToSessionUser(row: D1EmployeeAuthRow): SessionUser {
  return {
    id: row.id,
    employeeCode: row.employee_code,
    fullName: row.full_name,
    email: row.email,
    department: row.department ?? '',
    role: row.role,
    mustChangePassword: Boolean(row.must_change_password),
  };
}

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

/**
 * Verifies Employee ID / work email + password against Cloudflare D1 (falls back to local store if D1 is not configured).
 */
export async function verifyCredentialsWithDb(
  identifier: string,
  password: string
): Promise<SessionUser | null> {
  const normalized = identifier.trim().toLowerCase();
  if (!normalized || !password) return null;

  if (!isD1Configured()) {
    return verifyStoreCredentials(identifier, password);
  }

  const row = await d1First<D1EmployeeAuthRow>(
    `SELECT id, employee_code, full_name, email, department, role, password_hash, must_change_password, is_active
     FROM employees
     WHERE is_active = 1
       AND (LOWER(employee_code) = LOWER(?) OR LOWER(email) = LOWER(?))
     LIMIT 1`,
    [normalized, normalized]
  );

  if (!row) return null;

  const valid = await verifyPassword(password, row.password_hash);
  if (!valid) return null;

  return mapD1RowToSessionUser(row);
}

/**
 * Updates an employee's password hash in Cloudflare D1 and clears must_change_password.
 */
export async function updatePasswordWithDb(
  employeeCode: string,
  newPassword: string
): Promise<SessionUser | null> {
  if (!isD1Configured()) {
    return updateStorePassword(employeeCode, newPassword);
  }

  const hashed = await hashPassword(newPassword);

  await d1Run(
    `UPDATE employees
     SET password_hash = ?,
         must_change_password = 0,
         updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
     WHERE LOWER(employee_code) = LOWER(?)`,
    [hashed, employeeCode]
  );

  const updated = await d1First<D1EmployeeAuthRow>(
    `SELECT id, employee_code, full_name, email, department, role, password_hash, must_change_password, is_active
     FROM employees
     WHERE LOWER(employee_code) = LOWER(?)
     LIMIT 1`,
    [employeeCode]
  );

  if (!updated) return null;

  await d1Run(
    `INSERT INTO audit_logs (actor_id, action, entity_type, entity_id, new_values)
     VALUES (?, 'PASSWORD_RESET', 'employee', ?, '{"must_change_password":false}')`,
    [updated.id, updated.id]
  );

  return mapD1RowToSessionUser(updated);
}

export async function getCurrentSessionUser(): Promise<SessionUser | null> {
  try {
    const cookieStore = await cookies();
    return decodeSession(cookieStore.get(SESSION_COOKIE_NAME)?.value);
  } catch {
    return null;
  }
}
