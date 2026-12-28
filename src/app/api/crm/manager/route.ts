import { NextResponse } from "next/server";
import { getManagerPermissions, requireCustomerAuth } from "@/lib/auth/guards";
import { d1All, d1First } from "@/lib/db/d1";
import { getIstDateString } from "@/lib/time/ist";

export async function GET() {
  const auth = await requireCustomerAuth(["manager", "super_admin"]);
  if ("error" in auth) return auth.error;
  const { session } = auth;

  const today = getIstDateString();
  const permissions = await getManagerPermissions(session.tenantId, session.id);

  // Department Manager is strictly bound to their assigned department_id
  if (session.role === "manager" && !session.departmentId) {
    return NextResponse.json({
      department: null,
      permissions,
      employees: [],
      todayAttendance: [],
      attendanceHistory: [],
      leaveRequests: [],
      summary: { total: 0, present: 0, late: 0, absent: 0, pendingLeaves: 0 },
    });
  }

  const deptFilter = session.role === "manager" ? session.departmentId : null;

  const [department, employees, todayAttendance, attendanceHistory, leaveRequests] =
    await Promise.all([
      deptFilter
        ? d1First(
            `SELECT id, name, code FROM departments WHERE id = ? AND tenant_id = ?`,
            [deptFilter, session.tenantId]
          )
        : Promise.resolve({ id: null, name: "All Departments", code: "ALL" }),
      d1All<{ id: string; employee_code: string; full_name: string; designation: string | null; is_active: number }>(
        deptFilter
          ? `SELECT id, employee_code, full_name, email, designation, is_active
             FROM employees
             WHERE tenant_id = ? AND department_id = ? AND is_active = 1
             ORDER BY employee_code ASC`
          : `SELECT id, employee_code, full_name, email, designation, is_active
             FROM employees
             WHERE tenant_id = ? AND is_active = 1
             ORDER BY employee_code ASC`,
        deptFilter ? [session.tenantId, deptFilter] : [session.tenantId]
      ),
      d1All<{ employee_id: string; check_in_at: string | null; check_out_at: string | null; late_by_mins: number; status: string }>(
        deptFilter
          ? `SELECT a.id, a.employee_id, e.employee_code, e.full_name, a.shift_date,
                    a.check_in_at, a.check_out_at, a.check_in_verify_mode, a.late_by_mins, a.net_work_mins, a.status
             FROM attendance_daily a
             JOIN employees e ON e.id = a.employee_id
             WHERE a.tenant_id = ? AND e.department_id = ? AND a.shift_date = ?`
          : `SELECT a.id, a.employee_id, e.employee_code, e.full_name, a.shift_date,
                    a.check_in_at, a.check_out_at, a.check_in_verify_mode, a.late_by_mins, a.net_work_mins, a.status
             FROM attendance_daily a
             JOIN employees e ON e.id = a.employee_id
             WHERE a.tenant_id = ? AND a.shift_date = ?`,
        deptFilter ? [session.tenantId, deptFilter, today] : [session.tenantId, today]
      ),
      d1All(
        deptFilter
          ? `SELECT a.id, a.shift_date, e.employee_code, e.full_name, a.check_in_at, a.check_out_at,
                    a.late_by_mins, a.net_work_mins, a.status
             FROM attendance_daily a
             JOIN employees e ON e.id = a.employee_id
             WHERE a.tenant_id = ? AND e.department_id = ?
             ORDER BY a.shift_date DESC, e.employee_code ASC
             LIMIT 100`
          : `SELECT a.id, a.shift_date, e.employee_code, e.full_name, a.check_in_at, a.check_out_at,
                    a.late_by_mins, a.net_work_mins, a.status
             FROM attendance_daily a
             JOIN employees e ON e.id = a.employee_id
             WHERE a.tenant_id = ?
             ORDER BY a.shift_date DESC, e.employee_code ASC
             LIMIT 100`,
        deptFilter ? [session.tenantId, deptFilter] : [session.tenantId]
      ),
      d1All<{ status: string }>(
        deptFilter
          ? `SELECT lr.id, lr.employee_id, e.employee_code, e.full_name, lt.code AS leave_code,
                    lr.start_date, lr.end_date, lr.total_days, lr.reason, lr.status, lr.forwarded_to_hr, lr.manager_note
             FROM leave_requests lr
             JOIN employees e ON e.id = lr.employee_id
             JOIN leave_types lt ON lt.id = lr.leave_type_id
             WHERE lr.tenant_id = ? AND e.department_id = ?
             ORDER BY lr.created_at DESC`
          : `SELECT lr.id, lr.employee_id, e.employee_code, e.full_name, lt.code AS leave_code,
                    lr.start_date, lr.end_date, lr.total_days, lr.reason, lr.status, lr.forwarded_to_hr, lr.manager_note
             FROM leave_requests lr
             JOIN employees e ON e.id = lr.employee_id
             JOIN leave_types lt ON lt.id = lr.leave_type_id
             WHERE lr.tenant_id = ?
             ORDER BY lr.created_at DESC`,
        deptFilter ? [session.tenantId, deptFilter] : [session.tenantId]
      ),
    ]);

  const presentIds = new Set(todayAttendance.map((a) => a.employee_id));
  const summary = {
    total: employees.length,
    present: todayAttendance.filter((a) => a.check_in_at !== null).length,
    late: todayAttendance.filter((a) => (a.late_by_mins ?? 0) > 0).length,
    absent: employees.filter((e) => !presentIds.has(e.id)).length,
    pendingLeaves: leaveRequests.filter((l) => l.status === "pending").length,
  };

  return NextResponse.json({
    department,
    permissions,
    employees,
    todayAttendance,
    attendanceHistory,
    leaveRequests,
    summary,
  });
}
