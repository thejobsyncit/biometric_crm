import { NextResponse } from "next/server";
import { requireCustomerAuth } from "@/lib/auth/guards";
import { d1All } from "@/lib/db/d1";
import { getIstMonthKey } from "@/lib/time/ist";

// Generates a Monthly 1..31 Attendance Muster Roll (P / HD / L / H / WO / A) in CSV or JSON.
export async function GET(request: Request) {
  const auth = await requireCustomerAuth(["hr_admin", "super_admin", "manager"]);
  if ("error" in auth) return auth.error;
  const { session } = auth;

  const url = new URL(request.url);
  const monthKey = url.searchParams.get("month") || getIstMonthKey();
  const format = url.searchParams.get("format") || "csv";

  const [yearStr, monthStr] = monthKey.split("-");
  const year = Number(yearStr);
  const month = Number(monthStr);
  const daysInMonth = new Date(year, month, 0).getDate();

  const [employees, attendance, holidays, leaves] = await Promise.all([
    d1All<{ id: string; employee_code: string; full_name: string; department: string | null }>(
      session.role === "manager" && session.departmentId
        ? `SELECT id, employee_code, full_name, department FROM employees
           WHERE tenant_id = ? AND department_id = ? AND is_active = 1 ORDER BY employee_code ASC`
        : `SELECT id, employee_code, full_name, department FROM employees
           WHERE tenant_id = ? AND is_active = 1 ORDER BY employee_code ASC`,
      session.role === "manager" && session.departmentId
        ? [session.tenantId, session.departmentId]
        : [session.tenantId]
    ),
    d1All<{ employee_id: string; shift_date: string; status: string }>(
      `SELECT employee_id, shift_date, status FROM attendance_daily
       WHERE tenant_id = ? AND shift_date LIKE ?`,
      [session.tenantId, `${monthKey}%`]
    ),
    d1All<{ holiday_date: string }>(
      `SELECT holiday_date FROM company_holidays WHERE tenant_id = ? AND holiday_date LIKE ?`,
      [session.tenantId, `${monthKey}%`]
    ),
    d1All<{ employee_id: string; start_date: string; end_date: string }>(
      `SELECT employee_id, start_date, end_date FROM leave_requests
       WHERE tenant_id = ? AND status = 'approved' AND (start_date LIKE ? OR end_date LIKE ?)`,
      [session.tenantId, `${monthKey}%`, `${monthKey}%`]
    ),
  ]);

  const holidaySet = new Set(holidays.map((h) => h.holiday_date));
  const attMap = new Map<string, string>();
  for (const a of attendance) {
    attMap.set(`${a.employee_id}:${a.shift_date}`, a.status);
  }

  const rows = employees.map((emp) => {
    const days: string[] = [];
    let present = 0;
    let halfDay = 0;
    let onLeave = 0;
    let absent = 0;

    for (let d = 1; d <= daysInMonth; d++) {
      const dateStr = `${monthKey}-${String(d).padStart(2, "0")}`;
      const dow = new Date(`${dateStr}T00:00:00Z`).getUTCDay();
      const attStatus = attMap.get(`${emp.id}:${dateStr}`);

      let code = "A";
      if (attStatus === "present") {
        code = "P";
        present++;
      } else if (attStatus === "half_day") {
        code = "HD";
        halfDay++;
      } else if (holidaySet.has(dateStr)) {
        code = "H";
      } else if (dow === 0) {
        code = "WO";
      } else if (
        leaves.some((l) => l.employee_id === emp.id && l.start_date <= dateStr && l.end_date >= dateStr)
      ) {
        code = "L";
        onLeave++;
      } else {
        code = "A";
        absent++;
      }
      days.push(code);
    }

    return {
      employeeCode: emp.employee_code,
      fullName: emp.full_name,
      department: emp.department ?? "",
      days,
      present,
      halfDay,
      onLeave,
      absent,
    };
  });

  if (format === "json") {
    return NextResponse.json({ month: monthKey, daysInMonth, rows });
  }

  const header = [
    "Employee Code",
    "Name",
    "Department",
    ...Array.from({ length: daysInMonth }, (_, i) => String(i + 1)),
    "Present",
    "Half Day",
    "Leave",
    "Absent",
  ];
  const csvLines = [
    header.join(","),
    ...rows.map((r) =>
      [
        r.employeeCode,
        `"${r.fullName.replace(/"/g, '""')}"`,
        `"${r.department.replace(/"/g, '""')}"`,
        ...r.days,
        r.present,
        r.halfDay,
        r.onLeave,
        r.absent,
      ].join(",")
    ),
  ];

  return new NextResponse(csvLines.join("\n"), {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="muster-roll-${session.tenantCode}-${monthKey}.csv"`,
    },
  });
}
