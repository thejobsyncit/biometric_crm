'use client';

import React, { useEffect, useState } from 'react';
import {
  EmployeeRecord,
  INITIAL_EMPLOYEES,
  INITIAL_UNMAPPED_PUNCHES,
  UnmappedPunch,
} from '@/lib/crm-types';
import {
  enrollDeviceBiometric,
  getStoredCredentials,
  getWebAuthnStatus,
  StoredBiometricCredential,
  verifyDeviceBiometric,
} from '@/lib/auth/webauthn-client';

interface LinkedPunchLog {
  id: string;
  deviceUserId: string;
  deviceName: string;
  capturedAt: string;
  employeeLabel: string;
}

export default function HrAttendanceMasterPage() {
  const [employees, setEmployees] = useState<EmployeeRecord[]>(INITIAL_EMPLOYEES);
  const [unmapped, setUnmapped] = useState<UnmappedPunch[]>(INITIAL_UNMAPPED_PUNCHES);
  const [selectedEmpMap, setSelectedEmpMap] = useState<Record<string, string>>({});
  const [punchedInToday, setPunchedInToday] = useState(2);
  const [leaveConflicts, setLeaveConflicts] = useState(1);
  const [linkedLogs, setLinkedLogs] = useState<LinkedPunchLog[]>([]);
  const [linkError, setLinkError] = useState<string | null>(null);
  const [enrollEmpId, setEnrollEmpId] = useState(INITIAL_EMPLOYEES[1]?.id ?? INITIAL_EMPLOYEES[0].id);
  const [bioSupported, setBioSupported] = useState(true);
  const [bioWarning, setBioWarning] = useState<string | null>(null);
  const [enrolledCreds, setEnrolledCreds] = useState<StoredBiometricCredential[]>([]);
  const [bioBusy, setBioBusy] = useState(false);
  const [bioMessage, setBioMessage] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    const status = getWebAuthnStatus();
    setBioSupported(status.supported);
    setBioWarning(status.reason ?? null);
    setEnrolledCreds(getStoredCredentials());

    fetch('/api/devices')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!data) return;
        if (Array.isArray(data.employees)) setEmployees(data.employees);
        if (Array.isArray(data.unmappedPunches)) setUnmapped(data.unmappedPunches);
        if (data.summary) {
          setPunchedInToday(data.summary.punchedInToday);
          setLeaveConflicts(data.summary.leaveConflicts);
        }
      })
      .catch(() => {});
  }, []);

  const selectedEnrollEmp = employees.find((e) => e.id === enrollEmpId) ?? employees[0];
  const selectedEmpCredCount = enrolledCreds.filter(
    (c) => c.employeeCode === selectedEnrollEmp.employeeCode
  ).length;

  const handleHrEnrollBiometric = async () => {
    setBioBusy(true);
    setBioMessage(null);
    try {
      await enrollDeviceBiometric(selectedEnrollEmp.employeeCode, selectedEnrollEmp.fullName);
      setEnrolledCreds(getStoredCredentials());
      setBioMessage({
        type: 'ok',
        text: `Enrolled Fingerprint / Face ID for ${selectedEnrollEmp.employeeCode} — ${selectedEnrollEmp.fullName} on this device.`,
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

  const handleHrVerifyBiometric = async () => {
    setBioBusy(true);
    setBioMessage(null);
    try {
      await verifyDeviceBiometric(selectedEnrollEmp.employeeCode);
      const nowTime = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      setPunchedInToday((prev) => prev + 1);
      setBioMessage({
        type: 'ok',
        text: `Biometric punch verified for ${selectedEnrollEmp.employeeCode} — ${selectedEnrollEmp.fullName} at ${nowTime}.`,
      });
    } catch (err) {
      setBioMessage({
        type: 'err',
        text: err instanceof Error ? err.message : 'Biometric verification failed.',
      });
    } finally {
      setBioBusy(false);
    }
  };

  const handleLinkPunch = async (punchId: string) => {
    const selectedEmpId = selectedEmpMap[punchId];
    if (!selectedEmpId) {
      setLinkError('Please select a CRM employee from the dropdown before clicking Link & Recalculate.');
      return;
    }

    setLinkError(null);
    const res = await fetch('/api/devices', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'link_punch', punchId, employeeId: selectedEmpId }),
    });
    const data = await res.json();
    if (!res.ok) {
      setLinkError(data.error ?? 'Unable to link punch.');
      return;
    }

    setUnmapped(data.unmappedPunches ?? []);
    setPunchedInToday((prev) => prev + 1);
    if (data.linked) {
      setLinkedLogs((prev) => [
        {
          id: punchId,
          deviceUserId: data.linked.deviceUserId,
          deviceName: data.linked.deviceName,
          capturedAt: '',
          employeeLabel: data.linked.employeeLabel,
        },
        ...prev,
      ]);
    }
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
            {employees.filter((e) => e.isActive).length}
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
            {punchedInToday}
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
            {leaveConflicts}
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

        {linkError && (
          <div className="mx-5 mt-4 rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-[12px] font-medium text-amber-900">
            {linkError}
          </div>
        )}

        {linkedLogs.length > 0 && (
          <div className="mx-5 mt-4 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-[12px] font-medium text-[#047857]">
            Linked #{linkedLogs[0].deviceUserId} ({linkedLogs[0].deviceName}) to{' '}
            <span className="font-bold">{linkedLogs[0].employeeLabel}</span> and recalculated shift attendance.
          </div>
        )}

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
                        {employees.map((emp) => (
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

      {/* Device Biometric Enrollment (Fingerprint / Face ID) */}
      <div className="bg-white border border-[#E2E8F0] rounded-2xl p-6 shadow-xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3
              className="text-[15px] font-bold text-[#071F45]"
              style={{ fontFamily: 'var(--font-plus-jakarta), "Plus Jakarta Sans", sans-serif' }}
            >
              Enroll Employee Fingerprint / Face ID (WebAuthn)
            </h3>
            <p className="text-[12px] text-[#64748B] mt-0.5">
              Select an employee and enroll this device&apos;s Fingerprint, Touch ID, or Face ID for biometric login and punches.
            </p>
          </div>
          <span
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold border ${
              selectedEmpCredCount > 0
                ? 'bg-emerald-50 text-[#047857] border-emerald-200'
                : 'bg-[#F3F4F6] text-[#475569] border-[#E2E8F0]'
            }`}
          >
            <span
              className={`w-1.5 h-1.5 rounded-full ${
                selectedEmpCredCount > 0 ? 'bg-[#047857]' : 'bg-[#64748B]'
              }`}
            />
            {selectedEmpCredCount > 0
              ? `${selectedEmpCredCount} credential(s) for ${selectedEnrollEmp.employeeCode}`
              : `Not enrolled for ${selectedEnrollEmp.employeeCode}`}
          </span>
        </div>

        {!bioSupported && bioWarning && (
          <div className="rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-[12px] font-medium text-amber-900">
            {bioWarning}
          </div>
        )}

        {bioMessage && (
          <div
            className={`rounded-lg border px-3.5 py-2.5 text-[12px] font-medium ${
              bioMessage.type === 'ok'
                ? 'border-emerald-200 bg-emerald-50 text-[#047857]'
                : 'border-rose-200 bg-rose-50 text-rose-700'
            }`}
          >
            {bioMessage.text}
          </div>
        )}

        <div className="flex flex-wrap items-center gap-3">
          <select
            value={enrollEmpId}
            onChange={(e) => setEnrollEmpId(e.target.value)}
            className="h-10 px-3.5 rounded-lg bg-[#F3F4F6] border border-transparent text-[13px] font-medium text-[#1E293B] focus:bg-white focus:border-[#057B95] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#057B95]/20 transition-colors"
          >
            {employees.map((emp) => (
              <option key={emp.id} value={emp.id}>
                {emp.employeeCode} — {emp.fullName}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={handleHrEnrollBiometric}
            disabled={!bioSupported || bioBusy}
            className="h-10 px-4 rounded-lg bg-[#057B95] hover:bg-[#04667C] text-white text-[13px] font-semibold transition-colors disabled:opacity-50"
          >
            Enroll Fingerprint / Face ID
          </button>

          <button
            type="button"
            onClick={handleHrVerifyBiometric}
            disabled={!bioSupported || bioBusy || selectedEmpCredCount === 0}
            className="h-10 px-4 rounded-lg border border-[#E2E8F0] bg-[#F3F4F6] hover:bg-[#E2E8F0]/70 text-[#071F45] text-[13px] font-semibold transition-colors disabled:opacity-50"
          >
            Test Biometric Punch
          </button>
        </div>
      </div>
    </div>
  );
}
