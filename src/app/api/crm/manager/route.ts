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

  let deptId = session.role === "manager" ? session.departmentId : null;
  let deptName: string | null = null;
  if (session.role === "manager") {
    const mgr = await d1First<{ department_id: string | null; department: string | null }>(
      `SELECT department_id, department FROM employees WHERE id = ? AND tenant_id = ? LIMIT 1`,
      [session.id, session.tenantId]
    );
    deptId = mgr?.department_id ?? deptId;
    deptName = mgr?.department?.trim() || null;

    if (!deptId && !deptName) {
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
  }

  const isManager = session.role === "manager";
  const empWhere = isManager
    ? deptId && deptName
      ? `(e.department_id = ? OR LOWER(TRIM(e.department)) = LOWER(TRIM(?)))`
      : deptId
        ? `e.department_id = ?`
        : `LOWER(TRIM(e.department)) = LOWER(TRIM(?))`
    : `1=1`;
  const empParams = isManager
    ? deptId && deptName
      ? [deptId, deptName]
      : [deptId ?? deptName!]
    : [];

  const [department, employees, todayAttendance, attendanceHistory, leaveRequests] =
    await Promise.all([
      isManager
        ? deptId
          ? d1First(
              `SELECT id, name, code FROM departments WHERE id = ? AND tenant_id = ?`,
              [deptId, session.tenantId]
            )
          : Promise.resolve({ id: null, name: deptName!, code: deptName!.slice(0, 4).toUpperCase() })
        : Promise.resolve({ id: null, name: "All Departments", code: "ALL" }),
      d1All<{ id: string; employee_code: string; full_name: string; designation: string | null; shift_id: string | null; shift_name: string | null; is_active: number }>(
        `SELECT e.id, e.employee_code, e.full_name, e.email, e.designation, e.shift_id,
                s.name AS shift_name, e.is_active
         FROM employees e
         LEFT JOIN shifts s ON s.id = e.shift_id
         WHERE e.tenant_id = ? AND ${empWhere} AND e.is_active = 1
         ORDER BY e.employee_code ASC`,
        [session.tenantId, ...empParams]
      ),
      d1All<{ employee_id: string; check_in_at: string | null; check_out_at: string | null; late_by_mins: number; status: string }>(
        `SELECT a.id, a.employee_id, e.employee_code, e.full_name, a.shift_date,
                a.check_in_at, a.check_out_at, a.check_in_verify_mode, a.late_by_mins, a.net_work_mins, a.status
         FROM attendance_daily a
         JOIN employees e ON e.id = a.employee_id
         WHERE a.tenant_id = ? AND ${empWhere} AND a.shift_date = ?`,
        [session.tenantId, ...empParams, today]
      ),
      d1All(
        `SELECT a.id, a.shift_date, e.employee_code, e.full_name, a.check_in_at, a.check_out_at,
                a.late_by_mins, a.net_work_mins, a.status
         FROM attendance_daily a
         JOIN employees e ON e.id = a.employee_id
         WHERE a.tenant_id = ? AND ${empWhere}
         ORDER BY a.shift_date DESC, e.employee_code ASC
         LIMIT 100`,
        [session.tenantId, ...empParams]
      ),
      d1All<{ status: string }>(
        `SELECT lr.id, lr.employee_id, e.employee_code, e.full_name, lt.code AS leave_code,
                lr.start_date, lr.end_date, lr.total_days, lr.reason, lr.status, lr.forwarded_to_hr, lr.manager_note
         FROM leave_requests lr
         JOIN employees e ON e.id = lr.employee_id
         JOIN leave_types lt ON lt.id = lr.leave_type_id
         WHERE lr.tenant_id = ? AND ${empWhere}
         ORDER BY lr.created_at DESC`,
        [session.tenantId, ...empParams]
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
