import { NextResponse } from "next/server";
import { requireCustomerAuth } from "@/lib/auth/guards";
import { d1All, d1First, d1Run } from "@/lib/db/d1";
import { getIstDateString } from "@/lib/time/ist";

export async function GET() {
  const auth = await requireCustomerAuth();
  if ("error" in auth) return auth.error;
  const { session } = auth;

  const today = getIstDateString();
  const monthPrefix = `${today.slice(0, 7)}%`;

  let leaveTypes = await d1All<{
    id: string;
    code: string;
    name: string;
    annual_quota: number;
    is_paid: number;
  }>(
    `SELECT id, code, name, annual_quota, is_paid
     FROM leave_types
     WHERE tenant_id = ?
     ORDER BY code ASC`,
    [session.tenantId]
  );

  if (leaveTypes.length === 0) {
    const defaults = [
      { suffix: "lt-cl", code: "CL", name: "Casual Leave", quota: 12, isPaid: 1 },
      { suffix: "lt-sl", code: "SL", name: "Sick Leave", quota: 8, isPaid: 1 },
      { suffix: "lt-el", code: "EL", name: "Earned Leave", quota: 15, isPaid: 1 },
      { suffix: "lt-lop", code: "LOP", name: "Loss of Pay", quota: 0, isPaid: 0 },
    ];
    for (const d of defaults) {
      await d1Run(
        `INSERT OR IGNORE INTO leave_types (id, tenant_id, code, name, annual_quota, is_paid)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [`${session.tenantId}-${d.suffix}`, session.tenantId, d.code, d.name, d.quota, d.isPaid]
      );
    }
    leaveTypes = await d1All(
      `SELECT id, code, name, annual_quota, is_paid
       FROM leave_types
       WHERE tenant_id = ?
       ORDER BY code ASC`,
      [session.tenantId]
    );
  }

  const [profile, todayAttendance, attendanceHistory, initialLeaveBalances, leaveRequests, tickets, payslips] =
    await Promise.all([
      d1First(
        `SELECT e.id, e.employee_code, e.full_name, e.email, e.phone, e.department, e.designation,
                e.role, e.joined_on, e.is_active, c.name AS company_name, c.tenant_code,
                s.name AS shift_name, s.start_time, s.end_time
         FROM employees e
         JOIN companies c ON c.id = e.tenant_id
         LEFT JOIN shifts s ON s.id = e.shift_id
         WHERE e.id = ? AND e.tenant_id = ?`,
        [session.id, session.tenantId]
      ),
      d1First(
        `SELECT id, shift_date, check_in_at, check_out_at, check_in_verify_mode,
                gross_work_mins, total_break_mins, net_work_mins, late_by_mins, status
         FROM attendance_daily
         WHERE employee_id = ? AND tenant_id = ? AND shift_date = ?
         LIMIT 1`,
        [session.id, session.tenantId, today]
      ),
      d1All<{
        id: string;
        shift_date: string;
        check_in_at: string | null;
        check_out_at: string | null;
        check_in_verify_mode: string | null;
        net_work_mins: number;
        late_by_mins: number;
        status: string;
      }>(
        `SELECT id, shift_date, check_in_at, check_out_at, check_in_verify_mode,
                gross_work_mins, total_break_mins, net_work_mins, late_by_mins, status
         FROM attendance_daily
         WHERE employee_id = ? AND tenant_id = ?
         ORDER BY shift_date DESC
         LIMIT 90`,
        [session.id, session.tenantId]
      ),
      d1All(
        `SELECT lb.id, lt.id AS leave_type_id, lt.code, lt.name, lt.is_paid,
                lb.allocated_days, lb.used_days, (lb.allocated_days - lb.used_days) AS remaining_days
         FROM leave_balances lb
         JOIN leave_types lt ON lt.id = lb.leave_type_id
         WHERE lb.employee_id = ? AND lb.tenant_id = ? AND lb.year = ?
         ORDER BY lt.code ASC`,
        [session.id, session.tenantId, Number(today.slice(0, 4)) || 2026]
      ),
      d1All(
        `SELECT lr.id, lt.code AS leave_code, lt.name AS leave_name, lr.start_date, lr.end_date,
                lr.total_days, lr.reason, lr.status, lr.forwarded_to_hr, lr.manager_note, lr.conflict_flagged, lr.created_at
         FROM leave_requests lr
         JOIN leave_types lt ON lt.id = lr.leave_type_id
         WHERE lr.employee_id = ? AND lr.tenant_id = ?
         ORDER BY lr.created_at DESC`,
        [session.id, session.tenantId]
      ),
      d1All(
        `SELECT id, ticket_number, category, priority, subject, status, escalation_stage, resolution_note, created_at
         FROM support_tickets
         WHERE tenant_id = ? AND created_by_employee_id = ?
         ORDER BY created_at DESC`,
        [session.tenantId, session.id]
      ),
      d1All(
        `SELECT id, month_key, pay_type, prorata_enabled, calendar_days, working_days, paid_days, paid_sundays,
                present_days, half_days, paid_leave_days, lop_days, absent_days,
                monthly_ctc, basic_da, hra AS hra_amount, medical_travel AS medical_travel_amount,
                special_allowance, gross_salary,
                emp_pf AS employee_pf, emp_esi AS employee_esi, emp_lwf AS employee_lwf,
                professional_tax, total_comp_b,
                employer_pf, employer_esi, employer_lwf, total_comp_c,
                chargeable_late_mins, late_deduction, lop_deduction,
                overtime_hours, overtime_pay, bonus, other_deductions,
                (gross_salary + overtime_pay + bonus) AS gross_with_earnings,
                (total_comp_b + lop_deduction + other_deductions) AS total_all_deductions,
                net_salary, created_at
         FROM payslips
         WHERE tenant_id = ? AND employee_id = ?
         ORDER BY month_key DESC LIMIT 6`,
        [session.tenantId, session.id]
      ),
    ]);

  let leaveBalances = initialLeaveBalances as Array<{
    id: string;
    leave_type_id: string;
    code: string;
    name: string;
    is_paid: number;
    allocated_days: number;
    used_days: number;
    remaining_days: number;
  }>;
  const existingTypeIds = new Set(leaveBalances.map((b) => b.leave_type_id));
  const missingTypes = leaveTypes.filter((t) => t.annual_quota > 0 && !existingTypeIds.has(t.id));
  if (missingTypes.length > 0) {
    const yearPrefix = `${today.slice(0, 4)}%`;
    const yearNum = Number(today.slice(0, 4));
    for (const lt of missingTypes) {
      const usedRow = await d1First<{ used: number }>(
        `SELECT COALESCE(SUM(total_days), 0) AS used
         FROM leave_requests
         WHERE tenant_id = ? AND employee_id = ? AND leave_type_id = ? AND status = 'approved' AND start_date LIKE ?`,
        [session.tenantId, session.id, lt.id, yearPrefix]
      );
      await d1Run(
        `INSERT OR IGNORE INTO leave_balances (id, tenant_id, employee_id, leave_type_id, year, allocated_days, used_days)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [
          `lb-${session.id}-${lt.id}-${yearNum}`,
          session.tenantId,
          session.id,
          lt.id,
          yearNum,
          lt.annual_quota,
          usedRow?.used ?? 0,
        ]
      );
    }
    leaveBalances = await d1All(
      `SELECT lb.id, lt.id AS leave_type_id, lt.code, lt.name, lt.is_paid,
              lb.allocated_days, lb.used_days, (lb.allocated_days - lb.used_days) AS remaining_days
       FROM leave_balances lb
       JOIN leave_types lt ON lt.id = lb.leave_type_id
       WHERE lb.employee_id = ? AND lb.tenant_id = ? AND lb.year = ?
       ORDER BY lt.code ASC`,
      [session.id, session.tenantId, yearNum]
    );
  }

  const monthRecords = attendanceHistory.filter((r) =>
    r.shift_date.startsWith(monthPrefix.slice(0, 7))
  );
  const monthlySummary = {
    month: today.slice(0, 7),
    presentDays: monthRecords.filter((r) => r.status === "present").length,
    halfDays: monthRecords.filter((r) => r.status === "half_day").length,
    lateDays: monthRecords.filter((r) => (r.late_by_mins ?? 0) > 0).length,
    totalNetHours: Number(
      (monthRecords.reduce((sum, r) => sum + (r.net_work_mins ?? 0), 0) / 60).toFixed(1)
    ),
  };

  return NextResponse.json({
    profile,
    todayAttendance,
    monthlySummary,
    attendanceHistory,
    leaveBalances,
    leaveRequests,
    leaveTypes,
    tickets,
    payslips,
  });
}
