"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

interface ExitedCompanyRow {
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
  total_employees: number;
  max_employees: number;
  authorized_devices: number;
  last_synced_at: string | null;
  created_at: string;
  updated_at?: string;
}

export default function ProviderCompanyExitDetailsPage() {
  const [companies, setCompanies] = useState<ExitedCompanyRow[]>([]);
  const [search, setSearch] = useState("");
  const [notice, setNotice] = useState<string | null>(null);

  async function load() {
    const res = await fetch("/api/provider/companies", { cache: "no-store" });
    if (!res.ok) return;
    const json = (await res.json()) as { companies: ExitedCompanyRow[] };
    setCompanies(json.companies ?? []);
  }

  useEffect(() => {
    load();
  }, []);

  async function reactivateCompany(c: ExitedCompanyRow) {
    const res = await fetch("/api/provider/companies", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        id: c.id,
        status: "active",
        subscriptionStatus: "active",
      }),
    });
    if (res.ok) {
      setNotice(`${c.tenant_code} (${c.name}) reactivated and moved back to Company Details.`);
      load();
    }
  }

  const exitedCompanies = companies.filter(
    (c) => c.status === "inactive" || c.status === "suspended" || c.subscription_status === "cancelled"
  );

  const filtered = exitedCompanies.filter((c) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      c.tenant_code.toLowerCase().includes(q) ||
      c.name.toLowerCase().includes(q) ||
      c.contact_email.toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[#071F45]">Company Exit Details</h1>
          <p className="text-[13px] text-slate-500">
            Offboarded, suspended, and cancelled tenant companies with preserved audit records and device status.
          </p>
        </div>
        <Link
          href="/provider/companies"
          className="h-9 px-3.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-[12px] font-semibold text-[#071F45] inline-flex items-center"
        >
          ← Back to Company Details
        </Link>
      </div>

      {notice && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-[13px] font-medium text-[#047857]">
          {notice}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search exited companies by code, name, or email..."
          className="w-full sm:w-96 h-10 rounded-lg border border-slate-200 bg-white px-3.5 text-[13px] text-slate-800 placeholder:text-slate-400 focus:border-[#057B95] focus:outline-none"
        />
        <span className="text-[12px] font-semibold text-slate-500 tabular-nums">
          {filtered.length} exited / suspended company record(s)
        </span>
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden shadow-xs">
        {filtered.length === 0 ? (
          <div className="p-8 text-center">
            <p className="text-[14px] font-semibold text-[#071F45]">No exited or suspended companies</p>
            <p className="text-[12px] text-slate-500 mt-1">
              Companies marked as Exited or Suspended from Company Details or Platform &amp; Companies appear here.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-[13px] text-left">
              <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                <tr>
                  <th className="px-4 py-3 font-semibold">Tenant / Company</th>
                  <th className="px-4 py-3 font-semibold">Contact</th>
                  <th className="px-4 py-3 font-semibold">Exit Status</th>
                  <th className="px-4 py-3 font-semibold">Plan &amp; Seats</th>
                  <th className="px-4 py-3 font-semibold">Devices Still Assigned</th>
                  <th className="px-4 py-3 font-semibold">Exit / Updated Date</th>
                  <th className="px-4 py-3 font-semibold text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {filtered.map((c) => (
                  <tr key={c.id} className="hover:bg-slate-50/60">
                    <td className="px-4 py-3">
                      <p className="font-mono text-xs font-bold text-[#057B95]">{c.tenant_code}</p>
                      <p className="font-semibold text-[#071F45]">{c.name}</p>
                      <p className="text-[11px] text-slate-500">{c.industry || "General"}</p>
                    </td>
                    <td className="px-4 py-3">
                      <p className="text-slate-800">{c.contact_email}</p>
                      <p className="text-[11px] text-slate-500">{c.contact_phone || "—"}</p>
                    </td>
                    <td className="px-4 py-3">
                      <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-rose-50 text-rose-700 border border-rose-200 text-[11px] font-semibold capitalize">
                        {c.status} ({c.subscription_status})
                      </span>
                    </td>
                    <td className="px-4 py-3 tabular-nums">
                      <p className="font-semibold uppercase text-[11px] text-slate-700">
                        {c.subscription_plan}
                      </p>
                      <p className="text-[12px] text-slate-500">
                        {c.total_employees} / {c.max_employees} seats
                      </p>
                    </td>
                    <td className="px-4 py-3 tabular-nums">
                      {c.authorized_devices > 0 ? (
                        <Link
                          href={`/provider/devices?tenantId=${c.id}`}
                          className="text-amber-700 font-semibold hover:underline"
                        >
                          {c.authorized_devices} active — Revoke/Transfer
                        </Link>
                      ) : (
                        <span className="text-slate-500">0 devices</span>
                      )}
                    </td>
                    <td className="px-4 py-3 font-mono text-[12px] text-slate-600 tabular-nums">
                      {(c.updated_at ?? c.created_at)?.slice(0, 10) ?? "—"}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => reactivateCompany(c)}
                        className="px-3 py-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 text-[12px] font-semibold"
                      >
                        Reactivate
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
