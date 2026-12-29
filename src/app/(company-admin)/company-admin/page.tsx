"use client";

import { useEffect, useState } from "react";
import { LeaveTypesManager } from "@/components/ui/LeaveTypesManager";

interface CompanyAdminData {
  company: {
    id: string;
    tenant_code: string;
    name: string;
    industry: string | null;
    status: string;
    subscription_plan: string;
    subscription_status: string;
    subscription_valid_until: string;
    max_employees: number;
    timezone: string;
    working_days: string;
    default_grace_mins: number;
  } | null;
  summary: {
    totalEmployees: number;
    activeEmployees: number;
    inactiveEmployees: number;
    presentToday: number;
    lateToday: number;
    leaveSummary: { status: string; cnt: number }[];
    latestPayroll: { month_key: string; total_employees: number; total_net: number; status: string } | null;
  };
  employees: {
    id: string;
    employee_code: string;
    full_name: string;
    email: string;
    department: string | null;
    designation?: string | null;
    role: string;
    is_active: number;
  }[];
  departments: { id: string; name: string; code: string; manager_name: string | null; headcount: number }[];
  designations: { id: string; title: string }[];
  permissions: {
    employee_id: string;
    employee_code: string;
    full_name: string;
    department: string | null;
    can_approve_leave: number;
    can_forward_leave_to_hr: number;
    can_view_dept_reports: number;
    can_manage_employees: number;
    can_manage_payroll: number;
    can_register_biometric: number;
  }[];
  payrollPolicy?: {
    payroll_mode: "standard" | "pro_rata";
    paid_sundays_rule: "full_week" | "always" | "disabled";
    default_shift_start: string;
    default_shift_end: string;
    working_hours_per_day: number;
    monthly_permission_quota_mins: number;
    default_monthly_ctc: number;
    default_intern_stipend: number;
    basic_pct: number;
    hra_pct: number;
    medical_travel: number;
    pf_pct: number;
    enable_pf: number;
    enable_esi: number;
    esi_gross_ceiling: number;
    employee_lwf: number;
    employer_lwf: number;
    professional_tax: number;
    default_ot_rate: number;
  };
}

export default function CompanySuperAdminPage() {
  const [data, setData] = useState<CompanyAdminData | null>(null);
  const [companyLeaves, setCompanyLeaves] = useState<
    { id: string; employee_code: string; full_name: string; applicant_role?: string; leave_code: string; start_date: string; end_date: string; total_days: number; reason: string; status: string }[]
  >([]);
  const [tickets, setTickets] = useState<{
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
    reporter_department: string | null;
    dept_head_note: string | null;
    resolution_note: string | null;
  }[]>([]);
  const [ticketNotes, setTicketNotes] = useState<Record<string, string>>({});
  const [loadError, setLoadError] = useState<string | null>(null);
  const [tab, setTab] = useState<"overview" | "staff" | "org" | "permissions" | "tickets" | "payroll_policy" | "settings">("overview");
  const [notice, setNotice] = useState<string | null>(null);
  const [deptName, setDeptName] = useState("");
  const [deptCode, setDeptCode] = useState("");
  const [desigTitle, setDesigTitle] = useState("");
  const [staffName, setStaffName] = useState("");
  const [staffEmail, setStaffEmail] = useState("");
  const [staffPassword, setStaffPassword] = useState("Welcome@123");
  const [staffRole, setStaffRole] = useState<"hr_admin" | "manager" | "employee">("hr_admin");
  const [staffDeptId, setStaffDeptId] = useState("");
  const [staffDesignation, setStaffDesignation] = useState("");
  const [staffSearch, setStaffSearch] = useState("");
  const [companyName, setCompanyName] = useState("");
  const [workingDays, setWorkingDays] = useState("Mon-Sat");
  const [timezone, setTimezone] = useState("Asia/Kolkata");
  const [payrollMode, setPayrollMode] = useState<"standard" | "pro_rata">("standard");
  const [paidSundaysRule, setPaidSundaysRule] = useState<"full_week" | "always" | "disabled">("full_week");
  const [defaultShiftStart, setDefaultShiftStart] = useState("09:30");
  const [defaultShiftEnd, setDefaultShiftEnd] = useState("18:30");
  const [workingHoursPerDay, setWorkingHoursPerDay] = useState(8);
  const [monthlyPermissionQuotaMins, setMonthlyPermissionQuotaMins] = useState(60);
  const [defaultMonthlyCtc, setDefaultMonthlyCtc] = useState(25000);
  const [defaultInternStipend, setDefaultInternStipend] = useState(7000);
  const [basicPct, setBasicPct] = useState(50);
  const [hraPct, setHraPct] = useState(50);
  const [medicalTravel, setMedicalTravel] = useState(1750);
  const [pfPct, setPfPct] = useState(12);
  const [enablePf, setEnablePf] = useState(true);
  const [enableEsi, setEnableEsi] = useState(true);
  const [esiGrossCeiling, setEsiGrossCeiling] = useState(21000);
  const [employeeLwf, setEmployeeLwf] = useState(20);
  const [employerLwf, setEmployerLwf] = useState(40);
  const [professionalTax, setProfessionalTax] = useState(208);
  const [defaultOtRate, setDefaultOtRate] = useState(0);
  const [graceMins, setGraceMins] = useState(15);
  const [reqLimit, setReqLimit] = useState("");
  const [reqReason, setReqReason] = useState("");
  const [capacityInfo, setCapacityInfo] = useState<{
    totalRegistered: number;
    maxEmployees: number;
    remainingCapacity: number;
    utilizationPct: number;
    alertLevel: string;
  } | null>(null);

  async function load(retry = true) {
    try {
      setLoadError(null);
      const res = await fetch("/api/crm/company-admin", {
        cache: "no-store",
        credentials: "include",
      });
      if (res.ok) {
        const json = (await res.json()) as CompanyAdminData;
        setData(json);
        if (json.company) {
          setCompanyName(json.company.name);
          setGraceMins(json.company.default_grace_mins);
          setWorkingDays(json.company.working_days || "Mon-Sat");
          setTimezone(json.company.timezone || "Asia/Kolkata");
        }
        if (json.payrollPolicy) {
          const p = json.payrollPolicy;
          setPayrollMode(p.payroll_mode);
          setPaidSundaysRule(p.paid_sundays_rule);
          setDefaultShiftStart(p.default_shift_start);
          setDefaultShiftEnd(p.default_shift_end);
          setWorkingHoursPerDay(p.working_hours_per_day);
          setMonthlyPermissionQuotaMins(p.monthly_permission_quota_mins);
          setDefaultMonthlyCtc(p.default_monthly_ctc);
          setDefaultInternStipend(p.default_intern_stipend);
          setBasicPct(p.basic_pct);
          setHraPct(p.hra_pct);
          setMedicalTravel(p.medical_travel);
          setPfPct(p.pf_pct);
          setEnablePf(Boolean(p.enable_pf));
          setEnableEsi(Boolean(p.enable_esi));
          setEsiGrossCeiling(p.esi_gross_ceiling);
          setEmployeeLwf(p.employee_lwf);
          setEmployerLwf(p.employer_lwf);
          setProfessionalTax(p.professional_tax);
          setDefaultOtRate(p.default_ot_rate);
        }
      } else if (res.status === 401 || res.status === 403) {
        const err = (await res.json().catch(() => ({}))) as { error?: string };
        setLoadError(err.error ?? "Session expired or insufficient role permissions. Please sign in again.");
      } else if (retry) {
        setTimeout(() => load(false), 800);
        return;
      } else {
        setLoadError(`Unable to load Company Super Admin console (HTTP ${res.status}).`);
      }

      // Load capacity & support tickets independently so secondary failures never block the console
      fetch("/api/crm/support", { cache: "no-store", credentials: "include" })
        .then(async (tRes) => {
          if (tRes.ok) {
            const tj = (await tRes.json()) as { tickets?: typeof tickets };
            setTickets(tj.tickets ?? []);
          }
        })
        .catch(() => {});

      fetch("/api/crm/capacity", { cache: "no-store", credentials: "include" })
        .then(async (capRes) => {
          if (capRes.ok) {
            const capJson = (await capRes.json()) as { capacity: typeof capacityInfo };
            setCapacityInfo(capJson.capacity);
          }
        })
        .catch(() => {});

      fetch("/api/crm/leaves", { cache: "no-store", credentials: "include" })
        .then(async (lvRes) => {
          if (lvRes.ok) {
            const lj = (await lvRes.json()) as { leaves?: typeof companyLeaves };
            setCompanyLeaves(lj.leaves ?? []);
          }
        })
        .catch(() => undefined);
    } catch {
      if (retry) {
        setTimeout(() => load(false), 1000);
      } else {
        setLoadError("Network error while connecting to server. Please check internet connection and retry.");
      }
    }
  }

  async function requestCapacity(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/crm/capacity", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ requestedLimit: Number(reqLimit), reason: reqReason }),
    });
    const json = (await res.json()) as { error?: string };
    if (res.ok) {
      setReqLimit("");
      setReqReason("");
      setNotice("Capacity increase request submitted to SaaS Provider.");
      load();
    } else {
      setNotice(json.error ?? "Unable to submit capacity request.");
    }
  }

  useEffect(() => {
    load();
  }, []);

  async function createDepartment(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/crm/company-admin", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "create_department", name: deptName, code: deptCode }),
    });
    if (res.ok) {
      setDeptName("");
      setDeptCode("");
      setNotice("Department created.");
      load();
    }
  }

  async function createDesignation(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/crm/company-admin", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "create_designation", title: desigTitle }),
    });
    if (res.ok) {
      setDesigTitle("");
      setNotice("Designation added.");
      load();
    }
  }

  async function createStaff(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/crm/company-admin", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "create_staff",
        fullName: staffName,
        email: staffEmail,
        tempPassword: staffPassword.trim() || "Welcome@123",
        role: staffRole,
        departmentId: staffDeptId || undefined,
        designation: staffDesignation || undefined,
      }),
    });
    const json = (await res.json()) as { employeeCode?: string; tempPassword?: string; error?: string };
    if (res.ok) {
      setStaffName("");
      setStaffEmail("");
      setStaffPassword("Welcome@123");
      setStaffDesignation("");
      setNotice(`Created ${staffRole}: ${json.employeeCode} (Temp Password: ${json.tempPassword})`);
      load();
    } else {
      setNotice(json.error ?? "Failed to create staff account.");
    }
  }

  async function togglePermission(
    employeeId: string,
    current: {
      can_approve_leave: number;
      can_forward_leave_to_hr: number;
      can_view_dept_reports: number;
      can_manage_employees: number;
      can_manage_payroll: number;
      can_register_biometric: number;
    },
    field:
      | "can_approve_leave"
      | "can_forward_leave_to_hr"
      | "can_view_dept_reports"
      | "can_manage_employees"
      | "can_manage_payroll"
      | "can_register_biometric"
  ) {
    const next = {
      canApproveLeave: field === "can_approve_leave" ? !current.can_approve_leave : Boolean(current.can_approve_leave),
      canForwardLeaveToHr:
        field === "can_forward_leave_to_hr" ? !current.can_forward_leave_to_hr : Boolean(current.can_forward_leave_to_hr),
      canViewDeptReports:
        field === "can_view_dept_reports" ? !current.can_view_dept_reports : Boolean(current.can_view_dept_reports),
      canManageEmployees:
        field === "can_manage_employees" ? !current.can_manage_employees : Boolean(current.can_manage_employees),
      canManagePayroll:
        field === "can_manage_payroll" ? !current.can_manage_payroll : Boolean(current.can_manage_payroll),
      canRegisterBiometric:
        field === "can_register_biometric" ? !current.can_register_biometric : Boolean(current.can_register_biometric),
    };
    await fetch("/api/crm/company-admin", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "update_permissions", employeeId, ...next }),
    });
    setNotice("Management permissions updated.");
    load();
  }

  async function savePayrollPolicy(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/crm/company-admin", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "update_payroll_policy",
        payrollMode,
        paidSundaysRule,
        defaultShiftStart,
        defaultShiftEnd,
        workingHoursPerDay,
        monthlyPermissionQuotaMins,
        defaultMonthlyCtc,
        defaultInternStipend,
        basicPct,
        hraPct,
        medicalTravel,
        pfPct,
        enablePf,
        enableEsi,
        esiGrossCeiling,
        employeeLwf,
        employerLwf,
        professionalTax,
        defaultOtRate,
      }),
    });
    if (res.ok) {
      setNotice("Company payroll & policy settings saved.");
      load();
    } else {
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      setNotice(json.error ?? "Failed to save payroll policy.");
    }
  }

  async function actOnTicket(id: string, action: "forward_to_provider" | "resolve") {
    const res = await fetch("/api/crm/support", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, action, note: ticketNotes[id] ?? "" }),
    });
    const json = (await res.json()) as { error?: string };
    if (res.ok) {
      setNotice(
        action === "forward_to_provider"
          ? "Ticket escalated to SaaS Provider Support."
          : "Ticket resolved by Company Admin."
      );
      load();
    } else {
      setNotice(json.error ?? "Unable to update ticket.");
    }
  }

  async function saveSettings(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/crm/company-admin", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "update_settings",
        name: companyName,
        defaultGraceMins: graceMins,
        workingDays,
        timezone,
      }),
    });
    if (res.ok) {
      setNotice("Company settings saved.");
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
          <button
            type="button"
            onClick={() => load(true)}
            className="px-4 h-9 rounded-lg bg-[#057B95] text-white text-xs font-semibold"
          >
            Retry
          </button>
          <a
            href="/login"
            className="px-4 h-9 inline-flex items-center rounded-lg border border-[#E2E8F0] bg-white text-xs font-semibold text-[#071F45]"
          >
            Sign In Again
          </a>
        </div>
      </div>
    );
  }

  if (!data) {
    return <div className="p-8 text-sm text-[#64748B]">Loading Company Super Admin console...</div>;
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[#071F45]">{data.company?.name} — Super Admin</h1>
          <p className="text-[13px] text-[#64748B]">
            Tenant {data.company?.tenant_code} · Plan: <strong className="uppercase">{data.company?.subscription_plan}</strong> (valid until {data.company?.subscription_valid_until})
          </p>
        </div>
      </div>

      {notice && (
        <div className="rounded-xl border border-sky-200 bg-sky-50 px-4 py-2.5 text-[13px] font-medium text-[#071F45]">
          {notice}
        </div>
      )}

      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <KpiCard label="Total Employees" value={data.summary.totalEmployees} />
        <KpiCard label="Active" value={data.summary.activeEmployees} accent="text-emerald-700" />
        <KpiCard label="Inactive" value={data.summary.inactiveEmployees} accent="text-slate-500" />
        <KpiCard label="Present Today" value={data.summary.presentToday} accent="text-[#057B95]" />
        <KpiCard label="Late Today" value={data.summary.lateToday} accent="text-amber-700" />
      </div>

      {capacityInfo && (
        <form onSubmit={requestCapacity} className="rounded-2xl border border-[#E2E8F0] bg-white p-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-[13px] font-bold text-[#071F45]">
              Employee Capacity: {capacityInfo.totalRegistered} / {capacityInfo.maxEmployees} seats ({capacityInfo.utilizationPct}% used · {capacityInfo.remainingCapacity} remaining)
            </p>
            <p className="text-xs text-[#64748B]">Need more employee seats? Submit a capacity increase request to the SaaS provider.</p>
          </div>
          <div className="flex flex-wrap gap-2 items-center">
            <input type="number" required min={capacityInfo.maxEmployees + 1} value={reqLimit} onChange={(e) => setReqLimit(e.target.value)} placeholder={`> ${capacityInfo.maxEmployees}`} className="w-24 h-9 rounded-lg border border-[#E2E8F0] px-2.5 text-xs" />
            <input required value={reqReason} onChange={(e) => setReqReason(e.target.value)} placeholder="Reason (e.g. Q2 hiring)" className="w-48 h-9 rounded-lg border border-[#E2E8F0] px-2.5 text-xs" />
            <button type="submit" className="px-3.5 h-9 rounded-lg bg-[#057B95] text-white text-xs font-semibold">
              Request Increase
            </button>
          </div>
        </form>
      )}

      {/* Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-[#E2E8F0]">
        {(
          [
            ["overview", "Summaries & Reports"],
            ["staff", "HR & Dept Managers"],
            ["org", "Departments & Designations"],
            ["permissions", "Manager Permissions"],
            ["tickets", "Support Tickets"],
            ["payroll_policy", "Payroll & Policy"],
            ["settings", "Company Settings"],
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

      {tab === "overview" && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="rounded-2xl border border-[#E2E8F0] bg-white p-5 space-y-3">
            <h2 className="font-bold text-[15px]">Leave Summary</h2>
            <div className="space-y-2 text-[13px]">
              {data.summary.leaveSummary.length === 0 && <p className="text-[#64748B]">No leave requests recorded yet.</p>}
              {data.summary.leaveSummary.map((l) => (
                <div key={l.status} className="flex justify-between border-b border-[#F1F5F9] pb-1.5">
                  <span className="capitalize text-[#475569]">{l.status}</span>
                  <span className="font-bold">{l.cnt}</span>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-2xl border border-[#E2E8F0] bg-white p-5 space-y-3">
            <h2 className="font-bold text-[15px]">Latest Payroll Run</h2>
            {data.summary.latestPayroll ? (
              <div className="space-y-1.5 text-[13px]">
                <p>Month: <strong>{data.summary.latestPayroll.month_key}</strong></p>
                <p>Employees Paid: <strong>{data.summary.latestPayroll.total_employees}</strong></p>
                <p>Net Payout: <strong>₹{data.summary.latestPayroll.total_net.toLocaleString()}</strong></p>
              </div>
            ) : (
              <p className="text-[13px] text-[#64748B]">No payroll run generated yet. HR can generate payroll from HR Operations → Payroll.</p>
            )}
          </div>

          <div className="md:col-span-2 rounded-2xl border border-[#E2E8F0] bg-white p-5 space-y-3">
            <h2 className="font-bold text-[15px]">Leave Approvals (HR &amp; Staff Reporting to Admin)</h2>
            {companyLeaves.filter((l) => l.status === "pending").length === 0 ? (
              <p className="text-[13px] text-[#64748B]">No pending leave requests.</p>
            ) : (
              <div className="space-y-2.5">
                {companyLeaves
                  .filter((l) => l.status === "pending")
                  .map((lv) => (
                    <div key={lv.id} className="rounded-xl border border-[#E2E8F0] p-3.5 flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <p className="font-semibold text-[13.5px]">
                          {lv.full_name} ({lv.employee_code})
                          {lv.applicant_role === "hr_admin" && (
                            <span className="ml-2 px-2 py-0.5 rounded bg-sky-100 text-[#054F6B] text-[11px] font-semibold">HR Admin</span>
                          )}
                          {" · "}
                          <span className="text-[#057B95]">{lv.leave_code}</span> ({lv.total_days}d)
                        </p>
                        <p className="text-xs text-[#64748B]">{lv.start_date} to {lv.end_date} — {lv.reason}</p>
                      </div>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={async () => {
                            const res = await fetch("/api/crm/leaves", {
                              method: "PATCH",
                              headers: { "Content-Type": "application/json" },
                              body: JSON.stringify({ id: lv.id, action: "approve" }),
                            });
                            if (res.ok) { setNotice("Leave approved."); load(); }
                          }}
                          className="px-3 py-1.5 rounded-lg bg-[#057B95] text-white text-xs font-semibold"
                        >
                          Approve
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            const res = await fetch("/api/crm/leaves", {
                              method: "PATCH",
                              headers: { "Content-Type": "application/json" },
                              body: JSON.stringify({ id: lv.id, action: "reject" }),
                            });
                            if (res.ok) { setNotice("Leave rejected."); load(); }
                          }}
                          className="px-3 py-1.5 rounded-lg bg-rose-50 text-rose-700 border border-rose-200 text-xs font-semibold"
                        >
                          Reject
                        </button>
                      </div>
                    </div>
                  ))}
              </div>
            )}
          </div>
        </div>
      )}

      {tab === "staff" && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          <form onSubmit={createStaff} className="rounded-2xl border border-[#E2E8F0] bg-white p-5 space-y-3">
            <h2 className="font-bold text-[15px]">Create HR, Dept Manager or Employee</h2>
            <input
              required
              value={staffName}
              onChange={(e) => setStaffName(e.target.value)}
              placeholder="Full Name"
              className="w-full h-10 rounded-lg border border-[#E2E8F0] px-3 text-[13px]"
            />
            <input
              required
              type="email"
              value={staffEmail}
              onChange={(e) => setStaffEmail(e.target.value)}
              placeholder="Work Email"
              className="w-full h-10 rounded-lg border border-[#E2E8F0] px-3 text-[13px]"
            />
            <input
              required
              type="text"
              value={staffPassword}
              onChange={(e) => setStaffPassword(e.target.value)}
              placeholder="Temporary Password (e.g. Welcome@123)"
              className="w-full h-10 rounded-lg border border-[#E2E8F0] px-3 text-[13px] font-mono"
            />
            <select
              value={staffRole}
              onChange={(e) => setStaffRole(e.target.value as "hr_admin" | "manager" | "employee")}
              className="w-full h-10 rounded-lg border border-[#E2E8F0] px-3 text-[13px]"
            >
              <option value="hr_admin">HR Admin</option>
              <option value="manager">Department Manager</option>
              <option value="employee">Employee</option>
            </select>
            {(staffRole === "manager" || staffRole === "employee") && (
              <>
                <select
                  value={staffDeptId}
                  onChange={(e) => setStaffDeptId(e.target.value)}
                  className="w-full h-10 rounded-lg border border-[#E2E8F0] px-3 text-[13px]"
                >
                  <option value="">Assign Department...</option>
                  {data.departments.map((d) => (
                    <option key={d.id} value={d.id}>{d.name} ({d.code})</option>
                  ))}
                </select>
                <select
                  value={staffDesignation}
                  onChange={(e) => setStaffDesignation(e.target.value)}
                  className="w-full h-10 rounded-lg border border-[#E2E8F0] px-3 text-[13px]"
                >
                  <option value="">Assign Designation...</option>
                  {data.designations.map((ds) => (
                    <option key={ds.id} value={ds.title}>{ds.title}</option>
                  ))}
                </select>
              </>
            )}
            <button type="submit" className="w-full h-10 rounded-lg bg-[#057B95] text-white text-[13px] font-semibold">
              Create Account
            </button>
          </form>

          <div className="lg:col-span-2 rounded-2xl border border-[#E2E8F0] bg-white overflow-hidden">
            <div className="px-4 py-3 border-b border-[#E2E8F0] bg-[#F8FAFC] flex flex-wrap items-center justify-between gap-2">
              <input
                type="search"
                value={staffSearch}
                onChange={(e) => setStaffSearch(e.target.value)}
                placeholder="Search by code, name, email, role, or department..."
                className="w-full sm:w-80 h-9 rounded-lg border border-[#E2E8F0] bg-white px-3 text-[13px] text-[#1E293B] placeholder:text-[#64748B] focus:border-[#057B95] focus:outline-none"
              />
              <span className="text-[12px] font-medium text-[#64748B] tabular-nums">
                {
                  data.employees.filter((e) => {
                    const q = staffSearch.trim().toLowerCase();
                    if (!q) return true;
                    return (
                      e.employee_code.toLowerCase().includes(q) ||
                      e.full_name.toLowerCase().includes(q) ||
                      e.email.toLowerCase().includes(q) ||
                      e.role.toLowerCase().includes(q) ||
                      (e.department ?? "").toLowerCase().includes(q)
                    );
                  }).length
                }{" "}
                of {data.employees.length} shown
              </span>
            </div>
            <table className="w-full text-[13px] text-left">
              <thead className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-[#475569]">
                <tr>
                  <th className="px-4 py-2.5">Code</th>
                  <th className="px-4 py-2.5">Name</th>
                  <th className="px-4 py-2.5">Role</th>
                  <th className="px-4 py-2.5">Department</th>
                  <th className="px-4 py-2.5">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0]">
                {data.employees
                  .filter((e) => {
                    const q = staffSearch.trim().toLowerCase();
                    if (!q) return true;
                    return (
                      e.employee_code.toLowerCase().includes(q) ||
                      e.full_name.toLowerCase().includes(q) ||
                      e.email.toLowerCase().includes(q) ||
                      e.role.toLowerCase().includes(q) ||
                      (e.department ?? "").toLowerCase().includes(q)
                    );
                  })
                  .map((e) => (
                  <tr key={e.id}>
                    <td className="px-4 py-2.5 font-mono font-semibold">{e.employee_code}</td>
                    <td className="px-4 py-2.5">
                      <div className="font-semibold">{e.full_name}</div>
                      <div className="text-[11px] text-[#64748B]">{e.email}</div>
                    </td>
                    <td className="px-4 py-2.5 capitalize">
                      <div>{e.role.replace("_", " ")}</div>
                      {e.designation && (
                        <div className="text-[11px] text-[#64748B]">{e.designation}</div>
                      )}
                    </td>
                    <td className="px-4 py-2.5">{e.department ?? "—"}</td>
                    <td className="px-4 py-2.5">{e.is_active ? "Active" : "Inactive"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === "org" && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          <div className="rounded-2xl border border-[#E2E8F0] bg-white p-5 space-y-4">
            <h2 className="font-bold text-[15px]">Departments</h2>
            <form onSubmit={createDepartment} className="flex gap-2">
              <input required value={deptName} onChange={(e) => setDeptName(e.target.value)} placeholder="Department Name" className="flex-1 h-9 rounded-lg border border-[#E2E8F0] px-3 text-[13px]" />
              <input required value={deptCode} onChange={(e) => setDeptCode(e.target.value)} placeholder="CODE" className="w-24 h-9 rounded-lg border border-[#E2E8F0] px-3 text-[13px] uppercase" />
              <button type="submit" className="px-3 h-9 rounded-lg bg-[#057B95] text-white text-[12px] font-semibold">Add</button>
            </form>
            <div className="divide-y divide-[#F1F5F9] text-[13px]">
              {data.departments.map((d) => (
                <div key={d.id} className="py-2 flex justify-between">
                  <div>
                    <span className="font-semibold">{d.name}</span> <span className="text-xs font-mono text-[#64748B]">({d.code})</span>
                    <div className="text-[11px] text-[#64748B]">Manager: {d.manager_name ?? "Unassigned"}</div>
                  </div>
                  <span className="font-semibold text-[#057B95]">{d.headcount} staff</span>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-2xl border border-[#E2E8F0] bg-white p-5 space-y-4">
            <h2 className="font-bold text-[15px]">Designations</h2>
            <form onSubmit={createDesignation} className="flex gap-2">
              <input required value={desigTitle} onChange={(e) => setDesigTitle(e.target.value)} placeholder="Designation Title" className="flex-1 h-9 rounded-lg border border-[#E2E8F0] px-3 text-[13px]" />
              <button type="submit" className="px-3 h-9 rounded-lg bg-[#057B95] text-white text-[12px] font-semibold">Add</button>
            </form>
            <div className="flex flex-wrap gap-2">
              {data.designations.map((ds) => (
                <span key={ds.id} className="px-3 py-1 rounded-full bg-[#F1F5F9] text-[12px] font-medium text-[#071F45]">
                  {ds.title}
                </span>
              ))}
            </div>
          </div>
        </div>
      )}

      {tab === "permissions" && (
        <div className="rounded-2xl border border-[#E2E8F0] bg-white overflow-x-auto">
          <table className="w-full text-[13px] text-left">
            <thead className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-[#475569]">
              <tr>
                <th className="px-4 py-2.5">Manager / Lead</th>
                <th className="px-4 py-2.5">Department</th>
                <th className="px-4 py-2.5">Approve Leave</th>
                <th className="px-4 py-2.5">Forward to HR</th>
                <th className="px-4 py-2.5">Dept Reports</th>
                <th className="px-4 py-2.5">Manage Employees</th>
                <th className="px-4 py-2.5">Manage Payroll</th>
                <th className="px-4 py-2.5">Biometric Enroll</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8F0]">
              {data.permissions.map((p) => (
                <tr key={p.employee_id}>
                  <td className="px-4 py-3 font-semibold">{p.full_name} <span className="text-xs font-mono text-[#64748B]">({p.employee_code})</span></td>
                  <td className="px-4 py-3">{p.department ?? "—"}</td>
                  <td className="px-4 py-3">
                    <button
                      type="button"
                      onClick={() => togglePermission(p.employee_id, p, "can_approve_leave")}
                      className={`px-2.5 py-1 rounded-full text-xs font-semibold ${p.can_approve_leave ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-600"}`}
                    >
                      {p.can_approve_leave ? "Allowed" : "Restricted"}
                    </button>
                  </td>
                  <td className="px-4 py-3">
                    <button
                      type="button"
                      onClick={() => togglePermission(p.employee_id, p, "can_forward_leave_to_hr")}
                      className={`px-2.5 py-1 rounded-full text-xs font-semibold ${p.can_forward_leave_to_hr ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-600"}`}
                    >
                      {p.can_forward_leave_to_hr ? "Allowed" : "Restricted"}
                    </button>
                  </td>
                  <td className="px-4 py-3">
                    <button
                      type="button"
                      onClick={() => togglePermission(p.employee_id, p, "can_view_dept_reports")}
                      className={`px-2.5 py-1 rounded-full text-xs font-semibold ${p.can_view_dept_reports ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-600"}`}
                    >
                      {p.can_view_dept_reports ? "Allowed" : "Restricted"}
                    </button>
                  </td>
                  <td className="px-4 py-3">
                    <button
                      type="button"
                      onClick={() => togglePermission(p.employee_id, p, "can_manage_employees")}
                      className={`px-2.5 py-1 rounded-full text-xs font-semibold ${p.can_manage_employees ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-600"}`}
                    >
                      {p.can_manage_employees ? "Allowed" : "Restricted"}
                    </button>
                  </td>
                  <td className="px-4 py-3">
                    <button
                      type="button"
                      onClick={() => togglePermission(p.employee_id, p, "can_manage_payroll")}
                      className={`px-2.5 py-1 rounded-full text-xs font-semibold ${p.can_manage_payroll ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-600"}`}
                    >
                      {p.can_manage_payroll ? "Allowed" : "Restricted"}
                    </button>
                  </td>
                  <td className="px-4 py-3">
                    <button
                      type="button"
                      onClick={() => togglePermission(p.employee_id, p, "can_register_biometric")}
                      className={`px-2.5 py-1 rounded-full text-xs font-semibold ${p.can_register_biometric ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-600"}`}
                    >
                      {p.can_register_biometric ? "Allowed" : "Restricted"}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === "tickets" && (
        <div className="rounded-2xl border border-[#E2E8F0] bg-white p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E2E8F0] pb-3">
            <div>
              <h2 className="font-bold text-[15px]">Company Support Tickets (Escalation Queue)</h2>
              <p className="text-[12px] text-[#64748B]">
                Tickets forwarded by Department Heads appear here. Resolve internally or escalate to the SaaS Provider.
              </p>
            </div>
          </div>

          {tickets.length === 0 && (
            <p className="text-[13px] text-[#64748B]">No support tickets in your company yet.</p>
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
                    {t.reporter_name ?? "Employee"} ({t.employee_code ?? "—"}) • {t.reporter_department ?? "—"} • {t.category} • {t.priority}
                  </p>
                  <p className="text-[12px] text-[#1E293B] mt-1">{t.description}</p>
                  {t.dept_head_note && (
                    <p className="text-[12px] text-[#057B95] mt-1">
                      Dept Head Note: {t.dept_head_note}
                    </p>
                  )}
                </div>
                <span className="px-2.5 py-1 rounded-full bg-sky-50 text-[#057B95] text-xs font-semibold">
                  {t.escalation_stage === "department_head"
                    ? "With Dept Head"
                    : t.escalation_stage === "company_admin"
                      ? "Action Needed (Company Admin)"
                      : t.escalation_stage === "provider"
                        ? "Escalated to Provider"
                        : "Resolved"}
                </span>
              </div>

              {(t.escalation_stage === "company_admin" || t.escalation_stage === "department_head") && (
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <input
                    value={ticketNotes[t.id] ?? ""}
                    onChange={(e) => setTicketNotes((p) => ({ ...p, [t.id]: e.target.value }))}
                    placeholder="Company Admin note / escalation details..."
                    className="flex-1 min-w-[220px] h-9 rounded-lg border border-[#E2E8F0] px-3 text-xs"
                  />
                  <button
                    type="button"
                    onClick={() => actOnTicket(t.id, "forward_to_provider")}
                    className="px-3 h-9 rounded-lg bg-[#057B95] text-white text-xs font-semibold"
                  >
                    Escalate to Provider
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
      )}

      {tab === "payroll_policy" && (
        <form onSubmit={savePayrollPolicy} className="rounded-2xl border border-[#E2E8F0] bg-white p-6 space-y-6">
          <div className="border-b border-[#E2E8F0] pb-3">
            <h2 className="font-bold text-[16px] text-[#071F45]">Company Payroll &amp; Attendance Policy (Super Admin Only)</h2>
            <p className="text-[12px] text-[#64748B] mt-0.5">
              Customize how your company calculates salary structure, statutory deductions, overtime, Paid Sundays, and late/permission quotas.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div>
              <label className="block text-[12px] font-semibold mb-1">Payroll Calculation Mode</label>
              <select
                value={payrollMode}
                onChange={(e) => setPayrollMode(e.target.value as "standard" | "pro_rata")}
                className="w-full h-10 rounded-lg border border-[#E2E8F0] px-3 text-[13px]"
              >
                <option value="standard">Standard (Full Month)</option>
                <option value="pro_rata">Pro-Rata (Attendance-Linked)</option>
              </select>
            </div>
            <div>
              <label className="block text-[12px] font-semibold mb-1">Paid Sundays Policy</label>
              <select
                value={paidSundaysRule}
                onChange={(e) => setPaidSundaysRule(e.target.value as "full_week" | "always" | "disabled")}
                className="w-full h-10 rounded-lg border border-[#E2E8F0] px-3 text-[13px]"
              >
                <option value="full_week">Require Full Week Attendance</option>
                <option value="always">Always Paid</option>
                <option value="disabled">Disabled</option>
              </select>
            </div>
            <div>
              <label className="block text-[12px] font-semibold mb-1">Default Shift Start</label>
              <input type="time" value={defaultShiftStart} onChange={(e) => setDefaultShiftStart(e.target.value)} className="w-full h-10 rounded-lg border border-[#E2E8F0] px-3 text-[13px]" />
            </div>
            <div>
              <label className="block text-[12px] font-semibold mb-1">Default Shift End</label>
              <input type="time" value={defaultShiftEnd} onChange={(e) => setDefaultShiftEnd(e.target.value)} className="w-full h-10 rounded-lg border border-[#E2E8F0] px-3 text-[13px]" />
            </div>

            <div>
              <label className="block text-[12px] font-semibold mb-1">Working Hours / Day</label>
              <input type="number" step="0.5" value={workingHoursPerDay} onChange={(e) => setWorkingHoursPerDay(Number(e.target.value))} className="w-full h-10 rounded-lg border border-[#E2E8F0] px-3 text-[13px]" />
            </div>
            <div>
              <label className="block text-[12px] font-semibold mb-1">Free Permission Quota (mins/mo)</label>
              <input type="number" value={monthlyPermissionQuotaMins} onChange={(e) => setMonthlyPermissionQuotaMins(Number(e.target.value))} className="w-full h-10 rounded-lg border border-[#E2E8F0] px-3 text-[13px]" />
            </div>
            <div>
              <label className="block text-[12px] font-semibold mb-1">Default Full-Time CTC (₹/mo)</label>
              <input type="number" value={defaultMonthlyCtc} onChange={(e) => setDefaultMonthlyCtc(Number(e.target.value))} className="w-full h-10 rounded-lg border border-[#E2E8F0] px-3 text-[13px]" />
            </div>
            <div>
              <label className="block text-[12px] font-semibold mb-1">Default Intern Stipend (₹/mo)</label>
              <input type="number" value={defaultInternStipend} onChange={(e) => setDefaultInternStipend(Number(e.target.value))} className="w-full h-10 rounded-lg border border-[#E2E8F0] px-3 text-[13px]" />
            </div>

            <div>
              <label className="block text-[12px] font-semibold mb-1">Basic % of Gross</label>
              <input type="number" value={basicPct} onChange={(e) => setBasicPct(Number(e.target.value))} className="w-full h-10 rounded-lg border border-[#E2E8F0] px-3 text-[13px]" />
            </div>
            <div>
              <label className="block text-[12px] font-semibold mb-1">HRA % of Basic</label>
              <input type="number" value={hraPct} onChange={(e) => setHraPct(Number(e.target.value))} className="w-full h-10 rounded-lg border border-[#E2E8F0] px-3 text-[13px]" />
            </div>
            <div>
              <label className="block text-[12px] font-semibold mb-1">Medical &amp; Travel (₹/mo)</label>
              <input type="number" value={medicalTravel} onChange={(e) => setMedicalTravel(Number(e.target.value))} className="w-full h-10 rounded-lg border border-[#E2E8F0] px-3 text-[13px]" />
            </div>
            <div>
              <label className="block text-[12px] font-semibold mb-1">Default OT Rate (₹/hr)</label>
              <input type="number" value={defaultOtRate} onChange={(e) => setDefaultOtRate(Number(e.target.value))} className="w-full h-10 rounded-lg border border-[#E2E8F0] px-3 text-[13px]" />
            </div>

            <div>
              <label className="block text-[12px] font-semibold mb-1">PF Rate (%)</label>
              <input type="number" value={pfPct} onChange={(e) => setPfPct(Number(e.target.value))} className="w-full h-10 rounded-lg border border-[#E2E8F0] px-3 text-[13px]" />
            </div>
            <div>
              <label className="block text-[12px] font-semibold mb-1">ESI Gross Ceiling (₹)</label>
              <input type="number" value={esiGrossCeiling} onChange={(e) => setEsiGrossCeiling(Number(e.target.value))} className="w-full h-10 rounded-lg border border-[#E2E8F0] px-3 text-[13px]" />
            </div>
            <div>
              <label className="block text-[12px] font-semibold mb-1">Employee / Employer LWF (₹)</label>
              <div className="grid grid-cols-2 gap-2">
                <input type="number" value={employeeLwf} onChange={(e) => setEmployeeLwf(Number(e.target.value))} placeholder="Emp" className="w-full h-10 rounded-lg border border-[#E2E8F0] px-2.5 text-[13px]" />
                <input type="number" value={employerLwf} onChange={(e) => setEmployerLwf(Number(e.target.value))} placeholder="Empr" className="w-full h-10 rounded-lg border border-[#E2E8F0] px-2.5 text-[13px]" />
              </div>
            </div>
            <div>
              <label className="block text-[12px] font-semibold mb-1">Professional Tax (₹/mo)</label>
              <input type="number" value={professionalTax} onChange={(e) => setProfessionalTax(Number(e.target.value))} className="w-full h-10 rounded-lg border border-[#E2E8F0] px-3 text-[13px]" />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-6 pt-1">
            <label className="inline-flex items-center gap-2 text-[13px] font-semibold text-[#071F45] cursor-pointer">
              <input type="checkbox" checked={enablePf} onChange={(e) => setEnablePf(e.target.checked)} className="h-4 w-4 accent-[#057B95]" />
              Enable Provident Fund (PF)
            </label>
            <label className="inline-flex items-center gap-2 text-[13px] font-semibold text-[#071F45] cursor-pointer">
              <input type="checkbox" checked={enableEsi} onChange={(e) => setEnableEsi(e.target.checked)} className="h-4 w-4 accent-[#057B95]" />
              Enable Employee State Insurance (ESI)
            </label>
          </div>

          <button type="submit" className="px-5 h-10 rounded-lg bg-[#057B95] hover:bg-[#04667C] text-white text-[13px] font-semibold">
            Save Payroll &amp; Policy Settings
          </button>
        </form>
      )}

      {tab === "settings" && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
          <form onSubmit={saveSettings} className="rounded-2xl border border-[#E2E8F0] bg-white p-5 space-y-4">
            <h2 className="font-bold text-[15px]">Company Settings</h2>
            <div>
              <label className="block text-[12px] font-semibold mb-1">Company Name</label>
              <input value={companyName} onChange={(e) => setCompanyName(e.target.value)} className="w-full h-10 rounded-lg border border-[#E2E8F0] px-3 text-[13px]" />
            </div>
            <div>
              <label className="block text-[12px] font-semibold mb-1">Working Days Schedule</label>
              <select value={workingDays} onChange={(e) => setWorkingDays(e.target.value)} className="w-full h-10 rounded-lg border border-[#E2E8F0] px-3 text-[13px]">
                <option value="Mon-Sat">Mon–Sat (6 Days)</option>
                <option value="Mon-Fri">Mon–Fri (5 Days)</option>
                <option value="All-Days">All 7 Days (Rotational)</option>
              </select>
            </div>
            <div>
              <label className="block text-[12px] font-semibold mb-1">Company Timezone</label>
              <input value={timezone} onChange={(e) => setTimezone(e.target.value)} className="w-full h-10 rounded-lg border border-[#E2E8F0] px-3 text-[13px]" />
            </div>
            <div>
              <label className="block text-[12px] font-semibold mb-1">Default Grace Period (mins)</label>
              <input type="number" value={graceMins} onChange={(e) => setGraceMins(Number(e.target.value))} className="w-full h-10 rounded-lg border border-[#E2E8F0] px-3 text-[13px]" />
            </div>
            <button type="submit" className="px-5 h-10 rounded-lg bg-[#057B95] text-white text-[13px] font-semibold">
              Save Settings
            </button>
          </form>

          <LeaveTypesManager onSaved={(m) => setNotice(m)} />
        </div>
      )}
    </div>
  );
}

function KpiCard({ label, value, accent = "text-[#071F45]" }: { label: string; value: number; accent?: string }) {
  return (
    <div className="rounded-xl border border-[#E2E8F0] bg-white p-4">
      <p className="text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">{label}</p>
      <p className={`mt-1 text-2xl font-bold tabular-nums ${accent}`}>{value}</p>
    </div>
  );
}
//