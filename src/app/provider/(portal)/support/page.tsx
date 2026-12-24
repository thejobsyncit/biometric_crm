"use client";

import { useEffect, useState } from "react";

interface TicketRow {
  id: string;
  ticket_number: string;
  company_name: string | null;
  category: string;
  priority: string;
  subject: string;
  description: string;
  status: string;
  resolution_note: string | null;
}

interface IncidentRow {
  id: string;
  title: string;
  severity: string;
  component: string;
  status: string;
  notes: string | null;
  created_at: string;
}

export default function SupportAndMaintenancePage() {
  const [tickets, setTickets] = useState<TicketRow[]>([]);
  const [incidents, setIncidents] = useState<IncidentRow[]>([]);
  const [settings, setSettings] = useState<Record<string, string>>({});
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [incTitle, setIncTitle] = useState("");
  const [incComponent, setIncComponent] = useState("biometric-api");
  const [notice, setNotice] = useState<string | null>(null);

  async function load() {
    const [tRes, mRes] = await Promise.all([
      fetch("/api/provider/tickets"),
      fetch("/api/provider/monitoring"),
    ]);
    if (tRes.ok) setTickets(((await tRes.json()) as { tickets: TicketRow[] }).tickets);
    if (mRes.ok) {
      const m = (await mRes.json()) as { incidents: IncidentRow[]; settings: Record<string, string> };
      setIncidents(m.incidents);
      setSettings(m.settings);
    }
  }

  useEffect(() => {
    load();
  }, []);

  async function updateTicket(id: string, status: "in_progress" | "resolved") {
    await fetch("/api/provider/tickets", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, status, resolutionNote: notes[id] || "Resolved by Support & Maintenance." }),
    });
    setNotice(`Ticket updated to ${status}.`);
    load();
  }

  async function createIncident(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/provider/monitoring", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "create_incident", title: incTitle, component: incComponent, severity: "warning" }),
    });
    if (res.ok) {
      setIncTitle("");
      setNotice("Incident report logged.");
      load();
    }
  }

  async function resolveIncident(id: string) {
    await fetch("/api/provider/monitoring", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "resolve_incident", id }),
    });
    load();
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Support &amp; Maintenance</h1>
        <p className="text-[13px] text-slate-500">
          Resolve company support requests, monitor backend &amp; D1 backup health, and track technical incident reports.
        </p>
      </div>

      {notice && (
        <div className="rounded-xl border border-sky-200 bg-sky-50 px-4 py-2.5 text-[13px] font-medium text-[#071F45]">
          {notice}
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-[11px] font-semibold uppercase text-slate-500">Backend &amp; D1 Health</p>
          <p className="mt-1 text-lg font-bold text-emerald-700">Operational</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-[11px] font-semibold uppercase text-slate-500">Database Backup Status</p>
          <p className="mt-1 text-lg font-bold text-[#057B95] uppercase">{settings.backup_last_status ?? "healthy"}</p>
          <p className="text-[11px] text-slate-500">{settings.backup_last_run_at ?? "Scheduled daily"}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-[11px] font-semibold uppercase text-slate-500">Open Support Tickets</p>
          <p className="mt-1 text-lg font-bold text-amber-700">
            {tickets.filter((t) => t.status !== "resolved" && t.status !== "closed").length}
          </p>
        </div>
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3">
        <h2 className="font-bold text-[15px]">Technical Support Queue</h2>
        {tickets.map((t) => (
          <div key={t.id} className="rounded-xl border border-slate-200 p-4 space-y-2.5">
            <div className="flex justify-between items-start">
              <div>
                <p className="font-semibold text-[14px]">
                  <span className="font-mono text-xs text-[#057B95] mr-2">{t.ticket_number}</span>
                  {t.subject}
                </p>
                <p className="text-xs text-slate-500">{t.company_name} · {t.category} · {t.description}</p>
              </div>
              <span className="px-2.5 py-1 rounded-full bg-slate-100 text-xs font-semibold capitalize">{t.status}</span>
            </div>
            {t.status !== "resolved" && t.status !== "closed" && (
              <div className="flex gap-2">
                <input
                  value={notes[t.id] ?? ""}
                  onChange={(e) => setNotes((p) => ({ ...p, [t.id]: e.target.value }))}
                  placeholder="Resolution note..."
                  className="flex-1 h-9 rounded-lg border border-slate-200 px-3 text-xs"
                />
                <button type="button" onClick={() => updateTicket(t.id, "in_progress")} className="px-3 h-9 rounded-lg bg-amber-50 text-amber-800 border border-amber-200 text-xs font-semibold">
                  In Progress
                </button>
                <button type="button" onClick={() => updateTicket(t.id, "resolved")} className="px-3 h-9 rounded-lg bg-[#057B95] text-white text-xs font-semibold">
                  Resolve
                </button>
              </div>
            )}
          </div>
        ))}
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3">
        <h2 className="font-bold text-[15px]">Maintenance &amp; Incident Reports</h2>
        <form onSubmit={createIncident} className="flex gap-2">
          <input required value={incTitle} onChange={(e) => setIncTitle(e.target.value)} placeholder="Incident title..." className="flex-1 h-9 rounded-lg border border-slate-200 px-3 text-xs" />
          <input value={incComponent} onChange={(e) => setIncComponent(e.target.value)} placeholder="Component" className="w-40 h-9 rounded-lg border border-slate-200 px-3 text-xs" />
          <button type="submit" className="px-4 h-9 rounded-lg bg-[#071F45] text-white text-xs font-semibold">Log Incident</button>
        </form>
        {incidents.map((inc) => (
          <div key={inc.id} className="rounded-xl border border-slate-200 p-3 flex justify-between items-center text-xs">
            <div>
              <span className="font-bold">{inc.title}</span> <span className="text-slate-500">({inc.component})</span>
            </div>
            {inc.status !== "resolved" ? (
              <button type="button" onClick={() => resolveIncident(inc.id)} className="px-2.5 py-1 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 font-semibold">
                Mark Resolved
              </button>
            ) : (
              <span className="text-emerald-700 font-semibold">Resolved</span>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
