import { NextResponse } from "next/server";
import {
  buildSessionCookieOptions,
  CRM_SESSION_COOKIE,
  SESSION_TTL_SECONDS,
  signSessionToken,
} from "@/lib/auth/crypto-session";
import { logLoginActivity } from "@/lib/auth/guards";
import { verifyPassword } from "@/lib/auth/password";
import { executeDirectOnCompanyDb, supportsDirectSqlRouting } from "@/lib/db/company-direct-router";
import { getCompanyOwnedCreds } from "@/lib/db/company-sync";
import { d1All } from "@/lib/db/d1";
import {
  CUSTOMER_ROLE_HOME,
  type CustomerRole,
  type CustomerSession,
} from "@/lib/types/saas";

interface EmployeeLoginRow {
  id: string;
  tenant_id: string;
  tenant_code: string;
  company_name: string;
  company_status: string;
  subscription_status: string;
  employee_code: string;
  full_name: string;
  email: string;
  department: string | null;
  department_id: string | null;
  role: CustomerRole;
  password_hash: string;
  must_change_password: number;
  is_active: number;
}

export async function POST(request: Request) {
  let body: {
    employeeId?: string;
    employeeCode?: string;
    tenantCode?: string;
    password?: string;
    expectedRole?: string;
  };

  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON request body." }, { status: 400 });
  }

  const identifier = (body.employeeId ?? body.employeeCode ?? "").trim().toLowerCase();
  const tenantCode = (body.tenantCode ?? "").trim().toUpperCase();
  const password = body.password ?? "";
  const expectedRole = body.expectedRole?.trim();

  if (!identifier || !password) {
    return NextResponse.json(
      { error: "Employee ID / work email and password are required." },
      { status: 400 }
    );
  }

  const sql = tenantCode
    ? `SELECT e.id, e.tenant_id, c.tenant_code, c.name AS company_name,
              c.status AS company_status, c.subscription_status,
              e.employee_code, e.full_name, e.email, e.department, e.department_id,
              e.role, e.password_hash, e.must_change_password, e.is_active
       FROM employees e
       JOIN companies c ON c.id = e.tenant_id
       WHERE UPPER(c.tenant_code) = ?
         AND (LOWER(e.employee_code) = ? OR LOWER(e.email) = ?)`
    : `SELECT e.id, e.tenant_id, c.tenant_code, c.name AS company_name,
              c.status AS company_status, c.subscription_status,
              e.employee_code, e.full_name, e.email, e.department, e.department_id,
              e.role, e.password_hash, e.must_change_password, e.is_active
       FROM employees e
       JOIN companies c ON c.id = e.tenant_id
       WHERE LOWER(e.employee_code) = ? OR LOWER(e.email) = ?`;

  const params = tenantCode ? [tenantCode, identifier, identifier] : [identifier, identifier];
  let rows = await d1All<EmployeeLoginRow>(sql, params);

  // If no match in SaaS D1, also check Direct Company-Owned DB tenants (Zero SaaS D1 storage mode!)
  if (rows.length === 0) {
    const ownedCompanies = await d1All<{
      id: string;
      tenant_code: string;
      name: string;
      status: string;
      subscription_status: string;
    }>(
      tenantCode
        ? `SELECT c.id, c.tenant_code, c.name, c.status, c.subscription_status
           FROM companies c
           JOIN company_db_configs db ON db.tenant_id = c.id
           WHERE db.db_mode = 'company_owned' AND UPPER(c.tenant_code) = ?`
        : `SELECT c.id, c.tenant_code, c.name, c.status, c.subscription_status
           FROM companies c
           JOIN company_db_configs db ON db.tenant_id = c.id
           WHERE db.db_mode = 'company_owned' AND c.status = 'active'`,
      tenantCode ? [tenantCode] : []
    );

    const directRows: EmployeeLoginRow[] = [];
    for (const comp of ownedCompanies) {
      try {
        const creds = await getCompanyOwnedCreds(comp.id);
        if (!creds || !supportsDirectSqlRouting(creds)) continue;
        const res = await executeDirectOnCompanyDb<{
          id: string;
          tenant_id: string;
          employee_code: string;
          full_name: string;
          email: string;
          department: string | null;
          department_id: string | null;
          role: CustomerRole;
          password_hash: string;
          must_change_password: number;
          is_active: number;
        }>(
          creds,
          `SELECT id, tenant_id, employee_code, full_name, email, department, department_id,
                  role, password_hash, must_change_password, is_active
           FROM employees
           WHERE tenant_id = ? AND (LOWER(employee_code) = ? OR LOWER(email) = ?)`,
          [comp.id, identifier, identifier]
        );
        for (const emp of res?.results ?? []) {
          directRows.push({
            ...emp,
            tenant_code: comp.tenant_code,
            company_name: comp.name,
            company_status: comp.status,
            subscription_status: comp.subscription_status,
          });
        }
      } catch {
        // skip unreachable external DB and continue checking other companies
      }
    }
    rows = directRows;
  }

  let row: EmployeeLoginRow | null = null;
  for (const candidate of rows) {
    if (!candidate.is_active) continue;
    if (candidate.company_status !== "active") continue;
    if (expectedRole && candidate.role !== expectedRole) continue;
    if (await verifyPassword(password, candidate.password_hash)) {
      row = candidate;
      break;
    }
  }
  if (!row) {
    for (const candidate of rows) {
      if (!candidate.is_active) continue;
      if (expectedRole && candidate.role !== expectedRole) continue;
      if (await verifyPassword(password, candidate.password_hash)) {
        row = candidate;
        break;
      }
    }
  }
  if (!row) {
    row = rows[0] ?? null;
  }

  if (!row || !row.is_active) {
    await logLoginActivity({
      tenantId: row?.tenant_id ?? null,
      actorScope: "customer",
      actorId: row?.id ?? null,
      actorRole: row?.role ?? null,
      eventType: "failed_login",
      request,
    });
    return NextResponse.json(
      { error: "Invalid Employee ID / work email or password." },
      { status: 401 }
    );
  }

  const valid = await verifyPassword(password, row.password_hash);
  if (!valid) {
    await logLoginActivity({
      tenantId: row.tenant_id,
      actorScope: "customer",
      actorId: row.id,
      actorRole: row.role,
      eventType: "failed_login",
      request,
    });
    return NextResponse.json(
      { error: "Invalid Employee ID / work email or password." },
      { status: 401 }
    );
  }

  if (row.company_status !== "active") {
    return NextResponse.json(
      {
        error: `Your company account is currently ${row.company_status}. Please contact your administrator.`,
      },
      { status: 403 }
    );
  }

  if (row.subscription_status === "expired" || row.subscription_status === "cancelled") {
    return NextResponse.json(
      { error: "Company subscription has expired. Please contact the SaaS provider." },
      { status: 403 }
    );
  }

  if (expectedRole && row.role !== expectedRole) {
    return NextResponse.json(
      {
        error: `This account is registered as "${row.role.replace("_", " ")}". Please switch to that role tab.`,
      },
      { status: 403 }
    );
  }

  const session: CustomerSession = {
    scope: "customer",
    id: row.id,
    tenantId: row.tenant_id,
    tenantCode: row.tenant_code,
    companyName: row.company_name,
    employeeCode: row.employee_code,
    fullName: row.full_name,
    email: row.email,
    department: row.department ?? "",
    departmentId: row.department_id ?? null,
    role: row.role,
    mustChangePassword: Boolean(row.must_change_password),
    exp: Date.now() + SESSION_TTL_SECONDS * 1000,
  };

  const token = await signSessionToken(session);
  const redirectTo = session.mustChangePassword
    ? "/reset-password"
    : CUSTOMER_ROLE_HOME[session.role];

  await logLoginActivity({
    tenantId: session.tenantId,
    actorScope: "customer",
    actorId: session.id,
    actorRole: session.role,
    eventType: "login",
    request,
  });

  const response = NextResponse.json({ user: session, redirectTo });
  response.cookies.set(CRM_SESSION_COOKIE, token, buildSessionCookieOptions());
  return response;
}
