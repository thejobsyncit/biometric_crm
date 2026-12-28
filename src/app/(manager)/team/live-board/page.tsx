"use client";

import { useEffect, useState } from "react";
import { ATTENDANCE_STATUS_LABEL, ATTENDANCE_STATUS_STYLE } from "@/lib/db-types";
import { formatIstTime } from "@/lib/time/ist";

interface LiveEmployee {
  id: string;
  employee_code: string;
  full_name: string;
  designation: string | null;
}

interface LiveAttendance {
  id: string;
  employee_id: string;
  check_in_at: string | null;
  check_out_at: string | null;
  check_in_verify_mode: string | null;
  late_by_mins: number;
  net_work_mins: number;
  status: keyof typeof ATTENDANCE_STATUS_LABEL;
}

interface ManagerLiveData {
  department: { id: string | null; name: string; code: string } | null;
  employees: LiveEmployee[];
  todayAttendance: LiveAttendance[];
}

function time(iso: string | null) {
  return formatIstTime(iso, "--:--");
}

export default function TeamLiveBoardPage() {
  const [data, setData] = useState<ManagerLiveData | null>(null);

  useEffect(() => {
    fetch("/api/crm/manager", { cache: "no-store", credentials: "include" })
      .then((res) => (res.ok ? res.json() : null))
      .then((json: ManagerLiveData | null) => {
        if (json) setData(json);
      })
      .catch(() => {});
  }, []);

  const team = data?.employees ?? [];
  const attendance = data?.todayAttendance ?? [];

  const rows = team.map((emp) => {
    const att = attendance.find((a) => a.employee_id === emp.id);
    return { emp, att };
  });

  const counts = {
    active: rows.filter((r) => r.att?.check_in_at && !r.att.check_out_at).length,
    checkedOut: rows.filter((r) => r.att?.check_in_at && r.att.check_out_at).length,
    late: rows.filter((r) => (r.att?.late_by_mins ?? 0) > 0).length,
    onLeave: rows.filter((r) => r.att?.status === "on_leave").length,
    absent: rows.filter((r) => !r.att || r.att.status === "absent").length,
  };

  const strip = [
    { label: "Working Now", value: counts.active, color: "text-green-700" },
    { label: "Checked Out", value: counts.checkedOut, color: "text-sky-700" },
    { label: "Late", value: counts.late, color: "text-orange-700" },
    { label: "On Leave", value: counts.onLeave, color: "text-blue-700" },
    { label: "Absent", value: counts.absent, color: "text-red-700" },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">
          {data?.department?.name ? `${data.department.name} — ` : ""}Floor Presence
        </h1>
        <p className="text-sm text-zinc-500">Live status of your department employees (IST).</p>
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
        {strip.map((s) => (
          <div key={s.label} className="rounded-lg border border-zinc-200 p-4">
            <div className="text-xs uppercase tracking-wide text-zinc-500">{s.label}</div>
            <div className={`mt-1 text-2xl font-semibold ${s.color}`}>{s.value}</div>
          </div>
        ))}
      </div>

      <div className="overflow-x-auto rounded-lg border border-zinc-200">
        <table className="w-full text-left text-sm">
          <thead className="bg-zinc-50 text-xs uppercase text-zinc-500">
            <tr>
              <th className="px-3 py-2">Employee</th>
              <th className="px-3 py-2">Check-in</th>
              <th className="px-3 py-2">Check-out</th>
              <th className="px-3 py-2">Verified via</th>
              <th className="px-3 py-2">Late (min)</th>
              <th className="px-3 py-2">Net work (min)</th>
              <th className="px-3 py-2">Live</th>
              <th className="px-3 py-2">Status</th>
            </tr>
          </thead>
          <tbody>
            {!data && (
              <tr>
                <td colSpan={8} className="px-3 py-8 text-center text-zinc-500">
                  Loading live floor board...
                </td>
              </tr>
            )}
            {data && rows.length === 0 && (
              <tr>
                <td colSpan={8} className="px-3 py-8 text-center text-zinc-500">
                  No direct reports in this department.
                </td>
              </tr>
            )}
            {rows.map(({ emp, att }) => (
              <tr key={emp.id} className="border-t border-zinc-200">
                <td className="px-3 py-2">
                  <div className="font-medium">{emp.full_name}</div>
                  <div className="text-xs text-zinc-500">{emp.employee_code}</div>
                </td>
                <td className="px-3 py-2 font-mono">{time(att?.check_in_at ?? null)}</td>
                <td className="px-3 py-2 font-mono">{time(att?.check_out_at ?? null)}</td>
                <td className="px-3 py-2 capitalize">{att?.check_in_verify_mode ?? "—"}</td>
                <td className="px-3 py-2">{att?.late_by_mins ?? 0}</td>
                <td className="px-3 py-2">{att?.net_work_mins ?? 0}</td>
                <td className="px-3 py-2">
                  {att?.check_in_at && !att.check_out_at
                    ? "Working"
                    : att?.check_out_at
                      ? "Checked out"
                      : "—"}
                </td>
                <td className="px-3 py-2">
                  {att ? (
                    <span className={`rounded-full px-2 py-0.5 text-xs ${ATTENDANCE_STATUS_STYLE[att.status] ?? "bg-zinc-100 text-zinc-700"}`}>
                      {ATTENDANCE_STATUS_LABEL[att.status] ?? att.status}
                    </span>
                  ) : (
                    <span className={`rounded-full px-2 py-0.5 text-xs ${ATTENDANCE_STATUS_STYLE.absent}`}>
                      {ATTENDANCE_STATUS_LABEL.absent}
                    </span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
