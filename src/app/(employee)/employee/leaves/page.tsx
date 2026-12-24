'use client';

import React, { useEffect, useState } from 'react';
import { INITIAL_LEAVES, LeaveItem } from '@/lib/crm-types';

export default function EmployeeLeavesPage() {
  const [leaves, setLeaves] = useState<LeaveItem[]>(INITIAL_LEAVES);
  const [leaveCode, setLeaveCode] = useState<'CL' | 'SL' | 'EL'>('CL');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [reason, setReason] = useState('');

  useEffect(() => {
    fetch('/api/leaves')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (Array.isArray(data?.leaves)) setLeaves(data.leaves);
      })
      .catch(() => {});
  }, []);

  const resolveConflict = async (id: string) => {
    const res = await fetch('/api/leaves', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id }),
    });
    const data = await res.json();
    if (res.ok && Array.isArray(data.leaves)) {
      setLeaves(data.leaves);
    }
  };

  const handleApplyLeave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!startDate || !endDate) return;
    const res = await fetch('/api/leaves', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ leaveCode, startDate, endDate, reason }),
    });
    const data = await res.json();
    if (res.ok && Array.isArray(data.leaves)) {
      setLeaves(data.leaves);
      setStartDate('');
      setEndDate('');
      setReason('');
    }
  };

  const inputClass =
    'w-full h-11 px-3.5 rounded-lg bg-[#F3F4F6] border border-transparent text-[14px] font-medium text-[#1E293B] focus:bg-white focus:border-[#057B95] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#057B95]/20 transition-colors';

  return (
    <div className="space-y-6">
      <div>
        <h2
          className="text-[26px] leading-tight font-bold tracking-tight text-[#071F45]"
          style={{ fontFamily: 'var(--font-plus-jakarta), "Plus Jakarta Sans", sans-serif' }}
        >
          Leave Management &amp; Punch Reconciliation
        </h2>
        <p className="text-[14px] text-[#64748B] mt-1">
          Biometric punches automatically flag overlapping approved leaves to protect your balance.
        </p>
      </div>

      {/* Leave Balances */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white border border-[#E2E8F0] rounded-xl p-5 shadow-xs">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">
            Casual Leave (CL)
          </p>
          <p
            className="text-[28px] font-bold text-[#071F45] mt-2 leading-none tabular-nums"
            style={{ fontFamily: 'var(--font-plus-jakarta), "Plus Jakarta Sans", sans-serif' }}
          >
            8.0 Days
          </p>
        </div>

        <div className="bg-white border border-[#E2E8F0] rounded-xl p-5 shadow-xs">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">
            Sick Leave (SL)
          </p>
          <p
            className="text-[28px] font-bold text-[#071F45] mt-2 leading-none tabular-nums"
            style={{ fontFamily: 'var(--font-plus-jakarta), "Plus Jakarta Sans", sans-serif' }}
          >
            6.0 Days
          </p>
        </div>

        <div className="bg-white border border-[#E2E8F0] rounded-xl p-5 shadow-xs">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">
            Earned Leave (EL)
          </p>
          <p
            className="text-[28px] font-bold text-[#057B95] mt-2 leading-none tabular-nums"
            style={{ fontFamily: 'var(--font-plus-jakarta), "Plus Jakarta Sans", sans-serif' }}
          >
            12.5 Days
          </p>
        </div>
      </div>

      {/* Punch-on-Leave Conflict Banner */}
      {leaves
        .filter((l) => l.conflictFlagged)
        .map((conflict) => (
          <div
            key={conflict.id}
            className="bg-amber-50 border border-amber-300 rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4"
          >
            <div>
              <p
                className="text-[14px] font-bold text-amber-900"
                style={{ fontFamily: 'var(--font-plus-jakarta), "Plus Jakarta Sans", sans-serif' }}
              >
                Biometric Punch Detected on Approved Leave ({conflict.startDate})
              </p>
              <p className="text-[13px] text-amber-800 mt-1">
                You scanned in at 08:56 AM despite an approved {conflict.leaveCode}. Cancel leave to restore 1.0 day?
              </p>
            </div>
            <button
              onClick={() => resolveConflict(conflict.id)}
              className="h-10 px-4 rounded-lg bg-amber-700 hover:bg-amber-800 text-white text-[12px] font-semibold transition-colors"
            >
              Cancel Leave &amp; Restore Balance
            </button>
          </div>
        ))}

      {/* Apply Leave Form */}
      <form
        onSubmit={handleApplyLeave}
        className="bg-white border border-[#E2E8F0] rounded-2xl p-6 space-y-4 shadow-xs"
      >
        <h3
          className="text-[15px] font-bold text-[#071F45] pb-3 border-b border-[#E2E8F0]"
          style={{ fontFamily: 'var(--font-plus-jakarta), "Plus Jakarta Sans", sans-serif' }}
        >
          Apply for Leave
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4 items-end">
          <div>
            <label className="block text-[13px] font-semibold text-[#071F45] mb-1.5">
              Leave Type
            </label>
            <select
              value={leaveCode}
              onChange={(e) => setLeaveCode(e.target.value as 'CL' | 'SL' | 'EL')}
              className={inputClass}
            >
              <option value="CL">Casual Leave (CL)</option>
              <option value="SL">Sick Leave (SL)</option>
              <option value="EL">Earned Leave (EL)</option>
            </select>
          </div>
          <div>
            <label className="block text-[13px] font-semibold text-[#071F45] mb-1.5">
              From Date
            </label>
            <input
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className={inputClass}
              required
            />
          </div>
          <div>
            <label className="block text-[13px] font-semibold text-[#071F45] mb-1.5">
              To Date
            </label>
            <input
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className={inputClass}
              required
            />
          </div>
          <button
            type="submit"
            className="h-11 px-5 rounded-lg bg-[#057B95] hover:bg-[#04667C] text-white text-[13px] font-semibold tracking-wide focus:outline-none focus-visible:ring-2 focus-visible:ring-[#057B95] focus-visible:ring-offset-2 transition-colors"
          >
            Apply Leave
          </button>
        </div>
      </form>
    </div>
  );
}
