'use client';

import React, { useEffect, useState } from 'react';
import { EmployeeRecord, INITIAL_EMPLOYEES } from '@/lib/crm-types';

interface BiometricTerminal {
  id: string;
  name: string;
  location: string;
  ipAddress: string;
  mode: 'Face + Fingerprint' | 'RFID + Fingerprint';
  online: boolean;
  lastSync: string;
}

export default function SuperAdminDevicesPage() {
  const [terminals, setTerminals] = useState<BiometricTerminal[]>([]);
  const [employees, setEmployees] = useState<EmployeeRecord[]>(INITIAL_EMPLOYEES);

  useEffect(() => {
    fetch('/api/devices')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (Array.isArray(data?.terminals)) setTerminals(data.terminals);
        if (Array.isArray(data?.employees)) setEmployees(data.employees);
      })
      .catch(() => {});
  }, []);

  const toggleTerminal = async (id: string) => {
    const res = await fetch('/api/devices', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'toggle_terminal', terminalId: id }),
    });
    const data = await res.json();
    if (res.ok && Array.isArray(data.terminals)) {
      setTerminals(data.terminals);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h2
          className="text-[26px] leading-tight font-bold tracking-tight text-[#071F45]"
          style={{ fontFamily: 'var(--font-plus-jakarta), "Plus Jakarta Sans", sans-serif' }}
        >
          Biometric Terminal Fleet &amp; Role Governance
        </h2>
        <p className="text-[14px] text-[#64748B] mt-1">
          Super Admin control plane for hardware terminals, badge slots, and role access.
        </p>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-[#E2E8F0] rounded-xl p-5 shadow-xs">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">
            Terminals Online
          </p>
          <p
            className="text-[30px] font-bold text-[#047857] mt-2 tabular-nums leading-none"
            style={{ fontFamily: 'var(--font-plus-jakarta), "Plus Jakarta Sans", sans-serif' }}
          >
            {terminals.filter((t) => t.online).length}/{terminals.length}
          </p>
        </div>

        <div className="bg-white border border-[#E2E8F0] rounded-xl p-5 shadow-xs">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">
            Total CRM Accounts
          </p>
          <p
            className="text-[30px] font-bold text-[#071F45] mt-2 tabular-nums leading-none"
            style={{ fontFamily: 'var(--font-plus-jakarta), "Plus Jakarta Sans", sans-serif' }}
          >
            {employees.length}
          </p>
        </div>

        <div className="bg-white border border-[#E2E8F0] rounded-xl p-5 shadow-xs">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">
            HR &amp; Admin Issuers
          </p>
          <p
            className="text-[30px] font-bold text-[#057B95] mt-2 tabular-nums leading-none"
            style={{ fontFamily: 'var(--font-plus-jakarta), "Plus Jakarta Sans", sans-serif' }}
          >
            {employees.filter((e) => e.role === 'hr_admin' || e.role === 'super_admin').length}
          </p>
        </div>

        <div className="bg-white border border-[#E2E8F0] rounded-xl p-5 shadow-xs">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">
            Bound Badges
          </p>
          <p
            className="text-[30px] font-bold text-[#1E293B] mt-2 tabular-nums leading-none"
            style={{ fontFamily: 'var(--font-plus-jakarta), "Plus Jakarta Sans", sans-serif' }}
          >
            {employees.filter((e) => Boolean(e.deviceUserId)).length}
          </p>
        </div>
      </div>

      <div className="bg-white border border-[#E2E8F0] rounded-2xl overflow-hidden shadow-xs">
        <div className="px-5 py-4 border-b border-[#E2E8F0] flex items-center justify-between">
          <h3
            className="text-[15px] font-bold text-[#071F45]"
            style={{ fontFamily: 'var(--font-plus-jakarta), "Plus Jakarta Sans", sans-serif' }}
          >
            Registered Biometric Terminals
          </h3>
          <span className="text-[12px] font-semibold text-[#64748B] tabular-nums">
            {terminals.length} devices
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-[13px] text-left">
            <thead className="bg-[#F8FAFC] text-[#475569] border-b border-[#E2E8F0]">
              <tr>
                <th className="px-5 py-3 font-semibold">Terminal</th>
                <th className="px-5 py-3 font-semibold">Location</th>
                <th className="px-5 py-3 font-semibold">IP Address</th>
                <th className="px-5 py-3 font-semibold">Capabilities</th>
                <th className="px-5 py-3 font-semibold">Status</th>
                <th className="px-5 py-3 font-semibold text-right">Control</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8F0]">
              {terminals.map((term) => (
                <tr key={term.id} className="hover:bg-[#F8FAFC]/60 transition-colors">
                  <td className="px-5 py-3.5 font-semibold text-[#071F45]">{term.name}</td>
                  <td className="px-5 py-3.5 text-[#475569]">{term.location}</td>
                  <td className="px-5 py-3.5 font-mono text-[#006D7D] tabular-nums">
                    {term.ipAddress}
                  </td>
                  <td className="px-5 py-3.5 text-[#475569]">{term.mode}</td>
                  <td className="px-5 py-3.5">
                    <span
                      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${
                        term.online
                          ? 'bg-emerald-50 text-[#047857] border-emerald-200'
                          : 'bg-rose-50 text-rose-700 border-rose-200'
                      }`}
                    >
                      <span
                        className={`w-1.5 h-1.5 rounded-full ${
                          term.online ? 'bg-[#047857]' : 'bg-rose-500'
                        }`}
                      />
                      {term.online ? 'Online' : 'Offline'} ({term.lastSync})
                    </span>
                  </td>
                  <td className="px-5 py-3.5 text-right">
                    <button
                      type="button"
                      onClick={() => toggleTerminal(term.id)}
                      className="text-[12px] font-semibold text-[#057B95] hover:text-[#04667C] hover:underline"
                    >
                      {term.online ? 'Put Offline' : 'Bring Online'}
                    </button>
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
