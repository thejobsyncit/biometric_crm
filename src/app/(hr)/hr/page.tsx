'use client';

import React, { useState } from 'react';
import {
  INITIAL_EMPLOYEES,
  INITIAL_UNMAPPED_PUNCHES,
  UnmappedPunch,
} from '@/lib/crm-types';

export default function HrAttendanceMasterPage() {
  const [unmapped, setUnmapped] = useState<UnmappedPunch[]>(INITIAL_UNMAPPED_PUNCHES);
  const [selectedEmpMap, setSelectedEmpMap] = useState<Record<string, string>>({});

  const handleLinkPunch = (punchId: string) => {
    if (!selectedEmpMap[punchId]) return;
    setUnmapped((prev) => prev.filter((p) => p.id !== punchId));
  };

  return (
    <div className="space-y-6">
      <div>
        <h2
          className="text-[26px] leading-tight font-bold tracking-tight text-[#071F45]"
          style={{ fontFamily: 'var(--font-plus-jakarta), "Plus Jakarta Sans", sans-serif' }}
        >
          Plant Attendance &amp; Unmapped Punches
        </h2>
        <p className="text-[14px] text-[#64748B] mt-1">
          Monitor live workforce presence and link unknown biometric terminal IDs to CRM employees.
        </p>
      </div>

      {/* Live Plant Summary */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-[#E2E8F0] rounded-xl p-5 shadow-xs">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">
            Active Employees
          </p>
          <p
            className="text-[30px] font-bold text-[#071F45] mt-2 tabular-nums leading-none"
            style={{ fontFamily: 'var(--font-plus-jakarta), "Plus Jakarta Sans", sans-serif' }}
          >
            {INITIAL_EMPLOYEES.length}
          </p>
        </div>

        <div className="bg-white border border-[#E2E8F0] rounded-xl p-5 shadow-xs">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">
            Punched In Today
          </p>
          <p
            className="text-[30px] font-bold text-[#047857] mt-2 tabular-nums leading-none"
            style={{ fontFamily: 'var(--font-plus-jakarta), "Plus Jakarta Sans", sans-serif' }}
          >
            2
          </p>
        </div>

        <div className="bg-white border border-[#E2E8F0] rounded-xl p-5 shadow-xs">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">
            Unmapped Scans
          </p>
          <p
            className="text-[30px] font-bold text-amber-600 mt-2 tabular-nums leading-none"
            style={{ fontFamily: 'var(--font-plus-jakarta), "Plus Jakarta Sans", sans-serif' }}
          >
            {unmapped.length}
          </p>
        </div>

        <div className="bg-white border border-[#E2E8F0] rounded-xl p-5 shadow-xs">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">
            Leave Conflicts
          </p>
          <p
            className="text-[30px] font-bold text-rose-600 mt-2 tabular-nums leading-none"
            style={{ fontFamily: 'var(--font-plus-jakarta), "Plus Jakarta Sans", sans-serif' }}
          >
            1
          </p>
        </div>
      </div>

      {/* Unmapped Biometric Punches Queue */}
      <div className="bg-white border border-[#E2E8F0] rounded-2xl overflow-hidden shadow-xs">
        <div className="px-5 py-4 border-b border-[#E2E8F0] flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3
              className="text-[15px] font-bold text-[#071F45]"
              style={{ fontFamily: 'var(--font-plus-jakarta), "Plus Jakarta Sans", sans-serif' }}
            >
              Unmapped Biometric Punches Queue
            </h3>
            <p className="text-[12px] text-[#64748B] mt-0.5">
              Preserves raw scans enrolled on hardware before CRM setup (<code className="text-[#006D7D] font-mono">employee_id IS NULL</code>)
            </p>
          </div>
          <span className="px-2.5 py-1 rounded-full bg-[#F3F4F6] text-[12px] font-semibold text-[#1E293B] tabular-nums">
            {unmapped.length} pending
          </span>
        </div>

        {unmapped.length === 0 ? (
          <div className="p-8 text-center">
            <p className="text-[14px] font-semibold text-[#071F45]">All incoming hardware punches are mapped.</p>
            <p className="text-[13px] text-[#64748B] mt-1">New unrecognized terminal scans will appear here automatically.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-[13px] text-left">
              <thead className="bg-[#F8FAFC] text-[#475569] border-b border-[#E2E8F0]">
                <tr>
                  <th className="px-5 py-3 font-semibold">Terminal</th>
                  <th className="px-5 py-3 font-semibold">Hardware User ID</th>
                  <th className="px-5 py-3 font-semibold">Captured Timestamp</th>
                  <th className="px-5 py-3 font-semibold">Mode</th>
                  <th className="px-5 py-3 font-semibold">Assign CRM Employee</th>
                  <th className="px-5 py-3 font-semibold text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0]">
                {unmapped.map((item) => (
                  <tr key={item.id} className="hover:bg-[#F8FAFC]/60 transition-colors">
                    <td className="px-5 py-3.5 font-semibold text-[#1E293B]">{item.deviceName}</td>
                    <td className="px-5 py-3.5 font-mono font-bold text-[#057B95] tabular-nums">
                      #{item.deviceUserId}
                    </td>
                    <td className="px-5 py-3.5 text-[#475569] tabular-nums">{item.capturedAt}</td>
                    <td className="px-5 py-3.5">
                      <span className="px-2 py-0.5 rounded-md bg-[#F3F4F6] text-[11px] font-semibold uppercase tracking-wide text-[#475569] font-mono">
                        {item.verifyMode}
                      </span>
                    </td>
                    <td className="px-5 py-3.5">
                      <select
                        value={selectedEmpMap[item.id] || ''}
                        onChange={(e) =>
                          setSelectedEmpMap((prev) => ({ ...prev, [item.id]: e.target.value }))
                        }
                        className="h-9 px-3 rounded-lg bg-[#F3F4F6] border border-transparent text-[13px] font-medium text-[#1E293B] focus:bg-white focus:border-[#057B95] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#057B95]/20 transition-colors"
                      >
                        <option value="">Select employee...</option>
                        {INITIAL_EMPLOYEES.map((emp) => (
                          <option key={emp.id} value={emp.id}>
                            {emp.employeeCode} — {emp.fullName}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      <button
                        onClick={() => handleLinkPunch(item.id)}
                        className="h-9 px-3.5 rounded-lg bg-[#057B95] hover:bg-[#04667C] text-white text-[12px] font-semibold focus:outline-none focus-visible:ring-2 focus-visible:ring-[#057B95] focus-visible:ring-offset-2 transition-colors"
                      >
                        Link &amp; Recalculate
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
