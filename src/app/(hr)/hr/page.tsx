"use client";

import { useEffect, useState } from "react";
import { PrintablePayslipModal, type PrintablePayslip } from "@/components/ui/PrintablePayslipModal";
import { LeaveTypesManager } from "@/components/ui/LeaveTypesManager";
import { SalaryCalculationModal, type CalcPayslipItem } from "@/components/ui/SalaryCalculationModal";
import { formatDisplayDate, formatIstDateTime, formatIstTime, getIstDateString, getIstMonthKey } from "@/lib/time/ist";

interface HrOverviewData {
  date: string;
  summary: {
    totalEmployees: number;
    activeEmployees: number;
    checkedInNow: number;
    checkedOutCount: number;
    lateCount: number;
    absentCount: number;
    authorizedDevices: number;
  };
  employees: {
    id: string;
    employee_code: string;
    full_name: string;
    email: string;
    department: string | null;
    designation: string | null;
    role: string;
    is_active: number;
    shift_id: string | null;
    shift_name: string | null;
    device_user_id: string | null;
  }[];
  todayAttendance: {
    id: string;
    employee_code: string;
    full_name: string;
    department: string | null;
    check_in_at: string | null;
    check_out_at: string | null;
    late_by_mins: number;
    status: string;
  }[];
  liveEvents: {
    id: string;
    device_user_id: string;
    captured_at: string;
    verify_mode: string;
    employee_code: string | null;
    full_name: string | null;
    device_name: string;
  }[];
  leaves: {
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
    manager_note: string | null;
  }[];
  devices: { id: string; serial_number: string; device_name: string; location_label: string | null; sync_status: string }[];
}

interface PayrollProfileItem {
  employee_id: string;
  employee_code: string;
  full_name: string;
  department: string | null;
  designation: string | null;
  role: string;
  structure: {
    payType: "full_time" | "intern";
    monthlyCtc: number;
    monthlyStipend: number;
    basicPct: number;
    hraPct: number;
    medicalTravel: number;
    pfPct: number;
    enablePf: boolean;
    enableEsi: boolean;
    employeeLwf: number;
    employerLwf: number;
    professionalTax: number;
    workingHoursPerDay: number;
    defaultOtRate?: number | null;
  };
  breakdown: {
    grossSalary: number;
    basicDa: number;
    hra: number;
    medicalTravel: number;
    specialAllowance: number;
    totalCompB: number;
    totalCompC: number;
    baseInHand: number;
    esiApplies: boolean;
  };
}

interface PayrollData {
  profiles: PayrollProfileItem[];
  runs: { id: string; month_key: string; total_employees: number; total_gross: number; total_deductions: number; total_net: number }[];
  payslips: (PrintablePayslip & { id: string })[];
}

interface HolidayItem { id: string; holiday_date: string; name: string; is_optional: number; }
interface ShiftItem { id: string; name: string; start_time: string; end_time: string; is_overnight: number; grace_period_mins: number; }
interface RegItem { id: string; employee_code: string; full_name: string; shift_date: string; requested_check_out: string | null; reason: string; status: string; }
interface HrTicketItem { id: string; ticket_number: string; category: string; priority: string; subject: string; description: string; status: string; escalation_stage: string; reporter_name: string | null; employee_code: string | null; dept_head_note: string | null; resolution_note: string | null; }

export default function HrCommandCenterPage() {
  const [data, setData] = useState<HrOverviewData | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [payroll, setPayroll] = useState<PayrollData | null>(null);
  const [holidays, setHolidays] = useState<HolidayItem[]>([]);
  const [shifts, setShifts] = useState<ShiftItem[]>([]);
  const [regularizations, setRegularizations] = useState<RegItem[]>([]);
  const [tickets, setTickets] = useState<HrTicketItem[]>([]);
  const [ticketNotes, setTicketNotes] = useState<Record<string, string>>({});
  const [selectedPayslip, setSelectedPayslip] = useState<PrintablePayslip | null>(null);
  const [calcPayslip, setCalcPayslip] = useState<CalcPayslipItem | null>(null);
  const [tab, setTab] = useState<"live" | "enrollment" | "leaves" | "regularizations" | "tickets" | "holidays" | "payroll">("live");
  const [notice, setNotice] = useState<string | null>(null);

  // Holiday & Shift forms
  const [holDate, setHolDate] = useState("2027-01-26");
  const [holName, setHolName] = useState("");
  const [shiftName, setShiftName] = useState("");
  const [shiftStart, setShiftStart] = useState("09:00");
  const [shiftEnd, setShiftEnd] = useState("18:00");
  const [shiftNight, setShiftNight] = useState(false);
  const [shiftGrace, setShiftGrace] = useState(15);
  const [editingShiftId, setEditingShiftId] = useState<string | null>(null);
  const [shiftEmpSearch, setShiftEmpSearch] = useState("");

  // Enrollment form
  const [enrollEmpId, setEnrollEmpId] = useState("");
  const [enrollEmpSearch, setEnrollEmpSearch] = useState("");
  const [enrollDropdownOpen, setEnrollDropdownOpen] = useState(false);
  const [enrollDeviceId, setEnrollDeviceId] = useState("");
  const [enrollBadgeId, setEnrollBadgeId] = useState("");
  const [enrollMode, setEnrollMode] = useState<"fingerprint" | "face" | "rfid">("fingerprint");

  // Payroll month, mode & editor state
  const [attendanceDate, setAttendanceDate] = useState(getIstDateString());
  const [monthKey, setMonthKey] = useState(getIstMonthKey());
  const [periodMode, setPeriodMode] = useState<"monthly" | "range">("monthly");
  const [payrollFromDate, setPayrollFromDate] = useState(getIstDateString());
  const [payrollToDate, setPayrollToDate] = useState(getIstDateString());
  const [prorataEnabled, setProrataEnabled] = useState(false);
  const [editingProfile, setEditingProfile] = useState<PayrollProfileItem | null>(null);
  const [editPayType, setEditPayType] = useState<"full_time" | "intern">("full_time");
  const [editCtc, setEditCtc] = useState(25000);
  const [editStipend, setEditStipend] = useState(7000);
  const [editEnablePf, setEditEnablePf] = useState(true);
  const [editEnableEsi, setEditEnableEsi] = useState(true);
  const [editPt, setEditPt] = useState(208);
  const [targetNetModal, setTargetNetModal] = useState<{ id: string; name: string; currentNet: number } | null>(null);
  const [targetNetInput, setTargetNetInput] = useState("");

  async function load(retry = true) {
    try {
      setLoadError(null);
      const opts: RequestInit = { cache: "no-store", credentials: "include" };
      const hrRes = await fetch(`/api/crm/hr/overview?date=${encodeURIComponent(attendanceDate)}`, opts);
      if (hrRes.ok) {
        const hr = (await hrRes.json()) as HrOverviewData;
        setData(hr);
        if (hr.employees[0] && !enrollEmpId) setEnrollEmpId(hr.employees[0].id);
        if (hr.devices[0] && !enrollDeviceId) setEnrollDeviceId(hr.devices[0].id);
      } else if (hrRes.status === 401 || hrRes.status === 403) {
        setLoadError("Session expired or HR permissions required. Please sign in again.");
      } else if (retry) {
        setTimeout(() => load(false), 800);
        return;
      } else {
        setLoadError(`Unable to load HR Command Center (HTTP ${hrRes.status}).`);
      }

      const [payRes, holRes, shRes, regRes, tktRes] = await Promise.allSettled([
        fetch("/api/crm/payroll", opts),
        fetch("/api/crm/holidays", opts),
        fetch("/api/crm/shifts", opts),
        fetch("/api/crm/regularizations", opts),
        fetch("/api/crm/support", opts),
      ]);
      if (payRes.status === "fulfilled" && payRes.value.ok) {
        setPayroll((await payRes.value.json()) as PayrollData);
      }
      if (holRes.status === "fulfilled" && holRes.value.ok) {
        setHolidays(((await holRes.value.json()) as { holidays: HolidayItem[] }).holidays);
      }
      if (shRes.status === "fulfilled" && shRes.value.ok) {
        setShifts(((await shRes.value.json()) as { shifts: ShiftItem[] }).shifts);
      }
      if (regRes.status === "fulfilled" && regRes.value.ok) {
        setRegularizations(((await regRes.value.json()) as { regularizations: RegItem[] }).regularizations);
      }
      if (tktRes.status === "fulfilled" && tktRes.value.ok) {
        setTickets(((await tktRes.value.json()) as { tickets: HrTicketItem[] }).tickets ?? []);
      }
    } catch {
      if (retry) {
        setTimeout(() => load(false), 1000);
      } else {
        setLoadError("Network error loading HR Command Center. Please retry.");
      }
    }
  }

  async function addHoliday(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/crm/holidays", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ holidayDate: holDate, name: holName }),
    });
    if (res.ok) {
      setHolName("");
      setNotice("Company holiday added.");
      load();
    }
  }

  async function saveShift(e: React.FormEvent) {
    e.preventDefault();
    const isEdit = Boolean(editingShiftId);
    const res = await fetch("/api/crm/shifts", {
      method: isEdit ? "PATCH" : "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        id: editingShiftId ?? undefined,
        name: shiftName,
        startTime: shiftStart,
        endTime: shiftEnd,
        isOvernight: shiftNight,
        gracePeriodMins: shiftGrace,
      }),
    });
    const json = (await res.json().catch(() => ({}))) as { error?: string };
    if (res.ok) {
      setShiftName("");
      setShiftStart("09:00");
      setShiftEnd("18:00");
      setShiftNight(false);
      setShiftGrace(15);
      setEditingShiftId(null);
      setNotice(isEdit ? "Shift policy updated." : "Shift policy created.");
      load();
    } else {
      setNotice(json.error ?? "Unable to save shift policy.");
    }
  }

  function startEditShift(s: ShiftItem) {
    setEditingShiftId(s.id);
    setShiftName(s.name);
    setShiftStart(s.start_time.slice(0, 5));
    setShiftEnd(s.end_time.slice(0, 5));
    setShiftNight(Boolean(s.is_overnight));
    setShiftGrace(s.grace_period_mins ?? 15);
  }

  function cancelEditShift() {
    setEditingShiftId(null);
    setShiftName("");
    setShiftStart("09:00");
    setShiftEnd("18:00");
    setShiftNight(false);
    setShiftGrace(15);
  }

  async function deleteShift(s: ShiftItem) {
    if (!window.confirm(`Delete shift "${s.name}"?`)) return;
    const res = await fetch(`/api/crm/shifts?id=${encodeURIComponent(s.id)}`, {
      method: "DELETE",
    });
    const json = (await res.json().catch(() => ({}))) as { error?: string };
    if (res.ok) {
      if (editingShiftId === s.id) cancelEditShift();
      setNotice(`Deleted shift "${s.name}".`);
      load();
    } else {
      setNotice(json.error ?? "Unable to delete shift.");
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
      setNotice("Employee shift updated.");
      load();
    } else {
      setNotice(json.error ?? "Unable to assign shift.");
    }
  }

  async function decideRegularization(id: string, action: "approve" | "reject") {
    const res = await fetch("/api/crm/regularizations", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, action, reviewerNote: action === "approve" ? "Approved by HR" : "Rejected by HR" }),
    });
    if (res.ok) {
      setNotice(`Regularization ${action}d.`);
      load();
    }
  }

  useEffect(() => {
    load();
  }, []);

  async function initiateEnrollment(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/crm/biometric/enroll", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        employeeId: enrollEmpId,
        deviceId: enrollDeviceId,
        deviceUserId: enrollBadgeId,
        verifyMode: enrollMode,
      }),
    });
    const json = (await res.json()) as { message?: string; error?: string };
    setNotice(res.ok ? (json.message ?? "Enrollment initiated.") : (json.error ?? "Enrollment failed."));
    if (res.ok) {
      setEnrollBadgeId("");
      load();
    }
  }

  async function decideLeave(id: string, action: "approve" | "reject") {
    const res = await fetch("/api/crm/leaves", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, action }),
    });
    if (res.ok) {
      setNotice(`Leave ${action}d.`);
      load();
    }
  }

  async function runMonthlyPayroll() {
    const payload =
      periodMode === "range"
        ? { action: "run_payroll", fromDate: payrollFromDate, toDate: payrollToDate, prorataEnabled }
        : { action: "run_payroll", monthKey, prorataEnabled };
    const label = periodMode === "range" ? `${payrollFromDate} to ${payrollToDate}` : monthKey;
    const res = await fetch("/api/crm/payroll", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const json = (await res.json()) as { totalEmployees?: number; totalNet?: number; error?: string };
    if (res.ok) {
      setNotice(
        `The JobSync Payroll generated for ${label} (${prorataEnabled ? "Pro-Rata" : "Standard"}): ${json.totalEmployees} employees, Net ₹${(json.totalNet ?? 0).toLocaleString("en-IN")}.`
      );
      load();
    } else {
      setNotice(json.error ?? "Payroll generation failed.");
    }
  }

  function openStructureEditor(p: PayrollProfileItem) {
    setEditingProfile(p);
    setEditPayType(p.structure.payType);
    setEditCtc(p.structure.monthlyCtc);
    setEditStipend(p.structure.monthlyStipend || 7000);
    setEditEnablePf(p.structure.enablePf);
    setEditEnableEsi(p.structure.enableEsi);
    setEditPt(p.structure.professionalTax);
  }

  async function saveStructure(e: React.FormEvent) {
    e.preventDefault();
    if (!editingProfile) return;
    try {
      const res = await fetch("/api/crm/payroll", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "upsert_profile",
          employeeId: editingProfile.employee_id,
          payType: editPayType,
          monthlyCtc: editCtc,
          monthlyStipend: editStipend,
          enablePf: editEnablePf,
          enableEsi: editEnableEsi,
          professionalTax: editPt,
        }),
      });
      if (res.ok) {
        setNotice(`Updated salary structure for ${editingProfile.full_name}.`);
        setEditingProfile(null);
        load();
      } else {
        const err = (await res.json().catch(() => ({}))) as { error?: string };
        setNotice(err.error ?? `Failed to update salary structure (HTTP ${res.status}).`);
      }
    } catch {
      setNotice("Network error while saving salary structure.");
    }
  }

  async function applyTargetNetPay(e: React.FormEvent) {
    e.preventDefault();
    if (!targetNetModal) return;
    const res = await fetch("/api/crm/payroll", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "override_payslip",
        payslipId: targetNetModal.id,
        targetNetPay: Number(targetNetInput),
      }),
    });
    if (res.ok) {
      setNotice(`Target Net Pay applied for ${targetNetModal.name} (Bonus / Other Deductions auto-balanced).`);
      setTargetNetModal(null);
      load();
    }
  }

  if (loadError) {
    return (
      <div className="p-8 max-w-lg space-y-3">
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800 font-medium">
          {loadError}
        </div>
        <div className="flex gap-2">
          <button type="button" onClick={() => load(true)} className="px-4 h-9 rounded-lg bg-[#057B95] text-white text-xs font-semibold">
            Retry
          </button>
          <a href="/login" className="px-4 h-9 inline-flex items-center rounded-lg border border-[#E2E8F0] bg-white text-xs font-semibold text-[#071F45]">
            Sign In Again
          </a>
        </div>
      </div>
    );
  }

  if (!data) {
    return <div className="p-8 text-sm text-[#64748B]">Loading HR Command Center...</div>;
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[#071F45]">HR Attendance, Biometrics &amp; Payroll</h1>
          <p className="text-[13px] text-[#64748B]">
            Live check-in/check-out attendance monitoring (non-GPS), biometric enrollment, holidays, shifts, regularizations, and overtime payroll.
          </p>
        </div>
        <a
          href={`/api/crm/muster-roll?month=${monthKey}&format=csv`}
          className="px-4 h-9 inline-flex items-center rounded-lg bg-[#071F45] hover:bg-[#054F6B] text-white text-xs font-semibold"
        >
          Export Monthly Muster Roll (1–31 CSV)
        </a>
      </div>

      {notice && (
        <div className="rounded-xl border border-sky-200 bg-sky-50 px-4 py-2.5 text-[13px] font-medium text-[#071F45]">
          {notice}
        </div>
      )}

      <div className="grid grid-cols-2 lg:grid-cols-6 gap-3">
        <Metric label="Active Staff" value={data.summary.activeEmployees} />
        <Metric label="Checked In Now" value={data.summary.checkedInNow} accent="text-emerald-700" />
        <Metric label="Checked Out" value={data.summary.checkedOutCount} accent="text-[#057B95]" />
        <Metric label="Late Arrivals" value={data.summary.lateCount} accent="text-amber-700" />
        <Metric label="Absent Today" value={data.summary.absentCount} accent="text-rose-700" />
        <Metric label="Auth Devices" value={data.summary.authorizedDevices} />
      </div>

      <div className="flex flex-wrap gap-2 border-b border-[#E2E8F0]">
        {(
          [
            ["live", "Live Attendance"],
            ["enrollment", "Biometric Enrollment"],
            ["leaves", "Leaves"],
            ["regularizations", "Regularizations"],
            ["tickets", "Support Tickets"],
            ["holidays", "Holidays & Shifts"],
            ["payroll", "Payroll & PDF Payslips"],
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

      {tab === "live" && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          <div className="lg:col-span-2 rounded-2xl border border-[#E2E8F0] bg-white overflow-hidden">
            <div className="px-5 py-3 border-b border-[#E2E8F0] flex flex-wrap items-center justify-between gap-2">
              <span className="font-bold text-[14px]">Company Attendance ({data.date})</span>
              <input
                type="date"
                value={attendanceDate}
                onChange={(e) => {
                  const next = e.target.value;
                  setAttendanceDate(next);
                  fetch(`/api/crm/hr/overview?date=${encodeURIComponent(next)}`, {
                    cache: "no-store",
                    credentials: "include",
                  })
                    .then((r) => (r.ok ? r.json() : null))
                    .then((hr: HrOverviewData | null) => {
                      if (hr) setData(hr);
                    })
                    .catch(() => {});
                }}
                className="h-8 rounded-lg border border-[#E2E8F0] px-2.5 text-xs font-medium"
              />
            </div>
            <table className="w-full text-[13px] text-left">
              <thead className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-[#475569]">
                <tr>
                  <th className="px-4 py-2.5">Employee</th>
                  <th className="px-4 py-2.5">Dept</th>
                  <th className="px-4 py-2.5">In</th>
                  <th className="px-4 py-2.5">Out</th>
                  <th className="px-4 py-2.5">Late</th>
                  <th className="px-4 py-2.5">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0]">
                {data.todayAttendance.map((a) => (
                  <tr key={a.id}>
                    <td className="px-4 py-2.5 font-semibold">{a.full_name} <span className="text-xs font-mono text-[#64748B]">({a.employee_code})</span></td>
                    <td className="px-4 py-2.5">{a.department ?? "—"}</td>
                    <td className="px-4 py-2.5 font-mono">{formatIstTime(a.check_in_at)}</td>
                    <td className="px-4 py-2.5 font-mono">{formatIstTime(a.check_out_at, "In")}</td>
                    <td className="px-4 py-2.5">{a.late_by_mins}m</td>
                    <td className="px-4 py-2.5 capitalize font-semibold">{a.status}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="rounded-2xl border border-[#E2E8F0] bg-white p-4 space-y-2.5">
            <h2 className="font-bold text-[14px]">Latest Biometric Events</h2>
            {data.liveEvents.length === 0 && <p className="text-xs text-[#64748B]">No raw biometric events ingested yet.</p>}
            {data.liveEvents.slice(0, 10).map((ev) => (
              <div key={ev.id} className="rounded-lg border border-[#F1F5F9] bg-[#F8FAFC] p-2.5 text-xs">
                <div className="flex justify-between font-semibold">
                  <span>{ev.full_name ?? `Unmapped #${ev.device_user_id}`}</span>
                  <span className="font-mono text-[#057B95] uppercase">{ev.verify_mode}</span>
                </div>
                <p className="text-[#64748B] mt-0.5">{ev.device_name} · {formatIstDateTime(ev.captured_at)}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === "enrollment" && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <form onSubmit={initiateEnrollment} className="rounded-2xl border border-[#E2E8F0] bg-white p-5 space-y-3">
            <h2 className="font-bold text-[15px]">Initiate Biometric Enrollment &amp; Device Mapping</h2>
            <p className="text-xs text-[#64748B]">Maps an employee to a company-assigned authorized biometric terminal without storing raw templates centrally.</p>

            {/* Quick recommendations for new / unassigned employees */}
            {data.employees.some((e) => e.is_active === 1 && !e.device_user_id) && (
              <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-2.5 space-y-1.5">
                <p className="text-[11px] font-bold text-emerald-800">
                  Recommended New Employees (No Biometric ID Yet)
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {data.employees
                    .filter((e) => e.is_active === 1 && !e.device_user_id)
                    .slice(0, 6)
                    .map((emp) => (
                      <button
                        key={emp.id}
                        type="button"
                        onClick={() => {
                          setEnrollEmpId(emp.id);
                          setEnrollEmpSearch(`${emp.employee_code} — ${emp.full_name}`);
                          setEnrollDropdownOpen(false);
                        }}
                        className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border transition-colors ${
                          enrollEmpId === emp.id
                            ? "bg-[#057B95] text-white border-[#057B95]"
                            : "bg-white text-emerald-800 border-emerald-300 hover:bg-emerald-100"
                        }`}
                      >
                        + {emp.employee_code} · {emp.full_name}
                      </button>
                    ))}
                </div>
              </div>
            )}

            {/* Searchable Employee Dropdown */}
            <div
              className="relative"
              onBlur={(e) => {
                if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                  setEnrollDropdownOpen(false);
                }
              }}
            >
              <div className="relative flex items-center">
                <input
                  type="search"
                  value={enrollEmpSearch}
                  onFocus={() => setEnrollDropdownOpen(true)}
                  onKeyDown={(e) => {
                    if (e.key === "Escape") setEnrollDropdownOpen(false);
                  }}
                  onChange={(e) => {
                    setEnrollEmpSearch(e.target.value);
                    setEnrollDropdownOpen(true);
                  }}
                  placeholder={
                    (() => {
                      const sel = data.employees.find((x) => x.id === enrollEmpId);
                      return sel
                        ? `Selected: ${sel.employee_code} — ${sel.full_name} (type to search...)`
                        : "Search employee by name, ID, or department...";
                    })()
                  }
                  className="w-full h-10 rounded-lg border border-[#E2E8F0] pl-3 pr-16 text-[13px]"
                />
                {enrollDropdownOpen && (
                  <button
                    type="button"
                    onClick={() => setEnrollDropdownOpen(false)}
                    className="absolute right-2 px-2 py-1 rounded-md bg-slate-100 hover:bg-slate-200 text-[11px] font-semibold text-[#475569]"
                  >
                    Close ✕
                  </button>
                )}
              </div>
              {enrollDropdownOpen && (
                <div className="absolute z-20 mt-1 w-full max-h-56 overflow-y-auto rounded-xl border border-[#E2E8F0] bg-white shadow-lg divide-y divide-[#F1F5F9]">
                  {data.employees
                    .filter((e) => {
                      if (e.is_active !== 1) return false;
                      const q = enrollEmpSearch.trim().toLowerCase();
                      if (!q) return true;
                      return (
                        e.full_name.toLowerCase().includes(q) ||
                        e.employee_code.toLowerCase().includes(q) ||
                        (e.department ?? "").toLowerCase().includes(q)
                      );
                    })
                    .sort((a, b) => Number(Boolean(a.device_user_id)) - Number(Boolean(b.device_user_id)))
                    .map((emp) => (
                      <button
                        key={emp.id}
                        type="button"
                        onClick={() => {
                          setEnrollEmpId(emp.id);
                          setEnrollEmpSearch(`${emp.employee_code} — ${emp.full_name}`);
                          setEnrollDropdownOpen(false);
                        }}
                        className={`w-full px-3 py-2 text-left text-xs flex items-center justify-between hover:bg-sky-50 ${
                          enrollEmpId === emp.id ? "bg-sky-50 font-semibold" : ""
                        }`}
                      >
                        <span>
                          <span className="font-mono font-bold text-[#071F45]">{emp.employee_code}</span>
                          {" — "}
                          <span>{emp.full_name}</span>
                          {emp.department && (
                            <span className="text-[#64748B]"> · {emp.department}</span>
                          )}
                        </span>
                        {!emp.device_user_id ? (
                          <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-semibold">
                            New · Unassigned
                          </span>
                        ) : (
                          <span className="font-mono text-[10px] text-[#64748B]">
                            #{emp.device_user_id}
                          </span>
                        )}
                      </button>
                    ))}
                </div>
              )}
            </div>
            <select value={enrollDeviceId} onChange={(e) => setEnrollDeviceId(e.target.value)} className="w-full h-10 rounded-lg border border-[#E2E8F0] px-3 text-[13px]">
              {data.devices.map((d) => (
                <option key={d.id} value={d.id}>{d.device_name} ({d.serial_number})</option>
              ))}
            </select>
            <div className="grid grid-cols-2 gap-2">
              <input required value={enrollBadgeId} onChange={(e) => setEnrollBadgeId(e.target.value)} placeholder="Terminal User ID (e.g. 125)" className="h-10 rounded-lg border border-[#E2E8F0] px-3 text-[13px]" />
              <select value={enrollMode} onChange={(e) => setEnrollMode(e.target.value as "fingerprint" | "face" | "rfid")} className="h-10 rounded-lg border border-[#E2E8F0] px-3 text-[13px]">
                <option value="fingerprint">Fingerprint</option>
                <option value="face">Face</option>
                <option value="rfid">RFID Card</option>
              </select>
            </div>
            <button type="submit" className="w-full h-10 rounded-lg bg-[#057B95] text-white text-[13px] font-semibold">
              Queue Biometric Enrollment
            </button>
          </form>

          <div className="rounded-2xl border border-[#E2E8F0] bg-white p-5 space-y-2.5">
            <h2 className="font-bold text-[15px]">Authorized Company Terminals</h2>
            {data.devices.map((d) => (
              <div key={d.id} className="rounded-xl border border-[#E2E8F0] p-3 flex justify-between text-[13px]">
                <div>
                  <p className="font-semibold">{d.device_name}</p>
                  <p className="text-xs font-mono text-[#64748B]">{d.serial_number} · {d.location_label}</p>
                </div>
                <span className="px-2.5 py-1 h-fit rounded-full bg-emerald-50 text-emerald-700 text-xs font-semibold">
                  {d.sync_status}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === "leaves" && (
        <div className="space-y-5">
          <LeaveTypesManager onSaved={(m) => setNotice(m)} />
          <div className="rounded-2xl border border-[#E2E8F0] bg-white p-5 space-y-3">
            <h2 className="font-bold text-[15px]">Company Leave Requests</h2>
            {data.leaves.map((lv) => (
              <div key={lv.id} className="rounded-xl border border-[#E2E8F0] p-4 flex flex-wrap justify-between items-center gap-3">
                <div>
                  <p className="font-semibold text-[14px]">
                    {lv.full_name} ({lv.employee_code}) · <span className="text-[#057B95]">{lv.leave_code}</span> ({lv.total_days}d)
                    {lv.forwarded_to_hr === 1 && <span className="ml-2 px-2 py-0.5 rounded bg-purple-100 text-purple-800 text-[11px]">Forwarded by Manager</span>}
                  </p>
                  <p className="text-xs text-[#64748B]">{formatDisplayDate(lv.start_date)} to {formatDisplayDate(lv.end_date)} — {lv.reason}</p>
                </div>
                {lv.status === "pending" ? (
                  <div className="flex gap-2">
                    <button type="button" onClick={() => decideLeave(lv.id, "approve")} className="px-3 py-1.5 rounded-lg bg-[#057B95] text-white text-xs font-semibold">Approve</button>
                    <button type="button" onClick={() => decideLeave(lv.id, "reject")} className="px-3 py-1.5 rounded-lg bg-rose-50 text-rose-700 border border-rose-200 text-xs font-semibold">Reject</button>
                  </div>
                ) : (
                  <span className="px-2.5 py-1 rounded-full bg-slate-100 text-xs font-semibold capitalize">{lv.status}</span>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === "regularizations" && (
        <div className="rounded-2xl border border-[#E2E8F0] bg-white p-5 space-y-3">
          <h2 className="font-bold text-[15px]">Missed-Punch Regularization Requests</h2>
          {regularizations.length === 0 && <p className="text-xs text-[#64748B]">No regularization requests pending.</p>}
          {regularizations.map((r) => (
            <div key={r.id} className="rounded-xl border border-[#E2E8F0] p-4 flex flex-wrap justify-between items-center gap-3">
              <div>
                <p className="font-semibold text-[14px]">{r.full_name} ({r.employee_code}) · {formatDisplayDate(r.shift_date)}</p>
                <p className="text-xs text-[#64748B]">{r.reason}</p>
              </div>
              {r.status === "pending" ? (
                <div className="flex gap-2">
                  <button type="button" onClick={() => decideRegularization(r.id, "approve")} className="px-3 py-1.5 rounded-lg bg-[#057B95] text-white text-xs font-semibold">Approve</button>
                  <button type="button" onClick={() => decideRegularization(r.id, "reject")} className="px-3 py-1.5 rounded-lg bg-rose-50 text-rose-700 border border-rose-200 text-xs font-semibold">Reject</button>
                </div>
              ) : (
                <span className="px-2.5 py-1 rounded-full bg-slate-100 text-xs font-semibold capitalize">{r.status}</span>
              )}
            </div>
          ))}
        </div>
      )}

      {tab === "holidays" && (
        <div className="space-y-5">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <div className="rounded-2xl border border-[#E2E8F0] bg-white p-5 space-y-3">
              <h2 className="font-bold text-[15px]">Company Holiday Calendar</h2>
              <form onSubmit={addHoliday} className="flex gap-2">
                <input type="date" required value={holDate} onChange={(e) => setHolDate(e.target.value)} className="h-9 rounded-lg border border-[#E2E8F0] px-2.5 text-xs" />
                <input required value={holName} onChange={(e) => setHolName(e.target.value)} placeholder="Holiday name (e.g. Republic Day)" className="flex-1 h-9 rounded-lg border border-[#E2E8F0] px-2.5 text-xs" />
                <button type="submit" className="px-3 h-9 rounded-lg bg-[#057B95] text-white text-xs font-semibold">Add</button>
              </form>
              <div className="divide-y divide-[#F1F5F9] text-xs">
                {holidays.map((h) => (
                  <div key={h.id} className="py-2 flex justify-between">
                    <span className="font-semibold text-[#071F45]">{h.name}</span>
                    <span className="font-mono text-[#64748B]">{formatDisplayDate(h.holiday_date)}</span>
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-2xl border border-[#E2E8F0] bg-white p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="font-bold text-[15px]">Shift Policies &amp; Night Shifts</h2>
                {editingShiftId && (
                  <button
                    type="button"
                    onClick={cancelEditShift}
                    className="text-xs font-semibold text-[#64748B] hover:text-[#071F45]"
                  >
                    Cancel Edit
                  </button>
                )}
              </div>
              <form onSubmit={saveShift} className="grid grid-cols-2 gap-2">
                <input required value={shiftName} onChange={(e) => setShiftName(e.target.value)} placeholder="Shift Name" className="col-span-2 h-9 rounded-lg border border-[#E2E8F0] px-2.5 text-xs" />
                <input type="time" value={shiftStart} onChange={(e) => setShiftStart(e.target.value)} className="h-9 rounded-lg border border-[#E2E8F0] px-2.5 text-xs" />
                <input type="time" value={shiftEnd} onChange={(e) => setShiftEnd(e.target.value)} className="h-9 rounded-lg border border-[#E2E8F0] px-2.5 text-xs" />
                <div className="flex items-center gap-3">
                  <label className="flex items-center gap-1.5 text-xs text-[#475569]">
                    <input type="checkbox" checked={shiftNight} onChange={(e) => setShiftNight(e.target.checked)} />
                    Overnight
                  </label>
                  <label className="flex items-center gap-1 text-xs text-[#475569]">
                    Grace
                    <input
                      type="number"
                      min={0}
                      max={120}
                      value={shiftGrace}
                      onChange={(e) => setShiftGrace(Number(e.target.value))}
                      className="w-14 h-8 rounded-lg border border-[#E2E8F0] px-2 text-xs"
                    />
                    m
                  </label>
                </div>
                <button type="submit" className="h-9 rounded-lg bg-[#057B95] hover:bg-[#04667C] text-white text-xs font-semibold">
                  {editingShiftId ? "Update Shift" : "Create Shift"}
                </button>
              </form>
              <div className="divide-y divide-[#F1F5F9] text-xs">
                {shifts.length === 0 && (
                  <p className="py-3 text-[#64748B]">No shift policies created yet. Add your company shifts above.</p>
                )}
                {shifts.map((s) => (
                  <div key={s.id} className="py-2 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className="font-semibold text-[#071F45]">{s.name} {s.is_overnight ? "(Night)" : ""}</span>
                      <span className="ml-2 font-mono text-[#64748B]">{s.start_time} – {s.end_time} (Grace {s.grace_period_mins}m)</span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => startEditShift(s)}
                        className="px-2.5 py-1 rounded-md border border-[#E2E8F0] hover:bg-[#F8FAFC] text-[11px] font-semibold text-[#071F45]"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => deleteShift(s)}
                        className="px-2.5 py-1 rounded-md border border-rose-200 bg-rose-50 hover:bg-rose-100 text-[11px] font-semibold text-rose-700"
                      >
                        Delete
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="rounded-2xl border border-[#E2E8F0] bg-white p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-bold text-[15px]">Assign Shift to Employees</h2>
              <input
                type="search"
                value={shiftEmpSearch}
                onChange={(e) => setShiftEmpSearch(e.target.value)}
                placeholder="Search by name, code, or department..."
                className="h-8 w-full sm:w-64 rounded-lg border border-[#E2E8F0] px-3 text-xs"
              />
            </div>
            <div className="divide-y divide-[#F1F5F9] text-xs">
              {data.employees
                .filter((e) => {
                  if (e.is_active !== 1) return false;
                  const q = shiftEmpSearch.trim().toLowerCase();
                  if (!q) return true;
                  return (
                    e.full_name.toLowerCase().includes(q) ||
                    e.employee_code.toLowerCase().includes(q) ||
                    (e.department ?? "").toLowerCase().includes(q)
                  );
                })
                .map((emp) => (
                <div key={emp.id} className="py-2.5 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <span className="font-semibold text-[#071F45]">{emp.full_name}</span>{" "}
                    <span className="font-mono text-[#64748B]">({emp.employee_code})</span>
                    {emp.department && <span className="text-[#64748B]"> · {emp.department}</span>}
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
          </div>
        </div>
      )}

      {tab === "payroll" && payroll && (
        <div className="space-y-5">
          {/* Payroll Controls */}
          <div className="rounded-2xl border border-[#E2E8F0] bg-white p-5 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-bold text-[15px] text-[#071F45]">The JobSync Monthly Payroll Engine</h2>
              <p className="text-xs text-[#64748B]">
                CTC Breakdown (Comp A/B/C), Paid Sundays, 60-min free late/permission quota, Intern ₹7k / Full-Time ₹25k defaults.
              </p>
            </div>
            <div className="flex flex-wrap gap-2.5 items-center">
              <label className="inline-flex items-center gap-2 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-3 h-10 text-xs font-semibold text-[#071F45] cursor-pointer">
                <input
                  type="checkbox"
                  checked={prorataEnabled}
                  onChange={(e) => setProrataEnabled(e.target.checked)}
                />
                Pro-Rata Mode (Paid Days + Paid Sundays)
              </label>
              <select
                value={periodMode}
                onChange={(e) => setPeriodMode(e.target.value as "monthly" | "range")}
                className="h-10 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-2.5 text-xs font-semibold text-[#071F45]"
              >
                <option value="monthly">Monthly</option>
                <option value="range">Date-to-Date</option>
              </select>
              {periodMode === "monthly" ? (
                <input type="month" value={monthKey} onChange={(e) => setMonthKey(e.target.value)} className="h-10 rounded-lg border border-[#E2E8F0] px-3 text-[13px]" />
              ) : (
                <div className="flex items-center gap-1.5">
                  <input type="date" value={payrollFromDate} onChange={(e) => setPayrollFromDate(e.target.value)} className="h-10 rounded-lg border border-[#E2E8F0] px-2.5 text-[13px]" />
                  <span className="text-xs text-[#64748B] font-semibold">to</span>
                  <input type="date" value={payrollToDate} onChange={(e) => setPayrollToDate(e.target.value)} className="h-10 rounded-lg border border-[#E2E8F0] px-2.5 text-[13px]" />
                </div>
              )}
              <button type="button" onClick={runMonthlyPayroll} className="px-4 h-10 rounded-lg bg-[#057B95] hover:bg-[#04667C] text-white text-[13px] font-semibold">
                Run Payroll &amp; Payslips
              </button>
            </div>
          </div>

          {/* Salary Structures (Auto-Enrolled Active Staff) */}
          <div className="rounded-2xl border border-[#E2E8F0] bg-white overflow-x-auto">
            <div className="px-5 py-3 border-b border-[#E2E8F0] flex items-center justify-between">
              <span className="font-bold text-[14px] text-[#071F45]">Employee Salary Structures (Auto-Enrolled)</span>
              <span className="text-xs text-[#64748B]">{payroll.profiles.length} active staff</span>
            </div>
            <table className="w-full text-[12.5px] text-left">
              <thead className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-[#475569]">
                <tr>
                  <th className="px-4 py-2.5">Employee</th>
                  <th className="px-4 py-2.5">Pay Type</th>
                  <th className="px-4 py-2.5">Monthly CTC / Stipend</th>
                  <th className="px-4 py-2.5">Gross (Comp A)</th>
                  <th className="px-4 py-2.5">Statutory (Comp B)</th>
                  <th className="px-4 py-2.5">Employer (Comp C)</th>
                  <th className="px-4 py-2.5">Base In-Hand</th>
                  <th className="px-4 py-2.5 text-right">Edit</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0]">
                {payroll.profiles.map((p) => (
                  <tr key={p.employee_id}>
                    <td className="px-4 py-2.5 font-semibold">{p.full_name} <span className="text-xs text-[#64748B] font-mono">({p.employee_code})</span></td>
                    <td className="px-4 py-2.5">
                      <span className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${p.structure.payType === "intern" ? "bg-amber-100 text-amber-800" : "bg-sky-100 text-[#054F6B]"}`}>
                        {p.structure.payType === "intern" ? "Intern" : "Full-Time"}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 font-semibold tabular-nums">
                      ₹{(p.structure.payType === "intern" ? p.structure.monthlyStipend : p.structure.monthlyCtc).toLocaleString("en-IN")}
                    </td>
                    <td className="px-4 py-2.5 tabular-nums">₹{p.breakdown.grossSalary.toLocaleString("en-IN")}</td>
                    <td className="px-4 py-2.5 text-rose-700 tabular-nums">-₹{p.breakdown.totalCompB.toLocaleString("en-IN")}</td>
                    <td className="px-4 py-2.5 text-[#475569] tabular-nums">₹{p.breakdown.totalCompC.toLocaleString("en-IN")}</td>
                    <td className="px-4 py-2.5 font-bold text-emerald-700 tabular-nums">₹{p.breakdown.baseInHand.toLocaleString("en-IN")}</td>
                    <td className="px-4 py-2.5 text-right">
                      <button
                        type="button"
                        onClick={() => openStructureEditor(p)}
                        className="px-2.5 py-1 rounded border border-[#E2E8F0] hover:bg-[#F8FAFC] text-xs font-semibold text-[#071F45]"
                      >
                        Edit CTC
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Generated Payslips */}
          <div className="rounded-2xl border border-[#E2E8F0] bg-white overflow-x-auto">
            <div className="px-5 py-3 border-b border-[#E2E8F0] font-bold text-[14px] text-[#071F45]">Generated Payslips</div>
            <table className="w-full text-[12.5px] text-left">
              <thead className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-[#475569]">
                <tr>
                  <th className="px-4 py-2.5">Month</th>
                  <th className="px-4 py-2.5">Employee</th>
                  <th className="px-4 py-2.5">Paid Days</th>
                  <th className="px-4 py-2.5">Comp B</th>
                  <th className="px-4 py-2.5">LOP / Late</th>
                  <th className="px-4 py-2.5">OT / Bonus</th>
                  <th className="px-4 py-2.5">Net Salary</th>
                  <th className="px-4 py-2.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0]">
                {payroll.payslips.length === 0 && (
                  <tr>
                    <td colSpan={8} className="px-4 py-6 text-center text-[#64748B]">Click &quot;Run Payroll &amp; Payslips&quot; to generate monthly payslips.</td>
                  </tr>
                )}
                {payroll.payslips.map((ps) => (
                  <tr key={ps.id}>
                    <td className="px-4 py-2.5 font-mono">{formatDisplayDate(ps.month_key)}</td>
                    <td className="px-4 py-2.5 font-semibold">{ps.full_name} ({ps.employee_code})</td>
                    <td className="px-4 py-2.5">{ps.paid_days ?? ps.present_days ?? 0}/{ps.calendar_days ?? 30}</td>
                    <td className="px-4 py-2.5 text-rose-700 tabular-nums">-₹{(ps.total_comp_b ?? 0).toLocaleString("en-IN")}</td>
                    <td className="px-4 py-2.5 text-rose-700 tabular-nums">-₹{ps.lop_deduction.toLocaleString("en-IN")}</td>
                    <td className="px-4 py-2.5 text-emerald-700 tabular-nums">+₹{((ps.overtime_pay ?? 0) + (ps.bonus ?? 0)).toLocaleString("en-IN")}</td>
                    <td className="px-4 py-2.5 font-bold text-emerald-700 tabular-nums">₹{ps.net_salary.toLocaleString("en-IN")}</td>
                    <td className="px-4 py-2.5 text-right space-x-1.5 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => setCalcPayslip(ps as unknown as CalcPayslipItem)}
                        className="px-2 py-1 rounded border border-sky-200 bg-sky-50 hover:bg-sky-100 text-xs font-semibold text-[#057B95]"
                      >
                        View Calc
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setTargetNetModal({ id: ps.id, name: ps.full_name ?? "Employee", currentNet: ps.net_salary });
                          setTargetNetInput(String(ps.net_salary));
                        }}
                        className="px-2 py-1 rounded border border-[#E2E8F0] hover:bg-[#F8FAFC] text-xs font-semibold text-[#071F45]"
                      >
                        Target Net
                      </button>
                      <button
                        type="button"
                        onClick={() => setSelectedPayslip(ps)}
                        className="px-2.5 py-1 rounded bg-[#057B95] text-white text-xs font-semibold"
                      >
                        Print / PDF
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Salary Structure Editor Modal */}
      {editingProfile && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <form onSubmit={saveStructure} className="w-full max-w-md rounded-2xl border border-[#E2E8F0] bg-white p-6 space-y-4 shadow-xl">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-base text-[#071F45]">Edit Salary Structure — {editingProfile.full_name}</h3>
              <button type="button" onClick={() => setEditingProfile(null)} className="text-xs text-[#64748B]">Close</button>
            </div>
            <div className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-[#334155] mb-1">Pay Type</label>
                <select value={editPayType} onChange={(e) => setEditPayType(e.target.value as "full_time" | "intern")} className="w-full h-9 rounded-lg border border-[#E2E8F0] px-2.5">
                  <option value="full_time">Full-Time (CTC + Statutory PF/ESI/LWF/PT)</option>
                  <option value="intern">Intern (Flat Stipend, ₹0 Statutory)</option>
                </select>
              </div>
              {editPayType === "full_time" ? (
                <>
                  <div>
                    <label className="block font-semibold text-[#334155] mb-1">Monthly CTC (₹)</label>
                    <input type="number" min={0} value={editCtc} onChange={(e) => setEditCtc(Number(e.target.value))} className="w-full h-9 rounded-lg border border-[#E2E8F0] px-2.5" />
                  </div>
                  <div className="flex gap-4">
                    <label className="inline-flex items-center gap-1.5 font-semibold"><input type="checkbox" checked={editEnablePf} onChange={(e) => setEditEnablePf(e.target.checked)} /> Enable PF (12%)</label>
                    <label className="inline-flex items-center gap-1.5 font-semibold"><input type="checkbox" checked={editEnableEsi} onChange={(e) => setEditEnableEsi(e.target.checked)} /> Enable ESI (≤₹21k)</label>
                  </div>
                  <div>
                    <label className="block font-semibold text-[#334155] mb-1">Professional Tax (₹)</label>
                    <input type="number" min={0} value={editPt} onChange={(e) => setEditPt(Number(e.target.value))} className="w-full h-9 rounded-lg border border-[#E2E8F0] px-2.5" />
                  </div>
                </>
              ) : (
                <div>
                  <label className="block font-semibold text-[#334155] mb-1">Monthly Stipend (₹)</label>
                  <input type="number" min={0} value={editStipend} onChange={(e) => setEditStipend(Number(e.target.value))} className="w-full h-9 rounded-lg border border-[#E2E8F0] px-2.5" />
                </div>
              )}
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setEditingProfile(null)} className="px-3 h-9 rounded-lg border border-[#E2E8F0] text-xs font-semibold">Cancel</button>
              <button type="submit" className="px-4 h-9 rounded-lg bg-[#057B95] text-white text-xs font-semibold">Save Structure</button>
            </div>
          </form>
        </div>
      )}

      {/* Target Net Pay Solver Modal */}
      {targetNetModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <form onSubmit={applyTargetNetPay} className="w-full max-w-sm rounded-2xl border border-[#E2E8F0] bg-white p-6 space-y-4 shadow-xl">
            <h3 className="font-bold text-base text-[#071F45]">Target Net Pay Solver — {targetNetModal.name}</h3>
            <p className="text-xs text-[#64748B]">
              Enter desired Net Pay. Any upward delta is placed into <strong>Bonus</strong>; any downward delta into <strong>Other Deductions</strong>.
            </p>
            <input type="number" step="0.01" min={0} value={targetNetInput} onChange={(e) => setTargetNetInput(e.target.value)} className="w-full h-10 rounded-lg border border-[#E2E8F0] px-3 text-sm font-semibold" />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setTargetNetModal(null)} className="px-3 h-9 rounded-lg border border-[#E2E8F0] text-xs font-semibold">Cancel</button>
              <button type="submit" className="px-4 h-9 rounded-lg bg-[#057B95] text-white text-xs font-semibold">Apply Target Net</button>
            </div>
          </form>
        </div>
      )}

      {selectedPayslip && (
        <PrintablePayslipModal
          payslip={selectedPayslip}
          onClose={() => setSelectedPayslip(null)}
        />
      )}

      {calcPayslip && (
        <SalaryCalculationModal
          payslip={calcPayslip}
          onEditRow={() => {
            setTargetNetModal({
              id: calcPayslip.id,
              name: calcPayslip.full_name ?? "Employee",
              currentNet: calcPayslip.net_salary,
            });
            setTargetNetInput(String(calcPayslip.net_salary));
            setCalcPayslip(null);
          }}
          onClose={() => setCalcPayslip(null)}
        />
      )}

      {tab === "tickets" && (
        <div className="rounded-2xl border border-[#E2E8F0] bg-white p-5 space-y-3">
          <h2 className="font-bold text-[15px]">HR Support Tickets (From Dept Managers &amp; Staff)</h2>
          {tickets.length === 0 && <p className="text-xs text-[#64748B]">No support tickets in queue.</p>}
          {tickets.map((t) => (
            <div key={t.id} className="rounded-xl border border-[#E2E8F0] p-4 space-y-2.5">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <p className="font-semibold text-[13.5px]">
                    <span className="font-mono text-xs text-[#057B95] mr-2">{t.ticket_number}</span>
                    {t.subject}
                  </p>
                  <p className="text-xs text-[#64748B]">
                    Raised by {t.reporter_name ?? "Staff"} ({t.employee_code ?? "—"}) • {t.category} • {t.priority}
                  </p>
                  <p className="text-xs text-[#1E293B] mt-1">{t.description}</p>
                  {t.dept_head_note && (
                    <p className="text-xs text-purple-700 mt-1">Dept Head note: {t.dept_head_note}</p>
                  )}
                </div>
                <span className="px-2.5 py-1 rounded-full bg-sky-50 text-[#057B95] text-xs font-semibold">
                  {t.escalation_stage === "hr_admin"
                    ? "Action Needed (HR)"
                    : t.escalation_stage === "department_head"
                      ? "With Dept Head"
                      : t.escalation_stage === "company_admin"
                        ? "With Company Admin"
                        : t.escalation_stage === "provider"
                          ? "With Provider"
                          : "Resolved"}
                </span>
              </div>
              {t.escalation_stage === "hr_admin" && (
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <input
                    value={ticketNotes[t.id] ?? ""}
                    onChange={(e) => setTicketNotes((p) => ({ ...p, [t.id]: e.target.value }))}
                    placeholder="HR note / resolution..."
                    className="flex-1 min-w-[200px] h-9 rounded-lg border border-[#E2E8F0] px-3 text-xs"
                  />
                  <button
                    type="button"
                    onClick={async () => {
                      const res = await fetch("/api/crm/support", {
                        method: "PATCH",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({ id: t.id, action: "resolve", note: ticketNotes[t.id] ?? "" }),
                      });
                      if (res.ok) { setNotice("Ticket resolved by HR."); load(); }
                    }}
                    className="px-3 h-9 rounded-lg bg-emerald-600 text-white text-xs font-semibold"
                  >
                    Resolve
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      const res = await fetch("/api/crm/support", {
                        method: "PATCH",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({ id: t.id, action: "forward_to_company_admin", note: ticketNotes[t.id] ?? "" }),
                      });
                      if (res.ok) { setNotice("Ticket forwarded to Company Admin."); load(); }
                    }}
                    className="px-3 h-9 rounded-lg bg-[#057B95] text-white text-xs font-semibold"
                  >
                    Forward to Company Admin
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function Metric({ label, value, accent = "text-[#071F45]" }: { label: string; value: number; accent?: string }) {
  return (
    <div className="rounded-xl border border-[#E2E8F0] bg-white p-4">
      <p className="text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">{label}</p>
      <p className={`mt-1 text-2xl font-bold tabular-nums ${accent}`}>{value}</p>
    </div>
  );
}
