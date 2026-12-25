import { NextResponse } from "next/server";
import { logAudit, requireProviderAuth } from "@/lib/auth/guards";
import { hashPassword } from "@/lib/auth/password";
import { d1First, d1Run } from "@/lib/db/d1";
import { syncEmployeeUsageEvent } from "@/lib/db/usage-sync";

// SaaS Platform Admin ONLY creates or resets the Company Super Admin login for a tenant.
// All other company roles (HR, Dept Manager, Employee) are created inside the Customer CRM by that Company Admin.
export async function POST(request: Request) {
  const auth = await requireProviderAuth(["platform_admin"]);
  if ("error" in auth) return auth.error;
  const { session } = auth;

  let body: {
    tenantId?: string;
    fullName?: string;
    email?: string;
    tempPassword?: string;
  };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const tenantId = (body.tenantId ?? "").trim();
  const fullName = (body.fullName ?? "").trim();
  const email = (body.email ?? "").trim().toLowerCase();
  const tempPassword = (body.tempPassword ?? "").trim() || "CompanyAdmin@123";

  if (!tenantId || !email) {
    return NextResponse.json(
      { error: "Company tenantId and Company Admin email are required." },
      { status: 400 }
    );
  }
  if (tempPassword.length < 8) {
    return NextResponse.json(
      { error: "Temporary password must be at least 8 characters." },
      { status: 400 }
    );
  }

  const company = await d1First<{ id: string; tenant_code: string; name: string }>(
    `SELECT id, tenant_code, name FROM companies WHERE id = ? LIMIT 1`,
    [tenantId]
  );
  if (!company) {
    return NextResponse.json({ error: "Company not found." }, { status: 404 });
  }

  const passwordHash = await hashPassword(tempPassword);

  // If this email already exists as super_admin in this company, reset its password
  const existingAdmin = await d1First<{ id: string; employee_code: string; role: string }>(
    `SELECT id, employee_code, role FROM employees WHERE tenant_id = ? AND LOWER(email) = ? LIMIT 1`,
    [tenantId, email]
  );

  if (existingAdmin) {
    if (existingAdmin.role !== "super_admin") {
      return NextResponse.json(
        { error: "This email belongs to a non-admin employee in that company." },
        { status: 409 }
      );
    }

    await d1Run(
      `UPDATE employees
       SET password_hash = ?, must_change_password = 1, is_active = 1,
           full_name = COALESCE(NULLIF(?, ''), full_name),
           updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
       WHERE id = ? AND tenant_id = ?`,
      [passwordHash, fullName, existingAdmin.id, tenantId]
    );

    await logAudit({
      tenantId,
      actorScope: "provider",
      actorId: session.id,
      action: "RESET_COMPANY_ADMIN_LOGIN",
      entityType: "employee",
      entityId: existingAdmin.id,
      newValues: { email, employeeCode: existingAdmin.employee_code },
    });

    return NextResponse.json({
      ok: true,
      mode: "reset",
      tenantCode: company.tenant_code,
      companyName: company.name,
      employeeCode: existingAdmin.employee_code,
      email,
      tempPassword,
    });
  }

  // Otherwise create a new Company Super Admin login for this tenant
  const dupEmailElsewhere = await d1First<{ id: string }>(
    `SELECT id FROM employees WHERE LOWER(email) = ? LIMIT 1`,
    [email]
  );
  if (dupEmailElsewhere) {
    return NextResponse.json(
      { error: "This email is already registered under another company." },
      { status: 409 }
    );
  }

  const countRow = await d1First<{ cnt: number }>(
    `SELECT COUNT(*) AS cnt FROM employees WHERE tenant_id = ?`,
    [tenantId]
  );
  const adminCode = `${company.tenant_code.replace("TEN-", "C")}-ADM${String((countRow?.cnt ?? 0) + 1).padStart(2, "0")}`;
  const adminId = `emp-${crypto.randomUUID().slice(0, 8)}`;

  await d1Run(
    `INSERT INTO employees (
       id, tenant_id, employee_code, full_name, email, department, designation,
       role, shift_id, password_hash, must_change_password, is_active, created_by
     ) VALUES (?, ?, ?, ?, ?, 'Administration', 'Company Super Admin', 'super_admin', 'sh-general', ?, 1, 1, NULL)`,
    [
      adminId,
      tenantId,
      adminCode,
      fullName || `${company.name} Admin`,
      email,
      passwordHash,
    ]
  );

  await syncEmployeeUsageEvent({
    tenantId,
    eventType: "employee_created",
    employeeId: adminId,
    actorId: session.id,
  });

  await logAudit({
    tenantId,
    actorScope: "provider",
    actorId: session.id,
    action: "CREATE_COMPANY_ADMIN_LOGIN",
    entityType: "employee",
    entityId: adminId,
    newValues: { email, employeeCode: adminCode },
  });

  return NextResponse.json(
    {
      ok: true,
      mode: "created",
      tenantCode: company.tenant_code,
      companyName: company.name,
      employeeCode: adminCode,
      email,
      tempPassword,
    },
    { status: 201 }
  );
}
