'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { INITIAL_ATTENDANCE, BreakInterval } from '@/lib/crm-types';

export default function EmployeeDashboardPage() {
  const [today, setToday] = useState(INITIAL_ATTENDANCE[0]);
  const [onBreak, setOnBreak] = useState(false);

  const handleToggleBreak = () => {
    const nowTime = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

    if (!onBreak) {
      const newBreak: BreakInterval = {
        id: `brk-${Date.now()}`,
        startAt: nowTime,
        endAt: null,
        durationMins: 0,
        source: 'web_crm',
      };
      setToday((prev) => ({ ...prev, breaks: [...prev.breaks, newBreak] }));
      setOnBreak(true);
    } else {
      setToday((prev) => {
        const updatedBreaks = prev.breaks.map((b, idx) =>
          idx === prev.breaks.length - 1 ? { ...b, endAt: nowTime, durationMins: 15 } : b
        );
        const totalBreakMins = updatedBreaks.reduce((sum, b) => sum + b.durationMins, 0);
        return {
          ...prev,
          breaks: updatedBreaks,
          totalBreakMins,
          netWorkMins: Math.max(0, prev.grossWorkMins - totalBreakMins),
        };
      });
      setOnBreak(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2
            className="text-[26px] leading-tight font-bold tracking-tight text-[#071F45]"
            style={{ fontFamily: 'var(--font-plus-jakarta), "Plus Jakarta Sans", sans-serif' }}
          >
            Today&apos;s Biometric Shift Overview
          </h2>
          <p className="text-[14px] text-[#64748B] mt-1">
            Synced directly from Main Gate Biometric Terminal • <span className="tabular-nums">{today.shiftDate}</span>
          </p>
        </div>

        <button
          onClick={handleToggleBreak}
          className={`h-11 px-5 rounded-lg text-[13px] font-semibold tracking-wide text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 transition-colors ${
            onBreak
              ? 'bg-amber-600 hover:bg-amber-700 focus-visible:ring-amber-600'
              : 'bg-[#057B95] hover:bg-[#04667C] focus-visible:ring-[#057B95]'
          }`}
        >
          {onBreak ? 'End Optional Break' : 'Start Optional Break'}
        </button>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-[#E2E8F0] rounded-xl p-5 shadow-xs">
          <p className="text-[11px] uppercase tracking-wider text-[#64748B] font-semibold">
            Biometric Check-In
          </p>
          <p
            className="text-[26px] font-bold text-[#071F45] mt-2 leading-none tabular-nums"
            style={{ fontFamily: 'var(--font-plus-jakarta), "Plus Jakarta Sans", sans-serif' }}
          >
            {today.checkInAt}
          </p>
          <p className="text-[12px] text-[#64748B] mt-2 capitalize">
            Verified via {today.verifyMode}
          </p>
        </div>

        <div className="bg-white border border-[#E2E8F0] rounded-xl p-5 shadow-xs">
          <p className="text-[11px] uppercase tracking-wider text-[#64748B] font-semibold">
            Net Working Time
          </p>
          <p
            className="text-[26px] font-bold text-[#057B95] mt-2 leading-none tabular-nums"
            style={{ fontFamily: 'var(--font-plus-jakarta), "Plus Jakarta Sans", sans-serif' }}
          >
            {Math.floor(today.netWorkMins / 60)}h {today.netWorkMins % 60}m
          </p>
          <p className="text-[12px] text-[#64748B] mt-2">Excludes optional breaks</p>
        </div>

        <div className="bg-white border border-[#E2E8F0] rounded-xl p-5 shadow-xs">
          <p className="text-[11px] uppercase tracking-wider text-[#64748B] font-semibold">
            Optional Breaks Taken
          </p>
          <p
            className="text-[26px] font-bold text-[#1E293B] mt-2 leading-none tabular-nums"
            style={{ fontFamily: 'var(--font-plus-jakarta), "Plus Jakarta Sans", sans-serif' }}
          >
            {today.totalBreakMins} mins
          </p>
          <p className="text-[12px] text-[#64748B] mt-2">
            {onBreak ? 'Currently on break' : `${today.breaks.length} interval(s) logged`}
          </p>
        </div>

        <div className="bg-white border border-[#E2E8F0] rounded-xl p-5 shadow-xs">
          <p className="text-[11px] uppercase tracking-wider text-[#64748B] font-semibold">
            Daily Work Report
          </p>
          <p
            className="text-[26px] font-bold text-amber-600 mt-2 leading-none"
            style={{ fontFamily: 'var(--font-plus-jakarta), "Plus Jakarta Sans", sans-serif' }}
          >
            Draft Open
          </p>
          <Link
            href="/employee/work-reports"
            className="text-[12px] text-[#057B95] font-semibold hover:text-[#04667C] hover:underline mt-2 inline-block"
          >
            Complete before checkout →
          </Link>
        </div>
      </div>

      {/* Break Intervals Table */}
      <div className="bg-white border border-[#E2E8F0] rounded-2xl overflow-hidden shadow-xs">
        <div className="px-5 py-4 border-b border-[#E2E8F0] flex flex-wrap items-center justify-between gap-2">
          <h3
            className="text-[15px] font-bold text-[#071F45]"
            style={{ fontFamily: 'var(--font-plus-jakarta), "Plus Jakarta Sans", sans-serif' }}
          >
            Today&apos;s Break Intervals
          </h3>
          <span className="px-2.5 py-1 rounded-full bg-[#F3F4F6] text-[12px] font-semibold text-[#475569]">
            Policy: Optional (Max 60 mins)
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-[13px] text-left">
            <thead className="bg-[#F8FAFC] text-[#475569] border-b border-[#E2E8F0]">
              <tr>
                <th className="px-5 py-3 font-semibold">Start</th>
                <th className="px-5 py-3 font-semibold">End</th>
                <th className="px-5 py-3 font-semibold">Duration</th>
                <th className="px-5 py-3 font-semibold">Source</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8F0]">
              {today.breaks.map((brk) => (
                <tr key={brk.id} className="hover:bg-[#F8FAFC]/60 transition-colors">
                  <td className="px-5 py-3.5 font-medium text-[#1E293B] tabular-nums">{brk.startAt}</td>
                  <td className="px-5 py-3.5 text-[#475569] tabular-nums">
                    {brk.endAt ?? (
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-amber-50 text-amber-700 border border-amber-200 text-[11px] font-semibold">
                        <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
                        In Progress
                      </span>
                    )}
                  </td>
                  <td className="px-5 py-3.5 font-semibold text-[#071F45] tabular-nums">
                    {brk.durationMins} mins
                  </td>
                  <td className="px-5 py-3.5">
                    <span className="px-2 py-0.5 rounded-md bg-[#F3F4F6] text-[11px] font-semibold uppercase tracking-wide font-mono text-[#475569]">
                      {brk.source}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
