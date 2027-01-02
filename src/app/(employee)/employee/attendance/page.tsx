'use client';

import React, { useEffect, useState } from 'react';
import { INITIAL_ATTENDANCE } from '@/lib/crm-types';
import { formatDisplayDate, formatDurationMins, formatIstTime } from '@/lib/time/ist';

export default function EmployeeAttendancePage() {
  const [records, setRecords] = useState(INITIAL_ATTENDANCE);
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [requestedOut, setRequestedOut] = useState('18:00');
  const [reason, setReason] = useState('');
  const [submittedDates, setSubmittedDates] = useState<string[]>([]);
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const id = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    fetch('/api/attendance')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (Array.isArray(data?.records)) setRecords(data.records);
        if (Array.isArray(data?.regularizations)) {
          setSubmittedDates(
            data.regularizations.map((r: { shiftDate: string }) => r.shiftDate)
          );
        }
      })
      .catch(() => {});
  }, []);

  const handleRegularize = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedDate || !reason.trim()) return;
    const res = await fetch('/api/crm/regularizations', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        shiftDate: selectedDate,
        requestedCheckOut: requestedOut,
        reason,
      }),
    });
    if (res.ok) {
      setSubmittedDates((prev) => [...prev, selectedDate]);
      setSelectedDate(null);
      setReason('');
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h2
          className="text-[26px] leading-tight font-bold tracking-tight text-[#071F45]"
          style={{ fontFamily: 'var(--font-plus-jakarta), "Plus Jakarta Sans", sans-serif' }}
        >
          Attendance &amp; Break Logs
        </h2>
        <p className="text-[14px] text-[#64748B] mt-1">
          Raw biometric timestamps are read-only. Submit a regularization request for missed punches.
        </p>
      </div>

      <div className="bg-white border border-[#E2E8F0] rounded-2xl overflow-hidden shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full text-[13px] text-left">
            <thead className="bg-[#F8FAFC] text-[#475569] border-b border-[#E2E8F0]">
              <tr>
                <th className="px-5 py-3 font-semibold">Shift Date</th>
                <th className="px-5 py-3 font-semibold">Check-In</th>
                <th className="px-5 py-3 font-semibold">Check-Out</th>
                <th className="px-5 py-3 font-semibold">Mode</th>
                <th className="px-5 py-3 font-semibold">Break</th>
                <th className="px-5 py-3 font-semibold">Net Work</th>
                <th className="px-5 py-3 font-semibold">Status</th>
                <th className="px-5 py-3 font-semibold text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8F0]">
              {records.map((row) => {
                const isRequested = submittedDates.includes(row.shiftDate);
                return (
                  <tr key={row.id} className="hover:bg-[#F8FAFC]/60 transition-colors">
                    <td className="px-5 py-3.5 font-semibold text-[#071F45] tabular-nums">
                      {formatDisplayDate(row.shiftDate)}
                    </td>
                    <td className="px-5 py-3.5 text-[#1E293B] tabular-nums">
                      {row.checkInAt ? `${formatIstTime(row.checkInAt)} IST` : '—'}
                    </td>
                    <td className="px-5 py-3.5 text-[#475569] tabular-nums">
                      {row.checkOutAt ? `${formatIstTime(row.checkOutAt)} IST` : 'Missing'}
                    </td>
                    <td className="px-5 py-3.5">
                      <span className="px-2 py-0.5 rounded-md bg-[#F3F4F6] text-[11px] font-semibold uppercase tracking-wide font-mono text-[#475569]">
                        {row.verifyMode}
                      </span>
                    </td>
                    <td className="px-5 py-3.5 text-[#475569] tabular-nums">{formatDurationMins(row.totalBreakMins)}</td>
                    <td className="px-5 py-3.5 font-semibold text-[#1E293B] tabular-nums">
                      {row.checkInAt && !row.checkOutAt
                        ? (() => {
                            const secs = Math.max(0, Math.floor((nowMs - new Date(row.checkInAt).getTime()) / 1000));
                            const h = Math.floor(secs / 3600);
                            const m = Math.floor((secs % 3600) / 60);
                            const s = secs % 60;
                            return (
                              <span className="text-emerald-700">
                                {String(h).padStart(2, '0')}h {String(m).padStart(2, '0')}m {String(s).padStart(2, '0')}s
                              </span>
                            );
                          })()
                        : formatDurationMins(row.netWorkMins)}
                    </td>
                    <td className="px-5 py-3.5">
                      <span
                        className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${
                          row.status === 'present'
                            ? 'bg-emerald-50 text-[#047857] border border-emerald-200'
                            : 'bg-rose-50 text-rose-700 border border-rose-200'
                        }`}
                      >
                        <span
                          className={`w-1.5 h-1.5 rounded-full ${
                            row.status === 'present' ? 'bg-[#047857]' : 'bg-rose-500'
                          }`}
                        />
                        {row.status}
                      </span>
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      {row.status === 'incomplete_punch' && !isRequested && (
                        <button
                          onClick={() => setSelectedDate(row.shiftDate)}
                          className="text-[12px] font-semibold text-[#057B95] hover:text-[#04667C] hover:underline"
                        >
                          Regularize
                        </button>
                      )}
                      {isRequested && (
                        <span className="text-[12px] text-amber-700 font-semibold">
                          Pending Approval
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {selectedDate && (
        <form
          onSubmit={handleRegularize}
          className="bg-white border border-[#E2E8F0] rounded-2xl p-6 space-y-4 max-w-lg shadow-xs"
        >
          <h3
            className="text-[16px] font-bold text-[#071F45]"
            style={{ fontFamily: 'var(--font-plus-jakarta), "Plus Jakarta Sans", sans-serif' }}
          >
            Regularize Missed Punch ({selectedDate})
          </h3>
          <div>
            <label className="block text-[13px] font-semibold text-[#071F45] mb-1.5">
              Actual Check-Out Time
            </label>
            <input
              type="time"
              value={requestedOut}
              onChange={(e) => setRequestedOut(e.target.value)}
              className="w-full h-11 px-3.5 rounded-lg bg-[#F3F4F6] border border-transparent text-[14px] font-medium text-[#1E293B] focus:bg-white focus:border-[#057B95] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#057B95]/20 transition-colors"
              required
            />
          </div>
          <div>
            <label className="block text-[13px] font-semibold text-[#071F45] mb-1.5">Reason</label>
            <textarea
              rows={2}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="e.g., Gate terminal queued during shift change"
              className="w-full px-3.5 py-2.5 rounded-lg bg-[#F3F4F6] border border-transparent text-[14px] font-medium text-[#1E293B] placeholder:text-[#64748B] focus:bg-white focus:border-[#057B95] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#057B95]/20 transition-colors"
              required
            />
          </div>
          <div className="flex gap-2.5 pt-1">
            <button
              type="submit"
              className="h-10 px-4 rounded-lg bg-[#057B95] hover:bg-[#04667C] text-white text-[13px] font-semibold focus:outline-none focus-visible:ring-2 focus-visible:ring-[#057B95] focus-visible:ring-offset-2 transition-colors"
            >
              Submit to Manager
            </button>
            <button
              type="button"
              onClick={() => setSelectedDate(null)}
              className="h-10 px-4 rounded-lg border border-[#E2E8F0] bg-white hover:bg-[#F8FAFC] text-[#1E293B] text-[13px] font-semibold transition-colors"
            >
              Cancel
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
