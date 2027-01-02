import { NextResponse } from "next/server";
import { logAudit, requireCustomerAuth } from "@/lib/auth/guards";
import { hashPassword } from "@/lib/auth/password";
import type { EmployeeRecord, UserRole } from "@/lib/crm-types";
import { d1All, d1First, d1Run } from "@/lib/db/d1";
import { mirrorTenantRecordToCompanyDb } from "@/lib/db/company-sync";
import { checkEmployeeCapacity, syncEmployeeUsageEvent } from "@/lib/db/usage-sync";
import { generateRoleEmployeeCode } from "@/lib/auth/employee-code";
import {
  computeCtcBreakdown,
  createDefaultStructure,
  DEFAULT_GRACE_MINS,
  DEFAULT_SHIFT_END,
  DEFAULT_SHIFT_START,
  round2,
} from "@/lib/payroll/engine";

interface D1EmployeeRow {
  id: string;
  employee_code: string;
  full_name: string;
  email: string;
  department: string | null;
  department_id: string | null;
  designation: string | null;
  role: UserRole;
  shift_name: string | null;
  device_user_id: string | null;
  is_active: number;
  must_change_password: number;
  created_by_code: string | null;
  joined_on: string | null;
  exited_on: string | null;
  exit_reason: string | null;
  exit_remarks: string | null;
}

async function listTenantEmployees(tenantId: string, viewerRole?: string): Promise<EmployeeRecord[]> {
  const rows = await d1All<D1EmployeeRow>(
    `SELECT
       e.id, e.employee_code, e.full_name, e.email, e.department, e.department_id, e.designation,
       e.role, s.name AS shift_name,
       (SELECT m.device_user_id FROM employee_device_mappings m
        WHERE m.employee_id = e.id AND m.tenant_id = e.tenant_id AND m.effective_to IS NULL
        ORDER BY m.created_at DESC LIMIT 1) AS device_user_id,
       e.is_active, e.must_change_password,
       c.employee_code AS created_by_code,
       e.joined_on, e.exited_on, e.exit_reason, e.exit_remarks
     FROM employees e
     LEFT JOIN shifts s ON s.id = e.shift_id
     LEFT JOIN employees c ON c.id = e.created_by
     WHERE e.tenant_id = ? AND (? != 'hr_admin' OR e.role != 'super_admin')
     ORDER BY e.created_at DESC`,
    [tenantId, viewerRole ?? "super_admin"]
  );

  return rows.map((r) => ({
    id: r.id,
    employeeCode: r.employee_code,
    fullName: r.full_name,
    email: r.email,
    department: r.department ?? "Operations",
    designation: r.designation ?? null,
    role: r.role,
    shiftName: r.shift_name ?? "General Shift (09:00 - 18:00)",
    deviceUserId: r.device_user_id ?? null,
    isActive: Boolean(r.is_active),
    mustChangePassword: Boolean(r.must_change_password),
    createdBy: r.created_by_code ?? "SYSTEM_BOOTSTRAP",
    joinedOn: r.joined_on ?? null,
    exitedOn: r.exited_on ?? null,
    exitReason: r.exit_reason ?? null,
    exitRemarks: r.exit_remarks ?? null,
  }));
}

function computeTenantNextCode(
  employees: Pick<EmployeeRecord, "employeeCode">[],
  prefix: string
): string {
  const escaped = prefix.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const re = new RegExp(`^${escaped}-(\\d+)$`, "i");
  let maxNum = 100;
  for (const emp of employees) {
    const match = re.exec(emp.employeeCode.trim());
    if (match) {
      const n = Number.parseInt(match[1], 10);
      if (n > maxNum) maxNum = n;
    }
  }
  return `${prefix}-${String(maxNum + 1).padStart(4, "0")}`;
}

export async function GET() {
  const auth = await requireCustomerAuth(["hr_admin", "super_admin"]);
  if ("error" in auth) return auth.error;
  const employees = await listTenantEmployees(auth.session.tenantId, auth.session.role);
  const nextAutoCode = await generateRoleEmployeeCode(
    "employee",
    auth.session.tenantId,
    auth.session.tenantCode
  );
  return NextResponse.json({ employees, nextAutoCode });
}

export async function POST(request: Request) {
  const auth = await requireCustomerAuth(["hr_admin", "super_admin"]);
  if ("error" in auth) return auth.error;
  const { session } = auth;

  let body: {
    employeeCode?: string;
    fullName?: string;
    email?: string;
    department?: string;
    departmentId?: string;
    designation?: string;
    role?: UserRole | "intern";
    payType?: "full_time" | "intern";
    monthlySalary?: number;
    deviceUserId?: string | null;
    tempPassword?: string;
  };

  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const fullName = (body.fullName ?? "").trim();
  const email = (body.email ?? "").trim().toLowerCase();
  if (!fullName || !email) {
    return NextResponse.json({ error: "Full name and work email are required." }, { status: 400 });
  }

  // HR cannot elevate to super_admin; map 'intern' role to 'employee' access + intern payType
  const isInternRole = String(body.role ?? "") === "intern";
  const requestedRole: UserRole = (isInternRole ? "employee" : (body.role ?? "employee")) as UserRole;
  if (session.role === "hr_admin" && requestedRole === "super_admin") {
    return NextResponse.json(
      { error: "Forbidden: HR Admin cannot create Company Super Admin accounts." },
      { status: 403 }
    );
  }

  // Enforce tenant employee capacity limit server-side (Section 7)
  const capacity = await checkEmployeeCapacity(session.tenantId);
  if (!capacity.allowed) {
    return NextResponse.json(
      {
        error: `Employee capacity limit reached (${capacity.metrics.totalRegistered}/${capacity.metrics.maxEmployees}). Please request a capacity increase from the SaaS provider.`,
        capacity: capacity.metrics,
      },
      { status: 403 }
    );
  }

  const tempPassword = (body.tempPassword ?? "").trim() || "Welcome@123";
  const nextAutoCode = await generateRoleEmployeeCode(
    requestedRole,
    session.tenantId,
    session.tenantCode
  );
  const employeeCode = (body.employeeCode ?? "").trim().toUpperCase() || nextAutoCode;

  const dup = await d1First<{ employee_code: string; email: string }>(
    `SELECT employee_code, email FROM employees WHERE LOWER(employee_code) = LOWER(?) OR (tenant_id = ? AND LOWER(email) = LOWER(?)) LIMIT 1`,
    [employeeCode, session.tenantId, email]
  );
  if (dup) {
    const reason =
      dup.email.toLowerCase() === email
        ? `Work email ${email} already exists in this company.`
        : `Employee ID ${employeeCode} already exists.`;
    return NextResponse.json({ error: reason }, { status: 409 });
  }

  const id = `emp-${crypto.randomUUID().slice(0, 8)}`;
  const passwordHash = await hashPassword(tempPassword);
  const designation = (body.designation ?? "").trim() || "Associate";
  const isAttendanceExempt = requestedRole === "super_admin" ? 1 : 0;

  await d1Run(
    `INSERT INTO employees (
       id, tenant_id, employee_code, full_name, email, department, department_id, designation,
       role, shift_id, shift_start, shift_end, grace_period_mins, is_attendance_exempt,
       password_hash, must_change_password, is_active, created_by
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'sh-general', ?, ?, ?, ?, ?, 1, 1, ?)`,
    [
      id,
      session.tenantId,
      employeeCode,
      fullName,
      email,
      (body.department ?? "").trim() || "Production & Operations",
      body.departmentId || null,
      designation,
      requestedRole,
      DEFAULT_SHIFT_START,
      DEFAULT_SHIFT_END,
      DEFAULT_GRACE_MINS,
      isAttendanceExempt,
      passwordHash,
      session.id,
    ]
  );

  // Automatic The JobSync Payroll Enrollment (Intern ₹7,000 vs Full-Time ₹25,000 CTC)
  const effectivePayType = isInternRole || body.payType === "intern" ? "intern" : "full_time";
  const effectiveDesignation =
    effectivePayType === "intern" && !body.designation?.trim() ? "Intern" : designation;
  const defStruct = createDefaultStructure(requestedRole, effectiveDesignation);
  if (effectivePayType === "intern") {
    defStruct.payType = "intern";
    defStruct.monthlyStipend = Math.max(0, Number(body.monthlySalary ?? 7000));
    defStruct.enablePf = false;
    defStruct.enableEsi = false;
    defStruct.employeeLwf = 0;
    defStruct.employerLwf = 0;
    defStruct.professionalTax = 0;
  } else if (body.monthlySalary && Number(body.monthlySalary) > 0) {
    defStruct.monthlyCtc = Number(body.monthlySalary);
  }
  const defBreak = computeCtcBreakdown(defStruct);
  await d1Run(
    `INSERT OR IGNORE INTO payroll_profiles (
       tenant_id, employee_id, pay_type, monthly_ctc, monthly_stipend,
       basic_pct, hra_pct, medical_travel, pf_pct, enable_pf, enable_esi,
       employee_lwf, employer_lwf, professional_tax, working_hours_per_day,
       base_monthly_salary, hra, allowances, fixed_deductions, updated_by
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      session.tenantId,
      id,
      defStruct.payType,
      defStruct.monthlyCtc,
      defStruct.monthlyStipend,
      defStruct.basicPct,
      defStruct.hraPct,
      defStruct.medicalTravel,
      defStruct.pfPct,
      defStruct.enablePf ? 1 : 0,
      defStruct.enableEsi ? 1 : 0,
      defStruct.employeeLwf,
      defStruct.employerLwf,
      defStruct.professionalTax,
      defStruct.workingHoursPerDay,
      defBreak.basicDa,
      defBreak.hra,
      round2(defBreak.medicalTravel + defBreak.specialAllowance),
      defBreak.totalCompB,
      session.id,
    ]
  );

  // Initialize default annual leave balances for the new employee
  await d1Run(
    `INSERT OR IGNORE INTO leave_balances (tenant_id, employee_id, leave_type_id, year, allocated_days, used_days)
     SELECT ?, ?, id, 2026, annual_quota, 0 FROM leave_types WHERE tenant_id = ?`,
    [session.tenantId, id, session.tenantId]
  );

  const deviceUserId = body.deviceUserId?.trim() || null;
  if (deviceUserId) {
    const defaultDevice = await d1First<{ id: string }>(
      `SELECT id FROM biometric_devices WHERE tenant_id = ? AND is_active = 1 ORDER BY created_at ASC LIMIT 1`,
      [session.tenantId]
    );
    await d1Run(
      `INSERT INTO employee_device_mappings (tenant_id, employee_id, device_id, device_user_id, assigned_by)
       VALUES (?, ?, ?, ?, ?)`,
      [session.tenantId, id, defaultDevice?.id ?? null, deviceUserId, session.id]
    );
  }

  await logAudit({
    tenantId: session.tenantId,
    actorScope: "customer",
    actorId: session.id,
    action: "CREATE_EMPLOYEE_ID",
    entityType: "employee",
    entityId: id,
    newValues: { employeeCode, email, role: requestedRole },
  });

  await syncEmployeeUsageEvent({
    tenantId: session.tenantId,
    eventType: "employee_created",
    employeeId: id,
    actorId: session.id,
  });

  // Mirror newly created Employee into Company-Owned DB (Supabase / Neon / D1 / Turso)
  await mirrorTenantRecordToCompanyDb(session.tenantId, "employees", {
    id,
    tenant_id: session.tenantId,
    employee_code: employeeCode,
    full_name: fullName,
    email,
    department: (body.department ?? "").trim() || "Production & Operations",
    department_id: body.departmentId || null,
    designation,
    role: requestedRole,
    shift_start: DEFAULT_SHIFT_START,
    shift_end: DEFAULT_SHIFT_END,
    grace_period_mins: DEFAULT_GRACE_MINS,
    is_attendance_exempt: isAttendanceExempt,
    password_hash: passwordHash,
    must_change_password: 1,
    is_active: 1,
  });

  if (deviceUserId) {
    await syncEmployeeUsageEvent({
      tenantId: session.tenantId,
      eventType: "biometric_enrolled",
      employeeId: id,
      actorId: session.id,
    });
  }

  const employees = await listTenantEmployees(session.tenantId);
  const created = employees.find((e) => e.id === id);
  return NextResponse.json({ employee: created, tempPassword, employees }, { status: 201 });
}

export async function PATCH(request: Request) {
  const auth = await requireCustomerAuth(["hr_admin", "super_admin"]);
  if ("error" in auth) return auth.error;
  const { session } = auth;

  let body: {
    id?: string;
    exitReason?: string;
    exitRemarks?: string;
    exitedOn?: string;
  };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  if (!body.id) {
    return NextResponse.json({ error: "Employee id is required." }, { status: 400 });
  }

  const target = await d1First<{ id: string; is_active: number; role: string }>(
    `SELECT id, is_active, role FROM employees WHERE id = ? AND tenant_id = ?`,
    [body.id, session.tenantId]
  );
  if (!target) {
    return NextResponse.json({ error: "Employee not found in your company." }, { status: 404 });
  }

  if (target.role === "super_admin" && session.role !== "super_admin") {
    return NextResponse.json(
      { error: "Forbidden: HR Admin cannot exit or deactivate a Company Super Admin." },
      { status: 403 }
    );
  }

  if (target.id === session.id) {
    return NextResponse.json(
      { error: "You cannot exit or deactivate your own account." },
      { status: 400 }
    );
  }

  if (target.is_active === 1) {
    const exitReason = (body.exitReason ?? "Resigned").trim();
    const exitRemarks = (body.exitRemarks ?? "").trim() || null;
    const exitedOn = (body.exitedOn ?? "").trim() || new Date().toISOString().slice(0, 10);
    await d1Run(
      `UPDATE employees
       SET is_active = 0,
           exited_on = ?,
           exit_reason = ?,
           exit_remarks = ?,
           updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
       WHERE id = ? AND tenant_id = ?`,
      [exitedOn, exitReason, exitRemarks, body.id, session.tenantId]
    );
  } else {
    await d1Run(
      `UPDATE employees
       SET is_active = 1,
           exited_on = NULL,
           updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
       WHERE id = ? AND tenant_id = ?`,
      [body.id, session.tenantId]
    );
  }

  await logAudit({
    tenantId: session.tenantId,
    actorScope: "customer",
    actorId: session.id,
    action: target.is_active ? "DEACTIVATE_EMPLOYEE" : "ACTIVATE_EMPLOYEE",
    entityType: "employee",
    entityId: body.id,
    newValues: target.is_active
      ? { exitReason: body.exitReason ?? "Resigned", exitRemarks: body.exitRemarks ?? null }
      : undefined,
  });

  await syncEmployeeUsageEvent({
    tenantId: session.tenantId,
    eventType: target.is_active ? "employee_deactivated" : "employee_activated",
    employeeId: body.id,
    actorId: session.id,
  });

  const employees = await listTenantEmployees(session.tenantId);
  return NextResponse.json({ employees });
}
