"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

interface CompanyDetailRow {
  id: string;
  tenant_code: string;
  name: string;
  industry: string | null;
  contact_email: string;
  contact_phone: string | null;
  status: "onboarding" | "active" | "inactive" | "suspended";
  subscription_plan: string;
  subscription_status: string;
  subscription_valid_until: string;
  db_mode: string;
  provider_engine: string;
  connection_status: string;
  total_employees: number;
  active_employees: number;
  biometric_enrolled: number;
  max_employees: number;
  authorized_devices: number;
  total_logins: number;
  created_at: string;
  admin_code?: string | null;
  admin_name?: string | null;
  admin_email?: string | null;
  admin_active?: boolean | null;
}

export default function ProviderCompanyDetailsPage() {
  const [companies, setCompanies] = useState<CompanyDetailRow[]>([]);
  const [search, setSearch] = useState("");
  const [notice, setNotice] = useState<string | null>(null);

  async function load() {
    const res = await fetch("/api/provider/companies", { cache: "no-store" });
    if (!res.ok) return;
    const json = (await res.json()) as { companies: CompanyDetailRow[] };
    setCompanies(json.companies ?? []);
  }

  useEffect(() => {
    load();
  }, []);

  async function markCompanyExit(c: CompanyDetailRow) {
    const res = await fetch("/api/provider/companies", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        id: c.id,
        status: "inactive",
        subscriptionStatus: "cancelled",
      }),
    });
    if (res.ok) {
      setNotice(`${c.tenant_code} (${c.name}) moved to Company Exit Details.`);
      load();
    }
  }

  async function resetAdminPassword(c: CompanyDetailRow) {
    if (!c.admin_email) return;
    const tempPassword = `Admin@${Math.floor(1000 + Math.random() * 9000)}`;
    const res = await fetch("/api/provider/companies/admin", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        tenantId: c.id,
        fullName: c.admin_name ?? `${c.name} Admin`,
        email: c.admin_email,
        tempPassword,
      }),
    });
    const json = (await res.json()) as { error?: string };
    if (res.ok) {
      setNotice(
        `Reset Super Admin password for ${c.tenant_code} (${c.admin_code} / ${c.admin_email}) • Temp Password: ${tempPassword}`
      );
      load();
    } else {
      setNotice(json.error ?? "Unable to reset admin password.");
    }
  }

  const activeCompanies = companies.filter(
    (c) => (c.status === "active" || c.status === "onboarding") && c.subscription_status !== "cancelled"
  );

  const filtered = activeCompanies.filter((c) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      c.tenant_code.toLowerCase().includes(q) ||
      c.name.toLowerCase().includes(q) ||
      (c.industry ?? "").toLowerCase().includes(q) ||
      c.contact_email.toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[#071F45]">Company Details</h1>
          <p className="text-[13px] text-slate-500">
            Active and onboarding tenant companies, subscription plans, seat usage, and primary contacts.
          </p>
        </div>
        <Link
          href="/provider/company-exits"
          className="h-9 px-3.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-[12px] font-semibold text-[#071F45] inline-flex items-center"
        >
          View Company Exit Details →
        </Link>
      </div>

      {notice && (
        <div className="rounded-xl border border-sky-200 bg-sky-50 px-4 py-2.5 text-[13px] font-medium text-[#071F45]">
          {notice}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search by tenant code, company name, industry, or email..."
          className="w-full sm:w-96 h-10 rounded-lg border border-slate-200 bg-white px-3.5 text-[13px] text-slate-800 placeholder:text-slate-400 focus:border-[#057B95] focus:outline-none"
        />
        <span className="text-[12px] font-semibold text-slate-500 tabular-nums">
          {filtered.length} active company record(s)
        </span>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {filtered.map((c) => (
          <div
            key={c.id}
            className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4 shadow-xs"
          >
            <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3">
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-mono text-xs font-bold text-[#057B95]">
                    {c.tenant_code}
                  </span>
                  <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[11px] font-semibold capitalize">
                    {c.status}
                  </span>
                </div>
                <h2 className="text-[17px] font-bold text-[#071F45] mt-1">{c.name}</h2>
                <p className="text-[12px] text-slate-500">
                  {c.industry || "General"} • Onboarded {c.created_at?.slice(0, 10) ?? "—"}
                </p>
              </div>
              <span className="px-2.5 py-1 rounded-lg bg-slate-100 text-[11px] font-bold uppercase text-[#071F45]">
                {c.subscription_plan}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-3 text-[12px]">
              <div>
                <p className="text-slate-400 font-semibold uppercase text-[10px]">Primary Contact</p>
                <p className="font-medium text-slate-800 break-all">{c.contact_email}</p>
                <p className="text-slate-500">{c.contact_phone || "No phone"}</p>
              </div>
              <div>
                <p className="text-slate-400 font-semibold uppercase text-[10px]">Subscription</p>
                <p className="font-medium text-slate-800 capitalize">
                  Status: {c.subscription_status}
                </p>
                <p className="text-slate-500 tabular-nums">
                  Valid until {c.subscription_valid_until}
                </p>
              </div>
              <div>
                <p className="text-slate-400 font-semibold uppercase text-[10px]">Seats &amp; Biometrics</p>
                <p className="font-semibold text-[#071F45] tabular-nums">
                  {c.total_employees} / {c.max_employees} seats ({c.biometric_enrolled} biometric)
                </p>
                <p className="text-slate-500 tabular-nums">
                  {c.authorized_devices} terminal(s) • {c.total_logins} logins
                </p>
              </div>
              <div>
                <p className="text-slate-400 font-semibold uppercase text-[10px]">Database Mode</p>
                <p className="font-medium text-slate-800">{c.db_mode}</p>
                <p className="text-slate-500">{c.provider_engine} ({c.connection_status})</p>
              </div>
            </div>

            <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 flex flex-wrap items-center justify-between gap-2 text-[12px]">
              <div>
                <p className="text-[10px] font-semibold uppercase text-slate-400">
                  Company Super Admin
                </p>
                {c.admin_code ? (
                  <p className="font-medium text-[#071F45] mt-0.5">
                    <span className="font-bold">{c.admin_name}</span>{" "}
                    <span className="font-mono text-[#057B95] font-semibold">({c.admin_code})</span>{" "}
                    • <span className="text-slate-600">{c.admin_email}</span>
                  </p>
                ) : (
                  <p className="text-slate-500 mt-0.5">No Super Admin provisioned</p>
                )}
              </div>
              {c.admin_email && (
                <button
                  type="button"
                  onClick={() => resetAdminPassword(c)}
                  className="px-2.5 py-1 rounded-md bg-white hover:bg-slate-100 border border-slate-200 text-[11px] font-semibold text-[#071F45]"
                >
                  Reset Admin Password
                </button>
              )}
            </div>

            <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-2">
              <Link
                href={`/provider/devices?tenantId=${c.id}`}
                className="text-[12px] font-semibold text-[#057B95] hover:underline"
              >
                Manage Devices →
              </Link>
              <button
                type="button"
                onClick={() => markCompanyExit(c)}
                className="px-3 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-[12px] font-semibold"
              >
                Mark Company Exit
              </button>
            </div>
          </div>
        ))}
      </div>

      {filtered.length === 0 && (
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-[13px] text-slate-500">
          No active companies match your search.
        </div>
      )}
    </div>
  );
}
