import { NextResponse } from "next/server";
import { logAudit, requireCustomerAuth } from "@/lib/auth/guards";
import { d1All, d1First, d1Run } from "@/lib/db/d1";
import { getIstDateString, getIstMonthKey } from "@/lib/time/ist";
import {
  computeCtcBreakdown,
  computePayrollLine,
  countEligiblePaidSundays,
  countMissedWorkingDays,
  createDefaultStructure,
  getCalendarDaysInMonth,
  round2,
  solveBonusAndOtherForTargetNetPay,
  type PayType,
  type SalaryStructureInput,
} from "@/lib/payroll/engine";

interface ProfileRow {
  employee_id: string;
  employee_code: string;
  full_name: string;
  department: string | null;
  designation: string | null;
  role: string;
  joined_on: string | null;
  is_attendance_exempt: number | null;
  profile_exists: number;
  pay_type: PayType | null;
  monthly_ctc: number | null;
  monthly_stipend: number | null;
  basic_pct: number | null;
  hra_pct: number | null;
  medical_travel: number | null;
  pf_pct: number | null;
  enable_pf: number | null;
  enable_esi: number | null;
  employee_lwf: number | null;
  employer_lwf: number | null;
  professional_tax: number | null;
  working_hours_per_day: number | null;
  default_ot_rate: number | null;
  bank_account_last4: string | null;
  currency: string | null;
}

function rowToStructure(r: ProfileRow): SalaryStructureInput {
  const def = createDefaultStructure(r.role, r.designation);
  if (!r.profile_exists) return def;
  return {
    payType: (r.pay_type === "intern" ? "intern" : "full_time") as PayType,
    monthlyCtc: Number(r.monthly_ctc ?? def.monthlyCtc),
    monthlyStipend: Number(r.monthly_stipend ?? def.monthlyStipend),
    basicPct: Number(r.basic_pct ?? def.basicPct),
    hraPct: Number(r.hra_pct ?? def.hraPct),
    medicalTravel: Number(r.medical_travel ?? def.medicalTravel),
    pfPct: Number(r.pf_pct ?? def.pfPct),
    enablePf: r.enable_pf === null ? def.enablePf : Boolean(r.enable_pf),
    enableEsi: r.enable_esi === null ? def.enableEsi : Boolean(r.enable_esi),
    employeeLwf: Number(r.employee_lwf ?? def.employeeLwf),
    employerLwf: Number(r.employer_lwf ?? def.employerLwf),
    professionalTax: Number(r.professional_tax ?? def.professionalTax),
    workingHoursPerDay: Number(r.working_hours_per_day ?? def.workingHoursPerDay),
    defaultOtRate: r.default_ot_rate ?? null,
  };
}

const PAYSLIP_SELECT = `
  ps.id, ps.month_key, ps.employee_id, e.employee_code, e.full_name, e.department, e.designation,
  ps.pay_type, ps.prorata_enabled, ps.calendar_days, ps.working_days, ps.paid_days, ps.paid_sundays,
  ps.present_days, ps.half_days, ps.paid_leave_days, ps.lop_days, ps.absent_days,
  ps.monthly_ctc, ps.basic_da, ps.hra AS hra_amount, ps.medical_travel AS medical_travel_amount,
  ps.special_allowance, ps.gross_salary,
  ps.emp_pf AS employee_pf, ps.emp_esi AS employee_esi, ps.emp_lwf AS employee_lwf,
  ps.professional_tax, ps.total_comp_b,
  ps.employer_pf, ps.employer_esi, ps.employer_lwf, ps.total_comp_c,
  ps.chargeable_late_mins, ps.late_deduction, ps.lop_deduction,
  ps.overtime_hours, ps.overtime_pay, ps.bonus, ps.other_deductions,
  (ps.gross_salary + ps.overtime_pay + ps.bonus) AS gross_with_earnings,
  (ps.total_comp_b + ps.lop_deduction + ps.other_deductions) AS total_all_deductions,
  ps.net_salary, ps.created_at
`;

export async function GET(request: Request) {
  const url = new URL(request.url);
  const mineOnly = url.searchParams.get("mine") === "1";

  // Employees can ONLY read their own payslips; Managers are explicitly blocked from payroll.
  if (mineOnly) {
    const auth = await requireCustomerAuth(["employee", "hr_admin", "super_admin"]);
    if ("error" in auth) return auth.error;
    const { session } = auth;
    const payslips = await d1All(
      `SELECT ${PAYSLIP_SELECT}
       FROM payslips ps
       JOIN employees e ON e.id = ps.employee_id
       WHERE ps.tenant_id = ? AND ps.employee_id = ?
       ORDER BY ps.month_key DESC`,
      [session.tenantId, session.id]
    );
    return NextResponse.json({ payslips });
  }

  const auth = await requireCustomerAuth(["hr_admin", "super_admin"]);
  if ("error" in auth) return auth.error;
  const { session } = auth;

  const archiveMode = url.searchParams.get("archive") === "1";
  if (archiveMode) {
    const monthsParam = (url.searchParams.get("months") ?? "6").trim().toLowerCase();
    const customFrom = (url.searchParams.get("fromDate") ?? "").trim();
    const customTo = (url.searchParams.get("toDate") ?? "").trim();
    const fromMonthParam = (url.searchParams.get("fromMonth") ?? "").trim();
    const toMonthParam = (url.searchParams.get("toMonth") ?? "").trim();
    const isCustomRange = Boolean(customFrom && customTo && monthsParam === "custom");
    const isMonthRange = Boolean(fromMonthParam && toMonthParam && monthsParam === "monthrange");

    const todayStr = getIstDateString();
    const nowKey = getIstMonthKey();
    let cutoffMonth = "0000-00";
    let endMonth = "9999-12";
    let periodFrom = "All Time";
    let periodTo = todayStr;

    if (isCustomRange) {
      cutoffMonth = customFrom.slice(0, 7);
      endMonth = customTo.slice(0, 7);
      periodFrom = customFrom;
      periodTo = customTo;
    } else if (isMonthRange) {
      cutoffMonth = fromMonthParam;
      endMonth = toMonthParam;
      const [ey, em] = toMonthParam.split("-").map(Number);
      const endDays = ey && em ? new Date(Date.UTC(ey, em, 0)).getUTCDate() : 30;
      periodFrom = `${fromMonthParam}-01`;
      periodTo = `${toMonthParam}-${String(endDays).padStart(2, "0")}`;
    } else if (monthsParam !== "all") {
      const mCount = Math.max(1, Number.parseInt(monthsParam, 10) || 6);
      const [y, m] = nowKey.split("-").map(Number);
      const d = new Date(Date.UTC(y, m - 1 - (mCount - 1), 1));
      cutoffMonth = d.toISOString().slice(0, 7);
      endMonth = nowKey;
      periodFrom = `${cutoffMonth}-01`;
      periodTo = todayStr;
    }

    const [allEmployees, archivePayslips, attSummary] = await Promise.all([
      d1All<{
        id: string;
        employee_code: string;
        full_name: string;
        department: string | null;
        designation: string | null;
        role: string;
        is_active: number;
        exited_on: string | null;
      }>(
        `SELECT id, employee_code, full_name, department, designation, role, is_active, exited_on
         FROM employees
         WHERE tenant_id = ? AND (? != 'hr_admin' OR role != 'super_admin')
         ORDER BY is_active DESC, employee_code ASC`,
        [session.tenantId, session.role]
      ),
      d1All(
        isCustomRange
          ? `SELECT ${PAYSLIP_SELECT}, e.is_active, e.exited_on
             FROM payslips ps
             JOIN employees e ON e.id = ps.employee_id
             WHERE ps.tenant_id = ?
               AND (? != 'hr_admin' OR e.role != 'super_admin')
               AND ps.month_key = ?
             ORDER BY ps.month_key DESC, e.employee_code ASC`
          : `SELECT ${PAYSLIP_SELECT}, e.is_active, e.exited_on
             FROM payslips ps
             JOIN employees e ON e.id = ps.employee_id
             WHERE ps.tenant_id = ?
               AND (? != 'hr_admin' OR e.role != 'super_admin')
               AND ps.month_key NOT LIKE '% to %'
               AND substr(ps.month_key, 1, 7) >= ?
               AND substr(ps.month_key, 1, 7) <= ?
             ORDER BY ps.month_key DESC, e.employee_code ASC`,
        isCustomRange
          ? [session.tenantId, session.role, `${customFrom} to ${customTo}`]
          : [session.tenantId, session.role, cutoffMonth, endMonth]
      ),
      d1All<{ employee_id: string; total_mins: number }>(
        isCustomRange
          ? `SELECT employee_id, COALESCE(SUM(net_work_mins), 0) AS total_mins
             FROM attendance_daily
             WHERE tenant_id = ? AND shift_date >= ? AND shift_date <= ?
             GROUP BY employee_id`
          : `SELECT employee_id, COALESCE(SUM(net_work_mins), 0) AS total_mins
             FROM attendance_daily
             WHERE tenant_id = ? AND substr(shift_date, 1, 7) >= ?
             GROUP BY employee_id`,
        isCustomRange
          ? [session.tenantId, customFrom, customTo]
          : [session.tenantId, cutoffMonth]
      ),
    ]);

    const hoursByEmp = new Map(attSummary.map((r) => [r.employee_id, round2(r.total_mins / 60)]));
    const payslipsByEmp = new Map<string, Array<Record<string, unknown>>>();
    for (const p of archivePayslips as Array<Record<string, unknown>>) {
      const empId = String(p.employee_id ?? "");
      const list = payslipsByEmp.get(empId) ?? [];
      list.push(p);
      payslipsByEmp.set(empId, list);
    }

    const summaryRows = allEmployees.map((emp) => {
      const list = payslipsByEmp.get(emp.id) ?? [];
      const totalPaidDays = round2(list.reduce((s, p) => s + Number(p.paid_days ?? 0), 0));
      const totalLopDays = round2(
        list.reduce((s, p) => s + Number(p.absent_days ?? 0) + Number(p.half_days ?? 0) * 0.5, 0)
      );
      const totalNetSalary = round2(list.reduce((s, p) => s + Number(p.net_salary ?? 0), 0));
      return {
        employee_id: emp.id,
        employee_code: emp.employee_code,
        full_name: emp.full_name,
        department: emp.department ?? "Operations",
        designation: emp.designation,
        is_active: emp.is_active === 1,
        exited_on: emp.exited_on,
        payable_days: totalPaidDays,
        lop_days: totalLopDays,
        net_hours: hoursByEmp.get(emp.id) ?? 0,
        total_net_salary: totalNetSalary,
        payslip_count: list.length,
      };
    });

    return NextResponse.json({
      months: monthsParam,
      cutoffMonth,
      periodFrom,
      periodTo,
      summaryRows,
      payslips: archivePayslips,
    });
  }

  const breakdownEmployeeId = url.searchParams.get("breakdownEmployeeId")?.trim();
  const breakdownMonthKey = url.searchParams.get("monthKey")?.trim();
  if (breakdownEmployeeId && breakdownMonthKey) {
    const isRange = breakdownMonthKey.includes(" to ");
    const [fromD, toD] = isRange ? breakdownMonthKey.split(" to ").map((s) => s.trim()) : ["", ""];
    const days = await d1All<{
      shift_date: string;
      status: string;
      check_in_at: string | null;
      check_out_at: string | null;
      late_by_mins: number;
      total_break_mins: number;
      net_work_mins: number;
      shift_start: string | null;
    }>(
      `SELECT a.shift_date, a.status, a.check_in_at, a.check_out_at,
              COALESCE(a.late_by_mins, 0) AS late_by_mins,
              COALESCE(a.total_break_mins, 0) AS total_break_mins,
              COALESCE(a.net_work_mins, 0) AS net_work_mins,
              COALESCE(s.start_time, e.shift_start, '09:30') AS shift_start
       FROM attendance_daily a
       JOIN employees e ON e.id = a.employee_id
       LEFT JOIN shifts s ON s.id = COALESCE(a.shift_id, e.shift_id)
       WHERE a.tenant_id = ? AND a.employee_id = ? AND ${isRange ? "a.shift_date >= ? AND a.shift_date <= ?" : "a.shift_date LIKE ?"}
       ORDER BY a.shift_date ASC`,
      isRange
        ? [session.tenantId, breakdownEmployeeId, fromD, toD]
        : [session.tenantId, breakdownEmployeeId, `${breakdownMonthKey}%`]
    );
    return NextResponse.json({ days });
  }

  const [rawProfiles, runs, payslips] = await Promise.all([
    d1All<ProfileRow>(
      `SELECT e.id AS employee_id, e.employee_code, e.full_name, e.department, e.designation,
              e.role, e.joined_on, e.is_attendance_exempt,
              CASE WHEN pp.employee_id IS NOT NULL THEN 1 ELSE 0 END AS profile_exists,
              pp.pay_type, pp.monthly_ctc, pp.monthly_stipend,
              pp.basic_pct, pp.hra_pct, pp.medical_travel, pp.pf_pct,
              pp.enable_pf, pp.enable_esi, pp.employee_lwf, pp.employer_lwf,
              pp.professional_tax, pp.working_hours_per_day, pp.default_ot_rate,
              pp.bank_account_last4, COALESCE(pp.currency, 'INR') AS currency
       FROM employees e
       LEFT JOIN payroll_profiles pp ON pp.employee_id = e.id AND pp.tenant_id = e.tenant_id
       WHERE e.tenant_id = ? AND e.is_active = 1 AND (? != 'hr_admin' OR e.role != 'super_admin')
       ORDER BY e.employee_code ASC`,
      [session.tenantId, session.role]
    ),
    d1All(
      `SELECT id, month_key, status, total_employees, total_gross, total_deductions, total_net, generated_at
       FROM payroll_runs
       WHERE tenant_id = ?
       ORDER BY month_key DESC`,
      [session.tenantId]
    ),
    d1All(
      `SELECT ${PAYSLIP_SELECT}
       FROM payslips ps
       JOIN employees e ON e.id = ps.employee_id
       WHERE ps.tenant_id = ?
         AND (? != 'hr_admin' OR e.role != 'super_admin')
         AND ps.payroll_run_id = (
           SELECT id FROM payroll_runs WHERE tenant_id = ? ORDER BY generated_at DESC LIMIT 1
         )
       ORDER BY e.employee_code ASC`,
      [session.tenantId, session.role, session.tenantId]
    ),
  ]);

  const profiles = rawProfiles.map((r) => {
    const structure = rowToStructure(r);
    const breakdown = computeCtcBreakdown(structure);
    return {
      employee_id: r.employee_id,
      employee_code: r.employee_code,
      full_name: r.full_name,
      department: r.department,
      designation: r.designation,
      role: r.role,
      bank_account_last4: r.bank_account_last4,
      currency: r.currency ?? "INR",
      structure,
      breakdown,
    };
  });

  return NextResponse.json({ profiles, runs, payslips });
}

export async function POST(request: Request) {
  const auth = await requireCustomerAuth(["hr_admin", "super_admin"]);
  if ("error" in auth) return auth.error;
  const { session } = auth;

  let body: {
    action?: "upsert_profile" | "run_payroll" | "override_payslip";
    // upsert_profile
    employeeId?: string;
    payType?: PayType;
    monthlyCtc?: number;
    monthlyStipend?: number;
    basicPct?: number;
    hraPct?: number;
    medicalTravel?: number;
    pfPct?: number;
    enablePf?: boolean;
    enableEsi?: boolean;
    employeeLwf?: number;
    employerLwf?: number;
    professionalTax?: number;
    workingHoursPerDay?: number;
    defaultOtRate?: number | null;
    bankAccountLast4?: string;
    // run_payroll
    monthKey?: string;
    fromDate?: string;
    toDate?: string;
    prorataEnabled?: boolean;
    // override_payslip
    payslipId?: string;
    targetNetPay?: number;
    bonus?: number;
    otherDeductions?: number;
    manualCompB?: {
      employeePf?: number;
      employeeEsi?: number;
      employeeLwf?: number;
      professionalTax?: number;
    };
    manualCompC?: {
      employerPf?: number;
      employerEsi?: number;
      employerLwf?: number;
    };
  };

  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  // 1. Upsert GoJobSync Salary Structure (Full-Time CTC or Intern Stipend)
  if (body.action === "upsert_profile") {
    if (!body.employeeId) {
      return NextResponse.json({ error: "employeeId is required." }, { status: 400 });
    }
    const emp = await d1First<{ id: string; role: string; designation: string | null }>(
      `SELECT id, role, designation FROM employees WHERE id = ? AND tenant_id = ?`,
      [body.employeeId, session.tenantId]
    );
    if (!emp) {
      return NextResponse.json({ error: "Employee not found in your company." }, { status: 404 });
    }
    if (session.role === "hr_admin" && emp.role === "super_admin") {
      return NextResponse.json({ error: "Forbidden: HR Admin cannot modify Company Super Admin salary structure." }, { status: 403 });
    }

    const def = createDefaultStructure(emp.role, emp.designation);
    const structure: SalaryStructureInput = {
      payType: body.payType === "intern" ? "intern" : "full_time",
      monthlyCtc: Number(body.monthlyCtc ?? def.monthlyCtc),
      monthlyStipend: Number(body.monthlyStipend ?? def.monthlyStipend),
      basicPct: Number(body.basicPct ?? def.basicPct),
      hraPct: Number(body.hraPct ?? def.hraPct),
      medicalTravel: Number(body.medicalTravel ?? def.medicalTravel),
      pfPct: Number(body.pfPct ?? def.pfPct),
      enablePf: body.enablePf !== undefined ? Boolean(body.enablePf) : def.enablePf,
      enableEsi: body.enableEsi !== undefined ? Boolean(body.enableEsi) : def.enableEsi,
      employeeLwf: Number(body.employeeLwf ?? def.employeeLwf),
      employerLwf: Number(body.employerLwf ?? def.employerLwf),
      professionalTax: Number(body.professionalTax ?? def.professionalTax),
      workingHoursPerDay: Number(body.workingHoursPerDay ?? def.workingHoursPerDay),
      defaultOtRate:
        body.defaultOtRate !== undefined && body.defaultOtRate !== null && Number(body.defaultOtRate) > 0
          ? Number(body.defaultOtRate)
          : null,
    };

    const breakdown = computeCtcBreakdown(structure);

    await d1Run(
      `INSERT INTO payroll_profiles (
         tenant_id, employee_id, pay_type, monthly_ctc, monthly_stipend,
         basic_pct, hra_pct, medical_travel, pf_pct, enable_pf, enable_esi,
         employee_lwf, employer_lwf, professional_tax, working_hours_per_day, default_ot_rate,
         base_monthly_salary, hra, allowances, fixed_deductions, bank_account_last4, updated_by
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(employee_id) DO UPDATE SET
         pay_type = excluded.pay_type,
         monthly_ctc = excluded.monthly_ctc,
         monthly_stipend = excluded.monthly_stipend,
         basic_pct = excluded.basic_pct,
         hra_pct = excluded.hra_pct,
         medical_travel = excluded.medical_travel,
         pf_pct = excluded.pf_pct,
         enable_pf = excluded.enable_pf,
         enable_esi = excluded.enable_esi,
         employee_lwf = excluded.employee_lwf,
         employer_lwf = excluded.employer_lwf,
         professional_tax = excluded.professional_tax,
         working_hours_per_day = excluded.working_hours_per_day,
         default_ot_rate = excluded.default_ot_rate,
         base_monthly_salary = excluded.base_monthly_salary,
         hra = excluded.hra,
         allowances = excluded.allowances,
         fixed_deductions = excluded.fixed_deductions,
         bank_account_last4 = excluded.bank_account_last4,
         updated_by = excluded.updated_by,
         updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')`,
      [
        session.tenantId,
        body.employeeId,
        structure.payType,
        structure.monthlyCtc,
        structure.monthlyStipend,
        structure.basicPct,
        structure.hraPct,
        structure.medicalTravel,
        structure.pfPct,
        structure.enablePf ? 1 : 0,
        structure.enableEsi ? 1 : 0,
        structure.employeeLwf,
        structure.employerLwf,
        structure.professionalTax,
        structure.workingHoursPerDay,
        structure.defaultOtRate ?? 0,
        breakdown.basicDa,
        breakdown.hra,
        round2(breakdown.medicalTravel + breakdown.specialAllowance),
        breakdown.totalCompB,
        body.bankAccountLast4?.trim() || null,
        session.id,
      ]
    );

    await logAudit({
      tenantId: session.tenantId,
      actorScope: "customer",
      actorId: session.id,
      action: "UPDATE_PAYROLL_PROFILE",
      entityType: "payroll_profile",
      entityId: body.employeeId,
      newValues: { payType: structure.payType, monthlyCtc: structure.monthlyCtc, baseInHand: breakdown.baseInHand },
    });

    return NextResponse.json({ ok: true, structure, breakdown });
  }

  // 2. Manual Override / Target Net Pay Solver on a Generated Payslip
  if (body.action === "override_payslip") {
    if (!body.payslipId) {
      return NextResponse.json({ error: "payslipId is required." }, { status: 400 });
    }
    const existing = await d1First<{
      id: string;
      payroll_run_id: string;
      employee_id: string;
      gross_salary: number;
      overtime_pay: number;
      total_comp_b: number;
      lop_deduction: number;
      bonus: number;
      other_deductions: number;
    }>(
      `SELECT id, payroll_run_id, employee_id, gross_salary, overtime_pay, total_comp_b,
              lop_deduction, bonus, other_deductions
       FROM payslips WHERE id = ? AND tenant_id = ?`,
      [body.payslipId, session.tenantId]
    );
    if (!existing) {
      return NextResponse.json({ error: "Payslip not found." }, { status: 404 });
    }

    let bonus = body.bonus !== undefined ? round2(Math.max(0, Number(body.bonus))) : existing.bonus;
    let otherDeductions =
      body.otherDeductions !== undefined
        ? round2(Math.max(0, Number(body.otherDeductions)))
        : existing.other_deductions;

    if (body.targetNetPay !== undefined && Number.isFinite(Number(body.targetNetPay))) {
      const solved = solveBonusAndOtherForTargetNetPay({
        grossSalary: existing.gross_salary,
        otAmount: existing.overtime_pay,
        totalCompB: existing.total_comp_b,
        totalAttendanceDeduction: existing.lop_deduction,
        targetNetPay: Number(body.targetNetPay),
      });
      bonus = solved.bonus;
      otherDeductions = solved.otherDeductions;
    }

    const grossWithEarnings = round2(existing.gross_salary + existing.overtime_pay + bonus);
    const totalAllDeductions = round2(existing.total_comp_b + existing.lop_deduction + otherDeductions);
    const netSalary = round2(Math.max(0, grossWithEarnings - totalAllDeductions));

    await d1Run(
      `UPDATE payslips
       SET bonus = ?, other_deductions = ?, net_salary = ?
       WHERE id = ? AND tenant_id = ?`,
      [bonus, otherDeductions, netSalary, existing.id, session.tenantId]
    );

    // Recompute run totals
    const totals = await d1First<{ g: number; d: number; n: number }>(
      `SELECT COALESCE(SUM(gross_salary + overtime_pay + bonus), 0) AS g,
              COALESCE(SUM(total_comp_b + lop_deduction + other_deductions), 0) AS d,
              COALESCE(SUM(net_salary), 0) AS n
       FROM payslips WHERE payroll_run_id = ? AND tenant_id = ?`,
      [existing.payroll_run_id, session.tenantId]
    );
    if (totals) {
      await d1Run(
        `UPDATE payroll_runs SET total_gross = ?, total_deductions = ?, total_net = ? WHERE id = ? AND tenant_id = ?`,
        [round2(totals.g), round2(totals.d), round2(totals.n), existing.payroll_run_id, session.tenantId]
      );
    }

    await logAudit({
      tenantId: session.tenantId,
      actorScope: "customer",
      actorId: session.id,
      action: "OVERRIDE_PAYSLIP",
      entityType: "payslip",
      entityId: existing.id,
      newValues: { bonus, otherDeductions, netSalary },
    });

    return NextResponse.json({ ok: true, bonus, otherDeductions, netSalary });
  }

  // 3. Run Monthly or Date-to-Date GoJobSync Payroll for ALL Active Employees (auto-enrolled!)
  const rawFromDate = (body.fromDate ?? "").trim();
  const rawToDate = (body.toDate ?? "").trim();
  const isRangeMode = Boolean(rawFromDate && rawToDate);
  if (isRangeMode && rawFromDate > rawToDate) {
    return NextResponse.json({ error: "From date must be on or before To date." }, { status: 400 });
  }

  const monthKey = isRangeMode ? rawFromDate.slice(0, 7) : (body.monthKey ?? getIstMonthKey()).trim();
  const periodKey = isRangeMode ? `${rawFromDate} to ${rawToDate}` : monthKey;
  const prorataEnabled = Boolean(body.prorataEnabled);
  const calendarDays = getCalendarDaysInMonth(monthKey);
  const rangeStart = isRangeMode ? rawFromDate : `${monthKey}-01`;
  const rangeEnd = isRangeMode ? rawToDate : `${monthKey}-${String(calendarDays).padStart(2, "0")}`;
  const rangeDays = isRangeMode
    ? Math.floor(
      (new Date(`${rangeEnd}T00:00:00Z`).getTime() - new Date(`${rangeStart}T00:00:00Z`).getTime()) /
      86400000
    ) + 1
    : calendarDays;
  const todayStr = getIstDateString();

  const [staffRows, holidayRows, policyRow] = await Promise.all([
    d1All<ProfileRow>(
      `SELECT e.id AS employee_id, e.employee_code, e.full_name, e.department, e.designation,
              e.role, e.joined_on, e.is_attendance_exempt,
              CASE WHEN pp.employee_id IS NOT NULL THEN 1 ELSE 0 END AS profile_exists,
              pp.pay_type, pp.monthly_ctc, pp.monthly_stipend,
              pp.basic_pct, pp.hra_pct, pp.medical_travel, pp.pf_pct,
              pp.enable_pf, pp.enable_esi, pp.employee_lwf, pp.employer_lwf,
              pp.professional_tax, pp.working_hours_per_day, pp.default_ot_rate,
              pp.bank_account_last4, COALESCE(pp.currency, 'INR') AS currency
       FROM employees e
       LEFT JOIN payroll_profiles pp ON pp.employee_id = e.id AND pp.tenant_id = e.tenant_id
       WHERE e.tenant_id = ? AND e.is_active = 1 AND (? != 'hr_admin' OR e.role != 'super_admin')
       ORDER BY e.employee_code ASC`,
      [session.tenantId, session.role]
    ),
    d1All<{ holiday_date: string }>(
      `SELECT holiday_date FROM company_holidays WHERE tenant_id = ? AND holiday_date >= ? AND holiday_date <= ?`,
      [session.tenantId, rangeStart, rangeEnd]
    ),
    d1First<{
      paid_sundays_rule: string | null;
      enable_pf: number | null;
      enable_esi: number | null;
      employee_lwf: number | null;
      employer_lwf: number | null;
      professional_tax: number | null;
    }>(
      `SELECT paid_sundays_rule, enable_pf, enable_esi, employee_lwf, employer_lwf, professional_tax
       FROM company_payroll_policies WHERE tenant_id = ? LIMIT 1`,
      [session.tenantId]
    ),
  ]);

  const holidayDates = new Set(holidayRows.map((h) => h.holiday_date));
  const runId = `pr-${crypto.randomUUID().slice(0, 8)}`;

  await d1Run(`DELETE FROM payslips WHERE tenant_id = ? AND month_key = ?`, [
    session.tenantId,
    periodKey,
  ]);
  await d1Run(`DELETE FROM payroll_runs WHERE tenant_id = ? AND month_key = ?`, [
    session.tenantId,
    periodKey,
  ]);

  await d1Run(
    `INSERT INTO payroll_runs (id, tenant_id, month_key, status, total_employees, generated_by)
     VALUES (?, ?, ?, 'finalized', ?, ?)`,
    [runId, session.tenantId, periodKey, staffRows.length, session.id]
  );

  let totalGross = 0;
  let totalDeductions = 0;
  let totalNet = 0;

  for (const emp of staffRows) {
    const structure = rowToStructure(emp);
    if (!emp.profile_exists && policyRow && structure.payType !== "intern") {
      if (policyRow.enable_pf !== null) structure.enablePf = Boolean(policyRow.enable_pf);
      if (policyRow.enable_esi !== null) structure.enableEsi = Boolean(policyRow.enable_esi);
      if (policyRow.employee_lwf !== null) structure.employeeLwf = Number(policyRow.employee_lwf);
      if (policyRow.employer_lwf !== null) structure.employerLwf = Number(policyRow.employer_lwf);
      if (policyRow.professional_tax !== null) structure.professionalTax = Number(policyRow.professional_tax);
    }
    const isExempt = Boolean(emp.is_attendance_exempt) || emp.role === "super_admin";

    const [attRows, approvedLeaves] = await Promise.all([
      d1All<{
        shift_date: string;
        status: string;
        net_work_mins: number;
        late_by_mins: number;
        total_break_mins: number;
      }>(
        `SELECT shift_date, status, net_work_mins, late_by_mins, total_break_mins
         FROM attendance_daily
         WHERE tenant_id = ? AND employee_id = ? AND shift_date >= ? AND shift_date <= ?`,
        [session.tenantId, emp.employee_id, rangeStart, rangeEnd]
      ),
      d1All<{ start_date: string; end_date: string; total_days: number; is_paid: number }>(
        `SELECT lr.start_date, lr.end_date, lr.total_days, lt.is_paid
         FROM leave_requests lr
         JOIN leave_types lt ON lt.id = lr.leave_type_id
         WHERE lr.tenant_id = ? AND lr.employee_id = ? AND lr.status = 'approved'
           AND lr.start_date <= ? AND lr.end_date >= ?`,
        [session.tenantId, emp.employee_id, rangeEnd, rangeStart]
      ),
    ]);

    const approvedLeaveDates = new Set<string>();
    let paidLeaveDays = 0;
    let unpaidLeaveDays = 0;
    for (const lv of approvedLeaves) {
      // Expand dates within [rangeStart, rangeEnd]
      const cur = new Date(`${lv.start_date}T00:00:00Z`);
      const end = new Date(`${lv.end_date}T00:00:00Z`);
      let daysInRange = 0;
      while (cur <= end) {
        const ds = cur.toISOString().slice(0, 10);
        if (ds >= rangeStart && ds <= rangeEnd) {
          approvedLeaveDates.add(ds);
          daysInRange += 1;
        }
        cur.setUTCDate(cur.getUTCDate() + 1);
      }
      if (lv.is_paid) paidLeaveDays += daysInRange;
      else unpaidLeaveDays += daysInRange;
    }

    const dailyPoints = attRows.map((a) => ({
      date: a.shift_date,
      status: a.status,
      lateByMins: a.late_by_mins ?? 0,
      totalBreakMins: a.total_break_mins ?? 0,
    }));

    const presentDays = attRows.filter((a) =>
      ["present", "late", "leave_conflict"].includes(a.status)
    ).length;
    const halfDays = attRows.filter((a) => a.status === "half_day").length;
    const explicitAbsentDays = attRows.filter((a) => a.status === "absent").length;
    const earliestAttDate = attRows.reduce<string | null>(
      (min, a) => (!min || a.shift_date < min ? a.shift_date : min),
      null
    );
    const effectiveJoinedOn =
      earliestAttDate && (!emp.joined_on || earliestAttDate < emp.joined_on)
        ? earliestAttDate
        : emp.joined_on;

    let missedWorkingDays = 0;
    if (isRangeMode && !isExempt) {
      const cur = new Date(`${rangeStart}T00:00:00Z`);
      const endLimit = rangeEnd < todayStr ? rangeEnd : todayStr;
      const end = new Date(`${endLimit}T00:00:00Z`);
      const attDates = new Set(attRows.map((a) => a.shift_date));
      while (cur <= end) {
        const ds = cur.toISOString().slice(0, 10);
        if (
          cur.getUTCDay() !== 0 &&
          !holidayDates.has(ds) &&
          !approvedLeaveDates.has(ds) &&
          !attDates.has(ds) &&
          (!effectiveJoinedOn || ds >= effectiveJoinedOn)
        ) {
          missedWorkingDays += 1;
        }
        cur.setUTCDate(cur.getUTCDate() + 1);
      }
    } else {
      missedWorkingDays = countMissedWorkingDays(
        monthKey,
        dailyPoints,
        approvedLeaveDates,
        holidayDates,
        todayStr,
        effectiveJoinedOn,
        isExempt
      );
    }
    const totalAbsentDays = explicitAbsentDays + unpaidLeaveDays + missedWorkingDays;

    // For Interns or companies with 'always' paid Sundays: Sundays are never deducted
    let paidSundays = 0;
    if (isRangeMode) {
      const endLimit = rangeEnd < todayStr ? rangeEnd : todayStr;
      if (presentDays > 0 || paidLeaveDays > 0 || halfDays > 0) {
        const cur = new Date(`${rangeStart}T00:00:00Z`);
        const end = new Date(`${endLimit}T00:00:00Z`);
        const attMap = new Map(dailyPoints.map((d) => [d.date, d.status]));
        while (cur <= end) {
          if (cur.getUTCDay() === 0) {
            const ds = cur.toISOString().slice(0, 10);
            const st = attMap.get(ds);
            if (structure.payType === "intern" || policyRow?.paid_sundays_rule === "always" || !st || st !== "absent") {
              paidSundays += 1;
            }
          }
          cur.setUTCDate(cur.getUTCDate() + 1);
        }
      }
    } else if (structure.payType === "intern" || policyRow?.paid_sundays_rule === "always") {
      const [yStr, mStr] = monthKey.split("-");
      const yNum = Number(yStr);
      const mNum = Number(mStr);
      for (let d = 1; d <= calendarDays; d++) {
        if (new Date(Date.UTC(yNum, mNum - 1, d)).getUTCDay() === 0) {
          paidSundays += 1;
        }
      }
    } else {
      paidSundays = countEligiblePaidSundays(monthKey, dailyPoints, todayStr, effectiveJoinedOn);
    }

    const autoLateMins = isExempt
      ? 0
      : attRows.reduce((s, a) => s + Math.max(0, a.late_by_mins ?? 0), 0);
    const extraBreakMins = isExempt
      ? 0
      : attRows.reduce((s, a) => s + Math.max(0, (a.total_break_mins ?? 0) - 60), 0);
    const isGojobsync = session.tenantId === "ten-0003-2aca" || session.tenantCode === "TEN-0003";
    const otMins = attRows.reduce((s, a) => {
      const isSat = isGojobsync && new Date(`${a.shift_date}T00:00:00Z`).getUTCDay() === 6;
      const expectedMins = (isSat ? 6 : structure.workingHoursPerDay || 8) * 60;
      return s + Math.max(0, (a.net_work_mins ?? 0) - expectedMins);
    }, 0);
    const approvedOtHours = round2(otMins / 60);

    const attDateSet = new Set(attRows.map((a) => a.shift_date));
    let paidHolidays = 0;
    for (const hd of holidayDates) {
      if (hd < rangeStart || hd > rangeEnd) continue;
      if (effectiveJoinedOn && hd < effectiveJoinedOn) continue;
      if (new Date(`${hd}T00:00:00Z`).getUTCDay() === 0) continue; // Sundays handled by paidSundays
      if (attDateSet.has(hd) || approvedLeaveDates.has(hd)) continue;
      paidHolidays += 1;
    }

    const rangeEffectivePresent = presentDays + paidLeaveDays + paidHolidays;

    const line = computePayrollLine({
      structure,
      calendarDays,
      prorataEnabled: isRangeMode ? true : prorataEnabled,
      presentDays: rangeEffectivePresent,
      halfDays,
      absentDays: totalAbsentDays,
      paidSundays,
      autoLateMins,
      extraBreakMins,
      approvedOtHours,
    });

    totalGross = round2(totalGross + line.grossWithEarnings);
    totalDeductions = round2(totalDeductions + line.totalAllDeductions);
    totalNet = round2(totalNet + line.netPay);

    await d1Run(
      `INSERT INTO payslips (
         tenant_id, payroll_run_id, employee_id, month_key,
         pay_type, prorata_enabled, calendar_days, working_days, paid_days, paid_sundays,
         present_days, half_days, paid_leave_days, lop_days, absent_days,
         monthly_ctc, basic_da, hra, medical_travel, special_allowance, gross_salary,
         emp_pf, emp_esi, emp_lwf, professional_tax, total_comp_b,
         employer_pf, employer_esi, employer_lwf, total_comp_c,
         chargeable_late_mins, late_deduction, lop_deduction,
         overtime_hours, overtime_pay, bonus, other_deductions, net_salary
       ) VALUES (
         ?, ?, ?, ?,
         ?, ?, ?, ?, ?, ?,
         ?, ?, ?, ?, ?,
         ?, ?, ?, ?, ?, ?,
         ?, ?, ?, ?, ?,
         ?, ?, ?, ?,
         ?, ?, ?,
         ?, ?, ?, ?, ?
       )`,
      [
        session.tenantId,
        runId,
        emp.employee_id,
        periodKey,
        line.payType,
        (isRangeMode ? true : prorataEnabled) ? 1 : 0,
        line.calendarDays,
        line.calendarDays,
        line.paidDays,
        line.paidSundays,
        line.presentDays,
        line.halfDays,
        paidLeaveDays,
        line.absentDays,
        line.absentDays,
        line.monthlyCtc,
        line.basicDa,
        line.hra,
        line.medicalTravel,
        line.specialAllowance,
        line.grossSalary,
        line.employeePf,
        line.employeeEsi,
        line.employeeLwf,
        line.professionalTax,
        line.totalCompB,
        line.employerPf,
        line.employerEsi,
        line.employerLwf,
        line.totalCompC,
        line.chargeableLateMins,
        line.lateDeduction,
        line.totalAttendanceDeduction,
        line.otHours,
        line.otAmount,
        line.bonus,
        line.otherDeductions,
        line.netPay,
      ]
    );
  }

  await d1Run(
    `UPDATE payroll_runs
     SET total_gross = ?, total_deductions = ?, total_net = ?
     WHERE id = ? AND tenant_id = ?`,
    [totalGross, totalDeductions, totalNet, runId, session.tenantId]
  );

  await logAudit({
    tenantId: session.tenantId,
    actorScope: "customer",
    actorId: session.id,
    action: "RUN_PAYROLL",
    entityType: "payroll_run",
    entityId: runId,
    newValues: { monthKey: periodKey, prorataEnabled, totalEmployees: staffRows.length, totalNet },
  });

  return NextResponse.json({
    ok: true,
    runId,
    monthKey: periodKey,
    prorataEnabled,
    calendarDays: rangeDays,
    totalEmployees: staffRows.length,
    totalGross,
    totalDeductions,
    totalNet,
  });
}
