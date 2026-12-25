"use client";

import { useEffect, useState } from "react";

interface CompanySummary {
  id: string;
  tenant_code: string;
  name: string;
  status: string;
  subscription_plan: string;
  subscription_status: string;
  subscription_valid_until: string;
  total_employees: number;
  authorized_devices: number;
}

interface TicketRow {
  id: string;
  ticket_number: string;
  company_name: string | null;
  category: string;
  priority: string;
  subject: string;
  status: string;
  assignee_name: string | null;
}

interface Assignee {
  id: string;
  full_name: string;
  role: string;
}

export default function CrmProjectManagerPage() {
  const [companies, setCompanies] = useState<CompanySummary[]>([]);
  const [tickets, setTickets] = useState<TicketRow[]>([]);
  const [assignees, setAssignees] = useState<Assignee[]>([]);
  const [notice, setNotice] = useState<string | null>(null);

  async function load() {
    const [cRes, tRes] = await Promise.all([
      fetch("/api/provider/companies"),
      fetch("/api/provider/tickets"),
    ]);
    if (cRes.ok) setCompanies(((await cRes.json()) as { companies: CompanySummary[] }).companies);
    if (tRes.ok) {
      const t = (await tRes.json()) as { tickets: TicketRow[]; assignees: Assignee[] };
      setTickets(t.tickets);
      setAssignees(t.assignees);
    }
  }

  useEffect(() => {
    load();
  }, []);

  async function assignTicket(ticketId: string, assignedToProviderId: string) {
    await fetch("/api/provider/tickets", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: ticketId, assignedToProviderId, status: "in_progress" }),
    });
    setNotice("Ticket assigned to support staff.");
    load();
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">CRM Project Manager — Onboarding &amp; Operations</h1>
        <p className="text-[13px] text-slate-500">
          Coordinate company onboarding, subscription renewals, device connectivity, and customer support ticket triage (no private employee record access).
        </p>
      </div>

      {notice && (
        <div className="rounded-xl border border-sky-200 bg-sky-50 px-4 py-2.5 text-[13px] font-medium text-[#071F45]">
          {notice}
        </div>
      )}

      <div className="rounded-2xl border border-slate-200 bg-white overflow-x-auto">
        <div className="px-5 py-3 border-b border-slate-200 font-bold text-[14px]">Company Onboarding &amp; Subscription Tracker</div>
        <table className="w-full text-[13px] text-left">
          <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
            <tr>
              <th className="px-4 py-2.5">Tenant</th>
              <th className="px-4 py-2.5">Company</th>
              <th className="px-4 py-2.5">Plan</th>
              <th className="px-4 py-2.5">Valid Until</th>
              <th className="px-4 py-2.5">Seats</th>
              <th className="px-4 py-2.5">Devices</th>
              <th className="px-4 py-2.5">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            {companies.map((c) => (
              <tr key={c.id}>
                <td className="px-4 py-2.5 font-mono font-bold text-[#057B95]">{c.tenant_code}</td>
                <td className="px-4 py-2.5 font-semibold">{c.name}</td>
                <td className="px-4 py-2.5 uppercase text-xs font-semibold">{c.subscription_plan}</td>
                <td className="px-4 py-2.5 font-mono">{c.subscription_valid_until}</td>
                <td className="px-4 py-2.5">{c.total_employees}</td>
                <td className="px-4 py-2.5">{c.authorized_devices}</td>
                <td className="px-4 py-2.5 capitalize font-semibold">{c.status}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3">
        <h2 className="font-bold text-[15px]">Customer Support Tickets &amp; Assignment</h2>
        {tickets.map((t) => (
          <div key={t.id} className="rounded-xl border border-slate-200 p-4 flex flex-wrap justify-between items-center gap-3">
            <div>
              <p className="font-semibold text-[14px]">
                <span className="font-mono text-xs text-[#057B95] mr-2">{t.ticket_number}</span>
                {t.subject}
              </p>
              <p className="text-xs text-slate-500">
                {t.company_name ?? "Platform"} · {t.category} · Priority: <strong className="uppercase">{t.priority}</strong> · Assigned: {t.assignee_name ?? "Unassigned"}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <select
                defaultValue=""
                onChange={(e) => {
                  if (e.target.value) assignTicket(t.id, e.target.value);
                }}
                className="h-9 rounded-lg border border-slate-200 px-2.5 text-xs"
              >
                <option value="">Assign to...</option>
                {assignees.map((a) => (
                  <option key={a.id} value={a.id}>{a.full_name} ({a.role})</option>
                ))}
              </select>
              <span className="px-2.5 py-1 rounded-full bg-slate-100 text-xs font-semibold capitalize">{t.status}</span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
