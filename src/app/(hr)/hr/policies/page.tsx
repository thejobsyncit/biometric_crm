'use client';

import React, { useEffect, useState } from 'react';
import { BreakPolicy, INITIAL_SHIFTS, ShiftPolicy } from '@/lib/crm-types';

export default function HrPoliciesPage() {
  const [shifts, setShifts] = useState<ShiftPolicy[]>(INITIAL_SHIFTS);

  useEffect(() => {
    fetch('/api/devices')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (Array.isArray(data?.shifts)) setShifts(data.shifts);
      })
      .catch(() => {});
  }, []);

  const updateBreakPolicy = async (id: string, policy: BreakPolicy) => {
    setShifts((prev) =>
      prev.map((s) => (s.id === id ? { ...s, breakPolicy: policy } : s))
    );
    const res = await fetch('/api/devices', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'update_shift_policy', shiftId: id, breakPolicy: policy }),
    });
    const data = await res.json();
    if (res.ok && Array.isArray(data.shifts)) {
      setShifts(data.shifts);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h2
          className="text-[26px] leading-tight font-bold tracking-tight text-[#071F45]"
          style={{ fontFamily: 'var(--font-plus-jakarta), "Plus Jakarta Sans", sans-serif' }}
        >
          Shift &amp; Optional Break Policies
        </h2>
        <p className="text-[14px] text-[#64748B] mt-1">
          Configure grace windows and control whether optional breaks are tracked per shift.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {shifts.map((shift) => (
          <div
            key={shift.id}
            className="bg-white border border-[#E2E8F0] rounded-2xl p-6 space-y-4 shadow-xs"
          >
            <div className="flex items-start justify-between gap-3">
              <h3
                className="text-[17px] font-bold text-[#071F45]"
                style={{ fontFamily: 'var(--font-plus-jakarta), "Plus Jakarta Sans", sans-serif' }}
              >
                {shift.name}
              </h3>
              <span className="text-[12px] font-semibold font-mono bg-[#F3F4F6] text-[#006D7D] px-3 py-1 rounded-full tabular-nums shrink-0">
                {shift.startTime} – {shift.endTime}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="bg-[#F8FAFC] border border-[#E2E8F0] rounded-xl p-3">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">
                  Late Grace
                </p>
                <p className="text-[15px] font-bold text-[#071F45] mt-0.5 tabular-nums">
                  {shift.graceMins} mins
                </p>
              </div>
              <div className="bg-[#F8FAFC] border border-[#E2E8F0] rounded-xl p-3">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">
                  Max Break
                </p>
                <p className="text-[15px] font-bold text-[#071F45] mt-0.5 tabular-nums">
                  {shift.maxBreakMins} mins
                </p>
              </div>
            </div>

            <div>
              <label className="block text-[13px] font-semibold text-[#071F45] mb-1.5">
                Break Tracking Mode
              </label>
              <select
                value={shift.breakPolicy}
                onChange={(e) => updateBreakPolicy(shift.id, e.target.value as BreakPolicy)}
                className="w-full h-11 px-3.5 rounded-lg bg-[#F3F4F6] border border-transparent text-[14px] font-medium text-[#1E293B] focus:bg-white focus:border-[#057B95] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#057B95]/20 transition-colors"
              >
                <option value="optional">Optional (Employee CRM / Terminal Key)</option>
                <option value="mandatory">Mandatory Deducted Break</option>
                <option value="disabled">Disabled</option>
              </select>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
