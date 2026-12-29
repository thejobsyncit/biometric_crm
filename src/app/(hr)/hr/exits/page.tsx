"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { EmployeeDetailModal, type EmployeeCardDetails } from "@/components/ui/EmployeeDetailModal";

export default function ExitedEmployeesPage() {
  const [exited, setExited] = useState<EmployeeCardDetails[]>([]);
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<EmployeeCardDetails | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  async function load() {
    const res = await fetch("/api/employees", { cache: "no-store", credentials: "include" });
    if (res.ok) {
      const data = (await res.json()) as { employees?: EmployeeCardDetails[] };
      setExited((data.employees ?? []).filter((e) => !e.isActive));
    }
  }

  useEffect(() => {
    load();
  }, []);

  async function reactivate(emp: EmployeeCardDetails) {
    const res = await fetch("/api/employees", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: emp.id }),
    });
    if (res.ok) {
      setNotice(`${emp.fullName} (${emp.employeeCode}) reactivated and moved back to Active Directory.`);
      load();
    }
  }

  const filtered = exited.filter((e) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      e.fullName.toLowerCase().includes(q) ||
      e.employeeCode.toLowerCase().includes(q) ||
      e.email.toLowerCase().includes(q) ||
      (e.exitRemarks ?? "").toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[#071F45]">Exited &amp; Terminated Employees</h1>
          <p className="text-[13px] text-[#64748B]">
            Permanent exit records, termination remarks, and historical attendance preservation. Click any name to view full details.
          </p>
        </div>
        <Link
          href="/hr/employees"
          className="px-4 h-9 inline-flex items-center rounded-lg border border-[#E2E8F0] bg-white hover:bg-[#F8FAFC] text-xs font-semibold text-[#071F45]"
        >
          ← Back to Active Directory
        </Link>
      </div>

      {notice && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-medium text-emerald-800">
          {notice}
        </div>
      )}

      <div className="rounded-2xl border border-[#E2E8F0] bg-white overflow-hidden shadow-xs">
        <div className="px-5 py-4 border-b border-[#E2E8F0] flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-[15px] font-bold text-[#071F45]">
            Exit Archive ({filtered.length})
          </h2>
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search exited staff or remarks..."
            className="h-9 w-full sm:w-72 rounded-lg border border-[#E2E8F0] px-3 text-xs"
          />
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-[13px] text-left">
            <thead className="bg-[#F8FAFC] text-[#475569] border-b border-[#E2E8F0]">
              <tr>
                <th className="px-5 py-3 font-semibold">Employee ID</th>
                <th className="px-5 py-3 font-semibold">Name &amp; Email</th>
                <th className="px-5 py-3 font-semibold">Exit Type</th>
                <th className="px-5 py-3 font-semibold">Exit Date</th>
                <th className="px-5 py-3 font-semibold">Remarks</th>
                <th className="px-5 py-3 font-semibold text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8F0]">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-5 py-8 text-center text-[#64748B]">
                    No exited or terminated employees found.
                  </td>
                </tr>
              ) : (
                filtered.map((emp) => (
                  <tr key={emp.id} className="hover:bg-[#F8FAFC]/60">
                    <td className="px-5 py-3.5 font-mono font-bold text-[#071F45]">
                      {emp.employeeCode}
                    </td>
                    <td className="px-5 py-3.5">
                      <button
                        type="button"
                        onClick={() => setSelected(emp)}
                        className="font-semibold text-[#057B95] hover:underline text-left"
                      >
                        {emp.fullName}
                      </button>
                      <p className="text-[12px] text-[#64748B]">{emp.email}</p>
                    </td>
                    <td className="px-5 py-3.5">
                      <span className="px-2 py-0.5 rounded-full bg-rose-50 text-rose-700 text-[11px] font-semibold">
                        {emp.exitReason || "Exited"}
                      </span>
                    </td>
                    <td className="px-5 py-3.5 font-mono text-xs text-[#475569]">
                      {emp.exitedOn || "—"}
                    </td>
                    <td className="px-5 py-3.5 text-xs text-[#334155] max-w-xs">
                      {emp.exitRemarks || "—"}
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      <button
                        type="button"
                        onClick={() => reactivate(emp)}
                        className="px-3 py-1 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200 text-xs font-semibold"
                      >
                        Reactivate
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {selected && (
        <EmployeeDetailModal employee={selected} onClose={() => setSelected(null)} />
      )}
    </div>
  );
}
