// src/app/(manager)/team/live-board/page.tsx
import { ATTENDANCE_STATUS_LABEL, ATTENDANCE_STATUS_STYLE } from "@/lib/db-types";
import { MOCK_TEAM, MOCK_TEAM_ATTENDANCE } from "@/lib/mock-data";
import { formatIstTime } from "@/lib/time/ist";

function time(iso: string | null) {
  return formatIstTime(iso, "--:--");
}

export default function TeamLiveBoardPage() {
  const team = MOCK_TEAM;

  const rows = team.map((emp) => {
    const att = MOCK_TEAM_ATTENDANCE.find((a) => a.employeeId === emp.id);
    return { emp, att };
  });

  const counts = {
    active: rows.filter((r) => r.att?.checkInAt && !r.att.checkOutAt && !r.att.onBreak).length,
    onBreak: rows.filter((r) => r.att?.onBreak).length,
    late: rows.filter((r) => (r.att?.lateByMins ?? 0) > 0).length,
    onLeave: rows.filter((r) => r.att?.status === "on_leave").length,
    absent: rows.filter((r) => !r.att || r.att.status === "absent").length,
  };

  const strip = [
    { label: "Active", value: counts.active, color: "text-green-700" },
    { label: "On Break", value: counts.onBreak, color: "text-yellow-700" },
    { label: "Late", value: counts.late, color: "text-orange-700" },
    { label: "On Leave", value: counts.onLeave, color: "text-blue-700" },
    { label: "Absent", value: counts.absent, color: "text-red-700" },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">Floor Presence</h1>
        <p className="text-sm text-zinc-500">Live status of your direct reports.</p>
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
              <th className="px-3 py-2">Verified via</th>
              <th className="px-3 py-2">Late (min)</th>
              <th className="px-3 py-2">Net work (min)</th>
              <th className="px-3 py-2">Live</th>
              <th className="px-3 py-2">Status</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && (
              <tr>
                <td colSpan={7} className="px-3 py-8 text-center text-zinc-500">
                  No direct reports.
                </td>
              </tr>
            )}
            {rows.map(({ emp, att }) => (
              <tr key={emp.id} className="border-t border-zinc-200">
                <td className="px-3 py-2">
                  <div className="font-medium">{emp.fullName}</div>
                  <div className="text-xs text-zinc-500">{emp.employeeCode}</div>
                </td>
                <td className="px-3 py-2">{time(att?.checkInAt ?? null)}</td>
                <td className="px-3 py-2 capitalize">{att?.checkInVerifyMode ?? "—"}</td>
                <td className="px-3 py-2">{att?.lateByMins ?? 0}</td>
                <td className="px-3 py-2">{att?.netMins ?? 0}</td>
                <td className="px-3 py-2">
                  {att?.onBreak ? "On break" : att?.checkInAt && !att.checkOutAt ? "Working" : "—"}
                </td>
                <td className="px-3 py-2">
                  {att ? (
                    <span className={`rounded-full px-2 py-0.5 text-xs ${ATTENDANCE_STATUS_STYLE[att.status]}`}>
                      {ATTENDANCE_STATUS_LABEL[att.status]}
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