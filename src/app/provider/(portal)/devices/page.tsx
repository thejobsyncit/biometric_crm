"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

interface DeviceRow {
  id: string;
  serial_number: string;
  device_name: string;
  location_label: string | null;
  manufacturer: string;
  tenant_id: string | null;
  tenant_code: string | null;
  company_name: string | null;
  auth_status: string;
  sync_status: string;
  last_heartbeat_at: string | null;
  last_error: string | null;
}

interface CompanyOption {
  id: string;
  tenant_code: string;
  name: string;
  industry?: string | null;
  contact_email?: string;
  contact_phone?: string | null;
  status?: string;
  subscription_plan?: string;
  subscription_status?: string;
  subscription_valid_until?: string;
  total_employees?: number;
  max_employees?: number;
  biometric_enrolled?: number;
  authorized_devices?: number;
  admin_code?: string | null;
  admin_name?: string | null;
  admin_email?: string | null;
}

interface SyncLogRow {
  id: string;
  serial_number: string;
  event_type: string;
  status: string;
  records_processed: number;
  error_message: string | null;
  created_at: string;
}

export default function ProviderDeviceManagementPage() {
  const [devices, setDevices] = useState<DeviceRow[]>([]);
  const [companies, setCompanies] = useState<CompanyOption[]>([]);
  const [syncLogs, setSyncLogs] = useState<SyncLogRow[]>([]);
  const [selectedTenantId, setSelectedTenantId] = useState<string>("");
  const [notice, setNotice] = useState<string | null>(null);
  const [issuedToken, setIssuedToken] = useState<string | null>(null);

  const [serialNumber, setSerialNumber] = useState("");
  const [deviceName, setDeviceName] = useState("");
  const [locationLabel, setLocationLabel] = useState("");
  const [manufacturer, setManufacturer] = useState("generic");
  const [tenantId, setTenantId] = useState("");

  async function load() {
    const [devRes, compRes] = await Promise.all([
      fetch("/api/provider/devices", { cache: "no-store" }),
      fetch("/api/provider/companies", { cache: "no-store" }),
    ]);

    if (devRes.ok) {
      const json = (await devRes.json()) as {
        devices: DeviceRow[];
        companies: CompanyOption[];
        syncLogs: SyncLogRow[];
      };
      setDevices(json.devices ?? []);
      setSyncLogs(json.syncLogs ?? []);
      if (!compRes.ok) {
        setCompanies(json.companies ?? []);
      }
    }

    if (compRes.ok) {
      const compJson = (await compRes.json()) as { companies: CompanyOption[] };
      setCompanies(compJson.companies ?? []);
    }
  }

  useEffect(() => {
    const paramTenantId = new URLSearchParams(window.location.search).get("tenantId") ?? "";
    if (paramTenantId) {
      setSelectedTenantId(paramTenantId);
      setTenantId(paramTenantId);
    }
    load();
  }, []);

  async function registerDevice(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/provider/devices", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        serialNumber,
        deviceName,
        locationLabel,
        manufacturer,
        tenantId: tenantId || null,
      }),
    });
    const json = (await res.json()) as { serialNumber?: string; deviceToken?: string; error?: string };
    if (res.ok) {
      setSerialNumber("");
      setDeviceName("");
      setLocationLabel("");
      setIssuedToken(json.deviceToken ?? null);
      setNotice(`Device ${json.serialNumber} authorized! Save Device Auth Token (shown once): ${json.deviceToken}`);
      load();
    } else {
      setIssuedToken(null);
      setNotice(json.error ?? "Failed to register device.");
    }
  }

  async function actOnDevice(
    id: string,
    action: "authorize" | "revoke" | "transfer" | "rotate_token",
    targetTenantId?: string
  ) {
    const res = await fetch("/api/provider/devices", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, action, tenantId: targetTenantId ?? null }),
    });
    const json = (await res.json().catch(() => ({}))) as { deviceToken?: string; error?: string };
    if (res.ok && json.deviceToken) {
      setIssuedToken(json.deviceToken);
      setNotice(`New Device Auth Token generated (shown once): ${json.deviceToken}`);
    } else {
      setIssuedToken(null);
      setNotice(res.ok ? `Device ${action}d successfully.` : (json.error ?? "Action failed."));
    }
    load();
  }

  const selectedCompany = companies.find((c) => c.id === selectedTenantId) ?? null;

  const visibleDevices = selectedTenantId
    ? devices.filter((d) => d.tenant_id === selectedTenantId)
    : devices;

  const visibleSerials = new Set(visibleDevices.map((d) => d.serial_number));
  const visibleLogs = selectedTenantId
    ? syncLogs.filter((l) => visibleSerials.has(l.serial_number))
    : syncLogs;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Centralized Biometric Device Management</h1>
          <p className="text-[13px] text-slate-500">
            Register, authorize, revoke, and assign biometric hardware terminals across subscribed companies without accessing private employee biometric templates.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <select
            value={selectedTenantId}
            onChange={(e) => {
              const next = e.target.value;
              setSelectedTenantId(next);
              setTenantId(next);
            }}
            className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-[12px] font-medium text-[#071F45]"
          >
            <option value="">All Companies ({devices.length} devices)</option>
            {companies.map((c) => (
              <option key={c.id} value={c.id}>
                {c.tenant_code} — {c.name}
              </option>
            ))}
          </select>
          {selectedTenantId && (
            <button
              type="button"
              onClick={() => {
                setSelectedTenantId("");
                setTenantId("");
              }}
              className="h-9 px-3 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-[12px] font-semibold text-slate-700"
            >
              Show All
            </button>
          )}
        </div>
      </div>

      {/* Selected Company Full Details Card */}
      {selectedCompany && (
        <div className="rounded-2xl border border-[#057B95]/30 bg-[#057B95]/[0.04] p-5 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#057B95]/15 pb-3">
            <div>
              <div className="flex items-center gap-2">
                <span className="font-mono text-xs font-bold text-[#057B95]">
                  {selectedCompany.tenant_code}
                </span>
                <span className="px-2 py-0.5 rounded-full bg-white border border-slate-200 text-[11px] font-semibold capitalize text-[#071F45]">
                  {selectedCompany.status ?? "active"}
                </span>
                {selectedCompany.subscription_plan && (
                  <span className="px-2 py-0.5 rounded bg-[#071F45] text-white text-[10px] font-bold uppercase">
                    {selectedCompany.subscription_plan}
                  </span>
                )}
              </div>
              <h2 className="text-[18px] font-bold text-[#071F45] mt-1">
                {selectedCompany.name}
              </h2>
              <p className="text-[12px] text-slate-600">
                {selectedCompany.industry || "General"} • {selectedCompany.contact_email ?? "—"}
                {selectedCompany.contact_phone ? ` • ${selectedCompany.contact_phone}` : ""}
              </p>
              {selectedCompany.admin_code && (
                <p className="text-[12px] text-[#071F45] mt-1">
                  Super Admin: <span className="font-semibold">{selectedCompany.admin_name}</span>{" "}
                  <span className="font-mono text-[#057B95] font-semibold">({selectedCompany.admin_code})</span>{" "}
                  • {selectedCompany.admin_email}
                </p>
              )}
            </div>
            <Link
              href="/provider/companies"
              className="text-[12px] font-semibold text-[#057B95] hover:underline"
            >
              ← Back to Company Details
            </Link>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-[12px]">
            <div className="rounded-xl bg-white border border-slate-200 p-3">
              <p className="text-[10px] font-semibold uppercase text-slate-400">Company Terminals</p>
              <p className="text-[18px] font-bold text-[#071F45] mt-0.5 tabular-nums">
                {visibleDevices.length}
              </p>
            </div>
            <div className="rounded-xl bg-white border border-slate-200 p-3">
              <p className="text-[10px] font-semibold uppercase text-slate-400">Employee Seats</p>
              <p className="text-[18px] font-bold text-[#071F45] mt-0.5 tabular-nums">
                {selectedCompany.total_employees ?? 0} / {selectedCompany.max_employees ?? 0}
              </p>
            </div>
            <div className="rounded-xl bg-white border border-slate-200 p-3">
              <p className="text-[10px] font-semibold uppercase text-slate-400">Biometric Enrolled</p>
              <p className="text-[18px] font-bold text-[#057B95] mt-0.5 tabular-nums">
                {selectedCompany.biometric_enrolled ?? 0}
              </p>
            </div>
            <div className="rounded-xl bg-white border border-slate-200 p-3">
              <p className="text-[10px] font-semibold uppercase text-slate-400">Plan Valid Until</p>
              <p className="text-[14px] font-bold text-[#071F45] mt-1 tabular-nums">
                {selectedCompany.subscription_valid_until ?? "—"}
              </p>
            </div>
          </div>
        </div>
      )}

      {notice && (
        <div className="rounded-xl border border-sky-200 bg-sky-50 px-4 py-2.5 text-[13px] font-medium text-[#071F45] break-all flex flex-wrap items-center justify-between gap-2">
          <span>{notice}</span>
          {issuedToken && (
            <button
              type="button"
              onClick={() => navigator.clipboard?.writeText(issuedToken)}
              className="px-2.5 py-1 rounded-md bg-[#057B95] text-white text-[12px] font-semibold shrink-0"
            >
              Copy Token
            </button>
          )}
        </div>
      )}

      <form onSubmit={registerDevice} className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3">
        <h2 className="font-bold text-[15px]">
          Register &amp; Authorize New Biometric Device
          {selectedCompany ? ` for ${selectedCompany.tenant_code}` : ""}
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-5 gap-3">
          <input required value={serialNumber} onChange={(e) => setSerialNumber(e.target.value)} placeholder="Serial (e.g. BIO-0042)" className="h-10 rounded-lg border border-slate-200 px-3 text-[13px] uppercase font-mono" />
          <input required value={deviceName} onChange={(e) => setDeviceName(e.target.value)} placeholder="Device Name" className="h-10 rounded-lg border border-slate-200 px-3 text-[13px]" />
          <input value={locationLabel} onChange={(e) => setLocationLabel(e.target.value)} placeholder="Location (Main Gate)" className="h-10 rounded-lg border border-slate-200 px-3 text-[13px]" />
          <input value={manufacturer} onChange={(e) => setManufacturer(e.target.value)} placeholder="Manufacturer (generic/zkteco)" className="h-10 rounded-lg border border-slate-200 px-3 text-[13px]" />
          <select value={tenantId} onChange={(e) => setTenantId(e.target.value)} className="h-10 rounded-lg border border-slate-200 px-3 text-[13px]">
            <option value="">Unassigned (Pool)</option>
            {companies.map((c) => (
              <option key={c.id} value={c.id}>{c.tenant_code} — {c.name}</option>
            ))}
          </select>
        </div>
        <button type="submit" className="h-10 px-4 rounded-lg bg-[#057B95] text-white text-[13px] font-semibold">
          Register &amp; Authorize Device
        </button>
      </form>

      <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden">
        <table className="w-full text-[13px] text-left">
          <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
            <tr>
              <th className="px-4 py-3">Serial / Device</th>
              <th className="px-4 py-3">Assigned Company</th>
              <th className="px-4 py-3">Auth Status</th>
              <th className="px-4 py-3">Sync / Heartbeat</th>
              <th className="px-4 py-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            {visibleDevices.map((d) => (
              <tr key={d.id}>
                <td className="px-4 py-3">
                  <div className="font-mono font-bold text-[#071F45]">{d.serial_number}</div>
                  <div className="text-xs text-slate-500">{d.device_name} · {d.manufacturer}</div>
                </td>
                <td className="px-4 py-3">
                  <select
                    value={d.tenant_id ?? ""}
                    onChange={(e) => actOnDevice(d.id, "transfer", e.target.value)}
                    className="h-8 rounded border border-slate-200 px-2 text-xs"
                  >
                    <option value="">Unassigned</option>
                    {companies.map((c) => (
                      <option key={c.id} value={c.id}>{c.tenant_code} — {c.name}</option>
                    ))}
                  </select>
                </td>
                <td className="px-4 py-3">
                  <span className={`px-2 py-0.5 rounded-full text-xs font-semibold capitalize ${d.auth_status === "authorized" ? "bg-emerald-50 text-emerald-700" : "bg-rose-50 text-rose-700"}`}>
                    {d.auth_status}
                  </span>
                </td>
                <td className="px-4 py-3 text-xs font-mono text-slate-600">
                  {d.sync_status} · {d.last_heartbeat_at ? d.last_heartbeat_at.slice(0, 16).replace("T", " ") : "Never"}
                </td>
                <td className="px-4 py-3 text-right space-x-2">
                  <button
                    type="button"
                    onClick={() => actOnDevice(d.id, "rotate_token")}
                    className="px-2.5 py-1 rounded bg-sky-50 text-[#057B95] border border-sky-200 text-xs font-semibold"
                  >
                    New Token
                  </button>
                  {d.auth_status === "authorized" ? (
                    <button type="button" onClick={() => actOnDevice(d.id, "revoke")} className="px-2.5 py-1 rounded bg-rose-50 text-rose-700 border border-rose-200 text-xs font-semibold">
                      Revoke
                    </button>
                  ) : (
                    <button type="button" onClick={() => actOnDevice(d.id, "authorize")} className="px-2.5 py-1 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 text-xs font-semibold">
                      Reauthorize
                    </button>
                  )}
                </td>
              </tr>
            ))}
            {visibleDevices.length === 0 && (
              <tr>
                <td colSpan={5} className="px-4 py-8 text-center text-xs text-slate-500">
                  No biometric devices assigned to this company yet. Use the form above to register one.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-2.5">
        <h2 className="font-bold text-[14px]">
          Device Sync &amp; Integration Logs
          {selectedCompany ? ` (${selectedCompany.tenant_code})` : ""}
        </h2>
        {visibleLogs.length === 0 && <p className="text-xs text-slate-500">No device sync logs recorded yet.</p>}
        {visibleLogs.slice(0, 12).map((l) => (
          <div key={l.id} className="flex justify-between text-xs border-b border-slate-100 pb-1.5">
            <span><strong className="font-mono">{l.serial_number}</strong> · {l.event_type} ({l.records_processed} events)</span>
            <span className={l.status === "ok" ? "text-emerald-700 font-semibold" : "text-rose-700 font-semibold"}>
              {l.error_message ?? l.status}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
