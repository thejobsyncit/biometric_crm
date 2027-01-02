'use client';

import React, { useEffect, useState } from 'react';
import { INITIAL_LEAVES, LeaveItem } from '@/lib/crm-types';
import { useActionLock } from '@/lib/hooks/useActionLock';
import { formatDisplayDate } from '@/lib/time/ist';

interface LeaveBalanceCard {
  id: string;
  code: string;
  name: string;
  allocated_days: number;
  remaining_days: number;
}

interface CompanyLeaveType {
  id: string;
  code: string;
  name: string;
}

export default function EmployeeLeavesPage() {
  const [leaves, setLeaves] = useState<LeaveItem[]>(INITIAL_LEAVES);
  const [balances, setBalances] = useState<LeaveBalanceCard[]>([]);
  const [leaveTypes, setLeaveTypes] = useState<CompanyLeaveType[]>([]);
  const [leaveCode, setLeaveCode] = useState<string>('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [reason, setReason] = useState('');
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const { isBusy, runLocked } = useActionLock();

  useEffect(() => {
    fetch('/api/leaves', { cache: 'no-store', credentials: 'include' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (Array.isArray(data?.leaves)) setLeaves(data.leaves);
      })
      .catch(() => {});
    fetch('/api/crm/employee/overview', { cache: 'no-store', credentials: 'include' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (Array.isArray(data?.leaveBalances)) setBalances(data.leaveBalances);
        if (Array.isArray(data?.leaveTypes)) {
          setLeaveTypes(data.leaveTypes);
          if (data.leaveTypes[0]?.code) setLeaveCode(data.leaveTypes[0].code);
        }
      })
      .catch(() => {});
  }, []);

  const resolveConflict = async (id: string) => {
    await runLocked(`cancel-leave-${id}`, async () => {
      setNotice(null);
      const res = await fetch('/api/leaves', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && Array.isArray(data.leaves)) {
        setLeaves(data.leaves);
        setNotice({ ok: true, text: 'Leave cancelled and balance restored.' });
        fetch('/api/crm/employee/overview', { cache: 'no-store', credentials: 'include' })
          .then((r) => (r.ok ? r.json() : null))
          .then((ov) => {
            if (Array.isArray(ov?.leaveBalances)) setBalances(ov.leaveBalances);
          })
          .catch(() => {});
      } else {
        setNotice({ ok: false, text: data.error ?? 'Failed to cancel leave.' });
      }
    });
  };

  const handleApplyLeave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!startDate || !endDate) return;
    await runLocked('apply-leave', async () => {
      setNotice(null);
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
        setNotice({ ok: true, text: 'Leave request submitted.' });
      } else {
        setNotice({ ok: false, text: data.error ?? 'Failed to apply for leave.' });
      }
    });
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
        {balances.length === 0 ? (
          <div className="sm:col-span-3 bg-white border border-[#E2E8F0] rounded-xl p-5 text-sm text-[#64748B]">
            Loading live leave balances...
          </div>
        ) : (
          balances.map((b) => (
            <div key={b.id} className="bg-white border border-[#E2E8F0] rounded-xl p-5 shadow-xs">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">
                {b.name} ({b.code})
              </p>
              <p
                className="text-[28px] font-bold text-[#071F45] mt-2 leading-none tabular-nums"
                style={{ fontFamily: 'var(--font-plus-jakarta), "Plus Jakarta Sans", sans-serif' }}
              >
                {b.remaining_days} <span className="text-sm font-normal text-[#64748B]">/ {b.allocated_days} Days</span>
              </p>
            </div>
          ))
        )}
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
                Biometric Punch Detected on Approved Leave ({formatDisplayDate(conflict.startDate)})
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
      {notice && (
        <div
          className={`rounded-xl border px-4 py-2.5 text-[13px] font-medium ${
            notice.ok
              ? 'border-emerald-200 bg-emerald-50 text-[#047857]'
              : 'border-rose-200 bg-rose-50 text-rose-700'
          }`}
        >
          {notice.text}
        </div>
      )}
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
        <div className="grid grid-cols-1 md:grid-cols-5 gap-4 items-end">
          <div>
            <label className="block text-[13px] font-semibold text-[#071F45] mb-1.5">
              Leave Type
            </label>
            <select
              value={leaveCode}
              onChange={(e) => setLeaveCode(e.target.value)}
              className={inputClass}
              required
            >
              {leaveTypes.length === 0 ? (
                <option value="">No leave types configured</option>
              ) : (
                leaveTypes.map((lt) => (
                  <option key={lt.id} value={lt.code}>
                    {lt.name} ({lt.code})
                  </option>
                ))
              )}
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
          <div>
            <label className="block text-[13px] font-semibold text-[#071F45] mb-1.5">
              Reason
            </label>
            <input
              type="text"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Optional reason..."
              className={inputClass}
            />
          </div>
          <button
            type="submit"
            disabled={isBusy('apply-leave')}
            className="h-11 px-5 rounded-lg bg-[#057B95] hover:bg-[#04667C] disabled:opacity-50 text-white text-[13px] font-semibold tracking-wide focus:outline-none focus-visible:ring-2 focus-visible:ring-[#057B95] focus-visible:ring-offset-2 transition-colors"
          >
            {isBusy('apply-leave') ? 'Submitting...' : 'Apply Leave'}
          </button>
        </div>
      </form>

      {/* Submitted Leave Requests */}
      <div className="bg-white border border-[#E2E8F0] rounded-2xl overflow-hidden shadow-xs">
        <div className="px-5 py-4 border-b border-[#E2E8F0] flex items-center justify-between">
          <h3
            className="text-[15px] font-bold text-[#071F45]"
            style={{ fontFamily: 'var(--font-plus-jakarta), "Plus Jakarta Sans", sans-serif' }}
          >
            My Leave Requests
          </h3>
          <span className="text-[12px] font-semibold text-[#64748B] tabular-nums">
            {leaves.length} total
          </span>
        </div>
        {leaves.length === 0 ? (
          <div className="p-6 text-center text-[13px] text-[#64748B]">
            No leave requests submitted yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-[13px] text-left">
              <thead className="bg-[#F8FAFC] text-[#475569] border-b border-[#E2E8F0]">
                <tr>
                  <th className="px-5 py-3 font-semibold">Type</th>
                  <th className="px-5 py-3 font-semibold">Dates</th>
                  <th className="px-5 py-3 font-semibold">Days</th>
                  <th className="px-5 py-3 font-semibold">Reason</th>
                  <th className="px-5 py-3 font-semibold">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0]">
                {leaves.map((lv) => (
                  <tr key={lv.id} className="hover:bg-[#F8FAFC]/60">
                    <td className="px-5 py-3 font-mono font-bold text-[#057B95]">{lv.leaveCode}</td>
                    <td className="px-5 py-3 tabular-nums text-[#1E293B]">
                      {formatDisplayDate(lv.startDate)} → {formatDisplayDate(lv.endDate)}
                    </td>
                    <td className="px-5 py-3 tabular-nums">{lv.days}</td>
                    <td className="px-5 py-3 text-[#475569]">{lv.reason}</td>
                    <td className="px-5 py-3">
                      <span className="px-2.5 py-0.5 rounded-full bg-slate-100 text-[#071F45] text-[11px] font-semibold capitalize">
                        {lv.status.replace(/_/g, ' ')}
                      </span>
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
