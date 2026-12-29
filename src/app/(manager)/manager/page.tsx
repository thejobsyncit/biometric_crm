"use client";

import { useEffect, useState } from "react";
import { useActionLock } from "@/lib/hooks/useActionLock";
import { formatIstTime } from "@/lib/time/ist";

interface ManagerData {
  department: { id: string | null; name: string; code: string } | null;
  permissions: {
    canApproveLeave: boolean;
    canForwardLeaveToHr: boolean;
    canViewDeptReports: boolean;
  };
  employees: { id: string; employee_code: string; full_name: string; designation: string | null; shift_id: string | null; shift_name: string | null }[];
  todayAttendance: {
    id: string;
    employee_code: string;
    full_name: string;
    check_in_at: string | null;
    check_out_at: string | null;
    late_by_mins: number;
    status: string;
  }[];
  leaveRequests: {
    id: string;
    employee_code: string;
    full_name: string;
    leave_code: string;
    start_date: string;
    end_date: string;
    total_days: number;
    reason: string | null;
    status: string;
    forwarded_to_hr: number;
  }[];
  summary: { total: number; present: number; late: number; absent: number; pendingLeaves: number };
}

interface DeptTicket {
  id: string;
  ticket_number: string;
  category: string;
  priority: string;
  subject: string;
  description: string;
  status: string;
  escalation_stage: string;
  reporter_name: string | null;
  employee_code: string | null;
  dept_head_note: string | null;
  resolution_note: string | null;
}

export default function DepartmentManagerPage() {
  const [data, setData] = useState<ManagerData | null>(null);
  const [shifts, setShifts] = useState<{ id: string; name: string; start_time: string; end_time: string }[]>([]);
  const [tickets, setTickets] = useState<DeptTicket[]>([]);
  const [ticketNotes, setTicketNotes] = useState<Record<string, string>>({});
  const [notice, setNotice] = useState<string | null>(null);
  const [newTktSubject, setNewTktSubject] = useState("");
  const [newTktDesc, setNewTktDesc] = useState("");
  const [newTktTarget, setNewTktTarget] = useState<"hr_admin" | "company_admin">("hr_admin");
  const { isBusy, runLocked } = useActionLock();

  async function load() {
    const opts: RequestInit = { cache: "no-store", credentials: "include" };
    const [mRes, tRes, sRes] = await Promise.all([
      fetch("/api/crm/manager", opts),
      fetch("/api/crm/support", opts),
      fetch("/api/crm/shifts", opts),
    ]);
    if (mRes.ok) setData((await mRes.json()) as ManagerData);
    if (tRes.ok) {
      const tj = (await tRes.json()) as { tickets?: DeptTicket[] };
      setTickets(tj.tickets ?? []);
    }
    if (sRes.ok) {
      const sj = (await sRes.json()) as { shifts?: { id: string; name: string; start_time: string; end_time: string }[] };
      setShifts(sj.shifts ?? []);
    }
  }

  async function assignShift(employeeId: string, shiftId: string) {
    if (!shiftId) return;
    const res = await fetch("/api/crm/shifts", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ employeeId, shiftId }),
    });
    const json = (await res.json()) as { error?: string };
    if (res.ok) {
      setNotice("Department employee shift updated.");
      load();
    } else {
      setNotice(json.error ?? "Unable to assign shift.");
    }
  }

  async function actOnTicket(
    id: string,
    action: "forward_to_hr" | "forward_to_company_admin" | "resolve"
  ) {
    await runLocked(`tkt-${id}-${action}`, async () => {
      const res = await fetch("/api/crm/support", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, action, note: ticketNotes[id] ?? "" }),
      });
      const json = (await res.json()) as { error?: string };
      if (res.ok) {
        setNotice(
          action === "forward_to_hr"
            ? "Ticket forwarded to HR Admin."
            : action === "forward_to_company_admin"
              ? "Ticket forwarded to Company Admin."
              : "Ticket resolved by Department Head."
        );
        load();
      } else {
        setNotice(json.error ?? "Unable to update ticket.");
      }
    });
  }

  async function raiseManagerTicket(e: React.FormEvent) {
    e.preventDefault();
    if (!newTktSubject.trim() || !newTktDesc.trim()) return;
    await runLocked("raise-manager-ticket", async () => {
      const res = await fetch("/api/crm/support", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          category: "general",
          priority: "medium",
          subject: newTktSubject,
          description: newTktDesc,
          targetStage: newTktTarget,
        }),
      });
      const json = (await res.json()) as { error?: string };
      if (res.ok) {
        setNewTktSubject("");
        setNewTktDesc("");
        setNotice(
          newTktTarget === "hr_admin"
            ? "Support ticket raised to HR Admin."
            : "Support ticket raised to Company Admin."
        );
        load();
      } else {
        setNotice(json.error ?? "Unable to raise ticket.");
      }
    });
  }

  useEffect(() => {
    load();
  }, []);

  async function actOnLeave(id: string, action: "approve" | "reject" | "forward_to_hr") {
    const res = await fetch("/api/crm/leaves", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, action }),
    });
    const json = (await res.json()) as { error?: string };
    if (res.ok) {
      setNotice(
        action === "forward_to_hr"
          ? "Leave request forwarded to HR."
          : `Leave request ${action}d.`
      );
      load();
    } else {
      setNotice(json.error ?? "Action denied.");
    }
  }

  function exportCsv() {
    if (!data) return;
    const rows = [
      ["Employee Code", "Name", "Check-In", "Check-Out", "Late Mins", "Status"],
      ...data.todayAttendance.map((a) => [
        a.employee_code,
        a.full_name,
        a.check_in_at ?? "",
        a.check_out_at ?? "",
        String(a.late_by_mins ?? 0),
        a.status,
      ]),
    ];
    const csv = rows.map((r) => r.join(",")).join("\n");
    const blob = new Blob([csv], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `department-attendance-${data.department?.code ?? "report"}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  if (!data) {
    return <div className="p-8 text-sm text-[#64748B]">Loading Department Manager portal...</div>;
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[#071F45]">
            {data.department?.name ?? "Department"} — Manager Console
          </h1>
          <p className="text-[13px] text-[#64748B]">
            Scoped strictly to your assigned department. Payroll &amp; biometric registration are restricted to HR.
          </p>
        </div>
        {data.permissions.canViewDeptReports && (
          <button
            type="button"
            onClick={exportCsv}
            className="px-4 h-9 rounded-lg bg-[#071F45] text-white text-[12px] font-semibold"
          >
            Export Dept Report (CSV)
          </button>
        )}
      </div>

      {notice && (
        <div className="rounded-xl border border-sky-200 bg-sky-50 px-4 py-2.5 text-[13px] font-medium text-[#071F45]">
          {notice}
        </div>
      )}

      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <Stat label="Dept Staff" value={data.summary.total} />
        <Stat label="Present Today" value={data.summary.present} color="text-emerald-700" />
        <Stat label="Late Arrivals" value={data.summary.late} color="text-amber-700" />
        <Stat label="Absent" value={data.summary.absent} color="text-rose-700" />
        <Stat label="Pending Leaves" value={data.summary.pendingLeaves} color="text-[#057B95]" />
      </div>

      {/* Department Attendance Table */}
      <div className="rounded-2xl border border-[#E2E8F0] bg-white overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[#E2E8F0] font-bold text-[14px]">
          Today&apos;s Department Attendance
        </div>
        <table className="w-full text-[13px] text-left">
          <thead className="bg-[#F8FAFC] text-[#475569] border-b border-[#E2E8F0]">
            <tr>
              <th className="px-4 py-2.5">Employee</th>
              <th className="px-4 py-2.5">Check-In</th>
              <th className="px-4 py-2.5">Check-Out</th>
              <th className="px-4 py-2.5">Late (min)</th>
              <th className="px-4 py-2.5">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#E2E8F0]">
            {data.todayAttendance.length === 0 && (
              <tr>
                <td colSpan={5} className="px-4 py-6 text-center text-[#64748B]">
                  No attendance punches recorded for today yet.
                </td>
              </tr>
            )}
            {data.todayAttendance.map((a) => (
              <tr key={a.id}>
                <td className="px-4 py-2.5 font-semibold">
                  {a.full_name} <span className="text-xs font-mono text-[#64748B]">({a.employee_code})</span>
                </td>
                <td className="px-4 py-2.5 font-mono">{formatIstTime(a.check_in_at)}</td>
                <td className="px-4 py-2.5 font-mono">{formatIstTime(a.check_out_at)}</td>
                <td className="px-4 py-2.5">{a.late_by_mins}</td>
                <td className="px-4 py-2.5 capitalize font-semibold">{a.status}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Department Shift Assignment */}
      <div className="rounded-2xl border border-[#E2E8F0] bg-white p-5 space-y-3">
        <h2 className="font-bold text-[15px]">Department Shift Assignment</h2>
        {data.employees.length === 0 ? (
          <p className="text-[13px] text-[#64748B]">No employees in your department.</p>
        ) : (
          <div className="divide-y divide-[#F1F5F9] text-xs">
            {data.employees.map((emp) => (
              <div key={emp.id} className="py-2.5 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <span className="font-semibold text-[#071F45]">{emp.full_name}</span>{" "}
                  <span className="font-mono text-[#64748B]">({emp.employee_code})</span>
                  {emp.designation && <span className="text-[#64748B]"> · {emp.designation}</span>}
                </div>
                <select
                  value={emp.shift_id ?? ""}
                  onChange={(e) => assignShift(emp.id, e.target.value)}
                  className="h-8 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-2.5 text-xs font-semibold text-[#071F45]"
                >
                  <option value="" disabled>Select shift...</option>
                  {shifts.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} ({s.start_time}–{s.end_time})
                    </option>
                  ))}
                </select>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Department Leave Requests */}
      <div className="rounded-2xl border border-[#E2E8F0] bg-white p-5 space-y-3">
        <h2 className="font-bold text-[15px]">Department Leave Requests</h2>
        {data.leaveRequests.length === 0 && (
          <p className="text-[13px] text-[#64748B]">No leave requests in your department.</p>
        )}
        {data.leaveRequests.map((lv) => (
          <div key={lv.id} className="rounded-xl border border-[#E2E8F0] p-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="font-semibold text-[14px]">
                {lv.full_name} ({lv.employee_code}) · <span className="text-[#057B95]">{lv.leave_code}</span> ({lv.total_days}d)
              </p>
              <p className="text-[12px] text-[#64748B]">
                {lv.start_date} to {lv.end_date} — {lv.reason}
              </p>
              {lv.forwarded_to_hr === 1 && (
                <span className="inline-block mt-1 text-[11px] font-semibold text-purple-700">
                  Forwarded to HR
                </span>
              )}
            </div>
            <div className="flex items-center gap-2">
              {lv.status === "pending" ? (
                <>
                  {data.permissions.canApproveLeave && (
                    <>
                      <button
                        type="button"
                        onClick={() => actOnLeave(lv.id, "approve")}
                        className="px-3 py-1.5 rounded-lg bg-[#057B95] text-white text-xs font-semibold"
                      >
                        Approve
                      </button>
                      <button
                        type="button"
                        onClick={() => actOnLeave(lv.id, "reject")}
                        className="px-3 py-1.5 rounded-lg bg-rose-50 text-rose-700 border border-rose-200 text-xs font-semibold"
                      >
                        Reject
                      </button>
                    </>
                  )}
                  {data.permissions.canForwardLeaveToHr && lv.forwarded_to_hr === 0 && (
                    <button
                      type="button"
                      onClick={() => actOnLeave(lv.id, "forward_to_hr")}
                      className="px-3 py-1.5 rounded-lg bg-purple-50 text-purple-700 border border-purple-200 text-xs font-semibold"
                    >
                      Forward to HR
                    </button>
                  )}
                </>
              ) : (
                <span className="px-2.5 py-1 rounded-full bg-slate-100 text-xs font-semibold capitalize">
                  {lv.status}
                </span>
              )}
            </div>
          </div>
        ))}
      </div>

      {/* Department Support Tickets (Stage 1: Dept Head) */}
      <div className="rounded-2xl border border-[#E2E8F0] bg-white p-5 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="font-bold text-[15px]">Department Support Tickets</h2>
        </div>

        <form onSubmit={raiseManagerTicket} className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3.5 space-y-2.5">
          <p className="text-xs font-bold text-[#071F45]">Raise Ticket (Dept Head → HR / Company Admin)</p>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <input
              value={newTktSubject}
              onChange={(e) => setNewTktSubject(e.target.value)}
              placeholder="Ticket subject..."
              required
              className="sm:col-span-2 h-9 rounded-lg border border-[#E2E8F0] bg-white px-3 text-xs"
            />
            <select
              value={newTktTarget}
              onChange={(e) => setNewTktTarget(e.target.value as "hr_admin" | "company_admin")}
              className="h-9 rounded-lg border border-[#E2E8F0] bg-white px-2.5 text-xs font-semibold"
            >
              <option value="hr_admin">Send to HR Admin</option>
              <option value="company_admin">Send to Company Admin</option>
            </select>
          </div>
          <div className="flex flex-wrap gap-2">
            <input
              value={newTktDesc}
              onChange={(e) => setNewTktDesc(e.target.value)}
              placeholder="Describe the issue for HR or Company Admin..."
              required
              className="flex-1 min-w-[200px] h-9 rounded-lg border border-[#E2E8F0] bg-white px-3 text-xs"
            />
            <button
              type="submit"
              disabled={isBusy("raise-manager-ticket")}
              className="px-4 h-9 rounded-lg bg-[#057B95] text-white text-xs font-semibold disabled:opacity-50"
            >
              {isBusy("raise-manager-ticket") ? "Submitting..." : "Raise Ticket"}
            </button>
          </div>
        </form>
        {tickets.length === 0 && (
          <p className="text-[13px] text-[#64748B]">No support tickets in your department.</p>
        )}
        {tickets.map((t) => (
          <div key={t.id} className="rounded-xl border border-[#E2E8F0] p-4 space-y-2.5">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <p className="font-semibold text-[13.5px]">
                  <span className="font-mono text-xs text-[#057B95] mr-2">{t.ticket_number}</span>
                  {t.subject}
                </p>
                <p className="text-[12px] text-[#64748B]">
                  Raised by {t.reporter_name ?? "Employee"} ({t.employee_code ?? "—"}) • {t.category} • {t.priority}
                </p>
                <p className="text-[12px] text-[#1E293B] mt-1">{t.description}</p>
              </div>
              <span className="px-2.5 py-1 rounded-full bg-sky-50 text-[#057B95] text-xs font-semibold">
                {t.escalation_stage === "department_head"
                  ? "Action Needed (Dept Head)"
                  : t.escalation_stage === "hr_admin"
                    ? "Forwarded to HR"
                    : t.escalation_stage === "company_admin"
                      ? "Forwarded to Company Admin"
                      : t.escalation_stage === "provider"
                        ? "Escalated to Provider"
                        : "Resolved"}
              </span>
            </div>

            {t.escalation_stage === "department_head" && (
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <input
                  value={ticketNotes[t.id] ?? ""}
                  onChange={(e) => setTicketNotes((p) => ({ ...p, [t.id]: e.target.value }))}
                  placeholder="Department Head note / resolution..."
                  className="flex-1 min-w-[200px] h-9 rounded-lg border border-[#E2E8F0] px-3 text-xs"
                />
                <button
                  type="button"
                  onClick={() => actOnTicket(t.id, "forward_to_hr")}
                  className="px-3 h-9 rounded-lg bg-purple-50 text-purple-700 border border-purple-200 text-xs font-semibold"
                >
                  Forward to HR
                </button>
                <button
                  type="button"
                  onClick={() => actOnTicket(t.id, "forward_to_company_admin")}
                  className="px-3 h-9 rounded-lg bg-[#057B95] text-white text-xs font-semibold"
                >
                  Forward to Company Admin
                </button>
                <button
                  type="button"
                  onClick={() => actOnTicket(t.id, "resolve")}
                  className="px-3 h-9 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200 text-xs font-semibold"
                >
                  Resolve
                </button>
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

function Stat({ label, value, color = "text-[#071F45]" }: { label: string; value: number; color?: string }) {
  return (
    <div className="rounded-xl border border-[#E2E8F0] bg-white p-4">
      <p className="text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">{label}</p>
      <p className={`mt-1 text-2xl font-bold tabular-nums ${color}`}>{value}</p>
    </div>
  );
}
