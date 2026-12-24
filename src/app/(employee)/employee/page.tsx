'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { INITIAL_ATTENDANCE, BreakInterval } from '@/lib/crm-types';
import {
  enrollDeviceBiometric,
  getStoredCredentials,
  getWebAuthnStatus,
  verifyDeviceBiometric,
} from '@/lib/auth/webauthn-client';

export default function EmployeeDashboardPage() {
  const [employeeCode, setEmployeeCode] = useState('EMP-0014');
  const [employeeName, setEmployeeName] = useState('Rohit Sharma');
  const [today, setToday] = useState(INITIAL_ATTENDANCE[0]);
  const [onBreak, setOnBreak] = useState(false);
  const [bioSupported, setBioSupported] = useState(true);
  const [bioWarning, setBioWarning] = useState<string | null>(null);
  const [bioEnrolledCount, setBioEnrolledCount] = useState(0);
  const [bioBusy, setBioBusy] = useState(false);
  const [bioMessage, setBioMessage] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    const status = getWebAuthnStatus();
    setBioSupported(status.supported);
    setBioWarning(status.reason ?? null);

    fetch('/api/auth/me')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        const code = data?.user?.employeeCode ?? 'EMP-0014';
        const name = data?.user?.fullName ?? 'Rohit Sharma';
        setEmployeeCode(code);
        setEmployeeName(name);
        setBioEnrolledCount(
          getStoredCredentials().filter((c) => c.employeeCode === code).length
        );
      })
      .catch(() => {});

    fetch('/api/attendance')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (Array.isArray(data?.records) && data.records[0]) {
          const row = data.records[0];
          setToday(row);
          const last = row.breaks?.[row.breaks.length - 1];
          setOnBreak(Boolean(last && last.endAt === null));
        }
      })
      .catch(() => {});
  }, []);

  const handleEnrollBiometric = async () => {
    setBioBusy(true);
    setBioMessage(null);
    try {
      await enrollDeviceBiometric(employeeCode, employeeName);
      const count = getStoredCredentials().filter(
        (c) => c.employeeCode === employeeCode
      ).length;
      setBioEnrolledCount(count);
      setBioMessage({
        type: 'ok',
        text: `Phone Fingerprint / Face ID enrolled for ${employeeCode}. You can now punch in and sign in biometrically.`,
      });
    } catch (err) {
      setBioMessage({
        type: 'err',
        text: err instanceof Error ? err.message : 'Unable to enroll biometric.',
      });
    } finally {
      setBioBusy(false);
    }
  };

  const handleBiometricPunch = async () => {
    setBioBusy(true);
    setBioMessage(null);
    try {
      await verifyDeviceBiometric(employeeCode);
      const res = await fetch('/api/attendance', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'biometric_punch' }),
      });
      const data = await res.json();
      if (res.ok && data.today) {
        setToday(data.today);
        setBioMessage({
          type: 'ok',
          text: `Verified via mobile Fingerprint / Face ID at ${data.punchedAt}.`,
        });
      }
    } catch (err) {
      setBioMessage({
        type: 'err',
        text: err instanceof Error ? err.message : 'Biometric verification failed.',
      });
    } finally {
      setBioBusy(false);
    }
  };

  const handleToggleBreak = async () => {
    const res = await fetch('/api/attendance', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'toggle_break' }),
    });
    const data = await res.json();
    if (res.ok && data.today) {
      setToday(data.today);
      setOnBreak(Boolean(data.onBreak));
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

      {/* Mobile Biometric Terminal (Fingerprint / Face ID) */}
      <div className="bg-white border border-[#E2E8F0] rounded-2xl p-5 shadow-xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3
              className="text-[15px] font-bold text-[#071F45]"
              style={{ fontFamily: 'var(--font-plus-jakarta), "Plus Jakarta Sans", sans-serif' }}
            >
              Mobile Biometric Terminal (Fingerprint / Face ID)
            </h3>
            <p className="text-[12px] text-[#64748B] mt-0.5">
              Use your phone&apos;s native Touch ID, Face ID, or Android Fingerprint via WebAuthn.
            </p>
          </div>
          <span
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold border ${
              bioEnrolledCount > 0
                ? 'bg-emerald-50 text-[#047857] border-emerald-200'
                : 'bg-[#F3F4F6] text-[#475569] border-[#E2E8F0]'
            }`}
          >
            <span
              className={`w-1.5 h-1.5 rounded-full ${
                bioEnrolledCount > 0 ? 'bg-[#047857]' : 'bg-[#64748B]'
              }`}
            />
            {bioEnrolledCount > 0
              ? `${bioEnrolledCount} device credential(s) enrolled`
              : 'Not enrolled on this device'}
          </span>
        </div>

        {!bioSupported && bioWarning && (
          <p className="rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-[12px] font-medium text-amber-900">
            {bioWarning}
          </p>
        )}

        {bioMessage && (
          <p
            className={`rounded-lg border px-3.5 py-2.5 text-[12px] font-medium ${
              bioMessage.type === 'ok'
                ? 'border-emerald-200 bg-emerald-50 text-[#047857]'
                : 'border-rose-200 bg-rose-50 text-rose-700'
            }`}
          >
            {bioMessage.text}
          </p>
        )}

        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            onClick={handleEnrollBiometric}
            disabled={!bioSupported || bioBusy}
            className="h-10 px-4 rounded-lg border border-[#E2E8F0] bg-[#F3F4F6] hover:bg-[#E2E8F0]/70 text-[#071F45] text-[13px] font-semibold transition-colors disabled:opacity-50"
          >
            Enroll Phone Fingerprint / Face ID
          </button>
          <button
            type="button"
            onClick={handleBiometricPunch}
            disabled={!bioSupported || bioBusy || bioEnrolledCount === 0}
            className="h-10 px-4 rounded-lg bg-[#057B95] hover:bg-[#04667C] text-white text-[13px] font-semibold transition-colors disabled:opacity-50"
          >
            Verify &amp; Punch In with Biometric
          </button>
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
