"use client";

import { useEffect, useState } from "react";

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
  }[];
}

export default function CompanySuperAdminPage() {
  const [data, setData] = useState<CompanyAdminData | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [tab, setTab] = useState<"overview" | "staff" | "org" | "permissions" | "settings">("overview");
  const [notice, setNotice] = useState<string | null>(null);
  const [deptName, setDeptName] = useState("");
  const [deptCode, setDeptCode] = useState("");
  const [desigTitle, setDesigTitle] = useState("");
  const [staffName, setStaffName] = useState("");
  const [staffEmail, setStaffEmail] = useState("");
  const [staffPassword, setStaffPassword] = useState("Welcome@123");
  const [staffRole, setStaffRole] = useState<"hr_admin" | "manager" | "employee">("hr_admin");
  const [staffDeptId, setStaffDeptId] = useState("");
  const [staffSearch, setStaffSearch] = useState("");
  const [companyName, setCompanyName] = useState("");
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

      // Load capacity independently so a secondary failure never blocks the console
      fetch("/api/crm/capacity", { cache: "no-store", credentials: "include" })
        .then(async (capRes) => {
          if (capRes.ok) {
            const capJson = (await capRes.json()) as { capacity: typeof capacityInfo };
            setCapacityInfo(capJson.capacity);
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
      }),
    });
    const json = (await res.json()) as { employeeCode?: string; tempPassword?: string; error?: string };
    if (res.ok) {
      setStaffName("");
      setStaffEmail("");
      setStaffPassword("Welcome@123");
      setNotice(`Created ${staffRole}: ${json.employeeCode} (Temp Password: ${json.tempPassword})`);
      load();
    } else {
      setNotice(json.error ?? "Failed to create staff account.");
    }
  }

  async function togglePermission(
    employeeId: string,
    current: { can_approve_leave: number; can_forward_leave_to_hr: number; can_view_dept_reports: number },
    field: "can_approve_leave" | "can_forward_leave_to_hr" | "can_view_dept_reports"
  ) {
    const next = {
      canApproveLeave: field === "can_approve_leave" ? !current.can_approve_leave : Boolean(current.can_approve_leave),
      canForwardLeaveToHr:
        field === "can_forward_leave_to_hr" ? !current.can_forward_leave_to_hr : Boolean(current.can_forward_leave_to_hr),
      canViewDeptReports:
        field === "can_view_dept_reports" ? !current.can_view_dept_reports : Boolean(current.can_view_dept_reports),
    };
    await fetch("/api/crm/company-admin", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "update_permissions", employeeId, ...next }),
    });
    setNotice("Manager permissions updated.");
    load();
  }

  async function saveSettings(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/crm/company-admin", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "update_settings", name: companyName, defaultGraceMins: graceMins }),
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
                    <td className="px-4 py-2.5 capitalize">{e.role.replace("_", " ")}</td>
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
        <div className="rounded-2xl border border-[#E2E8F0] bg-white overflow-hidden">
          <table className="w-full text-[13px] text-left">
            <thead className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-[#475569]">
              <tr>
                <th className="px-4 py-2.5">Manager</th>
                <th className="px-4 py-2.5">Department</th>
                <th className="px-4 py-2.5">Approve Leave</th>
                <th className="px-4 py-2.5">Forward to HR</th>
                <th className="px-4 py-2.5">Dept Reports</th>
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
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === "settings" && (
        <form onSubmit={saveSettings} className="max-w-md rounded-2xl border border-[#E2E8F0] bg-white p-5 space-y-4">
          <h2 className="font-bold text-[15px]">Company Settings</h2>
          <div>
            <label className="block text-[12px] font-semibold mb-1">Company Name</label>
            <input value={companyName} onChange={(e) => setCompanyName(e.target.value)} className="w-full h-10 rounded-lg border border-[#E2E8F0] px-3 text-[13px]" />
          </div>
          <div>
            <label className="block text-[12px] font-semibold mb-1">Default Grace Period (mins)</label>
            <input type="number" value={graceMins} onChange={(e) => setGraceMins(Number(e.target.value))} className="w-full h-10 rounded-lg border border-[#E2E8F0] px-3 text-[13px]" />
          </div>
          <button type="submit" className="px-5 h-10 rounded-lg bg-[#057B95] text-white text-[13px] font-semibold">
            Save Settings
          </button>
        </form>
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
