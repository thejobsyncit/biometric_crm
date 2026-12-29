import { NextResponse } from "next/server";
import { logAudit, requireCustomerAuth } from "@/lib/auth/guards";
import { hashPassword } from "@/lib/auth/password";
import { d1All, d1First, d1Run } from "@/lib/db/d1";
import { mirrorTenantRecordToCompanyDb } from "@/lib/db/company-sync";
import { checkEmployeeCapacity, syncEmployeeUsageEvent } from "@/lib/db/usage-sync";
import { generateRoleEmployeeCode } from "@/lib/auth/employee-code";
import { getIstDateString } from "@/lib/time/ist";
import {
  computeCtcBreakdown,
  createDefaultStructure,
  DEFAULT_GRACE_MINS,
  DEFAULT_SHIFT_END,
  DEFAULT_SHIFT_START,
  round2,
} from "@/lib/payroll/engine";

export async function GET() {
  const auth = await requireCustomerAuth(["super_admin"]);
  if ("error" in auth) return auth.error;
  const { session } = auth;

  const today = getIstDateString();

  const [company, employees, departments, designations, permissions, todayAttendance, leaveSummary, latestPayroll, payrollPolicyRow] =
    await Promise.all([
      d1First(
        `SELECT id, tenant_code, name, industry, contact_email, contact_phone, status,
                subscription_plan, subscription_status, subscription_valid_until,
                max_employees, timezone, working_days, default_grace_mins
         FROM companies WHERE id = ?`,
        [session.tenantId]
      ),
      d1All<{ id: string; is_active: number; role: string }>(
        `SELECT e.id, e.employee_code, e.full_name, e.email, e.department, e.department_id,
                e.designation, e.role, e.is_active, e.joined_on
         FROM employees e
         WHERE e.tenant_id = ?
         ORDER BY e.role ASC, e.employee_code ASC`,
        [session.tenantId]
      ),
      d1All(
        `SELECT d.id, d.name, d.code, d.manager_id, e.full_name AS manager_name,
                (SELECT COUNT(*) FROM employees em WHERE em.department_id = d.id AND em.tenant_id = d.tenant_id AND em.is_active = 1) AS headcount
         FROM departments d
         LEFT JOIN employees e ON e.id = d.manager_id
         WHERE d.tenant_id = ?
         ORDER BY d.name ASC`,
        [session.tenantId]
      ),
      d1All(
        `SELECT id, title, department_id FROM designations WHERE tenant_id = ? ORDER BY title ASC`,
        [session.tenantId]
      ),
      d1All(
        `SELECT p.employee_id, e.employee_code, e.full_name, e.role, e.department,
                p.can_approve_leave, p.can_forward_leave_to_hr, p.can_view_dept_reports,
                p.can_manage_employees, p.can_manage_payroll, p.can_register_biometric
         FROM company_role_permissions p
         JOIN employees e ON e.id = p.employee_id
         WHERE p.tenant_id = ?`,
        [session.tenantId]
      ),
      d1All<{ status: string; late_by_mins: number }>(
        `SELECT status, late_by_mins FROM attendance_daily WHERE tenant_id = ? AND shift_date = ?`,
        [session.tenantId, today]
      ),
      d1All<{ status: string; cnt: number }>(
        `SELECT status, COUNT(*) AS cnt FROM leave_requests WHERE tenant_id = ? GROUP BY status`,
        [session.tenantId]
      ),
      d1First(
        `SELECT month_key, total_employees, total_gross, total_net, status
         FROM payroll_runs WHERE tenant_id = ? ORDER BY month_key DESC LIMIT 1`,
        [session.tenantId]
      ),
      d1First(
        `SELECT tenant_id, payroll_mode, paid_sundays_rule, default_shift_start, default_shift_end,
                working_hours_per_day, monthly_permission_quota_mins, default_monthly_ctc,
                default_intern_stipend, basic_pct, hra_pct, medical_travel, pf_pct,
                enable_pf, enable_esi, esi_gross_ceiling, employee_lwf, employer_lwf,
                professional_tax, default_ot_rate
         FROM company_payroll_policies WHERE tenant_id = ?`,
        [session.tenantId]
      ),
    ]);

  const payrollPolicy = payrollPolicyRow ?? {
    tenant_id: session.tenantId,
    payroll_mode: "standard",
    paid_sundays_rule: "full_week",
    default_shift_start: DEFAULT_SHIFT_START,
    default_shift_end: DEFAULT_SHIFT_END,
    working_hours_per_day: 8,
    monthly_permission_quota_mins: 60,
    default_monthly_ctc: 25000,
    default_intern_stipend: 7000,
    basic_pct: 50,
    hra_pct: 50,
    medical_travel: 1750,
    pf_pct: 12,
    enable_pf: 1,
    enable_esi: 1,
    esi_gross_ceiling: 21000,
    employee_lwf: 20,
    employer_lwf: 40,
    professional_tax: 208,
    default_ot_rate: 0,
  };

  const activeCount = employees.filter((e) => e.is_active === 1).length;
  return NextResponse.json({
    company,
    payrollPolicy,
    summary: {
      totalEmployees: employees.length,
      activeEmployees: activeCount,
      inactiveEmployees: employees.length - activeCount,
      presentToday: todayAttendance.length,
      lateToday: todayAttendance.filter((a) => (a.late_by_mins ?? 0) > 0).length,
      leaveSummary,
      latestPayroll,
    },
    employees,
    departments,
    designations,
    permissions,
  });
}

export async function POST(request: Request) {
  const auth = await requireCustomerAuth(["super_admin"]);
  if ("error" in auth) return auth.error;
  const { session } = auth;

  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const action = String(body.action ?? "");

  if (action === "create_department") {
    const name = String(body.name ?? "").trim();
    const code = String(body.code ?? "").trim().toUpperCase();
    if (!name || !code) {
      return NextResponse.json({ error: "Department name and code are required." }, { status: 400 });
    }
    const id = `dept-${crypto.randomUUID().slice(0, 8)}`;
    await d1Run(
      `INSERT INTO departments (id, tenant_id, name, code, manager_id) VALUES (?, ?, ?, ?, ?)`,
      [id, session.tenantId, name, code, body.managerId ? String(body.managerId) : null]
    );
    await mirrorTenantRecordToCompanyDb(session.tenantId, "departments", {
      id,
      tenant_id: session.tenantId,
      name,
      code,
      manager_id: body.managerId ? String(body.managerId) : null,
    });
    await logAudit({
      tenantId: session.tenantId,
      actorScope: "customer",
      actorId: session.id,
      action: "CREATE_DEPARTMENT",
      entityType: "department",
      entityId: id,
      newValues: { name, code },
    });
    return NextResponse.json({ ok: true, id }, { status: 201 });
  }

  if (action === "create_designation") {
    const title = String(body.title ?? "").trim();
    if (!title) {
      return NextResponse.json({ error: "Designation title is required." }, { status: 400 });
    }
    const id = `desig-${crypto.randomUUID().slice(0, 8)}`;
    await d1Run(
      `INSERT INTO designations (id, tenant_id, title, department_id) VALUES (?, ?, ?, ?)`,
      [id, session.tenantId, title, body.departmentId ? String(body.departmentId) : null]
    );
    await mirrorTenantRecordToCompanyDb(session.tenantId, "designations", {
      id,
      tenant_id: session.tenantId,
      title,
      department_id: body.departmentId ? String(body.departmentId) : null,
    });
    return NextResponse.json({ ok: true, id }, { status: 201 });
  }

  if (action === "create_staff") {
    const fullName = String(body.fullName ?? "").trim();
    const email = String(body.email ?? "").trim().toLowerCase();
    const role = String(body.role ?? "hr_admin");
    const password = String(body.tempPassword ?? "Welcome@123");
    const departmentId = body.departmentId ? String(body.departmentId) : null;

    if (!fullName || !email || !["hr_admin", "manager", "employee"].includes(role)) {
      return NextResponse.json(
        { error: "Full name, email, and role (hr_admin, manager, or employee) are required." },
        { status: 400 }
      );
    }

    const capacity = await checkEmployeeCapacity(session.tenantId);
    if (!capacity.allowed) {
      return NextResponse.json(
        {
          error: `Employee capacity limit reached (${capacity.metrics.totalRegistered}/${capacity.metrics.maxEmployees}). Request a capacity increase first.`,
        },
        { status: 403 }
      );
    }

    const dept = departmentId
      ? await d1First<{ name: string }>(
          `SELECT name FROM departments WHERE id = ? AND tenant_id = ?`,
          [departmentId, session.tenantId]
        )
      : null;

    const employeeCode =
      String(body.employeeCode ?? "").trim().toUpperCase() ||
      (await generateRoleEmployeeCode(role, session.tenantId, session.tenantCode));

    const dup = await d1First<{ employee_code: string; email: string }>(
      `SELECT employee_code, email FROM employees WHERE LOWER(employee_code) = LOWER(?) OR (tenant_id = ? AND LOWER(email) = LOWER(?)) LIMIT 1`,
      [employeeCode, session.tenantId, email]
    );
    if (dup) {
      const reason =
        dup.email.toLowerCase() === email
          ? `Work email ${email} is already registered in this company.`
          : `Employee ID ${employeeCode} already exists.`;
      return NextResponse.json({ error: reason }, { status: 409 });
    }

    const id = `emp-${crypto.randomUUID().slice(0, 8)}`;
    const hash = await hashPassword(password);
    const designation =
      String(body.designation ?? "").trim() ||
      (role === "hr_admin"
        ? "HR Admin"
        : role === "manager"
          ? "Department Manager"
          : "Employee");

    const requestedPayType = body.payType === "intern" ? "intern" : "full_time";
    const effectiveDesignation =
      requestedPayType === "intern" && !String(body.designation ?? "").trim()
        ? "Intern"
        : designation;

    await d1Run(
      `INSERT INTO employees (
         id, tenant_id, employee_code, full_name, email, department, department_id,
         designation, role, shift_id, shift_start, shift_end, grace_period_mins,
         password_hash, must_change_password, is_active, created_by
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'sh-general', ?, ?, ?, ?, 1, 1, ?)`,
      [
        id,
        session.tenantId,
        employeeCode,
        fullName,
        email,
        dept?.name ?? (role === "hr_admin" ? "Human Resources" : "Operations"),
        departmentId,
        effectiveDesignation,
        role,
        DEFAULT_SHIFT_START,
        DEFAULT_SHIFT_END,
        DEFAULT_GRACE_MINS,
        hash,
        session.id,
      ]
    );

    // Automatic The JobSync Payroll Enrollment
    const defStruct = createDefaultStructure(role, effectiveDesignation);
    if (requestedPayType === "intern") {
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

    if (role === "manager") {
      await d1Run(
        `INSERT INTO company_role_permissions (tenant_id, employee_id, can_approve_leave, can_forward_leave_to_hr, can_view_dept_reports, updated_by)
         VALUES (?, ?, ?, ?, 1, ?)`,
        [
          session.tenantId,
          id,
          body.canApproveLeave === false ? 0 : 1,
          body.canForwardLeaveToHr === false ? 0 : 1,
          session.id,
        ]
      );
      if (departmentId) {
        await d1Run(
          `UPDATE departments SET manager_id = ? WHERE id = ? AND tenant_id = ?`,
          [id, departmentId, session.tenantId]
        );
      }
    }

    await logAudit({
      tenantId: session.tenantId,
      actorScope: "customer",
      actorId: session.id,
      action: "CREATE_COMPANY_STAFF",
      entityType: "employee",
      entityId: id,
      newValues: { employeeCode, role, departmentId },
    });

    await syncEmployeeUsageEvent({
      tenantId: session.tenantId,
      eventType: "employee_created",
      employeeId: id,
      actorId: session.id,
    });

    // Mirror newly created HR / Manager / Employee into Company-Owned DB (Supabase / Neon / D1 / Turso)
    await mirrorTenantRecordToCompanyDb(session.tenantId, "employees", {
      id,
      tenant_id: session.tenantId,
      employee_code: employeeCode,
      full_name: fullName,
      email,
      department: dept?.name ?? (role === "hr_admin" ? "Human Resources" : "Operations"),
      department_id: departmentId,
      designation,
      role,
      shift_start: DEFAULT_SHIFT_START,
      shift_end: DEFAULT_SHIFT_END,
      grace_period_mins: DEFAULT_GRACE_MINS,
      password_hash: hash,
      must_change_password: 1,
      is_active: 1,
    });

    return NextResponse.json({ ok: true, id, employeeCode, tempPassword: password }, { status: 201 });
  }

  return NextResponse.json({ error: "Unknown action." }, { status: 400 });
}

export async function PATCH(request: Request) {
  const auth = await requireCustomerAuth(["super_admin"]);
  if ("error" in auth) return auth.error;
  const { session } = auth;

  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const action = String(body.action ?? "");

  if (action === "update_settings") {
    await d1Run(
      `UPDATE companies
       SET name = COALESCE(?, name),
           timezone = COALESCE(?, timezone),
           working_days = COALESCE(?, working_days),
           default_grace_mins = COALESCE(?, default_grace_mins),
           updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
       WHERE id = ?`,
      [
        body.name ? String(body.name) : null,
        body.timezone ? String(body.timezone) : null,
        body.workingDays ? String(body.workingDays) : null,
        body.defaultGraceMins !== undefined ? Number(body.defaultGraceMins) : null,
        session.tenantId,
      ]
    );
    return NextResponse.json({ ok: true });
  }

  if (action === "update_payroll_policy") {
    const payrollMode = body.payrollMode === "pro_rata" ? "pro_rata" : "standard";
    const paidSundaysRule =
      body.paidSundaysRule === "always" || body.paidSundaysRule === "disabled"
        ? body.paidSundaysRule
        : "full_week";

    await d1Run(
      `INSERT INTO company_payroll_policies (
         tenant_id, payroll_mode, paid_sundays_rule, default_shift_start, default_shift_end,
         working_hours_per_day, monthly_permission_quota_mins, default_monthly_ctc,
         default_intern_stipend, basic_pct, hra_pct, medical_travel, pf_pct,
         enable_pf, enable_esi, esi_gross_ceiling, employee_lwf, employer_lwf,
         professional_tax, default_ot_rate, updated_by
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(tenant_id) DO UPDATE SET
         payroll_mode = excluded.payroll_mode,
         paid_sundays_rule = excluded.paid_sundays_rule,
         default_shift_start = excluded.default_shift_start,
         default_shift_end = excluded.default_shift_end,
         working_hours_per_day = excluded.working_hours_per_day,
         monthly_permission_quota_mins = excluded.monthly_permission_quota_mins,
         default_monthly_ctc = excluded.default_monthly_ctc,
         default_intern_stipend = excluded.default_intern_stipend,
         basic_pct = excluded.basic_pct,
         hra_pct = excluded.hra_pct,
         medical_travel = excluded.medical_travel,
         pf_pct = excluded.pf_pct,
         enable_pf = excluded.enable_pf,
         enable_esi = excluded.enable_esi,
         esi_gross_ceiling = excluded.esi_gross_ceiling,
         employee_lwf = excluded.employee_lwf,
         employer_lwf = excluded.employer_lwf,
         professional_tax = excluded.professional_tax,
         default_ot_rate = excluded.default_ot_rate,
         updated_by = excluded.updated_by,
         updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')`,
      [
        session.tenantId,
        payrollMode,
        paidSundaysRule,
        String(body.defaultShiftStart ?? DEFAULT_SHIFT_START),
        String(body.defaultShiftEnd ?? DEFAULT_SHIFT_END),
        Math.max(1, Number(body.workingHoursPerDay ?? 8)),
        Math.max(0, Number(body.monthlyPermissionQuotaMins ?? 60)),
        Math.max(0, Number(body.defaultMonthlyCtc ?? 25000)),
        Math.max(0, Number(body.defaultInternStipend ?? 7000)),
        Math.min(100, Math.max(0, Number(body.basicPct ?? 50))),
        Math.min(100, Math.max(0, Number(body.hraPct ?? 50))),
        Math.max(0, Number(body.medicalTravel ?? 1750)),
        Math.min(100, Math.max(0, Number(body.pfPct ?? 12))),
        body.enablePf ? 1 : 0,
        body.enableEsi ? 1 : 0,
        Math.max(0, Number(body.esiGrossCeiling ?? 21000)),
        Math.max(0, Number(body.employeeLwf ?? 20)),
        Math.max(0, Number(body.employerLwf ?? 40)),
        Math.max(0, Number(body.professionalTax ?? 208)),
        Math.max(0, Number(body.defaultOtRate ?? 0)),
        session.id,
      ]
    );

    await logAudit({
      tenantId: session.tenantId,
      actorScope: "customer",
      actorId: session.id,
      action: "UPDATE_COMPANY_PAYROLL_POLICY",
      entityType: "company_payroll_policies",
      entityId: session.tenantId,
      newValues: { payrollMode, paidSundaysRule },
    });

    return NextResponse.json({ ok: true });
  }

  if (action === "update_permissions") {
    const employeeId = String(body.employeeId ?? "");
    if (!employeeId) {
      return NextResponse.json({ error: "employeeId is required." }, { status: 400 });
    }
    await d1Run(
      `INSERT INTO company_role_permissions (
         tenant_id, employee_id, can_approve_leave, can_forward_leave_to_hr, can_view_dept_reports,
         can_manage_employees, can_manage_payroll, can_register_biometric, updated_by
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(tenant_id, employee_id) DO UPDATE SET
         can_approve_leave = excluded.can_approve_leave,
         can_forward_leave_to_hr = excluded.can_forward_leave_to_hr,
         can_view_dept_reports = excluded.can_view_dept_reports,
         can_manage_employees = excluded.can_manage_employees,
         can_manage_payroll = excluded.can_manage_payroll,
         can_register_biometric = excluded.can_register_biometric,
         updated_by = excluded.updated_by,
         updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')`,
      [
        session.tenantId,
        employeeId,
        body.canApproveLeave ? 1 : 0,
        body.canForwardLeaveToHr ? 1 : 0,
        body.canViewDeptReports ? 1 : 0,
        body.canManageEmployees ? 1 : 0,
        body.canManagePayroll ? 1 : 0,
        body.canRegisterBiometric ? 1 : 0,
        session.id,
      ]
    );
    return NextResponse.json({ ok: true });
  }

  return NextResponse.json({ error: "Unknown action." }, { status: 400 });
}
