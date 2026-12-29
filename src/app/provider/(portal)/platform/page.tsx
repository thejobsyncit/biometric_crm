"use client";

import { useEffect, useState } from "react";
import { useActionLock } from "@/lib/hooks/useActionLock";
import {
  CLOUD_DB_PROVIDERS,
  getCloudProviderMeta,
  type CloudDbProviderId,
} from "@/lib/db/cloud-providers";

interface CompanyStatsRow {
  id: string;
  tenant_code: string;
  name: string;
  industry: string | null;
  contact_email: string;
  status: string;
  subscription_plan: string;
  subscription_status: string;
  subscription_valid_until: string;
  db_mode: "saas_managed" | "company_owned";
  provider_engine: string;
  host_label: string;
  connection_status: string;
  health_latency_ms: number;
  storage_used_mb: number;
  backup_status: string;
  total_employees: number;
  active_employees: number;
  inactive_employees: number;
  biometric_enrolled: number;
  not_biometric_enrolled: number;
  max_employees: number;
  remaining_capacity: number;
  utilization_pct: number;
  alert_level: "ok" | "warning" | "limit_reached";
  last_synced_at: string | null;
  failed_syncs: number;
  checked_in_now: number;
  authorized_devices: number;
}

interface CapacityRequestRow {
  id: string;
  tenant_code: string;
  company_name: string;
  current_limit: number;
  requested_limit: number;
  reason: string;
  status: string;
  created_at: string;
}

interface ProviderStaffRow {
  id: string;
  staff_code: string;
  full_name: string;
  email: string;
  role: string;
  is_active: number;
}

export default function SaaSPlatformAdminPage() {
  const [companies, setCompanies] = useState<CompanyStatsRow[]>([]);
  const [capRequests, setCapRequests] = useState<CapacityRequestRow[]>([]);
  const [providerStaff, setProviderStaff] = useState<ProviderStaffRow[]>([]);
  const [notice, setNotice] = useState<string | null>(null);
  const [limitDrafts, setLimitDrafts] = useState<Record<string, string>>({});
  const [prvName, setPrvName] = useState("");
  const [prvEmail, setPrvEmail] = useState("");
  const [prvRole, setPrvRole] = useState<"project_manager" | "support_engineer" | "device_manager" | "platform_admin">("support_engineer");
  const [prvPass, setPrvPass] = useState("Provider@123");
  const [editingStaffId, setEditingStaffId] = useState<string | null>(null);

  // Register company form + Hybrid DB Selection + Company Admin Login
  const [name, setName] = useState("");
  const [industry, setIndustry] = useState("");
  const [contactEmail, setContactEmail] = useState("");
  const [adminName, setAdminName] = useState("");
  const [adminPassword, setAdminPassword] = useState("CompanyAdmin@123");
  const [plan, setPlan] = useState<"starter" | "growth" | "enterprise">("growth");
  const [maxEmployees, setMaxEmployees] = useState(200);
  const [validUntil, setValidUntil] = useState("2027-12-31");

  // Create / Reset Company Admin Login for an existing company
  const [adminTargetTenantId, setAdminTargetTenantId] = useState("");
  const [existingAdminName, setExistingAdminName] = useState("");
  const [existingAdminEmail, setExistingAdminEmail] = useState("");
  const [existingAdminPass, setExistingAdminPass] = useState("CompanyAdmin@123");
  const [dbMode, setDbMode] = useState<"saas_managed" | "company_owned">("saas_managed");
  const [dbProvider, setDbProvider] = useState<CloudDbProviderId>("supabase");
  const [dbHostLabel, setDbHostLabel] = useState("");
  const [dbAccountId, setDbAccountId] = useState("");
  const [dbDatabaseId, setDbDatabaseId] = useState("");
  const [dbProjectUrl, setDbProjectUrl] = useState("");
  const [dbConnectionUri, setDbConnectionUri] = useState("");
  const [dbHost, setDbHost] = useState("");
  const [dbPort, setDbPort] = useState("5432");
  const [dbName, setDbName] = useState("postgres");
  const [dbUser, setDbUser] = useState("");
  const [dbPass, setDbPass] = useState("");
  const [dbSslMode, setDbSslMode] = useState<"require" | "verify-full" | "prefer" | "disable">("require");
  const [dbEndpointUrl, setDbEndpointUrl] = useState("");
  const [dbApiToken, setDbApiToken] = useState("");
  const [registering, setRegistering] = useState(false);
  const { isBusy, runLocked } = useActionLock();
  const [registerMsg, setRegisterMsg] = useState<{
    type: "success" | "error";
    text: string;
    schemaNote?: string;
    sqlScript?: string;
  } | null>(null);

  const activeDbMeta = getCloudProviderMeta(dbProvider);

  function handleProviderChange(nextId: CloudDbProviderId) {
    setDbProvider(nextId);
    const meta = getCloudProviderMeta(nextId);
    if (meta.defaultPort) setDbPort(String(meta.defaultPort));
    if (meta.defaultSslMode) setDbSslMode(meta.defaultSslMode);
  }

  async function load() {
    const [cRes, capRes, stRes] = await Promise.all([
      fetch("/api/provider/companies"),
      fetch("/api/provider/capacity"),
      fetch("/api/provider/staff"),
    ]);
    if (cRes.ok) setCompanies(((await cRes.json()) as { companies: CompanyStatsRow[] }).companies);
    if (capRes.ok) setCapRequests(((await capRes.json()) as { requests: CapacityRequestRow[] }).requests);
    if (stRes.ok) setProviderStaff(((await stRes.json()) as { staff: ProviderStaffRow[] }).staff);
  }

  async function saveProviderStaff(e: React.FormEvent) {
    e.preventDefault();
    const isEdit = Boolean(editingStaffId);
    const res = await fetch("/api/provider/staff", {
      method: isEdit ? "PATCH" : "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        id: editingStaffId ?? undefined,
        fullName: prvName,
        email: prvEmail,
        role: prvRole,
        password: prvPass.trim() || undefined,
      }),
    });
    const json = (await res.json().catch(() => ({}))) as { staffCode?: string; tempPassword?: string; error?: string };
    if (res.ok) {
      setPrvName("");
      setPrvEmail("");
      setPrvRole("support_engineer");
      setPrvPass("Provider@123");
      setEditingStaffId(null);
      setNotice(
        isEdit
          ? "Provider staff updated."
          : `Provider Staff Created: ${json.staffCode} (Password: ${json.tempPassword})`
      );
      load();
    } else {
      setNotice(json.error ?? "Failed to save provider staff.");
    }
  }

  function startEditStaff(st: ProviderStaffRow) {
    setEditingStaffId(st.id);
    setPrvName(st.full_name);
    setPrvEmail(st.email);
    setPrvRole(st.role as typeof prvRole);
    setPrvPass("");
  }

  function cancelEditStaff() {
    setEditingStaffId(null);
    setPrvName("");
    setPrvEmail("");
    setPrvRole("support_engineer");
    setPrvPass("Provider@123");
  }

  async function deleteProviderStaff(st: ProviderStaffRow) {
    if (!window.confirm(`Delete provider staff ${st.full_name} (${st.staff_code})?`)) return;
    const res = await fetch(`/api/provider/staff?id=${encodeURIComponent(st.id)}`, {
      method: "DELETE",
    });
    const json = (await res.json().catch(() => ({}))) as { error?: string };
    if (res.ok) {
      if (editingStaffId === st.id) cancelEditStaff();
      setNotice(`Deleted provider staff ${st.staff_code}.`);
      load();
    } else {
      setNotice(json.error ?? "Failed to delete provider staff.");
    }
  }

  async function toggleProviderStaff(id: string) {
    const res = await fetch("/api/provider/staff", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id }),
    });
    if (!res.ok) {
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      setNotice(json.error ?? "Unable to update staff status.");
    }
    load();
  }

  useEffect(() => {
    load();
  }, []);

  async function registerCompany(e: React.FormEvent) {
    e.preventDefault();
    setNotice(null);
    setRegisterMsg(null);
    setRegistering(true);

    try {
      const payload: Record<string, unknown> = {
        name,
        industry,
        contactEmail,
        adminName: adminName || undefined,
        adminEmail: contactEmail,
        adminPassword: adminPassword || "CompanyAdmin@123",
        subscriptionPlan: plan,
        maxEmployees,
        subscriptionValidUntil: validUntil,
        dbMode,
      };

      if (dbMode === "company_owned") {
        const meta = getCloudProviderMeta(dbProvider);
        payload.dbCredentials = {
          engine: meta.engine,
          cloudProvider: dbProvider,
          hostLabel:
            dbHostLabel.trim() ||
            `${meta.label.split(" ")[0]} · ${dbHost.trim() || name.toLowerCase().replace(/\s+/g, "-")}`,
          accountId: dbAccountId.trim() || undefined,
          databaseId: dbDatabaseId.trim() || undefined,
          projectUrl: dbProjectUrl.trim() || undefined,
          connectionUri: dbConnectionUri.trim() || undefined,
          host: dbHost.trim() || undefined,
          port: dbPort ? Number(dbPort) : meta.defaultPort,
          databaseName: dbName.trim() || undefined,
          username: dbUser.trim() || undefined,
          password: dbPass || undefined,
          sslMode: dbSslMode,
          endpointUrl: dbEndpointUrl.trim() || undefined,
          apiToken: dbApiToken.trim() || undefined,
        };
      }

      const res = await fetch("/api/provider/companies", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = (await res.json().catch(() => ({}))) as {
        tenantCode?: string;
        dbMode?: string;
        companyAdmin?: { employeeCode: string; email: string; tempPassword: string };
        schemaProvisioning?: {
          provisioned: boolean;
          mode: string;
          tablesCreated: number;
          totalTables: number;
          message: string;
          sqlScript?: string;
        } | null;
        error?: string;
      };
      if (res.ok) {
        const okText = `Registered ${json.tenantCode} (${json.dbMode})! Company Admin Login -> Tenant: ${json.tenantCode} | ID: ${json.companyAdmin?.employeeCode} | Email: ${json.companyAdmin?.email} | Password: ${json.companyAdmin?.tempPassword}`;
        setName("");
        setIndustry("");
        setContactEmail("");
        setAdminName("");
        setDbApiToken("");
        setDbPass("");
        setDbConnectionUri("");
        setNotice(okText);
        setRegisterMsg({
          type: "success",
          text: okText,
          schemaNote: json.schemaProvisioning?.message,
          sqlScript: json.schemaProvisioning?.sqlScript,
        });
        load();
      } else {
        const errText = json.error ?? `Failed to register company (HTTP ${res.status}).`;
        setNotice(errText);
        setRegisterMsg({ type: "error", text: errText });
      }
    } catch (err) {
      const errText = err instanceof Error ? err.message : "Network error while validating database connection.";
      setNotice(errText);
      setRegisterMsg({ type: "error", text: errText });
    } finally {
      setRegistering(false);
    }
  }

  async function provisionCompanyAdmin(e: React.FormEvent) {
    e.preventDefault();
    setNotice(null);
    const res = await fetch("/api/provider/companies/admin", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        tenantId: adminTargetTenantId,
        fullName: existingAdminName,
        email: existingAdminEmail,
        tempPassword: existingAdminPass,
      }),
    });
    const json = (await res.json()) as {
      mode?: string;
      tenantCode?: string;
      employeeCode?: string;
      email?: string;
      tempPassword?: string;
      error?: string;
    };
    if (res.ok) {
      setExistingAdminName("");
      setExistingAdminEmail("");
      setNotice(
        `Company Admin ${json.mode === "reset" ? "password reset" : "login created"}! Share with client -> Tenant: ${json.tenantCode} | ID: ${json.employeeCode} | Email: ${json.email} | Temp Password: ${json.tempPassword}`
      );
      load();
    } else {
      setNotice(json.error ?? "Failed to provision Company Admin login.");
    }
  }

  async function updateLimit(id: string) {
    const val = Number(limitDrafts[id]);
    if (!Number.isInteger(val) || val < 1) return;
    await runLocked(`limit-${id}`, async () => {
      await fetch("/api/provider/companies", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, maxEmployees: val }),
      });
      setNotice(`Updated employee limit to ${val} (existing records preserved).`);
      await load();
    });
  }

  async function updateStatus(id: string, status: "active" | "suspended") {
    await runLocked(`status-${id}`, async () => {
      await fetch("/api/provider/companies", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, status }),
      });
      setNotice(`Company status changed to ${status}.`);
      await load();
    });
  }

  async function runDbAction(
    tenantId: string,
    action: "health_check" | "reconcile_usage" | "sync_to_company_db"
  ) {
    await runLocked(`${action}-${tenantId}`, async () => {
      const res = await fetch("/api/provider/databases", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, tenantId }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        connectionStatus?: string;
        latencyMs?: number;
        reconciledCount?: number;
        retriedEvents?: number;
        syncedCounts?: Record<string, number>;
        errors?: string[];
      };
      if (action === "sync_to_company_db") {
        const counts = json.syncedCounts
          ? Object.entries(json.syncedCounts)
              .map(([k, v]) => `${k}: ${v}`)
              .join(", ")
          : "";
        setNotice(
          res.ok
            ? `Synced records to Company DB! (${counts})`
            : `Sync warning (${counts}): ${json.errors?.join(" | ") ?? "Check Supabase tables / API key permissions."}`
        );
        await load();
        return;
      }
      if (res.ok) {
        setNotice(
          action === "health_check"
            ? `DB Health: ${json.connectionStatus} (${json.latencyMs}ms)`
            : `Reconciled ${json.reconciledCount} employee usage records (${json.retriedEvents} failed syncs recovered).`
        );
        await load();
      }
    });
  }

  async function decideCapacity(id: string, action: "approve" | "reject") {
    const res = await fetch("/api/provider/capacity", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, action }),
    });
    if (res.ok) {
      setNotice(`Capacity request ${action}d.`);
      load();
    }
  }

  const totalRegistered = companies.reduce((s, c) => s + c.total_employees, 0);
  const totalBiometric = companies.reduce((s, c) => s + c.biometric_enrolled, 0);
  const companyOwnedCount = companies.filter((c) => c.db_mode === "company_owned").length;
  const saasManagedCount = companies.filter((c) => c.db_mode === "saas_managed").length;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">
          SaaS Platform Admin — Hybrid DB &amp; Usage Registry
        </h1>
        <p className="text-[13px] text-slate-500">
          Centralized company registration (Company-Owned or SaaS-Managed DB), mandatory employee &amp; biometric usage tracking (zero PII), and capacity governance.
        </p>
      </div>

      {notice && (
        <div className="rounded-xl border border-sky-200 bg-sky-50 px-4 py-2.5 text-[13px] font-medium text-[#071F45]">
          {notice}
        </div>
      )}

      {/* Platform Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <Kpi label="Total Companies" value={companies.length} />
        <Kpi label="Company-Owned DB" value={companyOwnedCount} accent="text-purple-700" />
        <Kpi label="SaaS-Managed DB" value={saasManagedCount} accent="text-[#057B95]" />
        <Kpi label="Registered Staff" value={totalRegistered} accent="text-slate-900" />
        <Kpi label="Biometric Enrolled" value={totalBiometric} accent="text-emerald-700" />
      </div>

      {/* Mandatory Provider Dashboard — Company Employee Usage & Capacity Table */}
      <div className="rounded-2xl border border-slate-200 bg-white overflow-x-auto">
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h2 className="font-bold text-[15px] text-slate-900">
              Company Employee Enrollment, Biometric &amp; Capacity Statistics
            </h2>
            <p className="text-xs text-slate-500">
              Aggregated from minimal usage registry across both Company-Owned &amp; SaaS-Managed databases. No private employee records exposed.
            </p>
          </div>
        </div>
        <table className="w-full text-[12.5px] text-left">
          <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
            <tr>
              <th className="px-4 py-2.5">Company / Tenant ID</th>
              <th className="px-4 py-2.5">Database Mode &amp; Health</th>
              <th className="px-4 py-2.5">Registered (Act / Inact)</th>
              <th className="px-4 py-2.5">Biometric (Yes / No)</th>
              <th className="px-4 py-2.5">Capacity &amp; Utilization</th>
              <th className="px-4 py-2.5">Limit Control</th>
              <th className="px-4 py-2.5 text-right">Sync &amp; Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            {companies.map((c) => (
              <tr key={c.id}>
                <td className="px-4 py-3">
                  <div className="font-bold text-slate-900">{c.name}</div>
                  <div className="text-[11px] font-mono text-[#057B95]">
                    {c.tenant_code} · <span className="uppercase text-slate-500">{c.subscription_plan}</span> · {c.status}
                  </div>
                </td>
                <td className="px-4 py-3">
                  <span
                    className={`inline-block px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                      c.db_mode === "company_owned"
                        ? "bg-purple-50 text-purple-800 border border-purple-200"
                        : "bg-sky-50 text-sky-800 border border-sky-200"
                    }`}
                  >
                    {c.db_mode === "company_owned" ? "Company-Owned" : "SaaS-Managed"}
                  </span>
                  <div className="text-[11px] text-slate-500 mt-0.5 font-mono">
                    {c.connection_status} · {c.health_latency_ms}ms · {c.backup_status}
                  </div>
                </td>
                <td className="px-4 py-3 tabular-nums">
                  <div className="font-bold text-slate-900">{c.total_employees}</div>
                  <div className="text-[11px] text-slate-500">
                    <span className="text-emerald-700 font-semibold">{c.active_employees}</span> /{" "}
                    <span>{c.inactive_employees}</span>
                  </div>
                </td>
                <td className="px-4 py-3 tabular-nums">
                  <span className="font-bold text-emerald-700">{c.biometric_enrolled}</span>
                  <span className="text-slate-400"> / </span>
                  <span className="font-semibold text-amber-700">{c.not_biometric_enrolled}</span>
                </td>
                <td className="px-4 py-3 min-w-[165px]">
                  <div className="flex justify-between text-[11px] font-semibold mb-1">
                    <span>
                      {c.total_employees} / {c.max_employees} ({c.utilization_pct}%)
                    </span>
                    <span
                      className={
                        c.alert_level === "limit_reached"
                          ? "text-rose-700"
                          : c.alert_level === "warning"
                            ? "text-amber-700"
                            : "text-emerald-700"
                      }
                    >
                      {c.remaining_capacity} left
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
                    <div
                      className={`h-full rounded-full ${
                        c.alert_level === "limit_reached"
                          ? "bg-rose-600"
                          : c.alert_level === "warning"
                            ? "bg-amber-500"
                            : "bg-[#057B95]"
                      }`}
                      style={{ width: `${Math.min(100, c.utilization_pct)}%` }}
                    />
                  </div>
                </td>
                <td className="px-4 py-3">
                  <div className="flex gap-1">
                    <input
                      type="number"
                      min={1}
                      placeholder={String(c.max_employees)}
                      value={limitDrafts[c.id] ?? ""}
                      onChange={(e) => setLimitDrafts((p) => ({ ...p, [c.id]: e.target.value }))}
                      className="w-16 h-7 rounded border border-slate-200 px-1.5 text-xs"
                    />
                    <button
                      type="button"
                      disabled={isBusy(`limit-${c.id}`)}
                      onClick={() => updateLimit(c.id)}
                      className="inline-flex items-center justify-center min-w-[38px] px-2 h-7 rounded bg-slate-900 text-white text-[11px] font-semibold disabled:opacity-75"
                    >
                      {isBusy(`limit-${c.id}`) ? <BtnSpinner /> : "Set"}
                    </button>
                  </div>
                </td>
                <td className="px-4 py-3 text-right space-x-1.5 whitespace-nowrap">
                  <button
                    type="button"
                    disabled={isBusy(`health_check-${c.id}`)}
                    onClick={() => runDbAction(c.id, "health_check")}
                    className="inline-flex items-center justify-center min-w-[58px] px-2 py-1 rounded bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-semibold disabled:opacity-75"
                  >
                    {isBusy(`health_check-${c.id}`) ? <BtnSpinner /> : "Ping DB"}
                  </button>
                  <button
                    type="button"
                    disabled={isBusy(`reconcile_usage-${c.id}`)}
                    onClick={() => runDbAction(c.id, "reconcile_usage")}
                    className="inline-flex items-center justify-center min-w-[66px] px-2 py-1 rounded bg-sky-50 hover:bg-sky-100 text-[#057B95] text-[11px] font-semibold disabled:opacity-75"
                  >
                    {isBusy(`reconcile_usage-${c.id}`) ? <BtnSpinner /> : "Reconcile"}
                  </button>
                  {c.db_mode === "company_owned" && (
                    <button
                      type="button"
                      disabled={isBusy(`sync_to_company_db-${c.id}`)}
                      onClick={() => runDbAction(c.id, "sync_to_company_db")}
                      className="inline-flex items-center justify-center min-w-[58px] px-2 py-1 rounded bg-purple-100 hover:bg-purple-200 text-purple-800 text-[11px] font-semibold disabled:opacity-75"
                    >
                      {isBusy(`sync_to_company_db-${c.id}`) ? <BtnSpinner /> : "Sync DB"}
                    </button>
                  )}
                  {c.status === "active" ? (
                    <button
                      type="button"
                      disabled={isBusy(`status-${c.id}`)}
                      onClick={() => updateStatus(c.id, "suspended")}
                      className="inline-flex items-center justify-center min-w-[60px] px-2 py-1 rounded bg-rose-50 text-rose-700 text-[11px] font-semibold disabled:opacity-75"
                    >
                      {isBusy(`status-${c.id}`) ? <BtnSpinner /> : "Suspend"}
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={isBusy(`status-${c.id}`)}
                      onClick={() => updateStatus(c.id, "active")}
                      className="inline-flex items-center justify-center min-w-[60px] px-2 py-1 rounded bg-emerald-50 text-emerald-700 text-[11px] font-semibold disabled:opacity-75"
                    >
                      {isBusy(`status-${c.id}`) ? <BtnSpinner /> : "Activate"}
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Register New Company with Hybrid Database Option */}
      <form onSubmit={registerCompany} className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-bold text-[15px]">Register Subscribed Company &amp; Select Database Mode</h2>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setDbMode("saas_managed")}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold border ${
                dbMode === "saas_managed"
                  ? "bg-[#057B95] text-white border-[#057B95]"
                  : "bg-white text-slate-600 border-slate-200"
              }`}
            >
              Option B: SaaS-Managed DB
            </button>
            <button
              type="button"
              onClick={() => setDbMode("company_owned")}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold border ${
                dbMode === "company_owned"
                  ? "bg-purple-700 text-white border-purple-700"
                  : "bg-white text-slate-600 border-slate-200"
              }`}
            >
              Option A: Company-Owned DB
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
          <input required value={name} onChange={(e) => setName(e.target.value)} placeholder="Company Name" className="h-10 rounded-lg border border-slate-200 px-3 text-[13px]" />
          <input value={industry} onChange={(e) => setIndustry(e.target.value)} placeholder="Industry" className="h-10 rounded-lg border border-slate-200 px-3 text-[13px]" />
          <select value={plan} onChange={(e) => setPlan(e.target.value as "starter" | "growth" | "enterprise")} className="h-10 rounded-lg border border-slate-200 px-3 text-[13px]">
            <option value="starter">Starter Plan</option>
            <option value="growth">Growth Plan</option>
            <option value="enterprise">Enterprise Plan</option>
          </select>
          <div className="grid grid-cols-2 gap-2">
            <input type="number" min={1} value={maxEmployees} onChange={(e) => setMaxEmployees(Number(e.target.value))} placeholder="Seat Limit" className="h-10 rounded-lg border border-slate-200 px-3 text-[13px]" />
            <input type="date" value={validUntil} onChange={(e) => setValidUntil(e.target.value)} className="h-10 rounded-lg border border-slate-200 px-2 text-[12px]" />
          </div>
        </div>

        <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3.5 space-y-2">
          <p className="text-xs font-bold text-[#071F45]">
            Initial Company Admin Login (Client uses this to log in &amp; create their own HR, Managers &amp; Employees)
          </p>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <input value={adminName} onChange={(e) => setAdminName(e.target.value)} placeholder="Company Admin Full Name" className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-[13px]" />
            <input required type="email" value={contactEmail} onChange={(e) => setContactEmail(e.target.value)} placeholder="Company Admin Email" className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-[13px]" />
            <input required minLength={8} value={adminPassword} onChange={(e) => setAdminPassword(e.target.value)} placeholder="Temp Password (min 8 chars)" className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-[13px] font-mono" />
          </div>
        </div>

        {dbMode === "company_owned" && (
          <div className="rounded-xl border border-purple-200 bg-purple-50/50 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-xs font-bold text-purple-950">
                  Company-Owned Cloud Database Connection (AES-256-GCM Encrypted)
                </p>
                <p className="text-[11px] text-purple-800/90 mt-0.5">{activeDbMeta.helperText}</p>
              </div>
              <span className="rounded-full bg-purple-100 px-2.5 py-0.5 text-[10.5px] font-semibold text-purple-800">
                {activeDbMeta.group}
              </span>
            </div>

            {/* Row 1: Cloud Provider Dropdown + Host Label + SSL Mode */}
            <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
              <div className="md:col-span-2">
                <label className="block text-[11px] font-semibold text-purple-900 mb-1">
                  Cloud Database Provider
                </label>
                <select
                  value={dbProvider}
                  onChange={(e) => handleProviderChange(e.target.value as CloudDbProviderId)}
                  className="w-full h-9 rounded-lg border border-purple-200 bg-white px-2.5 text-xs font-semibold text-[#071F45]"
                >
                  <optgroup label="Cloud PostgreSQL Providers">
                    {CLOUD_DB_PROVIDERS.filter((p) => p.group === "Cloud PostgreSQL").map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.label}
                      </option>
                    ))}
                  </optgroup>
                  <optgroup label="Edge & SQLite Cloud">
                    {CLOUD_DB_PROVIDERS.filter((p) => p.group === "Edge & SQLite").map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.label}
                      </option>
                    ))}
                  </optgroup>
                  <optgroup label="Custom / Self-Hosted">
                    {CLOUD_DB_PROVIDERS.filter((p) => p.group === "Custom").map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.label}
                      </option>
                    ))}
                  </optgroup>
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-purple-900 mb-1">
                  Connection Label
                </label>
                <input
                  value={dbHostLabel}
                  onChange={(e) => setDbHostLabel(e.target.value)}
                  placeholder={`e.g. ${activeDbMeta.label.split(" ")[0]} Prod DB`}
                  className="w-full h-9 rounded-lg border border-purple-200 bg-white px-2.5 text-xs"
                />
              </div>

              {activeDbMeta.inputMode !== "cloudflare_d1" && activeDbMeta.inputMode !== "turso" && (
                <div>
                  <label className="block text-[11px] font-semibold text-purple-900 mb-1">
                    SSL Mode
                  </label>
                  <select
                    value={dbSslMode}
                    onChange={(e) => setDbSslMode(e.target.value as typeof dbSslMode)}
                    className="w-full h-9 rounded-lg border border-purple-200 bg-white px-2.5 text-xs"
                  >
                    <option value="require">require (Recommended)</option>
                    <option value="verify-full">verify-full (Strict CA)</option>
                    <option value="prefer">prefer</option>
                    <option value="disable">disable (Private VPC only)</option>
                  </select>
                </div>
              )}
            </div>

            {/* Row 2: Dynamic Provider-Specific Connection Fields */}
            {activeDbMeta.inputMode === "cloudflare_d1" && (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <input required value={dbAccountId} onChange={(e) => setDbAccountId(e.target.value)} placeholder="Cloudflare Account ID" className="h-9 rounded-lg border border-purple-200 bg-white px-2.5 text-xs font-mono" />
                <input required value={dbDatabaseId} onChange={(e) => setDbDatabaseId(e.target.value)} placeholder="Cloudflare D1 Database UUID" className="h-9 rounded-lg border border-purple-200 bg-white px-2.5 text-xs font-mono" />
                <input required type="password" value={dbApiToken} onChange={(e) => setDbApiToken(e.target.value)} placeholder="Cloudflare D1 API Token" className="h-9 rounded-lg border border-purple-200 bg-white px-2.5 text-xs font-mono" />
              </div>
            )}

            {activeDbMeta.inputMode === "supabase" && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <input value={dbProjectUrl} onChange={(e) => setDbProjectUrl(e.target.value)} placeholder="Project URL (https://<ref>.supabase.co)" className="h-9 rounded-lg border border-purple-200 bg-white px-2.5 text-xs font-mono" />
                <input type="password" value={dbApiToken} onChange={(e) => setDbApiToken(e.target.value)} placeholder="Service Role Key / Anon Key (eyJ...)" className="h-9 rounded-lg border border-purple-200 bg-white px-2.5 text-xs font-mono" />
                <input value={dbConnectionUri} onChange={(e) => setDbConnectionUri(e.target.value)} placeholder={activeDbMeta.uriPlaceholder} className="md:col-span-2 h-9 rounded-lg border border-purple-200 bg-white px-2.5 text-xs font-mono" />
              </div>
            )}

            {activeDbMeta.inputMode === "uri_only" && (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <input required value={dbConnectionUri} onChange={(e) => setDbConnectionUri(e.target.value)} placeholder={activeDbMeta.uriPlaceholder} className="md:col-span-2 h-9 rounded-lg border border-purple-200 bg-white px-2.5 text-xs font-mono" />
                <input value={dbEndpointUrl} onChange={(e) => setDbEndpointUrl(e.target.value)} placeholder="Optional HTTPS SQL Proxy URL" className="h-9 rounded-lg border border-purple-200 bg-white px-2.5 text-xs font-mono" />
              </div>
            )}

            {activeDbMeta.inputMode === "host_port_creds" && (
              <div className="grid grid-cols-1 md:grid-cols-6 gap-2.5">
                <input required value={dbHost} onChange={(e) => setDbHost(e.target.value)} placeholder={activeDbMeta.hostPlaceholder} className="md:col-span-2 h-9 rounded-lg border border-purple-200 bg-white px-2.5 text-xs font-mono" />
                <input required type="number" value={dbPort} onChange={(e) => setDbPort(e.target.value)} placeholder="Port (5432)" className="h-9 rounded-lg border border-purple-200 bg-white px-2.5 text-xs font-mono" />
                <input required value={dbName} onChange={(e) => setDbName(e.target.value)} placeholder="Database Name" className="h-9 rounded-lg border border-purple-200 bg-white px-2.5 text-xs font-mono" />
                <input required value={dbUser} onChange={(e) => setDbUser(e.target.value)} placeholder="Username" className="h-9 rounded-lg border border-purple-200 bg-white px-2.5 text-xs font-mono" />
                <input required type="password" value={dbPass} onChange={(e) => setDbPass(e.target.value)} placeholder="Password" className="h-9 rounded-lg border border-purple-200 bg-white px-2.5 text-xs font-mono" />
              </div>
            )}

            {activeDbMeta.inputMode === "turso" && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <input required value={dbEndpointUrl} onChange={(e) => setDbEndpointUrl(e.target.value)} placeholder="Database URL (https://<db>-<org>.turso.io or libsql://...)" className="h-9 rounded-lg border border-purple-200 bg-white px-2.5 text-xs font-mono" />
                <input required type="password" value={dbApiToken} onChange={(e) => setDbApiToken(e.target.value)} placeholder="Turso Auth Token" className="h-9 rounded-lg border border-purple-200 bg-white px-2.5 text-xs font-mono" />
              </div>
            )}

            {activeDbMeta.inputMode === "custom" && (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <input value={dbEndpointUrl} onChange={(e) => setDbEndpointUrl(e.target.value)} placeholder="HTTPS SQL Bridge URL (https://...)" className="h-9 rounded-lg border border-purple-200 bg-white px-2.5 text-xs font-mono" />
                <input value={dbConnectionUri} onChange={(e) => setDbConnectionUri(e.target.value)} placeholder="OR postgresql://user:pass@host:5432/db" className="h-9 rounded-lg border border-purple-200 bg-white px-2.5 text-xs font-mono" />
                <input type="password" value={dbApiToken} onChange={(e) => setDbApiToken(e.target.value)} placeholder="Bearer Token / Secret" className="h-9 rounded-lg border border-purple-200 bg-white px-2.5 text-xs font-mono" />
              </div>
            )}
          </div>
        )}

        {registerMsg && (
          <div
            role="alert"
            className={`rounded-xl border px-4 py-3 text-xs space-y-2 ${
              registerMsg.type === "success"
                ? "border-emerald-200 bg-emerald-50 text-emerald-900"
                : "border-rose-200 bg-rose-50 text-rose-700"
            }`}
          >
            <p className="font-semibold">{registerMsg.text}</p>
            {registerMsg.schemaNote && (
              <p className="text-[11.5px] font-medium opacity-90">{registerMsg.schemaNote}</p>
            )}
            {registerMsg.sqlScript && (
              <div className="pt-1 space-y-1.5">
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(registerMsg.sqlScript!);
                    setNotice("Copied 22-table PostgreSQL schema SQL to clipboard!");
                  }}
                  className="px-3 py-1.5 rounded-lg bg-[#071F45] text-white text-[11px] font-semibold"
                >
                  Copy 22-Table PostgreSQL SQL Script
                </button>
                <pre className="max-h-40 overflow-auto rounded-lg bg-slate-900 text-slate-100 p-2.5 text-[10.5px] font-mono">
                  {registerMsg.sqlScript}
                </pre>
              </div>
            )}
          </div>
        )}

        <button
          type="submit"
          disabled={registering}
          className="px-5 h-10 rounded-lg bg-[#057B95] hover:bg-[#04667C] disabled:opacity-60 text-white text-[13px] font-semibold"
        >
          {registering
            ? "Validating Connection & Registering..."
            : dbMode === "company_owned"
              ? "Validate Connection & Register Company"
              : "Provision SaaS-Managed Tenant & Register"}
        </button>
      </form>

      {/* Create or Reset Company Admin Login for Existing Companies */}
      <form onSubmit={provisionCompanyAdmin} className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3">
        <div>
          <h2 className="font-bold text-[15px] text-[#071F45]">
            Create / Reset Company Admin Login (Existing Tenant)
          </h2>
          <p className="text-xs text-slate-500">
            SaaS Control Panel provisions only the Company Super Admin login. Once logged into Customer CRM, the Company Admin creates HR, Department Managers, and Employees.
          </p>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
          <select required value={adminTargetTenantId} onChange={(e) => setAdminTargetTenantId(e.target.value)} className="h-10 rounded-lg border border-slate-200 px-3 text-[13px]">
            <option value="">Select Company...</option>
            {companies.map((c) => (
              <option key={c.id} value={c.id}>{c.tenant_code} — {c.name}</option>
            ))}
          </select>
          <input value={existingAdminName} onChange={(e) => setExistingAdminName(e.target.value)} placeholder="Company Admin Name" className="h-10 rounded-lg border border-slate-200 px-3 text-[13px]" />
          <input required type="email" value={existingAdminEmail} onChange={(e) => setExistingAdminEmail(e.target.value)} placeholder="Company Admin Email" className="h-10 rounded-lg border border-slate-200 px-3 text-[13px]" />
          <input required minLength={8} value={existingAdminPass} onChange={(e) => setExistingAdminPass(e.target.value)} placeholder="Temp Password (min 8 chars)" className="h-10 rounded-lg border border-slate-200 px-3 text-[13px] font-mono" />
        </div>
        <button type="submit" className="px-5 h-10 rounded-lg bg-[#071F45] hover:bg-[#054F6B] text-white text-[13px] font-semibold">
          Create / Reset Company Admin Login
        </button>
      </form>

      {/* Provider Staff Management */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="font-bold text-[15px] text-[#071F45]">Provider Admin Portal Staff</h2>
            <p className="text-xs text-slate-500">Create and manage SaaS Platform Admin, Project Manager, Support &amp; Maintenance, and Device Management accounts.</p>
          </div>
          {editingStaffId && (
            <button
              type="button"
              onClick={cancelEditStaff}
              className="text-xs font-semibold text-slate-500 hover:text-[#071F45]"
            >
              Cancel Edit
            </button>
          )}
        </div>
        <form onSubmit={saveProviderStaff} className="grid grid-cols-1 md:grid-cols-5 gap-2.5">
          <input required value={prvName} onChange={(e) => setPrvName(e.target.value)} placeholder="Staff Name" className="h-9 rounded-lg border border-slate-200 px-3 text-xs" />
          <input required type="email" value={prvEmail} onChange={(e) => setPrvEmail(e.target.value)} placeholder="Staff Email" className="h-9 rounded-lg border border-slate-200 px-3 text-xs" />
          <select value={prvRole} onChange={(e) => setPrvRole(e.target.value as typeof prvRole)} className="h-9 rounded-lg border border-slate-200 px-2.5 text-xs">
            <option value="project_manager">CRM Project Manager</option>
            <option value="support_engineer">Support &amp; Maintenance</option>
            <option value="device_manager">Device Management</option>
            <option value="platform_admin">SaaS Platform Admin</option>
          </select>
          <input
            required={!editingStaffId}
            minLength={prvPass.length > 0 ? 8 : undefined}
            value={prvPass}
            onChange={(e) => setPrvPass(e.target.value)}
            placeholder={editingStaffId ? "New Password (optional)" : "Password"}
            className="h-9 rounded-lg border border-slate-200 px-3 text-xs font-mono"
          />
          <button type="submit" className="h-9 rounded-lg bg-[#057B95] hover:bg-[#04667C] text-white text-xs font-semibold">
            {editingStaffId ? "Update Staff" : "Add Staff"}
          </button>
        </form>
        <div className="divide-y divide-slate-100 text-xs">
          {providerStaff.map((st) => (
            <div key={st.id} className="py-2 flex flex-wrap justify-between items-center gap-2">
              <div>
                <span className="font-mono font-bold text-[#057B95] mr-2">{st.staff_code}</span>
                <span className="font-semibold text-[#071F45]">{st.full_name}</span>
                <span className="text-slate-500 ml-2">({st.email} · {st.role.replace("_", " ")})</span>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => toggleProviderStaff(st.id)}
                  className={`px-2.5 py-1 rounded text-[11px] font-semibold ${st.is_active ? "bg-emerald-50 text-emerald-700" : "bg-rose-50 text-rose-700"}`}
                >
                  {st.is_active ? "Active" : "Inactive"}
                </button>
                <button
                  type="button"
                  onClick={() => startEditStaff(st)}
                  className="px-2.5 py-1 rounded border border-slate-200 hover:bg-slate-50 text-[11px] font-semibold text-[#071F45]"
                >
                  Edit
                </button>
                <button
                  type="button"
                  onClick={() => deleteProviderStaff(st)}
                  className="px-2.5 py-1 rounded border border-rose-200 bg-rose-50 hover:bg-rose-100 text-[11px] font-semibold text-rose-700"
                >
                  Delete
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Capacity Increase Requests Queue */}
      {capRequests.length > 0 && (
        <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3">
          <h2 className="font-bold text-[15px]">Company Employee Capacity Increase Requests</h2>
          {capRequests.map((r) => (
            <div key={r.id} className="rounded-xl border border-slate-200 p-3.5 flex flex-wrap justify-between items-center gap-3 text-[13px]">
              <div>
                <p className="font-semibold">
                  {r.company_name} <span className="font-mono text-xs text-[#057B95]">({r.tenant_code})</span>:{" "}
                  {r.current_limit} → <strong className="text-emerald-700">{r.requested_limit} seats</strong>
                </p>
                <p className="text-xs text-slate-500">{r.reason}</p>
              </div>
              {r.status === "pending" ? (
                <div className="flex gap-2">
                  <button type="button" onClick={() => decideCapacity(r.id, "approve")} className="px-3 py-1.5 rounded-lg bg-[#057B95] text-white text-xs font-semibold">Approve</button>
                  <button type="button" onClick={() => decideCapacity(r.id, "reject")} className="px-3 py-1.5 rounded-lg bg-rose-50 text-rose-700 border border-rose-200 text-xs font-semibold">Reject</button>
                </div>
              ) : (
                <span className="px-2.5 py-1 rounded-full bg-slate-100 text-xs font-semibold capitalize">{r.status}</span>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function BtnSpinner() {
  return (
    <svg
      className="h-3 w-3 animate-spin"
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
    >
      <circle
        className="opacity-25"
        cx="12"
        cy="12"
        r="10"
        stroke="currentColor"
        strokeWidth="4"
      />
      <path
        className="opacity-85"
        fill="currentColor"
        d="M4 12a8 8 0 018-8v3a5 5 0 00-5 5H4z"
      />
    </svg>
  );
}

function Kpi({ label, value, accent = "text-slate-900" }: { label: string; value: number; accent?: string }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4">
      <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">{label}</p>
      <p className={`mt-1 text-2xl font-bold tabular-nums ${accent}`}>{value}</p>
    </div>
  );
}
