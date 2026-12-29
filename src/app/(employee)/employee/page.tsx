"use client";

import { useEffect, useState } from "react";
import { PrintablePayslipModal, type PrintablePayslip } from "@/components/ui/PrintablePayslipModal";
import { useActionLock } from "@/lib/hooks/useActionLock";
import { formatIstTime, getIstDateString } from "@/lib/time/ist";

interface EmployeeOverview {
  profile: {
    employee_code: string;
    full_name: string;
    email: string;
    department: string | null;
    designation: string | null;
    joined_on: string;
    company_name: string;
    tenant_code: string;
    shift_name: string | null;
  } | null;
  todayAttendance: {
    shift_date: string;
    check_in_at: string | null;
    check_out_at: string | null;
    check_in_verify_mode: string | null;
    net_work_mins: number;
    late_by_mins: number;
    status: string;
  } | null;
  monthlySummary: {
    month: string;
    presentDays: number;
    halfDays: number;
    lateDays: number;
    totalNetHours: number;
  };
  attendanceHistory: {
    id: string;
    shift_date: string;
    check_in_at: string | null;
    check_out_at: string | null;
    check_in_verify_mode: string | null;
    net_work_mins: number;
    late_by_mins: number;
    status: string;
  }[];
  leaveBalances: {
    id: string;
    leave_type_id: string;
    code: string;
    name: string;
    allocated_days: number;
    used_days: number;
    remaining_days: number;
  }[];
  leaveRequests: {
    id: string;
    leave_code: string;
    start_date: string;
    end_date: string;
    total_days: number;
    reason: string | null;
    status: string;
    forwarded_to_hr: number;
  }[];
  leaveTypes: { id: string; code: string; name: string }[];
  tickets: { id: string; ticket_number: string; category: string; subject: string; status: string; escalation_stage?: string; resolution_note: string | null }[];
  payslips: { id: string; month_key: string; gross_salary: number; lop_deduction: number; net_salary: number }[];
}

interface EmployeeRegularization {
  id: string;
  shift_date: string;
  requested_check_in: string | null;
  requested_check_out: string | null;
  reason: string;
  status: string;
  reviewer_note: string | null;
  created_at: string;
}

export default function EmployeeWorkspacePage() {
  const [data, setData] = useState<EmployeeOverview | null>(null);
  const [regularizations, setRegularizations] = useState<EmployeeRegularization[]>([]);
  const [selectedPayslip, setSelectedPayslip] = useState<PrintablePayslip | null>(null);
  const [tab, setTab] = useState<"dashboard" | "attendance" | "leaves" | "profile" | "support">("dashboard");
  const [notice, setNotice] = useState<string | null>(null);

  // Regularization form state
  const [regDate, setRegDate] = useState(getIstDateString());
  const [regCheckIn, setRegCheckIn] = useState("");
  const [regCheckOut, setRegCheckOut] = useState("");
  const [regReason, setRegReason] = useState("");

  // Date-wise attendance filter
  const [attFromDate, setAttFromDate] = useState("");
  const [attToDate, setAttToDate] = useState("");

  // Leave apply state
  const [leaveTypeId, setLeaveTypeId] = useState("lt-cl");
  const [startDate, setStartDate] = useState(getIstDateString());
  const [endDate, setEndDate] = useState(getIstDateString());
  const [leaveReason, setLeaveReason] = useState("");

  // Support ticket state
  const [ticketCategory, setTicketCategory] = useState("attendance");
  const [ticketSubject, setTicketSubject] = useState("");
  const [ticketDesc, setTicketDesc] = useState("");
  const { runLocked } = useActionLock();

  async function load() {
    const [res, regRes] = await Promise.all([
      fetch("/api/crm/employee/overview", { cache: "no-store", credentials: "include" }),
      fetch("/api/crm/regularizations", { cache: "no-store", credentials: "include" }),
    ]);
    if (res.ok) {
      const json = (await res.json()) as EmployeeOverview;
      setData(json);
      if (json.leaveTypes.length > 0 && !json.leaveTypes.some((lt) => lt.id === leaveTypeId)) {
        setLeaveTypeId(json.leaveTypes[0].id);
      }
    }
    if (regRes.ok) {
      const regJson = (await regRes.json()) as { regularizations: EmployeeRegularization[] };
      setRegularizations(regJson.regularizations ?? []);
    }
  }

  async function submitRegularization(e: React.FormEvent) {
    e.preventDefault();
    await runLocked("submit-reg", async () => {
      const res = await fetch("/api/crm/regularizations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          shiftDate: regDate,
          requestedCheckIn: regCheckIn || undefined,
          requestedCheckOut: regCheckOut || undefined,
          reason: regReason,
        }),
      });
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (res.ok) {
        setRegCheckIn("");
        setRegCheckOut("");
        setRegReason("");
        setNotice("Regularization request submitted to HR for approval.");
        load();
      } else {
        setNotice(json.error ?? "Failed to submit regularization request.");
      }
    });
  }

  useEffect(() => {
    let active = true;
    (async () => {
      const [res, regRes] = await Promise.all([
        fetch("/api/crm/employee/overview", { cache: "no-store" }),
        fetch("/api/crm/regularizations", { cache: "no-store" }),
      ]);
      if (!active) return;
      if (res.ok) {
        const json = (await res.json()) as EmployeeOverview;
        if (!active) return;
        setData(json);
        if (json.leaveTypes[0]) setLeaveTypeId(json.leaveTypes[0].id);
      }
      if (regRes.ok) {
        const regJson = (await regRes.json()) as { regularizations: EmployeeRegularization[] };
        if (!active) return;
        setRegularizations(regJson.regularizations ?? []);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  async function submitLeave(e: React.FormEvent) {
    e.preventDefault();
    await runLocked("submit-leave", async () => {
      const res = await fetch("/api/crm/leaves", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ leaveTypeId, startDate, endDate, reason: leaveReason }),
      });
      const json = (await res.json()) as { error?: string };
      if (res.ok) {
        setLeaveReason("");
        setNotice("Leave request submitted.");
        load();
      } else {
        setNotice(json.error ?? "Failed to apply for leave.");
      }
    });
  }

  async function submitTicket(e: React.FormEvent) {
    e.preventDefault();
    await runLocked("submit-ticket", async () => {
      const res = await fetch("/api/crm/support", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ category: ticketCategory, subject: ticketSubject, description: ticketDesc }),
      });
      const json = (await res.json()) as { ticketNumber?: string; error?: string };
      if (res.ok) {
        setTicketSubject("");
        setTicketDesc("");
        setNotice(`Support ticket ${json.ticketNumber} created.`);
        load();
      } else {
        setNotice(json.error ?? "Failed to create support ticket.");
      }
    });
  }

  if (!data) {
    return <div className="p-8 text-sm text-[#64748B]">Loading Employee Workspace...</div>;
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-[#071F45]">
          Welcome, {data.profile?.full_name}
        </h1>
        <p className="text-[13px] text-[#64748B]">
          {data.profile?.employee_code} · {data.profile?.department} · {data.profile?.designation}
        </p>
      </div>

      {notice && (
        <div className="rounded-xl border border-sky-200 bg-sky-50 px-4 py-2.5 text-[13px] font-medium text-[#071F45]">
          {notice}
        </div>
      )}

      {/* Navigation Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-[#E2E8F0]">
        {(
          [
            ["dashboard", "Dashboard & Summary"],
            ["attendance", "Attendance History"],
            ["leaves", "Leaves & Balances"],
            ["profile", "Profile & Payslips"],
            ["support", "Help & Support"],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={`px-4 py-2 text-[13px] font-semibold border-b-2 transition-colors ${
              tab === id ? "border-[#057B95] text-[#071F45]" : "border-transparent text-[#64748B]"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === "dashboard" && (
        <div className="space-y-5">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <Card label="Today Check-In" value={formatIstTime(data.todayAttendance?.check_in_at, "Not Punched")} />
            <Card label="Today Check-Out" value={formatIstTime(data.todayAttendance?.check_out_at, "Active")} />
            <Card label={`Present (${data.monthlySummary.month})`} value={`${data.monthlySummary.presentDays} days`} accent="text-emerald-700" />
            <Card label="Monthly Net Hours" value={`${data.monthlySummary.totalNetHours}h`} accent="text-[#057B95]" />
          </div>

          <div className="rounded-2xl border border-[#E2E8F0] bg-white p-5">
            <h2 className="font-bold text-[15px] mb-3">Leave Balances</h2>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {data.leaveBalances.map((lb) => (
                <div key={lb.id} className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3.5">
                  <p className="text-xs font-bold text-[#057B95]">{lb.code} · {lb.name}</p>
                  <p className="mt-1 text-xl font-bold text-[#071F45]">{lb.remaining_days} <span className="text-xs font-normal text-[#64748B]">/ {lb.allocated_days} days left</span></p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {tab === "attendance" && (
        <div className="space-y-5">
          <div className="rounded-2xl border border-[#E2E8F0] bg-white overflow-x-auto">
            <div className="px-5 py-3 border-b border-[#E2E8F0] flex flex-wrap justify-between items-center gap-3">
              <div>
                <span className="font-bold text-[14px]">Biometric Attendance History (Date-Wise)</span>
                <p className="text-xs text-[#64748B]">Captured directly from authorized terminals (IST)</p>
              </div>
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <input
                  type="date"
                  value={attFromDate}
                  onChange={(e) => setAttFromDate(e.target.value)}
                  aria-label="From date"
                  className="h-8 rounded-lg border border-[#E2E8F0] px-2 text-xs"
                />
                <span className="text-[#64748B]">to</span>
                <input
                  type="date"
                  value={attToDate}
                  onChange={(e) => setAttToDate(e.target.value)}
                  aria-label="To date"
                  className="h-8 rounded-lg border border-[#E2E8F0] px-2 text-xs"
                />
                <button
                  type="button"
                  onClick={() => {
                    const today = getIstDateString();
                    setAttFromDate(today);
                    setAttToDate(today);
                  }}
                  className="px-2.5 h-8 rounded-lg border border-[#E2E8F0] hover:bg-[#F8FAFC] font-semibold text-[#071F45]"
                >
                  Today
                </button>
                {(attFromDate || attToDate) && (
                  <button
                    type="button"
                    onClick={() => {
                      setAttFromDate("");
                      setAttToDate("");
                    }}
                    className="px-2.5 h-8 rounded-lg bg-slate-100 hover:bg-slate-200 font-semibold text-[#475569]"
                  >
                    All Dates
                  </button>
                )}
              </div>
            </div>
            <table className="w-full text-[13px] text-left">
              <thead className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-[#475569]">
                <tr>
                  <th className="px-4 py-2.5">Date</th>
                  <th className="px-4 py-2.5">Check-In</th>
                  <th className="px-4 py-2.5">Check-Out</th>
                  <th className="px-4 py-2.5">Mode</th>
                  <th className="px-4 py-2.5">Late (min)</th>
                  <th className="px-4 py-2.5">Status</th>
                  <th className="px-4 py-2.5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0]">
                {data.attendanceHistory
                  .filter((r) => (!attFromDate || r.shift_date >= attFromDate) && (!attToDate || r.shift_date <= attToDate))
                  .map((r) => (
                  <tr key={r.id}>
                    <td className="px-4 py-2.5 font-mono font-semibold">{r.shift_date}</td>
                    <td className="px-4 py-2.5 font-mono">{formatIstTime(r.check_in_at)}</td>
                    <td className="px-4 py-2.5 font-mono">{formatIstTime(r.check_out_at)}</td>
                    <td className="px-4 py-2.5 uppercase text-xs font-mono">{r.check_in_verify_mode ?? "—"}</td>
                    <td className="px-4 py-2.5">{r.late_by_mins}</td>
                    <td className="px-4 py-2.5 capitalize font-semibold">{r.status}</td>
                    <td className="px-4 py-2.5 text-right">
                      <button
                        type="button"
                        onClick={() => setRegDate(r.shift_date)}
                        className="px-2.5 py-1 rounded-md border border-[#E2E8F0] hover:bg-[#F8FAFC] text-xs font-semibold text-[#057B95]"
                      >
                        Regularize
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
            <form onSubmit={submitRegularization} className="rounded-2xl border border-[#E2E8F0] bg-white p-5 space-y-3">
              <div>
                <h2 className="font-bold text-[15px] text-[#071F45]">Request Missed-Punch Regularization</h2>
                <p className="text-xs text-[#64748B]">Missed check-in or check-out? Submit a correction request to HR.</p>
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#334155] mb-1">Attendance Date</label>
                <input type="date" required value={regDate} onChange={(e) => setRegDate(e.target.value)} className="w-full h-10 rounded-lg border border-[#E2E8F0] px-3 text-[13px]" />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-xs font-semibold text-[#334155] mb-1">Check-In (IST)</label>
                  <input type="time" value={regCheckIn} onChange={(e) => setRegCheckIn(e.target.value)} className="w-full h-10 rounded-lg border border-[#E2E8F0] px-3 text-[13px]" />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#334155] mb-1">Check-Out (IST)</label>
                  <input type="time" value={regCheckOut} onChange={(e) => setRegCheckOut(e.target.value)} className="w-full h-10 rounded-lg border border-[#E2E8F0] px-3 text-[13px]" />
                </div>
              </div>
              <textarea
                required
                value={regReason}
                onChange={(e) => setRegReason(e.target.value)}
                placeholder="Reason (e.g., Forgot evening checkout punch / Client visit)"
                rows={3}
                className="w-full rounded-lg border border-[#E2E8F0] p-3 text-[13px]"
              />
              <button type="submit" className="w-full h-10 rounded-lg bg-[#057B95] hover:bg-[#04667C] text-white text-[13px] font-semibold">
                Submit Regularization Request
              </button>
            </form>

            <div className="lg:col-span-2 rounded-2xl border border-[#E2E8F0] bg-white p-5 space-y-3">
              <h2 className="font-bold text-[15px] text-[#071F45]">My Regularization Requests</h2>
              {regularizations.length === 0 && (
                <p className="text-[13px] text-[#64748B]">No regularization requests submitted yet.</p>
              )}
              {regularizations.map((r) => (
                <div key={r.id} className="rounded-xl border border-[#E2E8F0] p-3.5 flex flex-wrap justify-between items-center gap-2">
                  <div>
                    <p className="font-semibold text-[13.5px] text-[#071F45]">
                      {r.shift_date}
                      <span className="ml-2 text-xs font-mono text-[#64748B]">
                        In: {formatIstTime(r.requested_check_in)} · Out: {formatIstTime(r.requested_check_out)}
                      </span>
                    </p>
                    <p className="text-xs text-[#64748B] mt-0.5">{r.reason}</p>
                    {r.reviewer_note && (
                      <p className="text-xs text-[#057B95] mt-0.5">HR Note: {r.reviewer_note}</p>
                    )}
                  </div>
                  <span
                    className={`px-2.5 py-1 rounded-full text-xs font-semibold capitalize ${
                      r.status === "approved"
                        ? "bg-emerald-50 text-emerald-700"
                        : r.status === "rejected"
                          ? "bg-rose-50 text-rose-700"
                          : "bg-amber-50 text-amber-700"
                    }`}
                  >
                    {r.status}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {tab === "leaves" && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          <form onSubmit={submitLeave} className="rounded-2xl border border-[#E2E8F0] bg-white p-5 space-y-3">
            <h2 className="font-bold text-[15px]">Apply for Leave</h2>
            <select value={leaveTypeId} onChange={(e) => setLeaveTypeId(e.target.value)} className="w-full h-10 rounded-lg border border-[#E2E8F0] px-3 text-[13px]">
              {data.leaveTypes.map((lt) => (
                <option key={lt.id} value={lt.id}>{lt.code} — {lt.name}</option>
              ))}
            </select>
            <div className="grid grid-cols-2 gap-2">
              <input type="date" required value={startDate} onChange={(e) => setStartDate(e.target.value)} className="h-10 rounded-lg border border-[#E2E8F0] px-3 text-[13px]" />
              <input type="date" required value={endDate} onChange={(e) => setEndDate(e.target.value)} className="h-10 rounded-lg border border-[#E2E8F0] px-3 text-[13px]" />
            </div>
            <textarea required value={leaveReason} onChange={(e) => setLeaveReason(e.target.value)} placeholder="Reason for leave..." rows={3} className="w-full rounded-lg border border-[#E2E8F0] p-3 text-[13px]" />
            <button type="submit" className="w-full h-10 rounded-lg bg-[#057B95] text-white text-[13px] font-semibold">
              Submit Leave Request
            </button>
          </form>

          <div className="lg:col-span-2 rounded-2xl border border-[#E2E8F0] bg-white p-5 space-y-3">
            <h2 className="font-bold text-[15px]">Leave History &amp; Status</h2>
            {data.leaveRequests.length === 0 && <p className="text-[13px] text-[#64748B]">No leave applications yet.</p>}
            {data.leaveRequests.map((lr) => (
              <div key={lr.id} className="rounded-xl border border-[#E2E8F0] p-3.5 flex justify-between items-center">
                <div>
                  <p className="font-semibold text-[13.5px]">{lr.leave_code} · {lr.start_date} to {lr.end_date} ({lr.total_days}d)</p>
                  <p className="text-xs text-[#64748B]">{lr.reason}</p>
                </div>
                <span className="px-2.5 py-1 rounded-full bg-slate-100 text-xs font-semibold capitalize">
                  {lr.status}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === "profile" && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          <div className="rounded-2xl border border-[#E2E8F0] bg-white p-5 space-y-2 text-[13px]">
            <h2 className="font-bold text-[15px] mb-2">Personal Profile</h2>
            <p><strong>Employee ID:</strong> {data.profile?.employee_code}</p>
            <p><strong>Full Name:</strong> {data.profile?.full_name}</p>
            <p><strong>Work Email:</strong> {data.profile?.email}</p>
            <p><strong>Company:</strong> {data.profile?.company_name} ({data.profile?.tenant_code})</p>
            <p><strong>Department:</strong> {data.profile?.department ?? "—"}</p>
            <p><strong>Designation:</strong> {data.profile?.designation ?? "—"}</p>
            <p><strong>Shift:</strong> {data.profile?.shift_name ?? "General Shift"}</p>
            <p><strong>Joined On:</strong> {data.profile?.joined_on}</p>
          </div>

          <div className="rounded-2xl border border-[#E2E8F0] bg-white p-5 space-y-3">
            <h2 className="font-bold text-[15px]">My Payslips</h2>
            {data.payslips.length === 0 && <p className="text-[13px] text-[#64748B]">No payslips generated yet.</p>}
            {data.payslips.map((ps) => (
              <div key={ps.id} className="rounded-xl border border-[#E2E8F0] p-3 flex justify-between items-center text-[13px]">
                <span className="font-semibold">{ps.month_key}</span>
                <div className="flex items-center gap-3">
                  <span>Net: <strong className="text-emerald-700">₹{ps.net_salary.toLocaleString()}</strong></span>
                  <button
                    type="button"
                    onClick={() =>
                      setSelectedPayslip({
                        ...ps,
                        employee_code: data.profile?.employee_code,
                        full_name: data.profile?.full_name,
                      })
                    }
                    className="px-2.5 py-1 rounded bg-[#057B95] text-white text-xs font-semibold"
                  >
                    Print / PDF
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {selectedPayslip && (
        <PrintablePayslipModal
          payslip={selectedPayslip}
          companyName={data.profile?.company_name}
          onClose={() => setSelectedPayslip(null)}
        />
      )}

      {tab === "support" && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          <form onSubmit={submitTicket} className="rounded-2xl border border-[#E2E8F0] bg-white p-5 space-y-3">
            <h2 className="font-bold text-[15px]">Raise Support Ticket</h2>
            <select value={ticketCategory} onChange={(e) => setTicketCategory(e.target.value)} className="w-full h-10 rounded-lg border border-[#E2E8F0] px-3 text-[13px]">
              <option value="attendance">Attendance / Biometric Punch</option>
              <option value="payroll">Payroll / Payslip</option>
              <option value="technical">App / Login Issue</option>
              <option value="general">General HR Query</option>
            </select>
            <input required value={ticketSubject} onChange={(e) => setTicketSubject(e.target.value)} placeholder="Subject" className="w-full h-10 rounded-lg border border-[#E2E8F0] px-3 text-[13px]" />
            <textarea required value={ticketDesc} onChange={(e) => setTicketDesc(e.target.value)} placeholder="Describe your issue..." rows={3} className="w-full rounded-lg border border-[#E2E8F0] p-3 text-[13px]" />
            <button type="submit" className="w-full h-10 rounded-lg bg-[#057B95] text-white text-[13px] font-semibold">
              Submit Ticket
            </button>
          </form>

          <div className="lg:col-span-2 rounded-2xl border border-[#E2E8F0] bg-white p-5 space-y-3">
            <h2 className="font-bold text-[15px]">My Support Tickets</h2>
            {data.tickets.length === 0 && <p className="text-[13px] text-[#64748B]">No support tickets raised yet.</p>}
            {data.tickets.map((t) => (
              <div key={t.id} className="rounded-xl border border-[#E2E8F0] p-3.5 flex justify-between items-start gap-3">
                <div>
                  <p className="font-semibold text-[13.5px]"><span className="font-mono text-xs text-[#057B95] mr-2">{t.ticket_number}</span>{t.subject}</p>
                  {t.resolution_note && <p className="text-xs text-emerald-700 mt-1">Resolution: {t.resolution_note}</p>}
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <span className="px-2.5 py-1 rounded-full bg-sky-50 text-[#057B95] text-xs font-semibold">
                    {t.escalation_stage === "department_head"
                      ? "With Dept Head"
                      : t.escalation_stage === "company_admin"
                        ? "With Company Admin"
                        : t.escalation_stage === "provider"
                          ? "With Provider"
                          : "Resolved"}
                  </span>
                  <span className="px-2.5 py-1 rounded-full bg-slate-100 text-xs font-semibold capitalize">{t.status}</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function Card({ label, value, accent = "text-[#071F45]" }: { label: string; value: string; accent?: string }) {
  return (
    <div className="rounded-xl border border-[#E2E8F0] bg-white p-4">
      <p className="text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">{label}</p>
      <p className={`mt-1 text-xl font-bold tabular-nums ${accent}`}>{value}</p>
    </div>
  );
}
