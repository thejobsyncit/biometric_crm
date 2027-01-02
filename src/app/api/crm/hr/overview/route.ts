import { NextResponse } from "next/server";
import { requireCustomerAuth } from "@/lib/auth/guards";
import { d1All } from "@/lib/db/d1";
import { getIstDateString } from "@/lib/time/ist";

export async function GET(request: Request) {
  const auth = await requireCustomerAuth(["hr_admin", "super_admin"]);
  if ("error" in auth) return auth.error;
  const { session } = auth;

  const url = new URL(request.url);
  const dateParam = url.searchParams.get("date") || getIstDateString();

  const [employees, departments, designations, todayAttendance, liveEvents, leaves, devices] =
    await Promise.all([
      d1All<{ id: string; is_active: number }>(
        `SELECT e.id, e.employee_code, e.full_name, e.email, e.phone, e.department, e.department_id,
                e.designation, e.role, e.is_active, e.must_change_password, e.joined_on,
                e.shift_id, s.name AS shift_name,
                (SELECT m.device_user_id FROM employee_device_mappings m
                 WHERE m.employee_id = e.id AND m.tenant_id = e.tenant_id AND m.effective_to IS NULL
                 ORDER BY m.created_at DESC LIMIT 1) AS device_user_id
         FROM employees e
         LEFT JOIN shifts s ON s.id = e.shift_id
         WHERE e.tenant_id = ? AND (? != 'hr_admin' OR e.role != 'super_admin')
         ORDER BY e.created_at DESC`,
        [session.tenantId, session.role]
      ),
      d1All(
        `SELECT id, name, code, manager_id FROM departments WHERE tenant_id = ? ORDER BY name ASC`,
        [session.tenantId]
      ),
      d1All(
        `SELECT id, title, department_id FROM designations WHERE tenant_id = ? ORDER BY title ASC`,
        [session.tenantId]
      ),
      d1All<{ employee_id: string; check_in_at: string | null; check_out_at: string | null; late_by_mins: number; status: string }>(
        `SELECT a.id, a.employee_id, e.employee_code, e.full_name, e.department, a.shift_date,
                a.check_in_at, a.check_out_at, a.check_in_verify_mode, a.late_by_mins, a.net_work_mins, a.status
         FROM attendance_daily a
         JOIN employees e ON e.id = a.employee_id
         WHERE a.tenant_id = ? AND a.shift_date = ? AND (? != 'hr_admin' OR e.role != 'super_admin')
         ORDER BY a.check_in_at DESC`,
        [session.tenantId, dateParam, session.role]
      ),
      d1All(
        `SELECT p.id, p.device_user_id, p.captured_at, p.verify_mode, p.hardware_status_code,
                e.employee_code, e.full_name, d.device_name, d.location_label
         FROM raw_biometric_punches p
         JOIN biometric_devices d ON d.id = p.device_id
         LEFT JOIN employees e ON e.id = p.employee_id
         WHERE p.tenant_id = ? AND (? != 'hr_admin' OR COALESCE(e.role, 'employee') != 'super_admin')
         ORDER BY p.captured_at DESC
         LIMIT 30`,
        [session.tenantId, session.role]
      ),
      d1All(
        `SELECT lr.id, lr.employee_id, e.employee_code, e.full_name, e.department,
                lt.code AS leave_code, lr.start_date, lr.end_date, lr.total_days,
                lr.reason, lr.status, lr.forwarded_to_hr, lr.manager_note, lr.conflict_flagged
         FROM leave_requests lr
         JOIN employees e ON e.id = lr.employee_id
         JOIN leave_types lt ON lt.id = lr.leave_type_id
         WHERE lr.tenant_id = ?
         ORDER BY lr.created_at DESC`,
        [session.tenantId]
      ),
      d1All(
        `SELECT id, serial_number, device_name, location_label, auth_status, sync_status, last_heartbeat_at
         FROM biometric_devices
         WHERE tenant_id = ? AND auth_status = 'authorized' AND is_active = 1`,
        [session.tenantId]
      ),
    ]);

  const activeEmployees = employees.filter((e) => e.is_active === 1);
  const checkedInNow = todayAttendance.filter((a) => a.check_in_at && !a.check_out_at).length;
  const checkedOutCount = todayAttendance.filter((a) => a.check_in_at && a.check_out_at).length;
  const lateCount = todayAttendance.filter((a) => (a.late_by_mins ?? 0) > 0).length;
  const presentIds = new Set(todayAttendance.map((a) => a.employee_id));
  const absentCount = activeEmployees.filter((e) => !presentIds.has(e.id)).length;

  return NextResponse.json({
    date: dateParam,
    summary: {
      totalEmployees: employees.length,
      activeEmployees: activeEmployees.length,
      checkedInNow,
      checkedOutCount,
      lateCount,
      absentCount,
      authorizedDevices: devices.length,
    },
    employees,
    departments,
    designations,
    todayAttendance,
    liveEvents,
    leaves,
    devices,
  });
}
